import * as THREE from 'three';
import { addCharacterWind } from './wind.js';
import { config } from './config.js';

export function createSkater(person, board, wind) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  const model = person.scene;
  model.rotation.y = Math.PI * 0.46;
  model.position.y = -0.02;
  model.traverse((object) => {
    if (!object.isMesh) return;
    object.castShadow = true;
    object.receiveShadow = true;
    if (object.name === 'Phone') object.visible = false;
    for (const mat of Array.isArray(object.material) ? object.material : [object.material]) {
      if (mat.name === 'Sam | original top') {
        mat.color.set('#e5d6bd');
        addCharacterWind(mat, wind, 'top');
      }
      if (mat.name === 'Sam | original bottom') {
        mat.color.set('#b5a68d');
        mat.onBeforeCompile = (shader) => {
          shader.vertexShader = shader.vertexShader.replace('void main() {', 'varying vec3 garmentPosition;\nvoid main() {\n garmentPosition = position;');
          shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'varying vec3 garmentPosition;\nvoid main() {');
          shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
            float checker = mod(floor((garmentPosition.x + garmentPosition.z) * 28.0) + floor(garmentPosition.y * 28.0), 2.0);
            diffuseColor.rgb *= mix(0.25, 1.0, checker);`);
        };
        addCharacterWind(mat, wind, 'bottom');
      }
      if (object.name === 'short01') addCharacterWind(mat, wind, 'hair');
    }
  });
  body.add(model);
  root.add(body);

  const deck = board.scene;
  deck.scale.setScalar(1.35);
  deck.position.y = -0.16;
  deck.rotation.y = Math.PI / 2;
  deck.traverse((object) => { if (object.isMesh) object.castShadow = true; });
  root.add(deck);
  const mixer = new THREE.AnimationMixer(model);
  if (person.animations.length) mixer.clipAction(person.animations[0]).play();

  const bone = (name) => {
    const result = model.getObjectByName(name);
    if (!result) throw new Error(`Missing skater joint: ${name}`);
    return result;
  };
  const joints = {
    spine: bone('spine_02'), head: bone('head'),
    leftArm: bone('upperarm_l'), rightArm: bone('upperarm_r'),
    leftThigh: bone('thigh_l'), rightThigh: bone('thigh_r'),
    leftCalf: bone('calf_l'), rightCalf: bone('calf_r'),
    leftFoot: bone('foot_l'), rightFoot: bone('foot_r'),
  };
  const bindPose = Object.values(joints).map((joint) => ({
    joint, position: joint.position.clone(), quaternion: joint.quaternion.clone(),
  }));
  const leftBefore = new THREE.Vector3(), rightBefore = new THREE.Vector3();
  const leftAfter = new THREE.Vector3(), rightAfter = new THREE.Vector3();
  const ankle = (calf, result) => calf.localToWorld(result.set(0, 0.38, 0));
  const moveFoot = (foot, before, after) => {
    foot.parent.worldToLocal(before);
    foot.parent.worldToLocal(after);
    foot.position.add(after.sub(before).clampLength(0, 0.18));
  };
  return {
    root,
    update(dt, time, player, input) {
      for (const pose of bindPose) {
        pose.joint.position.copy(pose.position);
        pose.joint.quaternion.copy(pose.quaternion);
      }
      mixer.update(dt);
      const charge = player.charging ? player.charge / config.physics.maxChargeTime : 0;
      const speed = player.speed / config.physics.maxSpeed;
      const balance = Math.sin(time * 2.2) * (0.03 + speed * 0.05);
      const pushPhase = 1 - player.pushTimer / config.physics.pushInterval;
      const push = input.push && player.grounded && player.pushTimer > 0
        ? Math.sin(Math.PI * pushPhase) : 0;
      body.rotation.z = -player.turn * 0.15 + balance;
      body.rotation.x = -0.035 - charge * 0.1;
      body.position.y = -0.02 * player.landing;
      body.scale.y = 1 - charge * 0.15 - player.landing * 0.05;
      joints.spine.rotateX(-0.06 - charge * 0.13);
      joints.head.rotateY(0.7);
      joints.leftArm.rotateZ(-0.1 - speed * 0.1 - player.turn * 0.1 + balance);
      joints.rightArm.rotateZ(0.1 + speed * 0.1 - player.turn * 0.1 + balance);
      joints.rightArm.rotateX(push * 0.2);

      model.updateWorldMatrix(true, true);
      ankle(joints.leftCalf, leftBefore);
      ankle(joints.rightCalf, rightBefore);
      const bend = 0.08 + charge * 0.28 + player.landing * 0.14;
      joints.leftThigh.rotateX(bend);
      joints.rightThigh.rotateX(bend + push * 0.32);
      joints.leftCalf.rotateX(-bend * 1.5);
      joints.rightCalf.rotateX(-bend * 1.5 - push * 0.22);
      model.updateWorldMatrix(true, true);
      ankle(joints.leftCalf, leftAfter);
      ankle(joints.rightCalf, rightAfter);
      moveFoot(joints.leftFoot, leftBefore, leftAfter);
      moveFoot(joints.rightFoot, rightBefore, rightAfter);
    },
  };
}
