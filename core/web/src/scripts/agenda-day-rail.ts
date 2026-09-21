export function dialTFromAnchor(anchorY: number, tops: number[]): number {
  if (tops.length === 0) {
    return 0;
  }
  const last = tops.length - 1;
  if (anchorY <= tops[0]) {
    return 0;
  }
  if (anchorY >= tops[last]) {
    return last;
  }
  for (let i = 0; i < last; i++) {
    const start = tops[i];
    const end = tops[i + 1];
    if (anchorY < end) {
      const span = end - start;
      if (span <= 0) {
        return i;
      }
      return i + (anchorY - start) / span;
    }
  }
  return last;
}

export function anchorYFromDialT(dialT: number, tops: number[]): number {
  if (tops.length === 0) {
    return 0;
  }
  const last = tops.length - 1;
  const t = Math.min(last, Math.max(0, dialT));
  if (t >= last) {
    return tops[last];
  }
  const i = Math.floor(t);
  const frac = t - i;
  return tops[i] + frac * (tops[i + 1] - tops[i]);
}

export function grabOffsetFromClientX(
  clientX: number,
  railLeft: number,
  slot: number,
  currentDialT: number,
): number {
  if (slot <= 0) {
    return 0.5;
  }
  return (clientX - railLeft) / slot - currentDialT;
}

export function dialTFromClientX(
  clientX: number,
  railLeft: number,
  slot: number,
  grabOffset: number,
  lastIndex: number,
): number {
  if (slot <= 0 || lastIndex < 0) {
    return 0;
  }
  const t = (clientX - railLeft) / slot - grabOffset;
  return Math.min(lastIndex, Math.max(0, t));
}

