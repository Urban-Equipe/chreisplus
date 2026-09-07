import { isHoneypotFilled } from "./honeypot";
import type { MailSender } from "./mail";
import { moderationMailBody } from "./mail";
import type { createMeldungClient } from "./pocketbase";
import { shouldPrioritize } from "./priority";
import { hashIp, type RateLimitStore } from "./rate-limit";
import { validateMeldungForm } from "./validate";

export type SubmitDeps = {
  rateLimit: RateLimitStore;
  rateLimitSalt: string;
  pb: ReturnType<typeof createMeldungClient>;
  mail: MailSender;
  adminPublicUrl: string;
  nowMs?: () => number;
};

export type SubmitResult = {
  kind: "redirect";
  location: "/de/meldung/danke/" | "/de/meldung/fehler/";
};

const DANKE: SubmitResult = {
  kind: "redirect",
  location: "/de/meldung/danke/",
};
const FEHLER: SubmitResult = {
  kind: "redirect",
  location: "/de/meldung/fehler/",
};

export async function handleMeldungSubmit(
  input: { fields: Record<string, string>; ip: string; base: string },
  deps: SubmitDeps,
): Promise<SubmitResult> {
  if (isHoneypotFilled(input.fields)) {
    return DANKE;
  }

  const nowMs = (deps.nowMs ?? Date.now)();
  const rateLimitKey = hashIp(input.ip, deps.rateLimitSalt);
  if (!deps.rateLimit.hit(rateLimitKey, nowMs)) {
    return FEHLER;
  }

  const validated = validateMeldungForm(input.fields);
  if (!validated.ok) {
    return FEHLER;
  }

  const meldung = validated.value;
  const created = await deps.pb.create({
    ...meldung,
    status: "eingereicht",
    priorisiert: false,
    eingegangen_am: new Date(nowMs).toISOString(),
  });

  if (meldung.typ === "korrektur" && meldung.kategorie === "nicht_mehr") {
    try {
      const matching = await deps.pb.listNichtMehrNonAbgelehnt(
        meldung.eintrag_id,
      );
      const matchingIds = [
        ...new Set([...matching.map(({ id }) => id), created.id]),
      ];
      if (shouldPrioritize(matchingIds.length)) {
        await deps.pb.setPriorisiert(matchingIds, true);
      }
    } catch (error) {
      // Same contract as the moderation mail below: the Meldung is durable and
      // the PocketBase hook re-derives priorisiert on the next status change.
      console.error("Failed to prioritize nicht_mehr Meldungen", error);
    }
  }

  try {
    await deps.mail.sendModerationNotify(
      moderationMailBody(meldung, deps.adminPublicUrl),
    );
  } catch (error) {
    // The Meldung is already durable in PocketBase; notification is best-effort
    // and must never turn a successful submission into an error redirect.
    console.error("Failed to send Meldung moderation mail", error);
  }

  return DANKE;
}
