import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createBoostEffects } from '../src/boost-effects.js';

test('lights follow forward movement on the ground and in the air, then fade when stopped', () => {
  const scene = new THREE.Scene();
  const effects = createBoostEffects(scene);
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(4, 6, 8);
  camera.rotation.y = 0.4;
  const player = { speed: 20, grounded: true, charging: false };
  const input = { boost: false, brake: false };
  const particles = scene.getObjectByName('boost-light-particles');

  effects.update(0.2, 1, player, input, camera, 1);
  assert.ok(particles.visible && particles.material.uniforms.intensity.value > 0);
  assert.deepEqual(particles.position.toArray(), camera.position.toArray());
  assert.ok(particles.quaternion.angleTo(camera.quaternion) < 1e-6);
  player.grounded = false;
  effects.update(0.2, 2, player, input, camera, 1);
  assert.ok(particles.visible);

  player.charging = true;
  input.brake = true;
  player.speed = 0.1;
  effects.update(2, 3, player, input, camera, 1);
  assert.ok(particles.visible);
  player.speed = 0;
  effects.update(2, 5, player, input, camera, 1);
  assert.equal(particles.visible, false);
  player.speed = 20;
  effects.update(0.2, 6, player, input, camera, 1);
  effects.reset();
  assert.equal(particles.visible, false);
  assert.equal(particles.material.uniforms.travel.value, 0);
});
