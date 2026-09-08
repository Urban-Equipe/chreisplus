import { createHmac, timingSafeEqual } from "node:crypto";

export type TokenPurpose = "confirm" | "manage" | "unsubscribe" | "bounce";

export type AboSigningKey = {
  id: string;
  secret: string;
};

export type AboKeyRing = {
  current: AboSigningKey;
  previous?: AboSigningKey;
};

export type SignAboTokenInput = {
  aboId: string;
  purpose: TokenPurpose;
  issuedAt: Date;
  expiresAt?: Date;
  deliveryKey?: string;
};

export type VerifyTokenResult =
  | {
      ok: true;
      payload: {
        aboId: string;
        purpose: TokenPurpose;
        issuedAt: Date;
        expiresAt: Date | null;
        deliveryKey: string | null;
      };
    }
  | {
      ok: false;
      reason: "format" | "key" | "signature" | "purpose" | "expired";
    };

export const ABO_CONFIRM_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const ABO_BOUNCE_TTL_MS = 14 * 24 * 60 * 60 * 1000;
export const ABO_CONFIRM_TTL_DAYS = 7;
export const ABO_BOUNCE_TTL_DAYS = 14;

const TOKEN_VERSION = 1;
const TOKEN_PREFIX = "v1";
const HMAC_LENGTH = 32;
const MAX_TOKEN_LENGTH = 2048;
const MIN_UNIX_SECONDS = -8640000000000000;
const MAX_UNIX_SECONDS = 8640000000000000;

const PURPOSE_TO_CODE = {
  confirm: "c",
  manage: "m",
  unsubscribe: "u",
  bounce: "b",
} as const satisfies Record<TokenPurpose, string>;

const CODE_TO_PURPOSE = new Map<string, TokenPurpose>(
  Object.entries(PURPOSE_TO_CODE).map(([purpose, code]) => [
    code,
    purpose as TokenPurpose,
  ]),
);

function base64UrlEncode(value: string | Buffer): string {
  const buffer = typeof value === "string" ? Buffer.from(value, "utf8") : value;
  return buffer
    .toString("base64")
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

function decodeCanonicalBase64Url(value: string): Buffer | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) {
    return null;
  }

  const padding = (4 - (value.length % 4)) % 4;
  const normalized =
    value.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat(padding);

  let decoded: Buffer;
  try {
    decoded = Buffer.from(normalized, "base64");
  } catch {
    return null;
  }

  if (base64UrlEncode(decoded) !== value) {
    return null;
  }

  return decoded;
}

function signPayload(payloadPart: string, secret: string): string {
  return base64UrlEncode(
    createHmac("sha256", secret)
      .update(`${TOKEN_PREFIX}.${payloadPart}`)
      .digest(),
  );
}

function assertFiniteDate(name: string, value: Date): number {
  if (!(value instanceof Date) || !Number.isFinite(value.getTime())) {
    throw new Error(`${name} must be a finite Date`);
  }
  return value.getTime();
}

function toUnixSeconds(name: string, value: Date): number {
  const milliseconds = assertFiniteDate(name, value);
  const seconds = Math.floor(milliseconds / 1000);
  if (
    !Number.isInteger(seconds) ||
    seconds < MIN_UNIX_SECONDS ||
    seconds > MAX_UNIX_SECONDS
  ) {
    throw new Error(
      `${name} is outside the representable Unix timestamp range`,
    );
  }
  const roundTrip = seconds * 1000;
  if (!Number.isFinite(roundTrip)) {
    throw new Error(
      `${name} is outside the representable Unix timestamp range`,
    );
  }
  return seconds;
}

function unixSecondsToDate(seconds: number): Date | null {
  if (
    !Number.isInteger(seconds) ||
    seconds < MIN_UNIX_SECONDS ||
    seconds > MAX_UNIX_SECONDS
  ) {
    return null;
  }
  const milliseconds = seconds * 1000;
  if (!Number.isFinite(milliseconds)) {
    return null;
  }
  const date = new Date(milliseconds);
  return Number.isFinite(date.getTime()) ? date : null;
}

