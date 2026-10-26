import {
  AGENDA_KALENDER_DOW,
  type AgendaKalenderMonth,
  agendaKalenderMonth,
  agendaVonHref,
} from "../lib/agenda/week";

function ymdParts(key: string): { year: number; month: number } {
  return {
    year: Number(key.slice(0, 4)),
    month: Number(key.slice(5, 7)),
  };
}

function paint(root: HTMLElement, view: AgendaKalenderMonth): void {
  const today = root.dataset.today ?? "";
  const path = root.dataset.path ?? "";
  const heading = root.querySelector("[data-agenda-kalender-heading]");
  const prev = root.querySelector("[data-agenda-kalender-prev]");
  const next = root.querySelector("[data-agenda-kalender-next]");
  const grid = root.querySelector("[data-agenda-kalender-grid]");
  if (heading === null || prev === null || next === null || grid === null) {
    return;
  }
  heading.textContent = view.heading;
  prev.toggleAttribute("disabled", view.prev === null);
  if (view.prev === null) {
    prev.removeAttribute("data-year");
    prev.removeAttribute("data-month");
  } else {
    prev.setAttribute("data-year", String(view.prev.year));
    prev.setAttribute("data-month", String(view.prev.month));
  }
  next.setAttribute("data-year", String(view.next.year));
  next.setAttribute("data-month", String(view.next.month));
  const dow = AGENDA_KALENDER_DOW.map(
    (d) =>
      `<span class="filter-bar__kalender-dow" aria-hidden="true">${d}</span>`,
  ).join("");
  const days = view.cells
    .map((cell) => {
      if (cell.dayKey === null) {
        return '<span class="filter-bar__kalender-day"></span>';
      }
      const cls = [
        "filter-bar__kalender-day",
        cell.today ? "filter-bar__kalender-day--today" : "",
        cell.selected ? "filter-bar__kalender-day--selected" : "",
      ]
        .filter(Boolean)
        .join(" ");
      if (cell.disabled) {
        return `<span class="${cls}" aria-disabled="true">${cell.label}</span>`;
      }
      const href = agendaVonHref(path, today, cell.dayKey);
      const current = cell.selected ? ' aria-current="date"' : "";
      const name = cell.labelLong
        .replaceAll("&", "&amp;")
        .replaceAll('"', "&quot;");
      return `<a class="${cls}" href="${href}"${current} aria-label="${name}">${cell.label}</a>`;
    })
    .join("");
  grid.innerHTML = `${dow}${days}`;
}

export function mountAgendaKalender(root: HTMLDialogElement): () => void {
  const form = root.closest("form");
  const input = form?.querySelector<HTMLInputElement>('input[type="date"]');
  if (!(input instanceof HTMLInputElement)) {
    return () => {};
  }
  const today = root.dataset.today ?? "";
  const selected = root.dataset.selected ?? today;
  let view = ymdParts(selected);

  const render = () => {
    paint(root, agendaKalenderMonth(view.year, view.month, today, selected));
  };

  const place = () => {
    const rect = input.getBoundingClientRect();
    const width = root.offsetWidth;
    const left = Math.min(
      Math.max(8, rect.left),
      Math.max(8, window.innerWidth - width - 8),
    );
    root.style.right = "auto";
    root.style.bottom = "auto";
    root.style.top = `${rect.bottom + 6}px`;
    root.style.left = `${left}px`;
  };

  const open = () => {
    if (!root.open) root.showModal();
    place();
    const current =
      root.querySelector<HTMLElement>("[aria-current='date']") ??
      root.querySelector<HTMLElement>("a.filter-bar__kalender-day");
    current?.focus();
  };

  let ignoreBackdrop = false;

  const blockNativePicker = (event: Event) => {
    event.preventDefault();
  };

  const releaseBackdrop = () => {
    window.setTimeout(() => {
      ignoreBackdrop = false;
    }, 0);
  };

  const onInputPointerDown = (event: Event) => {
    event.preventDefault();
    if (root.open) {
      root.close();
      return;
    }
    open();
    ignoreBackdrop = true;
    window.addEventListener("pointerup", releaseBackdrop, { once: true });
    window.addEventListener("pointercancel", releaseBackdrop, { once: true });
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (
      event.target === input &&
      (event.key === "ArrowDown" || event.key === " " || event.key === "Enter")
    ) {
      event.preventDefault();
      open();
    }
  };

  const onDialogClick = (event: Event) => {
    if (ignoreBackdrop || event.target !== root) return;
    root.close();
  };

  const onClick = (event: Event) => {
    if (ignoreBackdrop) {
      ignoreBackdrop = false;
      return;
    }
    const target = event.target;
    if (!(target instanceof Element) || !root.contains(target)) return;
    const shift = target.closest("[data-year][data-month]");
    if (!(shift instanceof HTMLElement) || shift.hasAttribute("disabled")) {
      return;
    }
    event.preventDefault();
    view = {
      year: Number(shift.getAttribute("data-year")),
      month: Number(shift.getAttribute("data-month")),
    };
    render();
  };

  let alive = true;
  const onClose = () => {
    if (alive) input.focus();
  };

  input.showPicker = () => {};
  form?.classList.add("filter-bar__datum--js");
  render();
  const capture = { capture: true } as const;
  input.addEventListener("pointerdown", onInputPointerDown, capture);
  input.addEventListener("mousedown", blockNativePicker, capture);
  input.addEventListener("click", blockNativePicker, capture);
  document.addEventListener("keydown", onKeyDown);
  document.addEventListener("click", onClick);
  root.addEventListener("click", onDialogClick);
  root.addEventListener("close", onClose);

  return () => {
    alive = false;
    if (root.open) root.close();
    form?.classList.remove("filter-bar__datum--js");
    input.removeEventListener("pointerdown", onInputPointerDown, capture);
    input.removeEventListener("mousedown", blockNativePicker, capture);
    input.removeEventListener("click", blockNativePicker, capture);
    document.removeEventListener("keydown", onKeyDown);
    document.removeEventListener("click", onClick);
    root.removeEventListener("click", onDialogClick);
    root.removeEventListener("close", onClose);
  };
}
