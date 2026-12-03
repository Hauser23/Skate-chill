import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createSkater, pushFootOffset } from '../src/skater.js';
import { createWind } from '../src/wind.js';
import { config } from '../src/config.js';

function makePerson() {
  const scene = new THREE.Group();
  const bones = {};
  for (const name of ['spine_02', 'head', 'upperarm_l', 'upperarm_r', 'thigh_l', 'thigh_r', 'calf_l', 'calf_r', 'foot_l', 'foot_r']) {
    bones[name] = new THREE.Bone();
    bones[name].name = name;
    scene.add(bones[name]);
  }
  bones.thigh_l.add(bones.calf_l);
  bones.thigh_r.add(bones.calf_r);
  bones.calf_l.position.y = bones.calf_r.position.y = 0.4;
  return { scene, bones, animations: [] };
}

test('skater stands sideways and crouches without changing the board orientation', () => {
  const person = makePerson();
  const board = { scene: new THREE.Group() };
  const skater = createSkater(person, board, createWind());
  const player = { charge: config.physics.maxChargeTime, charging: true, speed: 0, turn: 0, landing: 0, grounded: true, pushTimer: 0 };
  skater.update(1 / 60, 0, player, { push: false });
  assert.ok(Math.abs(person.scene.rotation.y - Math.PI / 2) < 0.2);
  assert.equal(board.scene.rotation.y, Math.PI / 2);
  assert.ok(person.scene.parent.scale.y < 0.9);
});

test('push pose does not accumulate or stretch feet over repeated frames', () => {
  const person = makePerson();
  const skater = createSkater(person, { scene: new THREE.Group() }, createWind());
  const player = { charge: 0, charging: false, speed: 6, turn: 0, landing: 0, grounded: true, pushTimer: config.physics.pushInterval / 2 };
  skater.update(1 / 60, 0, player, { push: true });
  const firstPosition = person.bones.foot_r.position.clone();
  const firstThigh = person.bones.thigh_r.quaternion.clone();
  for (let i = 0; i < 500; i++) skater.update(1 / 60, 0, player, { push: true });
  assert.ok(person.bones.foot_r.position.distanceTo(firstPosition) < 1e-6);
  assert.ok(person.bones.foot_r.position.length() <= 0.7);
  assert.ok(person.bones.thigh_r.quaternion.angleTo(firstThigh) < 1e-6);
});

test('push foot reaches the ground, sweeps backwards, then returns to the board', () => {
  const start = pushFootOffset(0), contact = pushFootOffset(0.4);
  const sweep = pushFootOffset(0.72), end = pushFootOffset(1);
  assert.equal(start.length(), 0);
  assert.ok(contact.y < 0 && sweep.y < 0 && sweep.z > contact.z);
  assert.ok(pushFootOffset(config.physics.pushContactPhase).y < 0);
  assert.equal(end.length(), 0);
});