function assertExactExpiry(
  purpose: "confirm" | "bounce",
  issuedAt: Date,
  expiresAt: Date,
): number {
  const issuedSeconds = toUnixSeconds("issuedAt", issuedAt);
  const expiresSeconds = toUnixSeconds("expiresAt", expiresAt);
  const ttlSeconds =
    (purpose === "confirm" ? ABO_CONFIRM_TTL_MS : ABO_BOUNCE_TTL_MS) / 1000;
  if (expiresSeconds !== issuedSeconds + ttlSeconds) {
    throw new Error(
      `${purpose} tokens must expire exactly ${purpose === "confirm" ? ABO_CONFIRM_TTL_DAYS : ABO_BOUNCE_TTL_DAYS} days after issuedAt`,
    );
  }
  return expiresSeconds;
}

function validatePurposeInvariants(
  purpose: TokenPurpose,
  issuedAt: Date,
  expiresAt: Date | null,
  deliveryKey: string | null,
): VerifyTokenResult | null {
  if (purpose === "confirm") {
    if (expiresAt === null || deliveryKey !== null) {
      return { ok: false, reason: "format" };
    }
    const issuedSeconds = Math.floor(issuedAt.getTime() / 1000);
    const expiresSeconds = Math.floor(expiresAt.getTime() / 1000);
    if (expiresSeconds !== issuedSeconds + ABO_CONFIRM_TTL_MS / 1000) {
      return { ok: false, reason: "format" };
    }
    return null;
  }

  if (purpose === "bounce") {
    if (expiresAt === null || deliveryKey === null) {
      return { ok: false, reason: "format" };
    }
    const issuedSeconds = Math.floor(issuedAt.getTime() / 1000);
    const expiresSeconds = Math.floor(expiresAt.getTime() / 1000);
    if (expiresSeconds !== issuedSeconds + ABO_BOUNCE_TTL_MS / 1000) {
      return { ok: false, reason: "format" };
    }
    return null;
  }

  if (expiresAt !== null || deliveryKey !== null) {
    return { ok: false, reason: "format" };
  }

  return null;
}

function parsePayload(raw: unknown): VerifyTokenResult {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return { ok: false, reason: "format" };
  }

  const payload = raw as Record<string, unknown>;
  if (payload.v !== TOKEN_VERSION) {
    return { ok: false, reason: "format" };
  }

  if (typeof payload.kid !== "string" || payload.kid === "") {
    return { ok: false, reason: "format" };
  }

  if (typeof payload.sub !== "string" || payload.sub === "") {
    return { ok: false, reason: "format" };
  }

  if (typeof payload.p !== "string" || !CODE_TO_PURPOSE.has(payload.p)) {
    return { ok: false, reason: "format" };
  }

  if (
    typeof payload.iat !== "number" ||
    !Number.isInteger(payload.iat) ||
    payload.iat < 0
  ) {
    return { ok: false, reason: "format" };
  }

  const issuedAt = unixSecondsToDate(payload.iat);
  if (issuedAt === null) {
    return { ok: false, reason: "format" };
  }

  let expiresAt: Date | null = null;
  if (payload.exp !== undefined) {
    if (
      typeof payload.exp !== "number" ||
      !Number.isInteger(payload.exp) ||
      payload.exp < 0
    ) {
      return { ok: false, reason: "format" };
    }
    expiresAt = unixSecondsToDate(payload.exp);
    if (expiresAt === null) {
      return { ok: false, reason: "format" };
    }
  }

  let deliveryKey: string | null = null;
  if (payload.d !== undefined) {
    if (typeof payload.d !== "string" || payload.d === "") {
      return { ok: false, reason: "format" };
    }
    deliveryKey = payload.d;
  }

  const purpose = CODE_TO_PURPOSE.get(payload.p) as TokenPurpose;
  const invariantError = validatePurposeInvariants(
    purpose,
    issuedAt,
    expiresAt,
    deliveryKey,
  );
  if (invariantError !== null) {
    return invariantError;
  }

  return {
    ok: true,
    payload: {
      aboId: payload.sub,
      purpose,
      issuedAt,
      expiresAt,
      deliveryKey,
    },
  };
}

function lookupKey(keyRing: AboKeyRing, keyId: string): AboSigningKey | null {
  if (keyRing.current.id === keyId) {
    return keyRing.current;
  }
  if (keyRing.previous?.id === keyId) {
    return keyRing.previous;
  }
  return null;
}

