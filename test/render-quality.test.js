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
  assert.equal(quality.pixelRatio, 2);
  assert.ok(Math.abs(advance(quality, 0, 2000, 50) - 1.75) < 1e-9);
  advance(quality, 2050, 1950, 50);
  advance(quality, 4050, 1950, 50);
  assert.equal(quality.pixelRatio, 1.25);
  assert.equal(advance(quality, 6016, 1984, 16), null);
  assert.equal(advance(quality, 8016, 1984, 16), null);
  assert.ok(Math.abs(advance(quality, 10016, 1984, 16) - 1.4) < 1e-9);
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
  assert.ok(Math.abs(quality.pixelRatio - 1.75) < 1e-9);
});
