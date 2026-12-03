import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createWind, addGrassWind, addCharacterWind } from '../src/wind.js';

test('grass, hair and clothing share the wind clock without losing the clothing shader', () => {
  const wind = createWind();
  const grass = new THREE.MeshStandardMaterial();
  const clothing = new THREE.MeshStandardMaterial();
  const hair = new THREE.MeshStandardMaterial();
  clothing.onBeforeCompile = (shader) => { shader.fragmentShader += '\nexistingPattern'; };
  addGrassWind(grass, wind);
  addCharacterWind(clothing, wind, 'bottom');
  addCharacterWind(hair, wind, 'hair');
  const makeShader = () => ({
    uniforms: {},
    vertexShader: '#include <common>\n#include <begin_vertex>\n#include <skinning_vertex>',
    fragmentShader: '',
  });
  const shaders = [grass, clothing, hair].map((material) => {
    const shader = makeShader();
    material.onBeforeCompile(shader);
    return shader;
  });
  wind.time.value = 12;
  assert.ok(shaders.every((shader) => shader.uniforms.windTime.value === 12));
  assert.match(shaders[0].vertexShader, /instanceMatrix/);
  assert.match(shaders[1].fragmentShader, /existingPattern/);
  assert.match(shaders[2].vertexShader, /windWeight/);
});
