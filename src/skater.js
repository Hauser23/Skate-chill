import * as THREE from 'three';
import { addCharacterWind, addHairWind, updateShirtWind } from './wind.js';
import { config } from './config.js';

export function pushFootOffset(phase, target = new THREE.Vector3()) {
  const poses = config.character.pushFootPoses;
  const t = THREE.MathUtils.clamp(phase, 0, 1);
  for (let i = 1; i < poses.length; i++) {
    const a = poses[i - 1], b = poses[i];
    if (t <= b[0]) {
      const step = (t - a[0]) / (b[0] - a[0]);
      const blend = step * step * (3 - 2 * step);
      return target.set(
        THREE.MathUtils.lerp(a[1], b[1], blend),
        THREE.MathUtils.lerp(a[2], b[2], blend),
        THREE.MathUtils.lerp(a[3], b[3], blend),
      );
    }
  }
}

function stabilizePantsSkin(pants) {
  const { position, skinIndex, skinWeight } = pants.geometry.attributes;
  const pelvis = pants.skeleton.bones.findIndex((bone) => bone.name === 'pelvis');
  if (pelvis < 0 || !position || !skinIndex || !skinWeight) throw new Error('Missing pants skin or pelvis joint');
  // The crotch seam is weighted to both thighs; bias it toward the pelvis to prevent tearing.
  for (let i = 0; i < position.count; i++) {
    const blend = THREE.MathUtils.smoothstep(position.getY(i), 0.76, 0.84) *
      (1 - THREE.MathUtils.smoothstep(Math.abs(position.getX(i)), 0.1, 0.14));
    if (!blend) continue;
    let pelvisSlot = -1;
    for (let j = 0; j < 4; j++) if (skinIndex.getComponent(i, j) === pelvis) pelvisSlot = j;
    if (pelvisSlot < 0) continue;
    let transferred = 0;
    for (let j = 0; j < 4; j++) {
      if (j === pelvisSlot || !pants.skeleton.bones[skinIndex.getComponent(i, j)].name.startsWith('thigh_')) continue;
      const weight = skinWeight.getComponent(i, j);
      transferred += weight * blend;
      skinWeight.setComponent(i, j, weight * (1 - blend));
    }
    skinWeight.setComponent(i, pelvisSlot, skinWeight.getComponent(i, pelvisSlot) + transferred);
  }
  skinWeight.needsUpdate = true;
}

