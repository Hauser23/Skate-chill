export function createTouchGestures(controls, width) {
  const source = 'gesture';
  let pointer = null;
  let pendingTap = null;
  let tapTimer = null;
  let steering = null;
  let steeringTimer = null;
  let driveTimer = null;

  function clearPendingTap() {
    clearTimeout(tapTimer);
    tapTimer = null;
    pendingTap = null;
  }

  function stopDrive() {
    clearTimeout(driveTimer);
    driveTimer = null;
    controls.release('boost', source);
    controls.release('brake', source);
  }

  function steer(side) {
    clearTimeout(steeringTimer);
    if (steering) controls.release(steering, source);
    steering = side;
    controls.press(steering, source);
    steeringTimer = setTimeout(() => {
      controls.release(steering, source);
      steering = null;
      steeringTimer = null;
    }, 200);
  }

  function start(event) {
    if (pointer) return;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp };
  }

  function end(event) {
    if (!pointer || pointer.id !== event.pointerId) return;
    const dx = event.clientX - pointer.x;
    const dy = event.clientY - pointer.y;
    const duration = event.timeStamp - pointer.time;
    pointer = null;
    if (Math.abs(dy) >= 45 && Math.abs(dy) > Math.abs(dx) * 1.2) {
      clearPendingTap();
      stopDrive();
      controls.press(dy < 0 ? 'boost' : 'brake', source);
      driveTimer = setTimeout(stopDrive, 1000);
    } else if (Math.hypot(dx, dy) < 25 && duration < 450) {
      if (pendingTap && event.timeStamp - pendingTap.time <= 300 &&
          Math.hypot(event.clientX - pendingTap.x, event.clientY - pendingTap.y) < 80) {
        clearPendingTap();
        controls.press('ollie', source);
        controls.release('ollie', source);
      } else {
        if (pendingTap) steer(pendingTap.side);
        clearPendingTap();
        pendingTap = { x: event.clientX, y: event.clientY, time: event.timeStamp,
          side: event.clientX < width() / 2 ? 'left' : 'right' };
        tapTimer = setTimeout(() => {
          steer(pendingTap.side);
          pendingTap = null;
          tapTimer = null;
        }, 300);
      }
    }
  }

  function cancel(event) {
    if (!pointer || pointer.id !== event.pointerId) return;
    pointer = null;
    clearPendingTap();
  }

  function clear() {
    pointer = null;
    clearPendingTap();
    stopDrive();
    clearTimeout(steeringTimer);
    steeringTimer = null;
    if (steering) controls.release(steering, source);
    steering = null;
  }

  return { start, end, cancel, clear, stopDrive };
}
