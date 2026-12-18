import test from 'node:test';
import assert from 'node:assert/strict';
import { createInputState } from '../src/controls.js';
import { SkatePhysics } from '../src/physics.js';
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

test('opposite swipes replace the active drive action without clearing keyboard input', () => {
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

test('swipe acceleration and braking expire and held buttons remain independent', async () => {
  const { controls, gestures, event, gesture } = setup();
  gesture(event(100, 200, 0), event(100, 100, 100));
  assert.equal(controls.input.boost, true);
  await new Promise((resolve) => setTimeout(resolve, 1100));
  assert.equal(controls.input.boost, false);
  gesture(event(100, 100, 1200), event(100, 200, 1300));
  assert.equal(controls.input.brake, true);
  controls.press('brake', 'pointer:2');
  await new Promise((resolve) => setTimeout(resolve, 1100));
  assert.equal(controls.input.brake, true);
  controls.release('brake', 'pointer:2');
  assert.equal(controls.input.brake, false);
  gestures.clear();
});

test('brake button cancels swipe acceleration and stops the rider', () => {
  const player = new SkatePhysics(() => ({ height: 0, normal: { x: 0, y: 1, z: 0 } }), () => 0);
  const controls = createInputState(player, () => player.reset());
  const gestures = createTouchGestures(controls, () => 400);
  gestures.start({ pointerId: 1, clientX: 100, clientY: 200, timeStamp: 0 });
  gestures.end({ pointerId: 1, clientX: 100, clientY: 100, timeStamp: 100 });
  gestures.stopDrive();
  controls.press('brake', 'pointer:2');
  for (let i = 0; i < 1200 && player.speed > 0; i++) player.step(1 / 120, controls.input);
  assert.equal(player.speed, 0);
  controls.release('brake', 'pointer:2');
  assert.equal(controls.input.boost, false);
  assert.equal(controls.input.brake, false);
  gestures.clear();
});

test('single taps steer briefly in the requested screen direction and double taps do not jump', async () => {
  const { player, controls, gestures, event, gesture } = setup();
  gesture(event(50, 100, 0), event(50, 100, 20));
  gestures.cancel(event(50, 100, 21));
  await new Promise((resolve) => setTimeout(resolve, 320));
  assert.equal(controls.input.left, true);
  await new Promise((resolve) => setTimeout(resolve, 220));
  assert.equal(controls.input.left, false);
  gesture(event(300, 100, 400), event(300, 100, 420));
  await new Promise((resolve) => setTimeout(resolve, 320));
  assert.equal(controls.input.right, true);
  assert.equal(controls.input.left, false);
  gesture(event(300, 100, 800), event(300, 100, 820));
  gesture(event(302, 100, 920), event(302, 100, 940));
  assert.equal(player.jumps, 0);
  await new Promise((resolve) => setTimeout(resolve, 220));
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

test('a left tap produces a limited left turn at cruising speed', async () => {
  const player = new SkatePhysics(() => ({ height: 0, normal: { x: 0, y: 1, z: 0 } }), () => 0);
  player.speed = 60 / 3.6;
  player.cruising = true;
  const controls = createInputState(player, () => player.reset());
  const gestures = createTouchGestures(controls, () => 400);
  const point = { pointerId: 1, clientX: 50, clientY: 100, timeStamp: 0 };
  gestures.start(point);
  gestures.end({ ...point, timeStamp: 20 });
  await new Promise((resolve) => setTimeout(resolve, 320));
  for (let i = 0; i < 50; i++) {
    player.step(0.02, controls.input);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  assert.ok(player.heading > 0 && player.heading < 0.3, `heading was ${player.heading} radians`);
  assert.ok(player.x < 0);
  gestures.clear();
});
