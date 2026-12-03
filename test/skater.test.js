import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createSkater, pushFootOffset } from '../src/skater.js';
import { createWind } from '../src/wind.js';
import { config } from '../src/config.js';
import { SkatePhysics } from '../src/physics.js';

function makePerson() {
  const scene = new THREE.Group();
  const bones = {};
  for (const name of ['spine_01', 'spine_02', 'head', 'upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r', 'thigh_l', 'thigh_r', 'calf_l', 'calf_r', 'foot_l', 'foot_r']) {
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
  return { scene, bones, animations: [] };
}

test('backlighting preserves the animated shirt shader even when its material is shared', () => {
  const person = makePerson();
  const material = new THREE.MeshStandardMaterial();
  material.name = 'Sam | original top';
  person.scene.add(new THREE.Mesh(new THREE.BufferGeometry(), material));
  person.scene.add(new THREE.Mesh(new THREE.BufferGeometry(), material));
  createSkater(person, { scene: new THREE.Group() }, createWind());
  const shader = {
    uniforms: {},
    vertexShader: 'void main() {\n#include <common>\n#include <begin_vertex>\n#include <beginnormal_vertex>\n#include <skinning_vertex>\n}',
    fragmentShader: 'void main() {\n#include <color_fragment>\n#include <opaque_fragment>\n}',
  };
  material.onBeforeCompile(shader, {});
  assert.ok(shader.uniforms.shirtBend);
  assert.match(shader.vertexShader, /float looseFit/);
  assert.equal(shader.fragmentShader.match(/float rim/g)?.length, 1);
  assert.match(material.customProgramCacheKey(), /character-wind-top-v1.*sun-silhouette/);
});

test('skater stands sideways and crouches without changing the board orientation', () => {
  const person = makePerson();
  const board = { scene: new THREE.Group() };
  const skater = createSkater(person, board, createWind());
  const player = { charge: config.physics.maxChargeTime, charging: true, speed: 0, turn: 0, landing: 0, grounded: true, pushTimer: 0, manual: 0 };
  for (let i = 0; i < 120; i++) skater.update(1 / 60, 0, player, { push: false });
  assert.ok(person.scene.rotation.y > 0 && person.scene.rotation.y < Math.PI);
  assert.equal(board.scene.rotation.y, Math.PI / 2);
  assert.ok(person.scene.parent.position.y < config.physics.boardHeight - config.character.baseCrouch);
  assert.equal(person.scene.parent.scale.y, 1);
});

test('push pose does not accumulate or stretch feet over repeated frames', () => {
  const person = makePerson();
  const skater = createSkater(person, { scene: new THREE.Group() }, createWind());
  const player = { charge: 0, charging: false, speed: 6, turn: 0, landing: 0, grounded: true, pushTimer: config.physics.pushInterval / 2, manual: 0 };
  for (let i = 0; i < 120; i++) skater.update(1 / 60, 0, player, { push: true });
  const firstPosition = person.bones.foot_r.position.clone();
  const firstThigh = person.bones.thigh_r.quaternion.clone();
  for (let i = 0; i < 500; i++) skater.update(1 / 60, 0, player, { push: true });
  assert.ok(person.bones.foot_r.position.distanceTo(firstPosition) < 1e-6);
  assert.ok(person.bones.foot_r.position.length() <= 0.7);
  assert.ok(person.bones.thigh_r.quaternion.angleTo(firstThigh) < 1e-6);
});

test('feet stay at the trucks during turns, braking, ollies and landings', () => {
  const person = makePerson();
  const board = { scene: new THREE.Group() };
  const skater = createSkater(person, board, createWind());
  const player = { charge: 0, charging: false, speed: 10, turn: 0, landing: 0, grounded: true, verticalSpeed: 0, pushTimer: 0, manual: 0 };
  skater.update(1 / 60, 0, player);
  skater.root.updateMatrixWorld(true);
  const relativeRotation = (foot) => board.scene.getWorldQuaternion(new THREE.Quaternion()).invert()
    .multiply(foot.getWorldQuaternion(new THREE.Quaternion()));
  const rotations = [relativeRotation(person.bones.foot_l), relativeRotation(person.bones.foot_r)];
  for (const change of [
    { turn: 1 }, { charging: true, charge: 0.8 }, { charging: false, grounded: false, verticalSpeed: 4 },
    { grounded: true, verticalSpeed: 0, landing: 1 }, { landing: 0, manual: 1 },
  ]) {
    Object.assign(player, change);
    for (let i = 0; i < 20; i++) skater.update(1 / 60, i / 60, player, { brake: true });
    skater.root.updateMatrixWorld(true);
    for (const [index, [bone, truck]] of [[person.bones.foot_l, config.character.frontTruck], [person.bones.foot_r, config.character.rearTruck]].entries()) {
      const expected = board.scene.localToWorld(new THREE.Vector3(truck, config.character.footHeight, 0));
      assert.ok(bone.getWorldPosition(new THREE.Vector3()).distanceTo(expected) < 1e-6);
      assert.ok(relativeRotation(bone).angleTo(rotations[index]) < 1e-6);
    }
  }
});

test('only the pushing foot leaves its truck during a push', () => {
  const person = makePerson();
  const board = { scene: new THREE.Group() };
  const skater = createSkater(person, board, createWind());
  const phase = config.physics.pushContactPhase;
  const player = { charge: 0, charging: false, speed: 5, turn: 0, landing: 0, grounded: true, verticalSpeed: 0,
    pushTimer: config.physics.pushInterval * (1 - phase), manual: 0 };
  for (let i = 0; i < 60; i++) skater.update(1 / 60, 0, player);
  skater.root.updateMatrixWorld(true);
  const front = board.scene.localToWorld(new THREE.Vector3(config.character.frontTruck, config.character.footHeight, 0));
  const rear = board.scene.localToWorld(new THREE.Vector3(config.character.rearTruck, config.character.footHeight, 0));
  assert.ok(person.bones.foot_l.getWorldPosition(new THREE.Vector3()).distanceTo(front) < 1e-6);
  assert.ok(person.bones.foot_r.getWorldPosition(new THREE.Vector3()).distanceTo(rear) > 0.1);
});

test('body leans into turns and absorbs braking, takeoff and landing smoothly', () => {
  const person = makePerson();
  const skater = createSkater(person, { scene: new THREE.Group() }, createWind());
  const body = person.scene.parent;
  const player = { charge: 0, charging: false, speed: 10, turn: 0, landing: 0, grounded: true, verticalSpeed: 0, pushTimer: 0, manual: 0 };
  const advance = (input = {}) => { for (let i = 0; i < 60; i++) skater.update(1 / 60, 0, player, input); };
  player.speed = 0;
  advance();
  const stopped = body.position.y;
  player.speed = 10;
  advance();
  const riding = body.position.y;
  assert.ok(riding < stopped);
  advance({ brake: true });
  assert.ok(body.position.y < riding);
  player.turn = 1;
  advance();
  assert.ok(body.rotation.z > 0);
  player.turn = -1;
  advance();
  assert.ok(body.rotation.z < 0);
  player.charging = true;
  player.charge = config.physics.maxChargeTime;
  advance();
  const charged = body.position.y;
  player.charging = false;
  player.grounded = false;
  player.verticalSpeed = 5;
  skater.update(1 / 60, 0, player);
  assert.ok(body.position.y > charged);
  player.grounded = true;
  player.verticalSpeed = 0;
  player.landing = 1;
  advance();
  const landed = body.position.y;
  player.landing = 0;
  advance();
  assert.ok(body.position.y > landed);
});

test('boost smoothly lowers and leans the rider while keeping both feet on the board', () => {
  const person = makePerson();
  const board = { scene: new THREE.Group() };
  const skater = createSkater(person, board, createWind());
  const body = person.scene.parent;
  const player = { charge: 0, charging: false, speed: 10, turn: 0, landing: 0, grounded: true, verticalSpeed: 0, pushTimer: 0, manual: 0 };
  const advance = (input = {}) => { for (let i = 0; i < 120; i++) skater.update(1 / 60, 0, player, input); };
  advance();
  const ridingHeight = body.position.y, ridingPitch = body.rotation.x;
  skater.update(1 / 60, 0, player, { boost: true });
  assert.ok(body.position.y < ridingHeight && body.position.y > ridingHeight - 0.05);
  advance({ boost: true });
  assert.ok(body.position.y < ridingHeight - 0.1);
  assert.ok(body.rotation.x < ridingPitch - 0.2);
  skater.root.updateMatrixWorld(true);
  for (const [foot, truck] of [[person.bones.foot_l, config.character.frontTruck], [person.bones.foot_r, config.character.rearTruck]]) {
    const target = board.scene.localToWorld(new THREE.Vector3(truck, config.character.footHeight, 0));
    assert.ok(foot.getWorldPosition(new THREE.Vector3()).distanceTo(target) < 1e-6);
  }
  advance({ boost: true, brake: true });
  assert.ok(body.rotation.x > ridingPitch - 0.01);
  advance({ boost: true });
  player.charging = true;
  advance({ boost: true });
  assert.ok(body.rotation.x > ridingPitch - 0.01);
  player.charging = false;
  player.grounded = false;
  advance({ boost: true });
  assert.ok(body.rotation.x > ridingPitch - 0.01);
  player.grounded = true;
  advance();
  assert.ok(Math.abs(body.position.y - ridingHeight) < 0.001);
});

test('head tilts forward during ollie charge, in the air and while boosting, then recovers', () => {
  const person = makePerson();
  const skater = createSkater(person, { scene: new THREE.Group() }, createWind());
  const player = { charge: 0, charging: false, speed: 10, turn: 0, landing: 0, grounded: true, verticalSpeed: 0, pushTimer: 0, manual: 0 };
  const head = person.bones.head;
  const forward = new THREE.Vector3(0, 0, 1)
    .applyQuaternion(person.scene.getWorldQuaternion(new THREE.Quaternion()))
    .applyQuaternion(head.getWorldQuaternion(new THREE.Quaternion()).invert());
  const advance = (input = {}) => {
    for (let i = 0; i < 60; i++) skater.update(1 / 60, i / 60, player, input);
    skater.root.updateMatrixWorld(true);
    return forward.clone().applyQuaternion(head.getWorldQuaternion(new THREE.Quaternion())).y;
  };
  const riding = advance();
  const boosting = advance({ boost: true });
  assert.ok(boosting < riding - 0.08, `head should look down while boosting: ${boosting} vs ${riding}`);
  player.charging = true;
  player.charge = config.physics.maxChargeTime;
  const charging = advance();
  assert.ok(charging < riding - 0.25, `head should tilt forward while charging: ${charging} vs ${riding}`);
  player.charging = false;
  player.charge = 0;
  player.grounded = false;
  player.verticalSpeed = 4;
  const airborne = advance();
  assert.ok(airborne < riding - 0.25, `head should tilt forward in the air: ${airborne} vs ${riding}`);
  player.grounded = true;
  player.verticalSpeed = 0;
  assert.ok(Math.abs(advance() - riding) < 0.01);
});

test('manual lifts the front of the board around the rear wheels', () => {
  const person = makePerson();
  const board = { scene: new THREE.Group() };
  const skater = createSkater(person, board, createWind());
  const player = { charge: 0, charging: false, speed: 6, turn: 0, landing: 0, grounded: true, pushTimer: 0, manual: 0 };
  skater.update(1 / 60, 0, player);
  skater.root.updateMatrixWorld(true);
  const pivot = board.scene.parent;
  const rear = pivot.localToWorld(new THREE.Vector3(0, 0, 0));
  const frontBefore = pivot.localToWorld(new THREE.Vector3(0, 0, -0.6));
  const armBefore = person.bones.upperarm_l.quaternion.clone();
  const elbowBefore = person.bones.lowerarm_l.getWorldPosition(new THREE.Vector3());
  player.manual = 1;
  skater.update(1 / 60, 0, player);
  skater.root.updateMatrixWorld(true);
  const frontAfter = pivot.localToWorld(new THREE.Vector3(0, 0, -0.6));
  assert.ok(frontAfter.y > frontBefore.y + 0.1);
  assert.ok(pivot.localToWorld(new THREE.Vector3(0, 0, 0)).distanceTo(rear) < 1e-6);
  assert.ok(person.bones.upperarm_l.quaternion.angleTo(armBefore) > 0.5);
  assert.ok(person.bones.lowerarm_l.getWorldPosition(new THREE.Vector3()).y > elbowBefore.y);
});

test('push foot reaches the ground, sweeps backwards, then returns to the board', () => {
  const start = pushFootOffset(0), contact = pushFootOffset(0.4);
  const sweep = pushFootOffset(0.72), end = pushFootOffset(1);
  assert.equal(start.length(), 0);
  assert.ok(contact.y < 0 && sweep.y > contact.y && sweep.z > contact.z);
  assert.ok(pushFootOffset(config.physics.pushContactPhase).y < 0);
  assert.equal(end.length(), 0);
});

test('real skinned model keeps knees forward and avoids extreme clothing stretch', async () => {
  const loader = new GLTFLoader();
  loader.register(() => ({ name: 'test-textures', loadTexture: () => Promise.resolve(new THREE.Texture()) }));
  const data = await readFile(new URL('../public/assets/person.glb', import.meta.url));
  const person = await loader.parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), '');
  const board = { scene: new THREE.Group() };
  const skater = createSkater(person, board, createWind());
  const hair = person.scene.getObjectByName('shoulder-length-hair');
  assert.equal(hair.parent, person.scene.getObjectByName('head'));
  const positions = hair.geometry.getAttribute('position');
  const flex = hair.geometry.getAttribute('hairFlex');
  const hairPoint = new THREE.Vector3();
  const heights = [];
  for (let i = 0; i < positions.count; i++) {
    hairPoint.fromBufferAttribute(positions, i);
    hair.localToWorld(hairPoint);
    person.scene.worldToLocal(hairPoint);
    heights.push(hairPoint.y);
    assert.ok(flex.getX(i) >= 0 && flex.getX(i) <= 1);
  }
  assert.ok(Math.min(...heights) < 1.45 && Math.min(...heights) > 1.35);
  assert.ok(Math.max(...heights) > 1.7);
  const pants = person.scene.getObjectByName('male_casualsuit02_2');
  const count = pants.geometry.attributes.position.count;
  const indices = pants.geometry.index;
  skater.root.updateMatrixWorld(true);
  pants.skeleton.update();
  const rest = Array.from({ length: count }, (_, i) => pants.getVertexPosition(i, new THREE.Vector3()));
  const player = { charge: 0, charging: false, speed: 5, turn: 0, landing: 0, grounded: true, verticalSpeed: 0, pushTimer: 0, manual: 0 };
  assert.equal(person.scene.getObjectByName('skater-cap'), undefined);
  const feet = ['foot_l', 'foot_r'].map((name) => {
    const foot = person.scene.getObjectByName(name);
    const forward = new THREE.Vector3(0, 0, 1)
      .applyQuaternion(person.scene.getWorldQuaternion(new THREE.Quaternion()))
      .applyQuaternion(foot.getWorldQuaternion(new THREE.Quaternion()).invert());
    return { foot, forward };
  });
  for (const speed of [0, 5, config.physics.maxSpeed]) {
    player.speed = speed;
    for (let i = 0; i < 60; i++) skater.update(1 / 60, i / 60, player);
    skater.root.updateMatrixWorld(true);
    for (const [index, side] of ['l', 'r'].entries()) {
      const hip = person.scene.getObjectByName(`thigh_${side}`).getWorldPosition(new THREE.Vector3());
      const knee = person.scene.getObjectByName(`calf_${side}`).getWorldPosition(new THREE.Vector3());
      const ankle = person.scene.getObjectByName(`calf_${side}`).localToWorld(new THREE.Vector3(0, config.character.calfLength, 0));
      const bend = Math.PI - hip.clone().sub(knee).angleTo(ankle.clone().sub(knee));
      assert.ok(bend < 0.4, `${side} leg should be nearly straight while cruising at ${speed}`);
      const truck = index === 0 ? config.character.frontTruck : config.character.rearTruck;
      const target = board.scene.localToWorld(new THREE.Vector3(truck, config.character.footHeight, 0));
      assert.ok(feet[index].foot.getWorldPosition(new THREE.Vector3()).distanceTo(target) < 1e-6);
      assert.ok(ankle.distanceTo(feet[index].foot.getWorldPosition(new THREE.Vector3())) < 0.055);
    }
  }
  player.speed = 5;
  let ridingRearKnee;
  for (const pose of [
    { charging: false, charge: 0, pushTimer: 0, manual: 0, turn: 0, landing: 0, grounded: true, maxStretch: 3.2 },
    { boost: true, maxStretch: 4 },
    { boost: false, maxStretch: 3.2 },
    { charging: true, charge: config.physics.maxChargeTime, maxStretch: 4 },
    { charging: false, charge: 0, pushTimer: config.physics.pushInterval * 0.3, maxStretch: 4 },
    { pushTimer: 0, manual: 1, maxStretch: 4 },
    { manual: 0, turn: 1, landing: 1, maxStretch: 4 },
    { turn: 0, landing: 0, grounded: false, verticalSpeed: 3, maxStretch: 4 },
  ]) {
    Object.assign(player, pose);
    for (let i = 0; i < 60; i++) skater.update(1 / 60, 0, player, { boost: pose.boost });
    skater.root.updateMatrixWorld(true);
    pants.skeleton.update();
    const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(person.scene.getWorldQuaternion(new THREE.Quaternion()));
    for (const side of ['l', 'r']) {
      const hip = person.scene.getObjectByName(`thigh_${side}`).getWorldPosition(new THREE.Vector3());
      const knee = person.scene.getObjectByName(`calf_${side}`).getWorldPosition(new THREE.Vector3());
      const ankle = person.scene.getObjectByName(`calf_${side}`).localToWorld(new THREE.Vector3(0, config.character.calfLength, 0));
      const foot = person.scene.getObjectByName(`foot_${side}`).getWorldPosition(new THREE.Vector3());
      const axis = ankle.clone().sub(hip).normalize();
      const bend = knee.clone().sub(hip).projectOnPlane(axis);
      assert.ok(bend.dot(forward) >= -1e-5, `${side} knee bends backwards`);
      const kneeAngle = Math.PI - hip.clone().sub(knee).angleTo(ankle.clone().sub(knee));
      if (side === 'r' && ridingRearKnee === undefined) ridingRearKnee = kneeAngle;
      if (side === 'r' && pose.boost) {
        assert.ok(kneeAngle > ridingRearKnee + 0.5, `rear knee should bend more during boost: ${kneeAngle.toFixed(2)} vs ${ridingRearKnee.toFixed(2)}`);
      }
      if (!player.grounded) {
        assert.ok(kneeAngle > 0.7, `${side} knee should bend in the air; got ${kneeAngle.toFixed(2)} radians`);
      }
      assert.ok(ankle.distanceTo(foot) < 0.055, `${side} ankle separates ${ankle.distanceTo(foot).toFixed(3)}m in ${JSON.stringify(pose)}`);
    }
    const current = Array.from({ length: count }, (_, i) => pants.getVertexPosition(i, new THREE.Vector3()));
    let maxStretch = 0;
    for (let i = 0; i < indices.count; i += 3) {
      for (let j = 0; j < 3; j++) {
        const a = indices.getX(i + j), b = indices.getX(i + (j + 1) % 3);
        const length = rest[a].distanceTo(rest[b]);
        if (length > 0.008) maxStretch = Math.max(maxStretch, current[a].distanceTo(current[b]) / length);
      }
    }
    assert.ok(maxStretch < pose.maxStretch, `clothing stretched ${maxStretch.toFixed(2)}x in ${JSON.stringify(pose)}`);
  }
  const jumper = new SkatePhysics(() => ({ height: 0, normal: { x: 0, y: 1, z: 0 } }), () => 0);
  jumper.speed = 5;
  for (let i = 0; i < 30; i++) skater.update(1 / 60, i / 60, jumper);
  jumper.startCharge();
  for (let i = 0; i < 12; i++) {
    jumper.step(1 / 60, {});
    skater.update(1 / 60, i / 60, jumper);
  }
  jumper.releaseCharge();
  for (let i = 0; i < 18; i++) {
    jumper.step(1 / 60, {});
    skater.update(1 / 60, i / 60, jumper);
  }
  assert.equal(jumper.grounded, false);
  skater.root.updateMatrixWorld(true);
  for (const [index, side] of ['l', 'r'].entries()) {
    const hip = person.scene.getObjectByName(`thigh_${side}`).getWorldPosition(new THREE.Vector3());
    const knee = person.scene.getObjectByName(`calf_${side}`).getWorldPosition(new THREE.Vector3());
    const ankle = person.scene.getObjectByName(`calf_${side}`).localToWorld(new THREE.Vector3(0, config.character.calfLength, 0));
    const kneeAngle = Math.PI - hip.clone().sub(knee).angleTo(ankle.clone().sub(knee));
    assert.ok(kneeAngle > 0.7, `${side} knee should bend during the actual jump; got ${kneeAngle.toFixed(2)} radians`);
    const truck = index === 0 ? config.character.frontTruck : config.character.rearTruck;
    const target = board.scene.localToWorld(new THREE.Vector3(truck, config.character.footHeight, 0));
    assert.ok(feet[index].foot.getWorldPosition(new THREE.Vector3()).distanceTo(target) < 1e-6);
    assert.ok(ankle.distanceTo(feet[index].foot.getWorldPosition(new THREE.Vector3())) < 0.055);
  }
  player.pushTimer = 0;
  player.grounded = true;
  for (let i = 0; i < 60; i++) skater.update(1 / 60, 0, player);
  player.pushTimer = config.physics.pushInterval * (1 - config.physics.pushContactPhase);
  for (let i = 0; i < 60; i++) skater.update(1 / 60, 0, player);
  skater.root.updateMatrixWorld(true);
  const travelDirection = new THREE.Vector3(0, 0, -1).applyQuaternion(skater.root.getWorldQuaternion(new THREE.Quaternion()));
  assert.ok(new THREE.Vector3(0, 0, 1).applyQuaternion(person.scene.getWorldQuaternion(new THREE.Quaternion()))
    .dot(travelDirection) > 0.98, 'body should face forward while pushing');
  for (const { foot, forward } of feet) {
    const toeDirection = forward.clone().applyQuaternion(foot.getWorldQuaternion(new THREE.Quaternion()));
    assert.ok(toeDirection.dot(travelDirection) > 0.99, `${foot.name} should point forward while pushing`);
  }
  const frontTruck = board.scene.localToWorld(new THREE.Vector3(config.character.frontTruck, config.character.footHeight, 0));
  assert.ok(feet[0].foot.getWorldPosition(new THREE.Vector3()).distanceTo(frontTruck) < 1e-6);
  for (const speed of [5, 50 / 3.6]) {
    player.speed = speed;
    for (let i = 0; i < 44; i++) {
      player.pushTimer = config.physics.pushInterval * (1 - i / 44);
      skater.update(config.physics.pushInterval / 44, i * config.physics.pushInterval / 44, player);
      skater.root.updateMatrixWorld(true);
      for (const side of ['l', 'r']) {
        const ankle = person.scene.getObjectByName(`calf_${side}`).localToWorld(new THREE.Vector3(0, config.character.calfLength, 0));
        const foot = person.scene.getObjectByName(`foot_${side}`).getWorldPosition(new THREE.Vector3());
        assert.ok(ankle.distanceTo(foot) < 0.055, `${side} ankle separates during push at frame ${i}, speed ${speed}`);
      }
      if (i % 5 === 0) {
        pants.skeleton.update();
        const current = Array.from({ length: count }, (_, vertex) => pants.getVertexPosition(vertex, new THREE.Vector3()));
        for (let edge = 0; edge < indices.count; edge += 3) {
          for (let j = 0; j < 3; j++) {
            const a = indices.getX(edge + j), b = indices.getX(edge + (j + 1) % 3);
            const length = rest[a].distanceTo(rest[b]);
            if (length > 0.008) {
              assert.ok(current[a].distanceTo(current[b]) / length < 4, `pants stretch during push at frame ${i}, speed ${speed}`);
            }
          }
        }
      }
    }
  }
});
