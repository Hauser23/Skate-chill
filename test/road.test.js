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

test('rocky hills and coastal banks join cleanly at chunk and water boundaries', () => {
  const scene = new THREE.Scene();
  const world = createWorld(scene, {
    sky: new THREE.Texture(), asphalt: new THREE.Texture(), ground: new THREE.Texture(), wind: createWind(),
  });
  for (const z of [-160, -80, 0]) {
    for (const side of [-1, 1]) {
      const distance = side < 0 ? 25 : 20;
      const before = world.sampleGround(roadCenter(z - 0.001) + side * distance, z - 0.001).height;
      const after = world.sampleGround(roadCenter(z + 0.001) + side * distance, z + 0.001).height;
      assert.ok(Math.abs(before - after) < 0.01, `bank continuity at ${z}, side ${side}`);
      if (side < 0) assert.ok(before > roadHeight(z) + 10);
      else assert.ok(before < roadHeight(z) - 2);
    }
  }
  for (const chunk of scene.children.filter((child) => child.name === 'road-chunk')) {
    const bank = chunk.getObjectByName('terrain-right').geometry.getAttribute('position');
    const sea = chunk.getObjectByName('coastal-water').geometry.getAttribute('position');
    for (let row = 0; row <= CHUNK_LENGTH / 2; row++) {
      const edge = row * 11 + 10, water = row * 2;
      assert.ok(Math.abs(bank.getX(edge) - sea.getX(water)) < 0.001);
      assert.ok(Math.abs(bank.getY(edge) - sea.getY(water)) < 0.001);
      assert.ok(Math.abs(bank.getZ(edge) - sea.getZ(water)) < 0.001);
    }
  }
});

test('chunks reuse terrain, grass and road buffers over long journeys', () => {
  const scene = new THREE.Scene();
  const world = createWorld(scene, {
    sky: new THREE.Texture(), asphalt: new THREE.Texture(), ground: new THREE.Texture(), wind: createWind(),
  });
  const chunks = scene.children.filter((child) => child.name === 'road-chunk');
  const terrain = chunks.map((chunk) => chunk.getObjectByName('terrain-left').geometry);
  const grass = chunks.map((chunk) => chunk.children.find((child) => child.isInstancedMesh));
  const matrix = new THREE.Matrix4(), position = new THREE.Vector3();
  for (const z of [-80, -4000, -12000, 4000, 8]) {
    world.update(roadCenter(z), roadHeight(z), z, 0);
    const current = scene.children.filter((child) => child.name === 'road-chunk');
    assert.equal(current.length, chunks.length);
    assert.ok(current.every((chunk) => chunks.includes(chunk)));
    assert.ok(current.every((chunk) => terrain.includes(chunk.getObjectByName('terrain-left').geometry)));
    assert.ok(current.every((chunk) => grass.includes(chunk.children.find((child) => child.isInstancedMesh))));
  }
  const centerChunk = chunks.find((chunk) => chunk.userData.index === 0);
  const patch = centerChunk.children.find((child) => child.isInstancedMesh);
  assert.ok(patch.count >= 1500);
  let left = 0;
  for (let i = 0; i < patch.count; i++) {
    patch.getMatrixAt(i, matrix);
    position.setFromMatrixPosition(matrix);
    if (position.x < roadCenter(position.z) - 9) left++;
  }
  assert.ok(left / patch.count > 0.75);
  for (let i = 0; i < patch.count; i += 29) {
    patch.getMatrixAt(i, matrix);
    position.setFromMatrixPosition(matrix);
    if (position.z >= CHUNK_LENGTH) continue;
    const ground = world.sampleGround(position.x, position.z);
    assert.ok(Math.abs(ground.height - position.y) < 0.06, `grass at ${position.z}`);
  }
});
