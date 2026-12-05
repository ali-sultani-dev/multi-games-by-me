// Lines up every blinking element on one shared clock, so the turn base on the
// board and the dice always pulse at exactly the same moment.
export function syncBlink(el: Element | null) {
  if (!el || typeof (el as Element).getAnimations !== "function") return;
  for (const a of el.getAnimations()) {
    if (a.startTime !== 0) a.startTime = 0;
  }
}
