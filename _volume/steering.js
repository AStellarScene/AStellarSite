import { Vector2 } from 'three';

export function attachSteering(canvas, flight) {
  const origin = new Vector2();
  const tilt = new Vector2();
  let calibration, touch;

  function reset() {
    touch = calibration = undefined;
    tilt.set(0, 0);
    flight.steering.set(0, 0);
  }

  function orient(event) {
    if (!Number.isFinite(event.beta) || !Number.isFinite(event.gamma)) return;
    const angle = (screen.orientation?.angle ?? window.orientation ?? 0) * Math.PI / 180;
    if (!calibration || angle !== calibration.angle) {
      calibration = { angle, beta: event.beta, gamma: event.gamma };
    }
    const x = event.gamma - calibration.gamma;
    const y = calibration.beta - event.beta;
    tilt.set(x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle))
      .divideScalar(24).clampLength(0, 1);
    if (touch === undefined) flight.steering.copy(tilt);
  }

  function down(event) {
    if (event.pointerType !== 'touch' || !event.isPrimary) return;
    canvas.setPointerCapture(event.pointerId);
    touch = event.pointerId;
    origin.set(event.clientX, event.clientY);
    flight.steering.set(0, 0);
  }

  function move(event) {
    const rect = canvas.getBoundingClientRect();
    if (event.pointerType === 'touch') {
      if (event.pointerId !== touch) return;
      flight.steering.set(event.clientX - origin.x, origin.y - event.clientY)
        .divideScalar(Math.min(rect.width, rect.height) * 0.28).clampLength(0, 1);
    } else if (touch === undefined) {
      flight.steering.set(2 * (event.clientX - rect.left) / rect.width - 1,
        1 - 2 * (event.clientY - rect.top) / rect.height);
    }
  }

  function leave(event) {
    if (touch !== undefined && event.pointerId !== touch) return;
    touch = undefined;
    flight.steering.copy(tilt);
  }

  function enable(active) {
    reset();
    const listen = active ? 'addEventListener' : 'removeEventListener';
    canvas[listen]('pointerdown', down);
    canvas[listen]('pointermove', move);
    for (const event of ['pointerleave', 'pointerup', 'pointercancel']) canvas[listen](event, leave);
    // Listen passively only. Never call requestPermission or delay touch input.
    if (window.isSecureContext && navigator.maxTouchPoints > 0) window[listen]('deviceorientation', orient);
  }

  return { enable, reset };
}