function sectionTops(nav: HTMLElement): number[] {
  const links = [
    ...nav.querySelectorAll<HTMLAnchorElement>(".agenda-rail__track a"),
  ];
  return links.map((link) => {
    const id = link.hash.replace(/^#/, "");
    const section = document.getElementById(id);
    if (section === null) {
      return 0;
    }
    return section.getBoundingClientRect().top + window.scrollY;
  });
}

function applyDial(nav: HTMLElement, dialT: number): void {
  const dial = nav.querySelector<HTMLElement>("[data-agenda-rail-dial]");
  const labels = nav.querySelector<HTMLElement>(".agenda-rail__dial-labels");
  if (dial === null || labels === null) {
    return;
  }
  const slot = nav.clientWidth / 7;
  const x = dialT * slot;
  dial.style.transform = `translateX(${x}px)`;
  labels.style.transform = `translateX(${-x}px)`;
}

export function mountAgendaDayRail(nav: HTMLElement): () => void {
  const dial = nav.querySelector<HTMLElement>("[data-agenda-rail-dial]");
  const links = [
    ...nav.querySelectorAll<HTMLAnchorElement>(".agenda-rail__track a"),
  ];
  let dragging = false;
  let moved = false;
  let startX = 0;
  let grabOffset = 0.5;
  let lastAppliedX = Number.NaN;
  let tops = sectionTops(nav);
  let raf = 0;

  if (dial !== null) {
    dial.style.pointerEvents = "auto";
  }

  const applyFromScroll = () => {
    raf = 0;
    if (dragging) {
      return;
    }
    const anchorY = window.scrollY + nav.getBoundingClientRect().height;
    applyDial(nav, dialTFromAnchor(anchorY, tops));
  };

  const syncFromScroll = () => {
    if (dragging || raf !== 0) {
      return;
    }
    raf = requestAnimationFrame(applyFromScroll);
  };

  const onLayout = () => {
    tops = sectionTops(nav);
    if (raf !== 0) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    applyFromScroll();
  };

  const lastIndex = Math.max(0, links.length - 1);

  const dragToClientX = (clientX: number) => {
    if (!dragging) {
      return;
    }
    if (clientX === lastAppliedX) {
      return;
    }
    lastAppliedX = clientX;
    if (Math.abs(clientX - startX) > 4) {
      moved = true;
    }
    const rect = nav.getBoundingClientRect();
    const slot = rect.width / 7;
    const dialT = dialTFromClientX(
      clientX,
      rect.left,
      slot,
      grabOffset,
      lastIndex,
    );
    applyDial(nav, dialT);
    const anchorY = anchorYFromDialT(dialT, tops);
    window.scrollTo(0, anchorY - rect.height);
  };

  const stopWindowDrag = () => {
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
    window.removeEventListener("mousemove", onMouseMove);
    window.removeEventListener("mouseup", onMouseUp);
    window.removeEventListener("touchmove", onTouchMove);
    window.removeEventListener("touchend", onTouchEnd);
  };

  const finishDrag = (clientX: number, allowClick: boolean) => {
    if (!dragging) {
      return;
    }
    dragging = false;
    lastAppliedX = Number.NaN;
    stopWindowDrag();
    if (allowClick && !moved) {
      const rect = nav.getBoundingClientRect();
      const index = Math.min(
        lastIndex,
        Math.max(0, Math.floor(((clientX - rect.left) / rect.width) * 7)),
      );
      const href = links[index]?.getAttribute("href");
      if (href) {
        window.location.hash = href.replace(/^#/, "");
      }
    }
  };

  const onPointerMove = (event: PointerEvent) => {
    dragToClientX(event.clientX);
  };

  const onMouseMove = (event: MouseEvent) => {
    if (event.buttons === 0) {
      return;
    }
    dragToClientX(event.clientX);
  };

  const onTouchMove = (event: TouchEvent) => {
    const touch = event.touches[0];
    if (touch === undefined) {
      return;
    }
    event.preventDefault();
    dragToClientX(touch.clientX);
  };

  const onPointerUp = (event: PointerEvent) => {
    finishDrag(event.clientX, true);
  };

  const onMouseUp = (event: MouseEvent) => {
    finishDrag(event.clientX, true);
  };

  const onTouchEnd = (event: TouchEvent) => {
    const touch = event.changedTouches[0];
    finishDrag(touch === undefined ? startX : touch.clientX, true);
  };

  const onPointerDown = (event: PointerEvent) => {
    if (
      dial === null ||
      (event.pointerType === "mouse" && event.button !== 0)
    ) {
      return;
    }
    if (event.pointerType !== "mouse") {
      event.preventDefault();
    }
    dragging = true;
    moved = false;
    startX = event.clientX;
    lastAppliedX = Number.NaN;
    tops = sectionTops(nav);
    const rect = nav.getBoundingClientRect();
    const slot = rect.width / 7;
    const current = dialTFromAnchor(window.scrollY + rect.height, tops);
    grabOffset = grabOffsetFromClientX(event.clientX, rect.left, slot, current);
    try {
      dial.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic or unsupported pointers still work through window listeners.
    }
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("touchend", onTouchEnd);
  };

  const past = document.querySelector(".agenda-past");
  const layoutRoot = nav.parentElement;
  const resizeObserver =
    typeof ResizeObserver === "undefined" ? null : new ResizeObserver(onLayout);
  if (resizeObserver !== null) {
    if (layoutRoot !== null) {
      resizeObserver.observe(layoutRoot);
    }
    if (past instanceof HTMLElement) {
      resizeObserver.observe(past);
    }
  }

  window.addEventListener("scroll", syncFromScroll, { passive: true });
  window.addEventListener("resize", onLayout);
  window.addEventListener("load", onLayout);
  past?.addEventListener("toggle", onLayout);
  dial?.addEventListener("pointerdown", onPointerDown);
  applyFromScroll();

  return () => {
    stopWindowDrag();
    resizeObserver?.disconnect();
    window.removeEventListener("scroll", syncFromScroll);
    window.removeEventListener("resize", onLayout);
    window.removeEventListener("load", onLayout);
    past?.removeEventListener("toggle", onLayout);
    dial?.removeEventListener("pointerdown", onPointerDown);
    if (raf !== 0) {
      cancelAnimationFrame(raf);
    }
  };
}
