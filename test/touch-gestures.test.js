import test from 'node:test';
import assert from 'node:assert/strict';
import { createInputState } from '../src/controls.js';
import { createTouchGestures } from '../src/touch-gestures.js';

function setup() {
  const player = {
    charging: false, charge: 0, jumps: 0,
    startCharge() { this.charging = true; },
    releaseCharge() { if (this.charging) this.jumps++; this.charging = false; },
  };
  const controls = createInputState(player, () => {});
  const gestures = createTouchGestures(controls, () => 400);
  const event = (x, y, time, pointerId = 1) => ({ clientX: x, clientY: y, timeStamp: time, pointerId });
  const gesture = (start, end) => { gestures.start(start); gestures.end(end); };
  return { player, controls, gestures, event, gesture };
}

test('swipes latch acceleration or braking, and clearing leaves keyboard input intact', () => {
  const { controls, gestures, event, gesture } = setup();
  controls.press('left', 'key:KeyA');
  gesture(event(100, 200, 0), event(100, 100, 100));
  assert.equal(controls.input.boost, true);
  gesture(event(100, 100, 500), event(100, 200, 600));
  assert.equal(controls.input.boost, false);
  assert.equal(controls.input.brake, true);
  gestures.stopDrive();
  assert.equal(controls.input.brake, false);
  gestures.clear();
  assert.equal(controls.input.left, true);
});

test('single taps toggle steering and double taps jump without steering', async () => {
  const { player, controls, gestures, event, gesture } = setup();
  gesture(event(50, 100, 0), event(50, 100, 20));
  gestures.cancel(event(50, 100, 21));
  await new Promise((resolve) => setTimeout(resolve, 320));
  assert.equal(controls.input.left, true);
  gesture(event(300, 100, 400), event(300, 100, 420));
  await new Promise((resolve) => setTimeout(resolve, 320));
  assert.equal(controls.input.left, false);
  assert.equal(controls.input.right, true);
  gesture(event(300, 100, 800), event(300, 100, 820));
  gesture(event(302, 100, 920), event(302, 100, 940));
  assert.equal(player.jumps, 1);
  assert.equal(controls.input.right, true);
  gesture(event(300, 100, 1300), event(300, 100, 1320));
  await new Promise((resolve) => setTimeout(resolve, 320));
  assert.equal(controls.input.right, false);
  gestures.clear();
});

test('cancelled gestures and pending taps do not leave controls active', async () => {
  const { player, controls, gestures, event, gesture } = setup();
  gesture(event(50, 100, 0), event(50, 100, 20));
  gestures.start(event(50, 100, 100));
  gestures.cancel(event(50, 100, 110));
  await new Promise((resolve) => setTimeout(resolve, 320));
  assert.equal(controls.input.left, false);
  assert.equal(player.jumps, 0);
  gesture(event(50, 200, 500), event(50, 100, 600));
  gestures.clear();
  assert.equal(controls.input.boost, false);
});
