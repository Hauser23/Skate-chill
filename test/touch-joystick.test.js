import test from 'node:test';
import assert from 'node:assert/strict';
import { createInputState } from '../src/controls.js';
import { createTouchJoystick } from '../src/touch-joystick.js';

function createMockElement(rect) {
  const listeners = new Map();
  return {
    dataset: {},
    style: {},
    getBoundingClientRect: () => rect,
    setPointerCapture() {},
    addEventListener(type, fn) { listeners.set(type, fn); },
    emit(type, event) { listeners.get(type)?.(event); },
  };
}

test('touch joystick steers left and right within deadzone and resets on release', () => {
  const player = { charging: false, charge: 0, startCharge() {}, releaseCharge() {} };
  const controls = createInputState(player, () => {});
  const element = createMockElement({ left: 0, top: 0, width: 128, height: 128 });
  const knob = { style: {} };
  let playing = true;

  const joystick = createTouchJoystick(element, knob, controls, () => playing);

  element.emit('pointerdown', { button: 0, pointerId: 1, clientX: 64, clientY: 64, preventDefault() {} });
  assert.equal(element.dataset.active, 'true');
  assert.equal(controls.input.left, false);
  assert.equal(controls.input.right, false);

  element.emit('pointermove', { pointerId: 1, clientX: 20, clientY: 64, preventDefault() {} });
  assert.equal(controls.input.left, true);
  assert.equal(controls.input.right, false);
  assert.ok(controls.input.steer > 0 && controls.input.steer <= 0.5);
  assert.ok(knob.style.transform.includes('translate3d('));

  element.emit('pointermove', { pointerId: 1, clientX: 110, clientY: 64, preventDefault() {} });
  assert.equal(controls.input.left, false);
  assert.equal(controls.input.right, true);
  assert.ok(controls.input.steer < 0 && controls.input.steer >= -0.5);

  element.emit('pointerup', { pointerId: 1 });
  assert.equal(element.dataset.active, 'false');
  assert.equal(knob.style.transform, '');
  assert.equal(controls.input.left, false);
  assert.equal(controls.input.right, false);
  assert.equal(controls.input.steer, 0);

  playing = false;
  element.emit('pointerdown', { button: 0, pointerId: 2, clientX: 20, clientY: 64, preventDefault() {} });
  assert.equal(controls.input.left, false);
  joystick.clear();
});
