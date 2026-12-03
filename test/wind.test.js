import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createWind, addGrassWind, addCharacterWind, addHairWind, updateShirtWind } from '../src/wind.js';
import { config } from '../src/config.js';

test('grass, hair and clothing share the wind clock without losing the clothing shader', () => {
  const wind = createWind();
  const grass = new THREE.MeshStandardMaterial();
  const clothing = new THREE.MeshStandardMaterial();
  const shirt = new THREE.MeshStandardMaterial();
  const hair = new THREE.MeshStandardMaterial();
  const longHair = new THREE.MeshStandardMaterial();
  clothing.onBeforeCompile = (shader) => { shader.fragmentShader += '\nexistingPattern'; };
  addGrassWind(grass, wind);
  addCharacterWind(clothing, wind, 'bottom');
  addCharacterWind(shirt, wind, 'top');
  addCharacterWind(hair, wind, 'hair');
  addHairWind(longHair, wind);
  const makeShader = () => ({
    uniforms: {},
    vertexShader: '#include <common>\n#include <begin_vertex>\n#include <skinning_vertex>',
    fragmentShader: '',
  });

  const shaders = [grass, clothing, hair, shirt, longHair].map((material) => {
    const shader = makeShader();
    material.onBeforeCompile(shader);
    return shader;
  });

  wind.time.value = 12;
  assert.ok(shaders.every((shader) => shader.uniforms.windTime.value === 12));
  assert.match(shaders[0].vertexShader, /instanceMatrix/);
  assert.match(shaders[1].fragmentShader, /existingPattern/);
  assert.match(shaders[2].vertexShader, /windWeight/);
  assert.equal(shaders[3].uniforms.shirtBend, wind.shirtBend);
  assert.match(shaders[3].vertexShader, /shirtDirection/);
  assert.equal(shaders[0].uniforms.seaDirection, wind.seaDirection);
  assert.equal(shaders[4].uniforms.hairBend, wind.hairBend);
  assert.equal(shaders[4].uniforms.hairDirection, wind.hairDirection);
  assert.match(shaders[4].vertexShader, /hairFlex/);
});

test('shirt bends with speed and follows changes with spring inertia', () => {
  const wind = createWind();
  const direction = { x: 1, y: 0, z: 0 };
  for (let i = 0; i < 120; i++) updateShirtWind(wind, 1 / 120, 0, config.physics.maxSpeed, direction);
  const moving = wind.shirtBend.value;
  assert.ok(moving > config.character.shirtWindBase + 0.025);
  updateShirtWind(wind, 1 / 120, 0, 0, direction);
  assert.ok(wind.shirtBend.value > config.character.shirtWindBase + 0.025);
  for (let i = 0; i < 240; i++) updateShirtWind(wind, 1 / 120, 0, 0, direction);
  assert.ok(Math.abs(wind.shirtBend.value - config.character.shirtWindBase) < 0.001);
  assert.ok(Math.abs(wind.hairBend.value - config.wind.hairBase) < 0.001);
  assert.ok(Math.abs(wind.shirtDirection.value.x - wind.seaDirection.value.x) < 0.001);
  assert.ok(Math.abs(wind.shirtDirection.value.z - wind.seaDirection.value.z) < 0.001);
});

test('marine breeze blows inland at rest and combines with the moving skater airflow', () => {
  const wind = createWind();
  const slipstream = { x: 0, y: 0, z: 1 };
  for (let i = 0; i < 120; i++) updateShirtWind(wind, 1 / 120, 0, 0, slipstream);
  const restingHair = wind.hairBend.value;
  assert.ok(wind.shirtDirection.value.x < 0);
  assert.ok(restingHair > 0.05);
  updateShirtWind(wind, 1 / 120, 0, config.physics.maxSpeed, slipstream);
  assert.ok(wind.hairDirection.value.z < wind.shirtDirection.value.z);
  for (let i = 0; i < 120; i++) updateShirtWind(wind, 1 / 120, 0, config.physics.maxSpeed, slipstream);
  assert.ok(wind.hairBend.value > restingHair + 0.03);
  assert.ok(wind.shirtDirection.value.x < 0 && wind.shirtDirection.value.z > wind.seaDirection.value.z);
  assert.ok(Math.abs(Math.hypot(...Object.values(wind.shirtDirection.value)) - 1) < 1e-6);
});
