import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createWind, addGrassWind, addCharacterWind, updateShirtWind } from '../src/wind.js';
import { config } from '../src/config.js';

test('grass, hair and clothing share the wind clock without losing the clothing shader', () => {
  const wind = createWind();
  const grass = new THREE.MeshStandardMaterial();
  const clothing = new THREE.MeshStandardMaterial();
  const shirt = new THREE.MeshStandardMaterial();
  const hair = new THREE.MeshStandardMaterial();
  clothing.onBeforeCompile = (shader) => { shader.fragmentShader += '\nexistingPattern'; };
  addGrassWind(grass, wind);
  addCharacterWind(clothing, wind, 'bottom');
  addCharacterWind(shirt, wind, 'top');
  addCharacterWind(hair, wind, 'hair');
  const makeShader = () => ({
    uniforms: {},
    vertexShader: '#include <common>\n#include <begin_vertex>\n#include <skinning_vertex>',
    fragmentShader: '',
  });

  const shaders = [grass, clothing, hair, shirt].map((material) => {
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
  assert.deepEqual(wind.shirtDirection.value, direction);
});
