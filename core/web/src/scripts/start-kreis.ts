/** Push a circle away from the pointer. Zero when the pointer is outside reach. */
export function circlePush(
  cx: number,
  cy: number,
  px: number,
  py: number,
  reach: number,
  max: number,
): { x: number; y: number } {
  const dx = cx - px;
  const dy = cy - py;
  const dist = Math.hypot(dx, dy);
  if (dist > reach) {
    return { x: 0, y: 0 };
  }
  if (dist === 0) {
    return { x: 0, y: -max };
  }
  const force = (1 - dist / reach) * max;
  return { x: (dx / dist) * force, y: (dy / dist) * force };
}

/** One frame of heavy follow: velocity decays, then creeps toward the target. */
export function dragStep(
  value: number,
  velocity: number,
  target: number,
): { value: number; velocity: number } {
  const nextVelocity = velocity * 0.86 + (target - value) * 0.04;
  return { value: value + nextVelocity, velocity: nextVelocity };
}

if (typeof document !== "undefined") {
  for (const select of document.querySelectorAll("select.start-select")) {
    if (!(select instanceof HTMLSelectElement)) {
      continue;
    }
    select.addEventListener("change", () => {
      const href = select.selectedOptions[0]?.dataset.href;
      if (href) {
        location.href = href;
      }
    });
  }

  const kreisSwitch = document.querySelector(".kreis-switch");
  const kreisToggle = kreisSwitch?.querySelector(".kreis-switch__toggle");
  const heroSelect = kreisSwitch?.querySelector("select.start-select");
  if (
    kreisSwitch instanceof HTMLDetailsElement &&
    kreisToggle instanceof HTMLElement &&
    heroSelect instanceof HTMLSelectElement
  ) {
    kreisToggle.addEventListener("click", (event) => {
      if (kreisSwitch.open) {
        return;
      }
      event.preventDefault();
      kreisSwitch.open = true;
      try {
        heroSelect.showPicker();
      } catch {
        heroSelect.focus();
      }
    });
  }

  const hero = document.querySelector(".start-hero");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (hero instanceof HTMLElement) {
    const circles = [...hero.querySelectorAll<HTMLElement>(".start-kreis")];
    const motion = new Map<
      HTMLElement,
      { x: number; y: number; vx: number; vy: number; tx: number; ty: number }
    >();
    let frame = 0;

    const tick = () => {
      frame = 0;
      let moving = false;
      for (const circle of circles) {
        const state = motion.get(circle);
        if (state === undefined) {
          continue;
        }
        const x = dragStep(state.x, state.vx, state.tx);
        const y = dragStep(state.y, state.vy, state.ty);
        state.x = x.value;
        state.vx = x.velocity;
        state.y = y.value;
        state.vy = y.velocity;
        circle.style.setProperty("--push-x", `${state.x}px`);
        circle.style.setProperty("--push-y", `${state.y}px`);
        if (
          Math.hypot(state.x, state.y) > 0.4 ||
          Math.hypot(state.tx - state.x, state.ty - state.y) > 0.4
        ) {
          moving = true;
        }
      }
      if (moving) {
        frame = requestAnimationFrame(tick);
      }
    };

    const wake = () => {
      if (frame === 0) {
        frame = requestAnimationFrame(tick);
      }
    };

    hero.addEventListener("pointermove", (event) => {
      if (event.pointerType !== "mouse" || reduced.matches) {
        return;
      }
      for (const circle of circles) {
        const state = motion.get(circle) ?? {
          x: 0,
          y: 0,
          vx: 0,
          vy: 0,
          tx: 0,
          ty: 0,
        };
        const rect = circle.getBoundingClientRect();
        if (rect.width === 0) {
          continue;
        }
        const reach = Math.max(rect.width, rect.height) + 96;
        const push = circlePush(
          rect.left + rect.width / 2 - state.x,
          rect.top + rect.height / 2 - state.y,
          event.clientX,
          event.clientY,
          reach,
          96,
        );
        state.tx = push.x;
        state.ty = push.y;
        motion.set(circle, state);
      }
      wake();
    });
    hero.addEventListener("pointerleave", () => {
      for (const state of motion.values()) {
        state.tx = 0;
        state.ty = 0;
      }
      wake();
    });
  }
}
