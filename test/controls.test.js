import test from 'node:test';
import assert from 'node:assert/strict';
import { createInputState } from '../src/controls.js';

function setup() {
  const player = {
    charging: false, charge: 0, jumps: 0,
    startCharge() { this.charging = true; },
    releaseCharge() { if (this.charging) this.jumps++; this.charging = false; this.charge = 0; },
  };
  let resets = 0;
  const controls = createInputState(player, () => { resets++; });
  return { player, controls, getResets: () => resets };
}

test('touch and keyboard inputs can be held together without releasing each other', () => {
  const { controls } = setup();
  controls.press('push', 'pointer:1');
  controls.press('left', 'pointer:2');
  controls.press('push', 'key:KeyW');
  controls.release('push', 'pointer:1');
  assert.equal(controls.input.push, true);
  assert.equal(controls.input.left, true);
  controls.release('left', 'pointer:2');
  controls.release('push', 'key:KeyW');
  assert.equal(controls.input.push, false);
  assert.equal(controls.input.left, false);
});

test('ollie fires once on release and cancellation never causes a jump', () => {
  const { player, controls } = setup();
  controls.press('ollie', 'pointer:1');
  controls.press('ollie', 'key:Space');
  controls.release('ollie', 'pointer:1');
  assert.equal(player.charging, true);
  controls.release('ollie', 'key:Space');
  controls.release('ollie', 'key:Space');
  assert.equal(player.jumps, 1);
  controls.press('ollie', 'pointer:3');
  player.charge = 0.5;
  controls.release('ollie', 'pointer:3', true);
  assert.equal(player.jumps, 1);
  assert.equal(player.charging, false);
  assert.equal(player.charge, 0);
});

test('reset and clearing inputs handle repeats and lost focus', () => {
  const { player, controls, getResets } = setup();
  controls.press('reset', 'key:KeyR');
  controls.press('reset', 'key:KeyR');
  assert.equal(getResets(), 1);
  controls.release('reset', 'key:KeyR');
  controls.press('reset', 'pointer:5');
  assert.equal(getResets(), 2);
  controls.press('boost', 'pointer:1');
  controls.press('ollie', 'pointer:2');
  controls.clear();
  controls.release('ollie', 'pointer:2');
  assert.equal(controls.input.boost, false);
  assert.equal(player.jumps, 0);
  assert.equal(player.charging, false);
});
