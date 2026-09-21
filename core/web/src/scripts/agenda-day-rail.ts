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

  const onPointerDown = (event: PointerEvent) => {
    if (dial === null) {
      return;
    }
    dragging = true;
    moved = false;
    startX = event.clientX;
    tops = sectionTops(nav);
    dial.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: PointerEvent) => {
    if (!dragging || dial === null) {
      return;
    }
    if (Math.abs(event.clientX - startX) > 4) {
      moved = true;
    }
    const rect = nav.getBoundingClientRect();
    const slot = rect.width / 7;
    const dialT = Math.min(
      6,
      Math.max(0, (event.clientX - rect.left) / slot - 0.5),
    );
    applyDial(nav, dialT);
    const anchorY = anchorYFromDialT(dialT, tops);
    window.scrollTo(0, anchorY - nav.getBoundingClientRect().height);
  };

  const onPointerUp = (event: PointerEvent) => {
    if (!dragging) {
      return;
    }
    dragging = false;
    if (!moved) {
      const rect = nav.getBoundingClientRect();
      const index = Math.min(
        links.length - 1,
        Math.max(0, Math.floor(((event.clientX - rect.left) / rect.width) * 7)),
      );
      const href = links[index]?.getAttribute("href");
      if (href) {
        window.location.hash = href.replace(/^#/, "");
      }
    }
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
  dial?.addEventListener("pointermove", onPointerMove);
  dial?.addEventListener("pointerup", onPointerUp);
  dial?.addEventListener("pointercancel", onPointerUp);
  applyFromScroll();

  return () => {
    resizeObserver?.disconnect();
    window.removeEventListener("scroll", syncFromScroll);
    window.removeEventListener("resize", onLayout);
    window.removeEventListener("load", onLayout);
    past?.removeEventListener("toggle", onLayout);
    dial?.removeEventListener("pointerdown", onPointerDown);
    dial?.removeEventListener("pointermove", onPointerMove);
    dial?.removeEventListener("pointerup", onPointerUp);
    dial?.removeEventListener("pointercancel", onPointerUp);
    if (raf !== 0) {
      cancelAnimationFrame(raf);
    }
  };
}
