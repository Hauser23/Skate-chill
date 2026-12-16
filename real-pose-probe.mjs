import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { readFile } from 'node:fs/promises';
import { createSkater } from './src/skater.js';
import { createWind } from './src/wind.js';
import { SkatePhysics } from './src/physics.js';
import { config } from './src/config.js';

const loader = new GLTFLoader();
loader.register(() => ({ name: 'test-textures', loadTexture: () => Promise.resolve(new THREE.Texture()) }));
const data = await readFile(new URL('./public/assets/person.glb', import.meta.url));
const person = await loader.parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), '');
const board = { scene: new THREE.Group() };
const skater = createSkater(person, board, createWind());
const player = new SkatePhysics(() => ({ height: 0, normal: { x: 0, y: 1, z: 0 } }), () => 0);
player.speed = 8;
const bone = (name) => person.scene.getObjectByName(name);
const dt = config.physics.maxStep;
let time = 0;
const advance = (n) => { for (let i = 0; i < n; i++) { player.step(dt, {}); skater.update(dt, time, player, {}); time += dt; } };
const angleFromDown = (a, b) => {
  const v = b.clone().sub(a).normalize();
  return THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(-v.y, -1, 1)));
};
const metrics = () => {
  skater.root.updateMatrixWorld(true);
  const wp = (name) => bone(name).getWorldPosition(new THREE.Vector3());
  const knee = (side) => {
    const hip = wp(`thigh_${side}`), k = wp(`calf_${side}`);
    const ankle = bone(`calf_${side}`).localToWorld(new THREE.Vector3(0, config.character.calfLength, 0));
    return THREE.MathUtils.radToDeg(Math.PI - hip.clone().sub(k).angleTo(ankle.clone().sub(k)));
  };
  const headQuat = bone('head').getWorldQuaternion(new THREE.Quaternion());
  const headForwardY = new THREE.Vector3(0, 0, 1).applyQuaternion(headQuat).y;
  const armVec = (side) => wp(`lowerarm_${side}`).clone().sub(wp(`upperarm_${side}`)).normalize();
  const left = armVec('l'), right = armVec('r');
  const headPos = wp('head'), hipPos = wp('pelvis');
  return {
    armLvec: [left.x, left.y, left.z].map((v) => v.toFixed(2)).join('/'),
    armRvec: [right.x, right.y, right.z].map((v) => v.toFixed(2)).join('/'),
    headToHip: [headPos.x - hipPos.x, headPos.y - hipPos.y, headPos.z - hipPos.z].map((v) => v.toFixed(2)).join('/'),
    speed: player.verticalSpeed.toFixed(2),
    crouch: (config.physics.boardHeight - person.scene.parent.position.y).toFixed(3),
    pitch: board.scene.parent.rotation.x.toFixed(3),
    armL: angleFromDown(wp('upperarm_l'), wp('lowerarm_l')).toFixed(1),
    armR: angleFromDown(wp('upperarm_r'), wp('lowerarm_r')).toFixed(1),
    kneeL: knee('l').toFixed(1), kneeR: knee('r').toFixed(1),
    headY: headForwardY.toFixed(3),
  };
};
advance(30);
console.log('ride  ', metrics());
player.startCharge();
advance(66);
console.log('charge', metrics());
player.releaseCharge();
let best = null;
for (let i = 0; i < 200 && !player.grounded; i++) {
  advance(1);
  if (Math.abs(player.verticalSpeed) < 0.25 && player.timeToLand > 0.2 && (!best || Math.abs(player.verticalSpeed) < best.speed)) {
    best = { speed: Math.abs(player.verticalSpeed), ...metrics() };
  }
}
console.log('apex  ', best);
