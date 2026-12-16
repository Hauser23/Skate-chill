import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createSkater } from '../src/skater.js';
import { createWind } from '../src/wind.js';
import { SkatePhysics } from '../src/physics.js';
import { config } from '../src/config.js';

function makeRig() {
  const scene = new THREE.Group();
  const bones = {};
  for (const name of ['spine_01', 'spine_02', 'head', 'upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r',
    'thigh_l', 'thigh_r', 'calf_l', 'calf_r', 'foot_l', 'foot_r']) {
    bones[name] = new THREE.Bone();
    bones[name].name = name;
    scene.add(bones[name]);
  }
  bones.thigh_l.add(bones.calf_l);
  bones.thigh_r.add(bones.calf_r);
  bones.calf_l.position.y = bones.calf_r.position.y = 0.4;
  bones.thigh_l.position.set(0.1, 0.94, 0);
  bones.thigh_r.position.set(-0.1, 0.94, 0);
  bones.thigh_l.rotation.z = bones.thigh_r.rotation.z = Math.PI;
  bones.foot_l.position.set(0.19, 0.07, 0);
  bones.foot_r.position.set(-0.19, 0.07, 0);
  bones.upperarm_l.add(bones.lowerarm_l);
  bones.upperarm_r.add(bones.lowerarm_r);
  bones.lowerarm_l.position.set(0.2, -0.2, 0);
  bones.lowerarm_r.position.set(-0.2, -0.2, 0);
  const board = { scene: new THREE.Group() };
  const skater = createSkater({ scene, bones, animations: [] }, board, createWind());
  const player = new SkatePhysics(() => ({ height: 0, normal: { x: 0, y: 1, z: 0 } }), () => 0);
  player.speed = 8;
  const dt = config.physics.maxStep;
  let time = 0;
  const advance = (frames) => {
    for (let i = 0; i < frames; i++) {
      player.step(dt, {});
      skater.update(dt, time, player, {});
      time += dt;
    }
  };
  return {
    player, advance, skater, bones,
    body: scene.parent,
    boardPivot: board.scene.parent,
    crouch: () => config.physics.boardHeight - scene.parent.position.y,
  };
}

test('ollie extends on the pop, snaps the tail, tucks before landing and rebounds', () => {
  const rig = makeRig();
  rig.advance(30);
  const restingArms = {
    left: rig.bones.upperarm_l.quaternion.clone(),
    right: rig.bones.upperarm_r.quaternion.clone(),
  };
  rig.player.startCharge();
  rig.advance(66);
  const chargeCrouch = rig.crouch();
  const chargePitch = rig.boardPivot.rotation.x;
  assert.ok(chargeCrouch > 0.07, `rider should squat while charging: ${chargeCrouch}`);
  assert.ok(chargePitch > 0.02, `tail should dig in while charging: ${chargePitch}`);

  rig.player.releaseCharge();
  let popCrouch = Infinity, maxPitch = -Infinity, minPitch = Infinity;
  let apexCrouch = 0, apexPitch = 0, armDifference = 0, elbowDifference = 0, kneeDifference = 0;
  let descentCrouch = 0, preLandCrouch = 0, frames = 0;
  while (!rig.player.grounded && frames < 200) {
    rig.advance(1);
    frames++;
    const crouch = rig.crouch();
    const pitch = rig.boardPivot.rotation.x;
    const speed = rig.player.verticalSpeed;
    const timeToLand = rig.player.timeToLand;
    maxPitch = Math.max(maxPitch, pitch);
    minPitch = Math.min(minPitch, pitch);
    if (frames < 15) popCrouch = Math.min(popCrouch, crouch);
    if (Math.abs(speed) < 0.4 && timeToLand > 0.2) {
      apexCrouch = Math.max(apexCrouch, crouch);
      apexPitch = Math.max(apexPitch, pitch);
      const leftDelta = restingArms.left.angleTo(rig.bones.upperarm_l.quaternion);
      const rightDelta = restingArms.right.angleTo(rig.bones.upperarm_r.quaternion);
      armDifference = Math.max(armDifference, Math.abs(leftDelta - rightDelta));
      rig.skater.root.updateMatrixWorld(true);
      elbowDifference = Math.max(elbowDifference,
        Math.abs(rig.bones.lowerarm_l.rotation.z - rig.bones.lowerarm_r.rotation.z));
      const kneeAngle = (side) => {
        const hip = rig.bones[`thigh_${side}`].getWorldPosition(new THREE.Vector3());
        const knee = rig.bones[`calf_${side}`].getWorldPosition(new THREE.Vector3());
        const ankle = rig.bones[`calf_${side}`].localToWorld(new THREE.Vector3(0, 0.4, 0));
        return Math.PI - hip.clone().sub(knee).angleTo(ankle.clone().sub(knee));
      };
      kneeDifference = Math.max(kneeDifference, Math.abs(kneeAngle('l') - kneeAngle('r')));
    }
    if (speed < -1 && timeToLand > 0.25) descentCrouch = Math.max(descentCrouch, crouch);
    if (timeToLand < 0.1) preLandCrouch = Math.max(preLandCrouch, crouch);
  }
  assert.ok(popCrouch < chargeCrouch - 0.03, `pop should extend the legs: ${popCrouch} vs ${chargeCrouch}`);
  assert.ok(maxPitch > chargePitch + 0.04, `pop should snap the tail down: ${maxPitch} vs ${chargePitch}`);
  assert.ok(apexCrouch > chargeCrouch + 0.1, `apex should tuck the knees up: ${apexCrouch} vs ${chargeCrouch}`);
  assert.ok(apexPitch > 0.04 && apexPitch < 0.13, `board should stay slightly tilted at the apex: ${apexPitch}`);
  assert.ok(armDifference > 0.02 && armDifference < 0.15,
    `arm pose should be subtly asymmetric: ${armDifference}`);
  assert.ok(elbowDifference > 0.02, `elbows should not be perfectly mirrored: ${elbowDifference}`);
  assert.ok(kneeDifference > 0.005, `knees should not be perfectly mirrored: ${kneeDifference}`);
  assert.ok(minPitch < 0, `board should drop its nose before contact: ${minPitch}`);
  assert.ok(preLandCrouch > descentCrouch + 0.01, `knees should brace before landing: ${preLandCrouch} vs ${descentCrouch}`);

  const landingCrouch = rig.crouch();
  rig.advance(60);
  assert.ok(rig.crouch() < landingCrouch - 0.1, `rider should rebound after landing: ${rig.crouch()} vs ${landingCrouch}`);
});

test('a tap ollie pops as strongly as a charged one', () => {
  const peakPitch = (chargeFrames) => {
    const rig = makeRig();
    rig.advance(30);
    rig.player.startCharge();
    if (chargeFrames) rig.advance(chargeFrames);
    rig.player.releaseCharge();
    let peak = -Infinity, frames = 0;
    while (!rig.player.grounded && frames < 200) {
      rig.advance(1);
      peak = Math.max(peak, rig.boardPivot.rotation.x);
      frames++;
    }
    return peak;
  };
  const tap = peakPitch(0);
  const charged = peakPitch(Math.round(config.physics.maxChargeTime / config.physics.maxStep));
  assert.ok(tap > 0.12, `tap should have a strong pop: ${tap}`);
  assert.ok(Math.abs(charged - tap) < 0.01, `charge should not change the pop: ${charged} vs ${tap}`);
});
