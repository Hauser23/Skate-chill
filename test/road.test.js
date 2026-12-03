import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { roadCenter, roadHeight, CHUNK_LENGTH } from '../src/road.js';
import { createWorld } from '../src/world.js';
import { createWind } from '../src/wind.js';
import { config } from '../src/config.js';

test('procedural road stays continuous and changes along long distances', () => {
  for (const z of [-10000, -4000, -800, -160, -80, 0, 80]) {
    assert.ok(Math.abs(roadCenter(z - 0.001) - roadCenter(z + 0.001)) < 0.01);
    assert.ok(Math.abs(roadHeight(z - 0.001) - roadHeight(z + 0.001)) < 0.01);
    assert.ok(Math.abs(roadHeight(z) - config.road.descent * (z - 8)) < 3);
  }
  assert.notEqual(roadCenter(-800), roadCenter(-1600));
  for (const z of [8, -160, -800, -4000, -12000]) {
    assert.ok(roadHeight(z - CHUNK_LENGTH) < roadHeight(z) - 1, `downhill at ${z}`);
  }
});

test('sun lens flare tracks the sun when visible and disappears behind the camera', () => {
  const scene = new THREE.Scene();
  const world = createWorld(scene, {
    sky: new THREE.Texture(), asphalt: new THREE.Texture(), ground: new THREE.Texture(), wind: createWind(),
  });
  const camera = new THREE.PerspectiveCamera(60, 1.5, 0.1, 1200);
  const flare = scene.getObjectByName('sun-lens-flare');
  world.update(0, 0, 8, 0);
  camera.lookAt(21, 23, -290);
  world.updateLensFlare(camera);
  assert.equal(flare.material.uniforms.visibility.value, 1);
  assert.ok(flare.material.uniforms.sun.value.length() < 0.001);
  camera.lookAt(-21, -23, 290);
  world.updateLensFlare(camera);
  assert.equal(flare.material.uniforms.visibility.value, 0);
});

test('distant layers follow the player while nearby world chunks stay in place', () => {
  const scene = new THREE.Scene();
  const world = createWorld(scene, {
    sky: new THREE.Texture(), asphalt: new THREE.Texture(), ground: new THREE.Texture(), wind: createWind(),
  });
  const hills = scene.getObjectByName('distant-hills');
  const clouds = scene.getObjectByName('moving-clouds');
  const chunks = scene.children.filter((child) => child.isGroup && child !== hills);
  world.update(0, 0, 8, 0);
  const before = hills.rotation.y;
  world.update(20, 2, -10, 30);
  assert.deepEqual(hills.position.toArray(), [20, roadHeight(-10), -10]);
  assert.ok(Math.abs(hills.rotation.y - before) < 0.001);
  assert.deepEqual(clouds.position.toArray(), [20, 2, -10]);
  assert.equal(clouds.material.uniforms.time.value, 30);
  assert.ok(chunks.every((chunk) => chunk.position.length() === 0));
});

test('road chunks remain rideable across boundaries and are recycled', () => {
  const scene = new THREE.Scene();
  const world = createWorld(scene, {
    sky: new THREE.Texture(), asphalt: new THREE.Texture(), ground: new THREE.Texture(), wind: createWind(),
  });
  const initialChildren = scene.children.length;
  for (const z of [8, -CHUNK_LENGTH + 0.001, -CHUNK_LENGTH - 0.001, -450, -4000, -12000, 4000, 8]) {
    const hit = world.sampleGround(roadCenter(z), z);
    assert.ok(Math.abs(hit.height - roadHeight(z)) < 0.02, `road height at ${z}`);
    assert.ok(hit.normal.y > 0.9, `road normal at ${z}`);
    assert.equal(scene.children.length, initialChildren);
  }
});
