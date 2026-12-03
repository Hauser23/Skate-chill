import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { roadCenter, roadHeight, CHUNK_LENGTH } from '../src/road.js';
import { createWorld } from '../src/world.js';
import { createWind } from '../src/wind.js';

test('procedural road stays continuous and changes along long distances', () => {
  for (const z of [-10000, -4000, -800, -160, -80, 0, 80]) {
    assert.ok(Math.abs(roadCenter(z - 0.001) - roadCenter(z + 0.001)) < 0.01);
    assert.ok(Math.abs(roadHeight(z - 0.001) - roadHeight(z + 0.001)) < 0.01);
    assert.ok(Math.abs(roadHeight(z)) < 5);
  }
  assert.notEqual(roadCenter(-800), roadCenter(-1600));
});

test('road chunks remain rideable across boundaries and are recycled', () => {
  const scene = new THREE.Scene();
  const world = createWorld(scene, {
    sky: new THREE.Texture(), asphalt: new THREE.Texture(), ground: new THREE.Texture(), wind: createWind(),
  });
  const initialChildren = scene.children.length;
  for (const z of [8, -CHUNK_LENGTH + 0.001, -CHUNK_LENGTH - 0.001, -450, -4000, -12000, 8]) {
    const hit = world.sampleGround(roadCenter(z), z);
    assert.ok(Math.abs(hit.height - roadHeight(z)) < 0.02, `road height at ${z}`);
    assert.ok(hit.normal.y > 0.9, `road normal at ${z}`);
    assert.equal(scene.children.length, initialChildren);
  }
});
