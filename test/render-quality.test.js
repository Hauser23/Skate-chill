import test from 'node:test';
import assert from 'node:assert/strict';
import { createRenderQuality } from '../src/render-quality.js';

function advance(quality, from, duration, interval) {
  let changed = null;
  for (let time = from; time <= from + duration; time += interval) {
    changed = quality.sample(time) ?? changed;
  }
  return changed;
}

test('mobile resolution falls when frames are slow and recovers gradually', () => {
  const quality = createRenderQuality(true, 3);
  assert.equal(quality.pixelRatio, 1.35);
  assert.ok(Math.abs(advance(quality, 0, 2000, 40) - 1.25) < 1e-9);
  for (let i = 1; i < 4; i++) {
    advance(quality, i * 2040, 2000, 40);
  }
  assert.equal(quality.pixelRatio, 1);
  assert.equal(advance(quality, 4 * 2040, 2000, 16), null);
  assert.ok(Math.abs(advance(quality, 4 * 2040 + 2016, 2000, 16) - 1.1) < 1e-9);
});

test('pauses do not reduce resolution and desktop resolution stays unchanged', () => {
  const mobile = createRenderQuality(true, 0.4);
  advance(mobile, 0, 2000, 100);
  assert.equal(mobile.pixelRatio, 0.4);
  mobile.sample(10000);
  assert.equal(mobile.pixelRatio, 0.4);
  const desktop = createRenderQuality(false, 3);
  advance(desktop, 0, 10000, 100);
  assert.equal(desktop.pixelRatio, 2);
});

test('very slow frames still trigger resolution reduction', () => {
  const quality = createRenderQuality(true, 2);
  advance(quality, 0, 2000, 1000);
  assert.ok(Math.abs(quality.pixelRatio - 1.25) < 1e-9);
});
