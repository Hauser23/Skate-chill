import * as THREE from 'three';
import { addCharacterWind } from './wind.js';
import { config } from './config.js';

export function pushFootOffset(phase) {
  const poses = config.character.pushFootPoses;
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
  model.rotation.y = config.character.rideYaw;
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
    lowerSpine: bone('spine_01'), spine: bone('spine_02'), head: bone('head'),
    leftArm: bone('upperarm_l'), rightArm: bone('upperarm_r'),
    leftElbow: bone('lowerarm_l'), rightElbow: bone('lowerarm_r'),
    leftThigh: bone('thigh_l'), rightThigh: bone('thigh_r'),
    leftCalf: bone('calf_l'), rightCalf: bone('calf_r'),
    leftFoot: bone('foot_l'), rightFoot: bone('foot_r'),
  };
  const bindPose = Object.values(joints).map((joint) => ({
    joint, position: joint.position.clone(), quaternion: joint.quaternion.clone(),
  }));
  const c = config.character;
  let crouch = c.baseCrouch, lean = 0, pushStance = 0, takeoffTime = 0, wasGrounded = true;
  const origin = new THREE.Vector3(), end = new THREE.Vector3(), target = new THREE.Vector3();
  const from = new THREE.Vector3(), to = new THREE.Vector3();
  const footTarget = new THREE.Vector3(), footPosition = new THREE.Vector3(), ankleOffset = new THREE.Vector3();
  const hip = new THREE.Vector3(), knee = new THREE.Vector3(), axis = new THREE.Vector3();
  const pole = new THREE.Vector3(), kneeTarget = new THREE.Vector3(), ankleTarget = new THREE.Vector3();
  const pushOffset = new THREE.Vector3();
  const parentRotation = new THREE.Quaternion(), rotation = new THREE.Quaternion();
  const modelRotation = new THREE.Quaternion(), partialRotation = new THREE.Quaternion();
  const headForward = new THREE.Vector3();
  const boardUp = new THREE.Vector3(0, 1, 0);
  root.updateMatrixWorld(true);
  const deckRotation = deck.getWorldQuaternion(new THREE.Quaternion()).invert();
  const footRotations = new Map([joints.leftFoot, joints.rightFoot].map((foot) => [
    foot, deckRotation.clone().multiply(foot.getWorldQuaternion(new THREE.Quaternion())),
  ]));
  model.getWorldQuaternion(modelRotation);
  headForward.set(0, 0, 1).applyQuaternion(modelRotation)
    .applyQuaternion(joints.head.getWorldQuaternion(rotation).invert());
  const ankle = (calf, result) => calf.localToWorld(result.set(0, c.calfLength, 0));
  const aimJoint = (joint, current, desired) => {
    joint.getWorldPosition(origin);
    from.subVectors(current, origin).normalize();
    to.subVectors(desired, origin).normalize();
    rotation.setFromUnitVectors(from, to);
    joint.parent.getWorldQuaternion(parentRotation);
    rotation.premultiply(parentRotation.clone().invert()).multiply(parentRotation);
    joint.quaternion.premultiply(rotation);
    model.updateWorldMatrix(true, true);
  };
  const aimLegAt = (thigh, calf, desired) => {
    thigh.getWorldPosition(hip);
    calf.getWorldPosition(knee);
    ankle(calf, end);
    const upperLength = hip.distanceTo(knee);
    const lowerLength = knee.distanceTo(end);
    axis.subVectors(desired, hip);
    const targetDistance = axis.length();
    const distance = THREE.MathUtils.clamp(targetDistance, Math.abs(upperLength - lowerLength) + 1e-5, upperLength + lowerLength - 1e-5);
    if (targetDistance < 1e-8) axis.set(0, -1, 0).applyQuaternion(manualPivot.getWorldQuaternion(modelRotation));
    else axis.multiplyScalar(1 / targetDistance);
    ankleTarget.copy(hip).addScaledVector(axis, distance);
    model.getWorldQuaternion(modelRotation);
    pole.set(0, 0, 1).applyQuaternion(modelRotation).projectOnPlane(axis);
    if (pole.lengthSq() < 1e-8) pole.set(1, 0, 0).applyQuaternion(modelRotation).projectOnPlane(axis);
    pole.normalize();
    const along = (upperLength * upperLength - lowerLength * lowerLength + distance * distance) / (2 * distance);
    const height = Math.sqrt(Math.max(0, upperLength * upperLength - along * along));
    kneeTarget.copy(hip).addScaledVector(axis, along).addScaledVector(pole, height);
    aimJoint(thigh, knee, kneeTarget);
    ankle(calf, end);
    aimJoint(calf, end, ankleTarget);
  };
  const placeFoot = (thigh, calf, foot, truck, offset, phase) => {
    ankle(calf, ankleOffset);
    foot.getWorldPosition(footPosition);
    ankleOffset.sub(footPosition);
    footTarget.set(truck, c.footHeight, 0);
    deck.localToWorld(footTarget);
    if (offset) {
      pushOffset.copy(offset).applyQuaternion(manualPivot.getWorldQuaternion(modelRotation));
      footTarget.add(pushOffset);
    }
    target.copy(footTarget).add(ankleOffset);
    aimLegAt(thigh, calf, target);
    foot.position.copy(foot.parent.worldToLocal(footTarget));
    foot.parent.getWorldQuaternion(parentRotation).invert();
    let footYaw = (c.pushYaw - c.rideYaw) * pushStance;
    if (offset) {
      const blend = THREE.MathUtils.smoothstep(phase, 0, 0.2) * (1 - THREE.MathUtils.smoothstep(phase, 0.82, 1));
      footYaw += c.pushFootForwardYaw * blend;
    }
    rotation.setFromAxisAngle(boardUp, footYaw);
    deck.getWorldQuaternion(partialRotation).multiply(rotation).multiply(footRotations.get(foot));
    foot.quaternion.copy(parentRotation.multiply(partialRotation));
    model.updateWorldMatrix(true, true);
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
  const lookForward = () => {
    joints.head.getWorldQuaternion(rotation);
    from.copy(headForward).applyQuaternion(rotation).normalize();
    manualPivot.getWorldQuaternion(modelRotation);
    to.set(0, 0, -1).applyQuaternion(modelRotation);
    rotation.setFromUnitVectors(from, to);
    partialRotation.identity().slerp(rotation, c.headLookForward);
    joints.head.parent.getWorldQuaternion(parentRotation);
    partialRotation.premultiply(parentRotation.clone().invert()).multiply(parentRotation);
    joints.head.quaternion.premultiply(partialRotation);
  };
  const turnTorso = (joint, amount) => {
    manualPivot.getWorldQuaternion(modelRotation);
    to.copy(boardUp).applyQuaternion(modelRotation);
    rotation.setFromAxisAngle(to, amount);
    joint.parent.getWorldQuaternion(parentRotation);
    rotation.premultiply(parentRotation.clone().invert()).multiply(parentRotation);
    joint.quaternion.premultiply(rotation);
    model.updateWorldMatrix(true, true);
  };
  return {
    root,
    update(dt, time, player, input = {}) {
      for (const pose of bindPose) {
        pose.joint.position.copy(pose.position);
        pose.joint.quaternion.copy(pose.quaternion);
      }
      mixer.update(dt);
      const charge = player.charging ? player.charge / config.physics.maxChargeTime : 0;
      const speed = player.speed / config.physics.maxSpeed;
      const balance = Math.sin(time * c.swayFrequency) * (c.idleSway + speed * c.speedSway);
      const manual = player.manual;
      manualPivot.rotation.x = manual * (config.physics.manualPitch + Math.sin(time * c.manualSwayFrequency) * c.manualSway);
      const pushPhase = 1 - player.pushTimer / config.physics.pushInterval;
      const push = player.grounded && player.pushTimer > 0 ? Math.sin(Math.PI * pushPhase) : 0;
      const pushTarget = player.grounded && player.pushTimer > 0 ? 1 : 0;
      pushStance += (pushTarget - pushStance) * (1 - Math.exp(-c.pushStanceResponse * dt));
      model.rotation.y = THREE.MathUtils.lerp(c.rideYaw, c.pushYaw, pushStance);
      if (wasGrounded && !player.grounded && player.verticalSpeed > 0) takeoffTime = c.takeoffStretchTime;
      wasGrounded = player.grounded;
      takeoffTime = Math.max(0, takeoffTime - dt);
      const targetCrouch = takeoffTime > 0 ? 0 : player.grounded
        ? c.baseCrouch + speed * c.speedCrouch + (input.brake ? c.brakeCrouch : 0) +
          Math.abs(player.turn) * speed * c.turnCrouch + charge * c.chargeCrouch +
          player.landing * c.landingCrouch + manual * c.manualCrouch + push * c.pushCrouch
        : c.airCrouch;
      const response = takeoffTime > 0 ? c.takeoffResponse : c.poseResponse;
      crouch += (targetCrouch - crouch) * (1 - Math.exp(-response * dt));
      const targetLean = player.turn * c.turnLean * speed + balance;
      lean += (targetLean - lean) * (1 - Math.exp(-c.poseResponse * dt));
      body.rotation.z = lean - charge * c.chargeForwardLean;
      body.rotation.x = c.torsoPitch - manual * c.manualPitch - push * c.pushForwardPitch;
      body.position.y = config.physics.boardHeight - crouch;
      body.position.x = pushStance * c.pushWeightSide;
      body.position.z = -0.3 - pushStance * c.pushWeightForward;
      joints.spine.rotateX(c.spinePitch - charge * c.spineCharge - manual * c.spineManual);
      joints.leftArm.rotateZ(-c.armRest - speed * c.armSpeed - player.turn * c.armTurn + balance);
      joints.rightArm.rotateZ(c.armRest + speed * c.armSpeed - player.turn * c.armTurn + balance);
      joints.rightArm.rotateX(push * c.pushArm);

      model.updateWorldMatrix(true, true);
      const torsoYaw = THREE.MathUtils.lerp(c.rideTorsoYaw, c.pushTorsoYaw, pushStance);
      turnTorso(joints.lowerSpine, torsoYaw * 0.5);
      turnTorso(joints.spine, torsoYaw * 0.5);
      lookForward();
      model.updateWorldMatrix(true, true);
      if (manual > 0) {
        balanceArm(joints.leftArm, joints.leftElbow, 1, manual * c.manualArmBalance);
        balanceArm(joints.rightArm, joints.rightElbow, -1, manual * c.manualArmBalance);
        model.updateWorldMatrix(true, true);
      }
      placeFoot(joints.leftThigh, joints.leftCalf, joints.leftFoot, c.frontTruck);
      placeFoot(joints.rightThigh, joints.rightCalf, joints.rightFoot, c.rearTruck, push > 0 ? pushFootOffset(pushPhase) : null, pushPhase);
    },
  };
}