function addShoulderHair(model, head, wind) {
  const positions = [], colors = [], flex = [], indices = [];
  const vertex = new THREE.Vector3();
  const color = new THREE.Color();
  const strands = 36, segments = 10;
  model.updateWorldMatrix(true, true);
  for (let strand = 0; strand < strands; strand++) {
    const angle = -1.68 + 3.36 * (strand + 0.5) / strands;
    const length = 0.30 + 0.018 * Math.sin(strand * 2.37) + 0.008 * Math.cos(strand * 1.71);
    color.setHSL(0.055, 0.31, 0.038 + 0.012 * (0.5 + 0.5 * Math.sin(strand * 1.8)));
    const first = positions.length / 3;
    for (let row = 0; row <= segments; row++) {
      const t = row / segments;
      const tip = Math.max(0, (t - 0.55) / 0.45);
      const tipCurl = tip * tip * (3 - 2 * tip);
      const curlPhase = strand * 2.15 + tip * Math.PI * 2.4;
      const tipVolume = tipCurl * (0.022 + 0.01 * Math.sin(strand * 1.7));
      const radialCurl = Math.sin(curlPhase) * 0.016 * tipCurl + tipVolume;
      const tangentCurl = Math.cos(curlPhase) * 0.014 * tipCurl;
      const lift = (1 - Math.cos(curlPhase * 0.85)) * 0.012 * tipCurl;
      const spread = 0.085 + t * 0.025 + radialCurl;
      const back = 0.10 + t * 0.015 + radialCurl;
      const halfWidth = 0.095 * (1 - 0.14 * t + 0.12 * tipCurl);
      for (const edge of [-1, 1]) {
        const a = angle + edge * halfWidth + tangentCurl * 2.5;
        const twist = edge * 0.006 * tipCurl;
        vertex.set(
          Math.sin(a) * spread,
          1.72 - length * t + 0.008 * Math.cos(angle * 2) + lift + twist * Math.sin(curlPhase),
          0.045 - Math.cos(a) * back + 0.007 * Math.sin(strand * 1.3 + t * 3) * t + twist * Math.cos(curlPhase),
        );
        model.localToWorld(vertex);
        head.worldToLocal(vertex);
        positions.push(vertex.x, vertex.y, vertex.z);
        colors.push(color.r, color.g, color.b);
        flex.push(t * t);
      }
      if (row < segments) {
        const n = first + row * 2;
        indices.push(n, n + 2, n + 1, n + 1, n + 2, n + 3);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('hairFlex', new THREE.Float32BufferAttribute(flex, 1));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  geometry.boundingSphere.radius += config.wind.hairBase + config.wind.hairSpeed + config.wind.hairGust;
  const material = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.8, side: THREE.DoubleSide });
  addHairWind(material, wind);
  const hair = new THREE.Mesh(geometry, material);
  hair.name = 'shoulder-length-hair';
  head.add(hair);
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
    if (object.name === 'male_casualsuit02_2') stabilizePantsSkin(object);
    if (object.name === 'Phone') object.visible = false;
    for (const mat of Array.isArray(object.material) ? object.material : [object.material]) {
      if (mat.name === 'Sam | original top') {
        mat.color.set('#b9bdbe');
        mat.onBeforeCompile = (shader) => {
          shader.vertexShader = shader.vertexShader.replace('void main() {', 'varying vec3 garmentPosition;\nvoid main() {\n garmentPosition = position;')
            .replace('#include <begin_vertex>', `#include <begin_vertex>
              float looseFit = 1.0 - smoothstep(1.18, 1.48, position.y);
              float torso = 1.0 - smoothstep(0.20, 0.28, abs(position.x));
              transformed.x += position.x * looseFit * torso * 0.08;
              float shoulder = smoothstep(1.05, 1.30, position.y) *
                (1.0 - smoothstep(0.30, 0.40, abs(position.x)));
              transformed.x *= 1.0 - shoulder * 0.10;
              transformed.z += min(position.z, 0.0) * looseFit * torso * 0.12;
              float chest = smoothstep(1.02, 1.10, position.y) *
                (1.0 - smoothstep(1.37, 1.43, position.y)) *
                smoothstep(0.06, 0.10, position.z) * torso;
              transformed.z = mix(transformed.z, min(transformed.z, 0.095), chest);
              float arm = smoothstep(0.32, 0.38, abs(position.x));
              float alongArm = clamp((abs(position.x) - 0.344) / 0.129, 0.0, 1.0);
              vec2 armCenter = vec2(mix(1.144, 1.021, alongArm), mix(0.011, 0.194, alongArm));
              transformed.yz = mix(transformed.yz, armCenter + (position.yz - armCenter) * 0.72, arm);`)
            .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
              float chestNormal = smoothstep(1.02, 1.10, position.y) *
                (1.0 - smoothstep(1.37, 1.43, position.y)) *
                smoothstep(0.06, 0.10, position.z) *
                (1.0 - smoothstep(0.20, 0.28, abs(position.x)));
              objectNormal = normalize(mix(objectNormal, vec3(0.0, 0.0, 1.0), chestNormal * 0.8));`);
          shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'varying vec3 garmentPosition;\nvoid main() {')
            .replace('#include <color_fragment>', `#include <color_fragment>
              float bareArm = smoothstep(0.315, 0.32, abs(garmentPosition.x));
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.38, 0.29), bareArm);
              vec2 art = vec2(garmentPosition.x, garmentPosition.y - 1.32) / 0.085;
              float diamond = abs(abs(art.x) + abs(art.y) - 0.85);
              float circle = abs(length(art) - 0.42);
              float emblem = (1.0 - smoothstep(0.025, 0.045, min(diamond, circle))) *
                (1.0 - smoothstep(-0.06, -0.04, garmentPosition.z));
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.08, 0.09, 0.09), emblem * 0.8);`);
        };
        addCharacterWind(mat, wind, 'top');
      }
      if (mat.name === 'Sam | original bottom') {
        mat.color.set('#252627');
        mat.onBeforeCompile = (shader) => {
          shader.vertexShader = shader.vertexShader.replace('void main() {', 'varying vec3 garmentPosition;\nvoid main() {\n garmentPosition = position;');
          shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'varying vec3 garmentPosition;\nvoid main() {')
            .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (garmentPosition.y < 0.16) discard;');
        };
        addCharacterWind(mat, wind, 'bottom');
      }
      if (mat.name === 'Original dark ankle lining') mat.color.set('#e2e2df');
      if (mat.name === 'Sam | anatomical body.shoes01') {
        mat.map = null;
        mat.color.set('#25282a');
        mat.onBeforeCompile = (shader) => {
          shader.vertexShader = shader.vertexShader.replace('void main() {', 'varying float shoeHeight;\nvoid main() {\n shoeHeight = position.y;');
          shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'varying float shoeHeight;\nvoid main() {')
            .replace('#include <color_fragment>', '#include <color_fragment>\nif (shoeHeight < 0.025) diffuseColor.rgb = vec3(0.8);');
        };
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
  addShoulderHair(model, joints.head, wind);
  const shadedMaterials = new Set();
  model.traverse((object) => {
    if (!object.isMesh) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (shadedMaterials.has(material) || !material.isMeshStandardMaterial) continue;
      shadedMaterials.add(material);
      const previous = material.onBeforeCompile;
      const cacheKey = material.customProgramCacheKey();
      material.onBeforeCompile = (shader, renderer) => {
        previous.call(material, shader, renderer);
        shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
          float rim = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 3.0);
          outgoingLight *= 0.34 + 0.42 * rim;
          #include <opaque_fragment>`);
      };
      material.customProgramCacheKey = () => `${cacheKey}-sun-silhouette`;
    }
  });
  const bindPose = Object.values(joints).map((joint) => ({
    joint, position: joint.position.clone(), quaternion: joint.quaternion.clone(),
  }));
  const c = config.character;
  let crouch = c.baseCrouch, lean = 0, pushStance = 0, boostPose = 0, olliePose = 0, takeoffTime = 0, wasGrounded = true;
  let ollieStrength = 0, airTime = 0, landTime = 0, boardPitch = 0, ollieActive = false, armBlend = 0;
  const origin = new THREE.Vector3(), end = new THREE.Vector3(), target = new THREE.Vector3();
  const from = new THREE.Vector3(), to = new THREE.Vector3();
  const footTarget = new THREE.Vector3(), footPosition = new THREE.Vector3(), ankleOffset = new THREE.Vector3();
  const hip = new THREE.Vector3(), knee = new THREE.Vector3(), axis = new THREE.Vector3();
  const pole = new THREE.Vector3(), poleBias = new THREE.Vector3();
  const kneeTarget = new THREE.Vector3(), ankleTarget = new THREE.Vector3();
  const pushOffset = new THREE.Vector3();
  const pushOffsetSample = new THREE.Vector3();
  const parentRotation = new THREE.Quaternion(), rotation = new THREE.Quaternion();
  const parentInverse = new THREE.Quaternion();
  const modelRotation = new THREE.Quaternion(), partialRotation = new THREE.Quaternion();
  const armBind = new Map([[joints.leftArm, joints.leftArm.quaternion.clone()],
    [joints.rightArm, joints.rightArm.quaternion.clone()]]);
  const armTarget = new THREE.Quaternion(), axisZ = new THREE.Vector3(0, 0, 1), axisX = new THREE.Vector3(1, 0, 0);
  const armTwistZ = new THREE.Quaternion(), armTwistX = new THREE.Quaternion();
  const headForward = new THREE.Vector3();
  const boardUp = new THREE.Vector3(0, 1, 0);
  const shirtDirection = new THREE.Vector3();
  const shirtWindDirection = new THREE.Vector3();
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
    rotation.premultiply(parentInverse.copy(parentRotation).invert()).multiply(parentRotation);
    joint.quaternion.premultiply(rotation);
    model.updateWorldMatrix(true, true);
  };
  const aimLegAt = (thigh, calf, desired, kneeBias = 0) => {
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
    if (kneeBias) {
      poleBias.set(0, kneeBias, 0).applyQuaternion(modelRotation);
      pole.add(poleBias).projectOnPlane(axis);
    }
    if (pole.lengthSq() < 1e-8) pole.set(1, 0, 0).applyQuaternion(modelRotation).projectOnPlane(axis);
    pole.normalize();
    const along = (upperLength * upperLength - lowerLength * lowerLength + distance * distance) / (2 * distance);
    const height = Math.sqrt(Math.max(0, upperLength * upperLength - along * along));
    kneeTarget.copy(hip).addScaledVector(axis, along).addScaledVector(pole, height);
    aimJoint(thigh, knee, kneeTarget);
    ankle(calf, end);
    aimJoint(calf, end, ankleTarget);
  };
  const placeFoot = (thigh, calf, foot, truck, offset, kneeBias = 0) => {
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
    aimLegAt(thigh, calf, target, kneeBias);
    foot.position.copy(foot.parent.worldToLocal(footTarget));
    foot.parent.getWorldQuaternion(parentRotation).invert();
    rotation.setFromAxisAngle(boardUp, (c.pushYaw - c.rideYaw) * pushStance);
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
    partialRotation.premultiply(parentInverse.copy(parentRotation).invert()).multiply(parentRotation);
    joint.quaternion.premultiply(partialRotation);
  };
  const lookForward = (headDip) => {
    joints.head.getWorldQuaternion(rotation);
    from.copy(headForward).applyQuaternion(rotation).normalize();
    manualPivot.getWorldQuaternion(modelRotation);
    to.set(0, -headDip, -1).normalize().applyQuaternion(modelRotation);
    rotation.setFromUnitVectors(from, to);
    partialRotation.identity().slerp(rotation, c.headLookForward);
    joints.head.parent.getWorldQuaternion(parentRotation);
    partialRotation.premultiply(parentInverse.copy(parentRotation).invert()).multiply(parentRotation);
    joints.head.quaternion.premultiply(partialRotation);
  };
  const turnTorso = (joint, amount) => {
    manualPivot.getWorldQuaternion(modelRotation);
    to.copy(boardUp).applyQuaternion(modelRotation);
    rotation.setFromAxisAngle(to, amount);
    joint.parent.getWorldQuaternion(parentRotation);
    rotation.premultiply(parentInverse.copy(parentRotation).invert()).multiply(parentRotation);
    joint.quaternion.premultiply(rotation);
    model.updateWorldMatrix(true, true);
  };
  return {
    root,
    reset() {
      crouch = c.baseCrouch;
      lean = 0;
      pushStance = 0;
      boostPose = 0;
      olliePose = 0;
      takeoffTime = 0;
      wasGrounded = true;
      ollieStrength = 0;
      airTime = 0;
      landTime = 0;
      boardPitch = 0;
      ollieActive = false;
      armBlend = 0;
    },
    update(dt, time, player, input = {}) {
      for (const pose of bindPose) {
        pose.joint.position.copy(pose.position);
        pose.joint.quaternion.copy(pose.quaternion);
      }
      mixer.update(dt);
      joints.leftArm.position.y *= c.shoulderWidth;
      joints.rightArm.position.y *= c.shoulderWidth;

      const airborne = !player.grounded;
      const charging = player.charging && player.grounded;
      const charge = charging ? Math.min(player.charge / config.physics.maxChargeTime, 1) : 0;
      const speed = Math.min(player.speed / config.physics.maxSpeed, 1);
      const verticalSpeed = player.verticalSpeed || 0;
      const airLift = airborne ? Math.min(Math.abs(verticalSpeed) / 3.5, 1) : 0;
      shirtDirection.set(0, 0, 1).applyQuaternion(root.getWorldQuaternion(modelRotation)).normalize();
      shirtWindDirection.copy(shirtDirection);
      if (airLift) shirtWindDirection.y += airLift * c.airWindLift;
      updateShirtWind(wind, dt, time, player.speed, shirtWindDirection, airLift);

      const balance = Math.sin(time * c.swayFrequency) * (c.idleSway + speed * c.speedSway);
      const manual = player.manual;
      const manualPitch = manual * (config.physics.manualPitch + Math.sin(time * c.manualSwayFrequency) * c.manualSway);
      const pushPhase = 1 - player.pushTimer / config.physics.pushInterval;
      const push = player.grounded && player.pushTimer > 0 ? Math.sin(Math.PI * pushPhase) : 0;
      const pushTarget = player.grounded && player.pushTimer > 0 ? 1 : 0;
      pushStance += (pushTarget - pushStance) * (1 - Math.exp(-c.pushStanceResponse * dt));
      const boostTarget = input.boost && player.grounded && !input.brake && !player.charging && player.pushTimer === 0 ? 1 : 0;
      boostPose += (boostTarget - boostPose) * (1 - Math.exp(-c.poseResponse * dt));
      olliePose += ((charging || airborne ? 1 : 0) - olliePose) * (1 - Math.exp(-c.poseResponse * dt));
      model.rotation.y = THREE.MathUtils.lerp(c.rideYaw, c.pushYaw, pushStance);

      if (wasGrounded && airborne && verticalSpeed > 0) {
        ollieStrength = THREE.MathUtils.clamp(player.ollieStrength ?? 0.6, 0, 1);
        ollieActive = true;
        takeoffTime = c.takeoffStretchTime * (0.7 + 0.5 * ollieStrength);
        airTime = 0;
      }
      if (!wasGrounded && player.grounded) {
        landTime = c.landingRecoverTime;
        ollieActive = false;
      }
      wasGrounded = player.grounded;
      if (airborne) airTime += dt;
      landTime = Math.max(0, landTime - dt);
      takeoffTime = Math.max(0, takeoffTime - dt);

      const timeToLand = airborne && verticalSpeed <= 0 && Number.isFinite(player.timeToLand)
        ? Math.max(0, player.timeToLand) : 1;
      const preLand = airborne && verticalSpeed <= 0
        ? 1 - THREE.MathUtils.smoothstep(timeToLand, 0, c.preLandWindow) : 0;
      // The ollie pose stays on for the whole flight: a short fade-in at takeoff,
      // a short fade-out just before contact.
      const apexFadeIn = THREE.MathUtils.smoothstep(airTime, c.apexFadeInStart, c.apexFadeInEnd);
      const apexFadeOut = verticalSpeed <= 0 && Number.isFinite(player.timeToLand)
        ? THREE.MathUtils.smoothstep(timeToLand, c.apexFadeOutStart, c.apexFadeOutEnd) : 1;
      const apex = airborne && ollieActive ? apexFadeIn * apexFadeOut : 0;
      // Arms ease into the pose smoothly at the start of the jump.
      armBlend += (apex - armBlend) * (1 - Math.exp(-c.apexArmResponse * dt));
      const armPoseBlend = armBlend;

      let targetCrouch;
      if (takeoffTime > 0) {
        targetCrouch = 0;
      } else if (airborne) {
        const rise = THREE.MathUtils.clamp(verticalSpeed / 3.5, 0, 1);
        const fall = THREE.MathUtils.clamp(-verticalSpeed / 3.5, 0, 1);
        targetCrouch = Math.max(c.airMinCrouch, c.airCrouch + ollieStrength * c.airStrengthCrouch
          - rise * c.airRiseExtension + fall * c.airFallTuck + preLand * c.preLandCrouch + apex * c.apexTuck);
      } else {
        targetCrouch = c.baseCrouch + speed * c.speedCrouch + (input.brake ? c.brakeCrouch : 0) +
          Math.abs(player.turn) * speed * c.turnCrouch + charge * c.chargeCrouch +
          player.landing * c.landingCrouch + manual * c.manualCrouch + boostPose * c.boostCrouch +
          push * (c.pushCrouch + speed * c.pushSpeedCrouch) +
          (landTime > 0 ? c.landingBounce * landTime / c.landingRecoverTime : 0);
      }
      const response = takeoffTime > 0 ? c.takeoffResponse : airborne ? c.airResponse : c.poseResponse;
      crouch += (targetCrouch - crouch) * (1 - Math.exp(-response * dt));

      let targetBoardPitch = 0;
      if (charging) targetBoardPitch = charge * c.chargeBoardPitch;
      else if (takeoffTime > 0) targetBoardPitch = c.popBoardPitch * (0.6 + 0.5 * ollieStrength);
      else if (airborne) targetBoardPitch = (THREE.MathUtils.clamp(verticalSpeed / 2.5, 0, 1) * c.airRiseBoardPitch +
        apex * c.apexBoardPitch + THREE.MathUtils.clamp(-verticalSpeed / 3, 0, 1) * c.airFallBoardPitch -
        preLand * c.preLandBoardPitch) * (0.6 + 0.4 * ollieStrength);
      else if (landTime > 0) targetBoardPitch = -c.landingBoardPitch * landTime / c.landingRecoverTime;
      boardPitch += (targetBoardPitch - boardPitch) * (1 - Math.exp(-c.boardPitchResponse * dt));
      manualPivot.rotation.x = manualPitch + boardPitch;

      const targetLean = player.turn * c.turnLean * speed + balance;
      lean += (targetLean - lean) * (1 - Math.exp(-c.poseResponse * dt));
      body.rotation.z = lean - charge * c.chargeForwardLean;
      body.rotation.x = c.torsoPitch - manual * c.manualPitch - push * c.pushForwardPitch -
        boostPose * c.boostForwardPitch - apex * c.apexBodyPitch;
      body.position.y = config.physics.boardHeight - crouch;
      body.position.x = pushStance * c.pushWeightSide;
      body.position.z = -0.3 - pushStance * c.pushWeightForward + boostPose * c.boostWeightRear +
        charge * c.chargeWeightShift - apex * c.apexWeightForward;
      joints.spine.rotateX(c.spinePitch - charge * c.spineCharge - manual * c.spineManual +
        (airborne ? c.ollieSpinePitch : 0) + apex * c.apexSpinePitch);
      const ollieArm = olliePose * c.ollieArmSpread;
      joints.leftArm.rotateZ(-c.armRest - speed * c.armSpeed - player.turn * c.armTurn + balance + ollieArm);
      joints.rightArm.rotateZ(c.armRest + speed * c.armSpeed - player.turn * c.armTurn + balance - ollieArm);
      const armSwing = (airborne || takeoffTime > 0 ? c.ollieArmSwing : 0) + charge * c.chargeArmSwing;
      joints.leftArm.rotateX(push * c.pushArm - armSwing);
      joints.rightArm.rotateX(push * c.pushArm + armSwing);
      joints.leftElbow.rotateZ(-armPoseBlend * c.apexElbowBend - charge * c.chargeElbowBend);
      joints.rightElbow.rotateZ(armPoseBlend * c.apexElbowBend * 0.7 + charge * c.chargeElbowBend);
      if (armPoseBlend > 0) {
        // The idle GLB clip rewrites the arms every frame, so blend to an absolute
        // bind-pose rotation instead of stacking deltas on top of it.
        for (const [joint, twistZ, twistX] of [
          [joints.leftArm, c.apexArmZ, -c.apexArmX],
          [joints.rightArm, c.apexArmZRight, c.apexArmX],
        ]) {
          armTarget.copy(armBind.get(joint))
            .multiply(armTwistZ.setFromAxisAngle(axisZ, twistZ))
            .multiply(armTwistX.setFromAxisAngle(axisX, twistX));
          joint.quaternion.slerp(armTarget, armPoseBlend);
        }
      }

      model.updateWorldMatrix(true, true);
      const torsoYaw = THREE.MathUtils.lerp(c.rideTorsoYaw, c.pushTorsoYaw, pushStance);
      turnTorso(joints.lowerSpine, torsoYaw * 0.5);
      if (apex > 0) joints.lowerSpine.rotateX(apex * c.apexHipFlex);
      turnTorso(joints.spine, torsoYaw * 0.5);
      const headDip = Math.max(olliePose * c.ollieHeadDip - Math.min(airTime, 0.4) * c.airHeadLift,
        boostPose * c.boostHeadDip);
      lookForward(headDip);
      model.updateWorldMatrix(true, true);
      if (manual > 0) {
        balanceArm(joints.leftArm, joints.leftElbow, 1, manual * c.manualArmBalance);
        balanceArm(joints.rightArm, joints.rightElbow, -1, manual * c.manualArmBalance);
        model.updateWorldMatrix(true, true);
      }
      placeFoot(joints.leftThigh, joints.leftCalf, joints.leftFoot, c.frontTruck, null, -apex * c.apexKneeBias);
      placeFoot(joints.rightThigh, joints.rightCalf, joints.rightFoot, c.rearTruck,
        push > 0 ? pushFootOffset(pushPhase, pushOffsetSample) : null, apex * c.apexKneeBias * 0.6);
    },
  };
}
