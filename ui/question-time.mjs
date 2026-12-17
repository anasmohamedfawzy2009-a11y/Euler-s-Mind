export function formatElapsed(milliseconds) {
  const seconds = Math.floor(milliseconds / 1000);
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

export function elapsedTime(clock, now = performance.now()) {
  return clock.elapsed + (clock.started === null ? 0 : now - clock.started);
}

export const timerMarkup = '<div class="question-time"><span class="clock-label">Time on this question</span><span class="clock-value" role="timer" aria-label="Elapsed time" aria-live="off"></span><span class="clock-status" role="status"></span></div>';

// Measure elapsed time from the monotonic clock, even if the browser delays a repaint.
export function displayTimer(element, clock, finished = false) {
  if (!finished) clock.started = performance.now();
  const value = element.querySelector(".clock-value");
  const status = element.querySelector(".clock-status");
  let timeout;
  function paint() {
    const elapsed = elapsedTime(clock);
    const over = elapsed > 60000;
    value.textContent = formatElapsed(elapsed);
    element.classList.toggle("over-minute", over);
    const label = over ? "Over 1 minute" : "";
    if (status.textContent !== label) status.textContent = label;
    if (!finished) {
      const untilChange = elapsed >= 60000 && !over ? 1 : 1000 - (elapsed % 1000);
      timeout = window.setTimeout(paint, Math.max(1, Math.ceil(untilChange)));
    }
  }
  paint();
  return () => {
    window.clearTimeout(timeout);
    clock.elapsed = elapsedTime(clock);
    clock.started = null;
  };
}
