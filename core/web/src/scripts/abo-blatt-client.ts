/**
 * Turns the Abo panel at the end of the page into a popover under the
 * “Diese Auswahl abonnieren” button at the filter sentence. Without JS the
 * button is a plain link to the panel.
 */

const WIDE = "(min-width: 64rem)";
const GAP_PX = 14;
const EDGE_PX = 16;

export type PopoverPlacement = {
  top: number;
  right: number;
  noseRight: number;
  maxHeight: number;
};

/** Where the popover sits for a trigger rect, right-aligned to the button. */
export function popoverPlacement(
  trigger: { bottom: number; right: number; width: number },
  viewport: { width: number; height: number },
): PopoverPlacement {
  const top = Math.round(trigger.bottom + GAP_PX);
  const right = Math.max(EDGE_PX, Math.round(viewport.width - trigger.right));
  return {
    top,
    right,
    noseRight: Math.max(12, Math.round(trigger.width / 2 - 9)),
    maxHeight: Math.max(240, Math.round(viewport.height - top - EDGE_PX)),
  };
}

function place(dialog: HTMLDialogElement, trigger: HTMLElement): void {
  if (!window.matchMedia(WIDE).matches) {
    dialog.style.removeProperty("top");
    dialog.style.removeProperty("right");
    dialog.style.removeProperty("--abo-nase-rechts");
    dialog.style.removeProperty("--abo-blatt-max-hoehe");
    return;
  }
  const rect = trigger.getBoundingClientRect();
  const placement = popoverPlacement(rect, {
    width: document.documentElement.clientWidth,
    height: window.innerHeight,
  });
  dialog.style.top = `${placement.top}px`;
  dialog.style.right = `${placement.right}px`;
  dialog.style.setProperty("--abo-nase-rechts", `${placement.noseRight}px`);
  dialog.style.setProperty("--abo-blatt-max-hoehe", `${placement.maxHeight}px`);
}

async function copyAddress(link: HTMLAnchorElement): Promise<void> {
  const original = link.textContent ?? "";
  await navigator.clipboard.writeText(new URL(link.href, location.href).href);
  link.textContent = "Kalenderadresse kopiert";
  window.setTimeout(() => {
    link.textContent = original;
  }, 2400);
}

function init(): void {
  const panel = document.querySelector<HTMLElement>("[data-abo-blatt]");
  // why: the sentence button (wide) and the header bell (narrow) open the same panel.
  const triggers = [
    ...document.querySelectorAll<HTMLAnchorElement>("a[data-abo-oeffnen]"),
  ];
  const first = triggers[0];
  if (panel === null || first === undefined || panel.closest("dialog")) {
    return;
  }
  // why: Safari before 15.4 has no <dialog>; keep the inline no-JS panel there.
  if (typeof HTMLDialogElement !== "function") {
    return;
  }
  let trigger: HTMLAnchorElement = first;

  const dialog = document.createElement("dialog");
  dialog.className = "abo-blatt-dialog";
  dialog.setAttribute(
    "aria-labelledby",
    panel.getAttribute("aria-labelledby") ?? "",
  );
  panel.replaceWith(dialog);
  dialog.append(panel);

  const close = panel.querySelector<HTMLButtonElement>("[data-abo-schliessen]");
  close?.removeAttribute("hidden");
  close?.addEventListener("click", () => dialog.close());

  const open = (from: HTMLAnchorElement): void => {
    if (dialog.open) {
      dialog.close();
      return;
    }
    trigger = from;
    place(dialog, trigger);
    dialog.showModal();
    trigger.setAttribute("aria-expanded", "true");
  };

  for (const link of triggers) {
    link.setAttribute("aria-haspopup", "dialog");
    link.setAttribute("aria-expanded", "false");
    link.setAttribute("role", "button");
    link.addEventListener("click", (event) => {
      event.preventDefault();
      open(link);
    });
    link.addEventListener("keydown", (event) => {
      if (event.key === " ") {
        event.preventDefault();
        open(link);
      }
    });
  }

  // why: bell and sentence button swap at 64rem; a resize can hide the one that opened the panel.
  const followVisible = (): void => {
    if (trigger.getClientRects().length > 0) return;
    const shown = triggers.find((link) => link.getClientRects().length > 0);
    if (shown === undefined) return;
    shown.setAttribute(
      "aria-expanded",
      trigger.getAttribute("aria-expanded") ?? "false",
    );
    trigger.setAttribute("aria-expanded", "false");
    trigger = shown;
  };

  dialog.addEventListener("close", () => {
    followVisible();
    trigger.setAttribute("aria-expanded", "false");
    trigger.focus();
  });

  // A click on the backdrop (outside the popover box) closes it.
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) {
      const box = dialog.getBoundingClientRect();
      const inside =
        event.clientX >= box.left &&
        event.clientX <= box.right &&
        event.clientY >= box.top &&
        event.clientY <= box.bottom;
      if (!inside) {
        dialog.close();
      }
    }
  });

  window.addEventListener("resize", () => {
    if (dialog.open) {
      followVisible();
      place(dialog, trigger);
    }
  });

  for (const link of panel.querySelectorAll<HTMLAnchorElement>(
    "a[data-abo-kopieren]",
  )) {
    link.addEventListener("click", (event) => {
      if (navigator.clipboard === undefined) {
        return;
      }
      event.preventDefault();
      copyAddress(link).catch(() => {
        window.location.assign(link.href);
      });
    });
  }
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
}