export function signAboToken(
  input: SignAboTokenInput,
  keyRing: Pick<AboKeyRing, "current">,
): string {
  if (typeof input.aboId !== "string" || input.aboId === "") {
    throw new Error("aboId must be a non-empty string");
  }

  const issuedSeconds = toUnixSeconds("issuedAt", input.issuedAt);
  const payload: Record<string, string | number> = {
    v: TOKEN_VERSION,
    kid: keyRing.current.id,
    sub: input.aboId,
    p: PURPOSE_TO_CODE[input.purpose],
    iat: issuedSeconds,
  };

  if (input.purpose === "confirm") {
    if (input.deliveryKey !== undefined) {
      throw new Error("confirm tokens must not include deliveryKey");
    }
    if (input.expiresAt === undefined) {
      throw new Error("confirm tokens require expiresAt");
    }
    payload.exp = assertExactExpiry("confirm", input.issuedAt, input.expiresAt);
  } else if (input.purpose === "bounce") {
    if (input.deliveryKey === undefined || input.deliveryKey === "") {
      throw new Error("bounce tokens require deliveryKey");
    }
    if (input.expiresAt === undefined) {
      throw new Error("bounce tokens require expiresAt");
    }
    payload.d = input.deliveryKey;
    payload.exp = assertExactExpiry("bounce", input.issuedAt, input.expiresAt);
  } else {
    if (input.expiresAt !== undefined) {
      throw new Error(`${input.purpose} tokens must not include expiresAt`);
    }
    if (input.deliveryKey !== undefined) {
      throw new Error(`${input.purpose} tokens must not include deliveryKey`);
    }
  }

  const payloadPart = base64UrlEncode(JSON.stringify(payload));
  const signature = signPayload(payloadPart, keyRing.current.secret);
  return `${TOKEN_PREFIX}.${payloadPart}.${signature}`;
}

export function verifyAboToken(
  token: unknown,
  expectedPurpose: TokenPurpose,
  keyRing: AboKeyRing,
  now: Date,
): VerifyTokenResult {
  try {
    if (typeof token !== "string") {
      return { ok: false, reason: "format" };
    }

    if (token.length === 0 || token.length > MAX_TOKEN_LENGTH) {
      return { ok: false, reason: "format" };
    }

    const parts = token.split(".");
    if (parts.length !== 3 || parts[0] !== TOKEN_PREFIX) {
      return { ok: false, reason: "format" };
    }

    const [, payloadPart, signaturePart] = parts;
    if (!payloadPart || !signaturePart) {
      return { ok: false, reason: "format" };
    }

    const payloadBytes = decodeCanonicalBase64Url(payloadPart);
    if (payloadBytes === null) {
      return { ok: false, reason: "format" };
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(payloadBytes.toString("utf8"));
    } catch {
      return { ok: false, reason: "format" };
    }

    const parsed = parsePayload(parsedJson);
    if (!parsed.ok) {
      return parsed;
    }

    const payload = parsed.payload;
    const key = lookupKey(keyRing, (parsedJson as { kid: string }).kid);
    if (key === null) {
      return { ok: false, reason: "key" };
    }

    const expectedSignature = signPayload(payloadPart, key.secret);
    const actualBytes = decodeCanonicalBase64Url(signaturePart);
    const expectedBytes = decodeCanonicalBase64Url(expectedSignature);
    if (
      actualBytes === null ||
      expectedBytes === null ||
      actualBytes.length !== HMAC_LENGTH ||
      expectedBytes.length !== HMAC_LENGTH
    ) {
      return { ok: false, reason: "signature" };
    }

    if (!timingSafeEqual(actualBytes, expectedBytes)) {
      return { ok: false, reason: "signature" };
    }

    if (payload.purpose !== expectedPurpose) {
      return { ok: false, reason: "purpose" };
    }

    if (
      payload.expiresAt !== null &&
      now.getTime() > payload.expiresAt.getTime()
    ) {
      return { ok: false, reason: "expired" };
    }

    return { ok: true, payload };
  } catch {
    return { ok: false, reason: "format" };
  }
}
