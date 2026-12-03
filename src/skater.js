import * as THREE from 'three';
import { addCharacterWind } from './wind.js';
import { config } from './config.js';

export function pushFootOffset(phase) {
  const poses = [
    [0, 0, 0, 0],
    [0.2, 0.22, 0.08, -0.12],
    [0.4, 0.24, -0.13, -0.16],
    [0.72, 0.24, -0.13, 0.32],
    [0.88, 0.14, 0.08, 0.12],
    [1, 0, 0, 0],
  ];
  const t = THREE.MathUtils.clamp(phase, 0, 1);
  for (let i = 1; i < poses.length; i++) {
    const a = poses[i - 1], b = poses[i];
    if (t <= b[0]) {
      const step = (t - a[0]) / (b[0] - a[0]);
      const blend = step * step * (3 - 2 * step);
      return new THREE.Vector3(
        THREE.MathUtils.lerp(a[1], b[1], blend),
        THREE.MathUtils.lerp(a[2], b[2], blend),
        THREE.MathUtils.lerp(a[3], b[3], blend),
      );
    }
  }
}

export function createSkater(person, board, wind) {
  const root = new THREE.Group();
  const manualPivot = new THREE.Group();
  manualPivot.position.set(0, -config.physics.boardHeight, 0.3);
  root.add(manualPivot);
  const body = new THREE.Group();
  body.position.set(0, config.physics.boardHeight, -0.3);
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
  manualPivot.add(body);

  const deck = board.scene;
  deck.scale.setScalar(1.35);
  deck.position.set(0, config.physics.boardHeight - 0.16, -0.3);
  deck.rotation.y = Math.PI / 2;
  deck.traverse((object) => { if (object.isMesh) object.castShadow = true; });
  manualPivot.add(deck);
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
    leftElbow: bone('lowerarm_l'), rightElbow: bone('lowerarm_r'),
    leftThigh: bone('thigh_l'), rightThigh: bone('thigh_r'),
    leftCalf: bone('calf_l'), rightCalf: bone('calf_r'),
    leftFoot: bone('foot_l'), rightFoot: bone('foot_r'),
  };
  const bindPose = Object.values(joints).map((joint) => ({
    joint, position: joint.position.clone(), quaternion: joint.quaternion.clone(),
  }));
  const leftBefore = new THREE.Vector3(), rightBefore = new THREE.Vector3();
  const leftAfter = new THREE.Vector3(), rightAfter = new THREE.Vector3();
  const origin = new THREE.Vector3(), end = new THREE.Vector3(), target = new THREE.Vector3();
  const from = new THREE.Vector3(), to = new THREE.Vector3();
  const parentRotation = new THREE.Quaternion(), rotation = new THREE.Quaternion();
  const modelRotation = new THREE.Quaternion(), partialRotation = new THREE.Quaternion();
  const ankle = (calf, result) => calf.localToWorld(result.set(0, 0.38, 0));
  const moveFoot = (foot, before, after) => {
    foot.parent.worldToLocal(before);
    foot.parent.worldToLocal(after);
    foot.position.add(after.sub(before).clampLength(0, 0.5));
  };
  const aimLegAt = (desired) => {
    for (let i = 0; i < 3; i++) {
      for (const joint of [joints.rightCalf, joints.rightThigh]) {
        joint.getWorldPosition(origin);
        ankle(joints.rightCalf, end);
        from.subVectors(end, origin).normalize();
        to.subVectors(desired, origin).normalize();
        rotation.setFromUnitVectors(from, to);
        joint.parent.getWorldQuaternion(parentRotation);
        rotation.premultiply(parentRotation.clone().invert()).multiply(parentRotation);
        joint.quaternion.premultiply(rotation);
        model.updateWorldMatrix(true, true);
      }
    }
  };
  const balanceArm = (joint, elbow, side, amount) => {
    joint.getWorldPosition(origin);
    elbow.getWorldPosition(end);
    from.subVectors(end, origin).normalize();
    model.getWorldQuaternion(modelRotation);
    to.set(side, -0.25, 0.12).normalize().applyQuaternion(modelRotation);
    rotation.setFromUnitVectors(from, to);
    partialRotation.identity().slerp(rotation, amount);
    joint.parent.getWorldQuaternion(parentRotation);
    partialRotation.premultiply(parentRotation.clone().invert()).multiply(parentRotation);
    joint.quaternion.premultiply(partialRotation);
  };
  return {
    root,
    update(dt, time, player) {
      for (const pose of bindPose) {
        pose.joint.position.copy(pose.position);
        pose.joint.quaternion.copy(pose.quaternion);
      }
      mixer.update(dt);
      const charge = player.charging ? player.charge / config.physics.maxChargeTime : 0;
      const speed = player.speed / config.physics.maxSpeed;
      const balance = Math.sin(time * 2.2) * (0.03 + speed * 0.05);
      const manual = player.manual;
      manualPivot.rotation.x = manual * (config.physics.manualPitch + Math.sin(time * 2.5) * 0.015);
      const pushPhase = 1 - player.pushTimer / config.physics.pushInterval;
      const push = player.grounded && player.pushTimer > 0 ? Math.sin(Math.PI * pushPhase) : 0;
      body.rotation.z = -player.turn * 0.15 + balance;
      body.rotation.x = -0.035 - charge * 0.1 - manual * 0.16;
      body.position.y = config.physics.boardHeight - 0.02 * player.landing;
      body.scale.y = 1 - charge * 0.15 - player.landing * 0.05 - manual * 0.06;
      joints.spine.rotateX(-0.06 - charge * 0.13 - manual * 0.08);
      joints.head.rotateY(0.7);
      joints.leftArm.rotateZ(-0.1 - speed * 0.1 - player.turn * 0.1 + balance);
      joints.rightArm.rotateZ(0.1 + speed * 0.1 - player.turn * 0.1 + balance);
      joints.rightArm.rotateX(push * 0.2);

      model.updateWorldMatrix(true, true);
      if (manual > 0) {
        balanceArm(joints.leftArm, joints.leftElbow, 1, manual * 0.9);
        balanceArm(joints.rightArm, joints.rightElbow, -1, manual * 0.9);
        model.updateWorldMatrix(true, true);
      }
      ankle(joints.leftCalf, leftBefore);
      ankle(joints.rightCalf, rightBefore);
      const bend = 0.16 + charge * 0.28 + player.landing * 0.14 + manual * 0.25;
      joints.leftThigh.rotateX(bend);
      joints.rightThigh.rotateX(bend);
      joints.leftCalf.rotateX(-bend * 1.5);
      joints.rightCalf.rotateX(-bend * 1.5);
      model.updateWorldMatrix(true, true);
      if (push > 0) {
        const footOrigin = root.localToWorld(new THREE.Vector3());
        const footTarget = root.localToWorld(pushFootOffset(pushPhase));
        target.copy(rightBefore).add(footTarget.sub(footOrigin));
        aimLegAt(target);
      }
      ankle(joints.leftCalf, leftAfter);
      ankle(joints.rightCalf, rightAfter);
      moveFoot(joints.leftFoot, leftBefore, leftAfter);
      moveFoot(joints.rightFoot, rightBefore, rightAfter);
    },
  };
}
