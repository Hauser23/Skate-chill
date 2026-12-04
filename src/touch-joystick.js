/**
 * Binds a circular virtual joystick element to horizontal steering controls.
 */
export function createTouchJoystick(element, knob, controls, isPlaying = () => true) {
  const source = 'joystick';
  const maxTurnStrength = 0.5;
  let pointerId = null;
  let activeDirection = null;
  let cachedRect = null;

  function setDirection(nextDirection) {
    if (nextDirection === activeDirection) return;
    if (activeDirection) controls.release(activeDirection, source);
    activeDirection = nextDirection;
    if (activeDirection) controls.press(activeDirection, source);
  }

  function updateFromPoint(clientX, clientY) {
    const rect = cachedRect ?? element.getBoundingClientRect();
    const radius = rect.width * 0.5;
    if (radius <= 0) return;
    const maxOffset = radius * 0.56;
    const centerX = rect.left + radius;
    const centerY = rect.top + rect.height * 0.5;
    let dx = clientX - centerX;
    let dy = clientY - centerY;
    const distance = Math.hypot(dx, dy);
    if (distance > maxOffset) {
      const scale = maxOffset / distance;
      dx *= scale;
      dy *= scale;
    }
    knob.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;

    const deadzone = maxOffset * 0.2;
    if (Math.abs(dx) <= deadzone) {
      controls.setSteer?.(0);
      setDirection(null);
      return;
    }
    const normalized = Math.min(1, (Math.abs(dx) - deadzone) / (maxOffset - deadzone));
    const steer = Math.sign(-dx) * Math.pow(normalized, 1.35) * maxTurnStrength;
    controls.setSteer?.(steer);
    setDirection(dx < 0 ? 'left' : 'right');
  }

  function clear() {
    pointerId = null;
    cachedRect = null;
    element.dataset.active = 'false';
    knob.style.transform = '';
    controls.setSteer?.(0);
    setDirection(null);
  }

  function onPointerDown(event) {
    if (!isPlaying() || event.button !== 0 || pointerId !== null) return;
    event.preventDefault();
    pointerId = event.pointerId;
    cachedRect = element.getBoundingClientRect();
    element.setPointerCapture?.(event.pointerId);
    element.dataset.active = 'true';
    updateFromPoint(event.clientX, event.clientY);
  }

  function onPointerMove(event) {
    if (event.pointerId !== pointerId) return;
    event.preventDefault();
    updateFromPoint(event.clientX, event.clientY);
  }

  function onPointerEnd(event) {
    if (event.pointerId !== pointerId) return;
    clear();
  }

  element.addEventListener('pointerdown', onPointerDown);
  element.addEventListener('pointermove', onPointerMove);
  element.addEventListener('pointerup', onPointerEnd);
  element.addEventListener('pointercancel', onPointerEnd);
  element.addEventListener('lostpointercapture', onPointerEnd);

  return { clear, updateFromPoint };
}
