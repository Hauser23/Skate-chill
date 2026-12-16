import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createSkater } from '../src/skater.js';
import { createWind } from '../src/wind.js';
import { SkatePhysics } from '../src/physics.js';
import { config } from '../src/config.js';

test('real skinned skater hits the reference ollie apex pose', async () => {
  const loader = new GLTFLoader();
  loader.register(() => ({ name: 'test-textures', loadTexture: () => Promise.resolve(new THREE.Texture()) }));
  const data = await readFile(new URL('../public/assets/person.glb', import.meta.url));
  const person = await loader.parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), '');
  const board = { scene: new THREE.Group() };
  const skater = createSkater(person, board, createWind());
  const player = new SkatePhysics(() => ({ height: 0, normal: { x: 0, y: 1, z: 0 } }), () => 0);
  player.speed = 8;
  const bone = (name) => person.scene.getObjectByName(name);
  const wp = (name) => bone(name).getWorldPosition(new THREE.Vector3());
  const dt = config.physics.maxStep;
  let time = 0;
  const advance = (frames) => {
    for (let i = 0; i < frames; i++) {
      player.step(dt, {});
      skater.update(dt, time, player, {});
      time += dt;
    }
  };
  const measure = () => {
    skater.root.updateMatrixWorld(true);
    const arm = (side) => wp(`lowerarm_${side}`).clone().sub(wp(`upperarm_${side}`)).normalize();
    const knee = (side) => {
      const hip = wp(`thigh_${side}`), joint = wp(`calf_${side}`);
      const ankle = bone(`calf_${side}`).localToWorld(new THREE.Vector3(0, config.character.calfLength, 0));
      return Math.PI - hip.clone().sub(joint).angleTo(ankle.clone().sub(joint));
    };
    const head = wp('head'), hip = wp('pelvis');
    return {
      speed: Math.abs(player.verticalSpeed),
      armLeft: arm('l'),
      armRight: arm('r'),
      headForward: head.z - hip.z,
      crouch: config.physics.boardHeight - person.scene.parent.position.y,
      kneeLeft: knee('l'),
      kneeRight: knee('r'),
      boardPitch: board.scene.parent.rotation.x,
    };
  };

  advance(30);
  player.startCharge();
  advance(66);
  player.releaseCharge();
  advance(1);
  const first = measure();
  const firstSpread = Math.min(Math.abs(first.armLeft.x), Math.abs(first.armRight.x));
  let apex = null, early = null, late = null;
  for (let i = 0; i < 200 && !player.grounded; i++) {
    advance(1);
    const current = measure();
    const spread = Math.min(Math.abs(current.armLeft.x), Math.abs(current.armRight.x));
    if (i === 12) early = current;
    if (player.timeToLand > 0 && player.timeToLand < 0.12) late = current;
    if (Math.abs(player.verticalSpeed) < 1.2 && player.timeToLand > 0.2) {
      if (!apex || spread > apex.spread) apex = { ...current, spread };
    }
  }
  assert.ok(apex, 'the ollie should reach a measurable apex');
  assert.ok(firstSpread < 0.35, `arms must not snap open at takeoff: ${firstSpread}`);
  assert.ok(apex.spread > firstSpread + 0.5,
    `arms should open gradually during the flight: ${firstSpread} -> ${apex.spread}`);

  // Arms open sideways, not down or forward, with a slight difference between them.
  assert.ok(apex.armLeft.x < -0.7 && apex.armRight.x > 0.7,
    `arms should extend to both sides: ${apex.armLeft.x}, ${apex.armRight.x}`);
  assert.ok(Math.abs(apex.armLeft.y) < 0.35 && Math.abs(apex.armRight.y) < 0.35,
    `arms should be nearly horizontal: ${apex.armLeft.y}, ${apex.armRight.y}`);
  // Torso/head lean forward over the board.
  assert.ok(apex.headForward < -0.08, `head should be ahead of the hips: ${apex.headForward}`);
  assert.ok(apex.crouch > 0.2, `hips should be low at the apex: ${apex.crouch}`);
  assert.ok(apex.kneeLeft > 0.9 && apex.kneeRight > 0.9,
    `both knees should be tucked: ${apex.kneeLeft}, ${apex.kneeRight}`);
  assert.ok(apex.boardPitch > 0.04 && apex.boardPitch < 0.14,
    `board should be slightly tilted: ${apex.boardPitch}`);

  // The pose is present through the whole jump, from takeoff until just before contact.
  const spread = (pose) => Math.min(Math.abs(pose.armLeft.x), Math.abs(pose.armRight.x));
  assert.ok(early && spread(early) > 0.2, `arms should start opening early in the jump: ${spread(early)}`);
  assert.ok(late && spread(late) > 0.5, `pose should still be present near touchdown: ${spread(late)}`);
  advance(Math.round(0.6 / dt));
  const recovered = measure();
  assert.ok(spread(recovered) < 0.35,
    `arms should return to the riding pose after landing, not stay open: ${spread(recovered)}`);
});
