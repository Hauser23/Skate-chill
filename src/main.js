import * as THREE from 'three';
import { config } from './config.js';
import { SkatePhysics } from './physics.js';
import { createWorld } from './world.js';
import './style.css';

const container = document.querySelector('#game');
const speedLabel = document.querySelector('#speed');
const speedFill = document.querySelector('#speed-fill');
const error = document.querySelector('#error');

try {
  startGame();
} catch (cause) {
  console.error('No se pudo iniciar Skate Chill:', cause);
  error.textContent = 'No se pudo iniciar el juego. Comprueba que tu navegador admite WebGL y vuelve a cargar la página.';
  error.hidden = false;
}

function startGame() {
  const scene = new THREE.Scene();
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  container.appendChild(renderer.domElement);

  const sampleGround = createWorld(scene);
  const player = new SkatePhysics(sampleGround);
  const skater = createSkater();
  scene.add(skater.root);
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(1, 24),
    new THREE.MeshBasicMaterial({ color: '#302b2d', transparent: true, opacity: 0.25, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.set(0.55, 1.8, 1);
  scene.add(shadow);
  const camera = new THREE.PerspectiveCamera(config.camera.fov, window.innerWidth / window.innerHeight, 0.1, 1200);
  const cameraHeading = { value: 0 };
  const target = new THREE.Vector3();
  const cameraPosition = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const normal = new THREE.Vector3();
  const input = { push: false, brake: false, left: false, right: false };
  const held = new Set();
  const keyMap = { KeyW: 'push', KeyS: 'brake', KeyA: 'left', KeyD: 'right' };

  function reset() {
    player.reset();
    cameraHeading.value = 0;
    updateCamera(1, true);
  }

  window.addEventListener('keydown', (event) => {
    if (event.code in keyMap || ['Space', 'KeyR'].includes(event.code)) event.preventDefault();
    if (held.has(event.code)) return;
    held.add(event.code);
    if (event.code in keyMap) input[keyMap[event.code]] = true;
    if (event.code === 'Space') player.startCharge();
    if (event.code === 'KeyR') reset();
  });
  window.addEventListener('keyup', (event) => {
    held.delete(event.code);
    if (event.code in keyMap) input[keyMap[event.code]] = false;
    if (event.code === 'Space') player.releaseCharge();
  });
  window.addEventListener('blur', () => {
    held.clear();
    Object.keys(input).forEach((key) => { input[key] = false; });
    player.charging = false;
    player.charge = 0;
  });
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  function updateCamera(dt, instant = false) {
    const c = config.camera;
    const angleDelta = Math.atan2(Math.sin(player.heading - cameraHeading.value), Math.cos(player.heading - cameraHeading.value));
    cameraHeading.value += angleDelta * (instant ? 1 : 1 - Math.exp(-c.directionResponse * dt));
    const groundHeight = sampleGround(player.x, player.z).height;
    const jumpHeight = Math.max(0, player.y - groundHeight - config.physics.boardHeight);
    cameraPosition.set(
      player.x + Math.sin(cameraHeading.value) * c.distance,
      groundHeight + c.height + jumpHeight * c.jumpFollow,
      player.z + Math.cos(cameraHeading.value) * c.distance,
    );
    camera.position.lerp(cameraPosition, instant ? 1 : 1 - Math.exp(-c.followResponse * dt));
    target.set(
      player.x - Math.sin(cameraHeading.value) * c.lookAhead,
      player.y + c.lookHeight,
      player.z - Math.cos(cameraHeading.value) * c.lookAhead,
    );
    camera.lookAt(target);
  }

  reset();
  let lastTime = performance.now();
  function frame(now) {
    const elapsed = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    let remaining = elapsed;
    while (remaining > 0) {
      const dt = Math.min(remaining, config.physics.maxStep);
      player.step(dt, input);
      remaining -= dt;
    }

    skater.root.position.set(player.x, player.y, player.z);
    normal.set(player.normal.x, player.normal.y, player.normal.z).normalize();
    skater.root.quaternion.setFromUnitVectors(up, normal);
    skater.root.rotateY(player.heading);
    const groundHeight = sampleGround(player.x, player.z).height;
    shadow.position.set(player.x, groundHeight + 0.025, player.z + 0.5);
    shadow.material.opacity = 0.25 / (1 + Math.max(0, player.y - groundHeight - config.physics.boardHeight));
    skater.body.rotation.z = -player.turn * 0.12;
    const crouch = player.charging ? player.charge / config.physics.maxChargeTime : 0;
    skater.body.position.y = -0.18 * crouch - 0.12 * player.landing;
    skater.body.scale.y = 1 - 0.13 * crouch - 0.08 * player.landing;
    updateCamera(elapsed);
    const kmh = Math.round(player.speed * 3.6);
    speedLabel.textContent = String(kmh).padStart(2, '0');
    speedFill.style.width = `${player.speed / config.physics.maxSpeed * 100}%`;
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

function createSkater() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  const material = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.9 });
  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.12, 1.8), material('#4a3634'));
  root.add(deck);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.61, 0.025, 1.7), material('#333b3d'));
  grip.position.y = 0.07;
  root.add(grip);
  const wheels = material('#e4bf87');
  for (const x of [-0.37, 0.37]) {
    for (const z of [-0.58, 0.58]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.1, 12), wheels);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(x, -0.08, z);
      root.add(wheel);
    }
  }
  root.add(body);
  const pants = material('#4d5a5a');
  const shirt = material('#e4c5a5');
  const skin = material('#b87f65');
  for (const x of [-0.2, 0.2]) {
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.58, 4, 8), pants);
    leg.position.set(x, 0.55, 0);
    body.add(leg);
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.13, 0.44), material('#e7d4be'));
    shoe.position.set(x, 0.16, -0.04);
    body.add(shoe);
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.6, 4, 8), skin);
    arm.position.set(x * 2.1, 1.36, 0);
    arm.rotation.z = x * -0.35;
    body.add(arm);
  }
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.36, 0.58, 6, 12), shirt);
  torso.position.y = 1.48;
  body.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), skin);
  head.position.y = 2.18;
  body.add(head);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.245, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58), material('#403536'));
  hair.position.y = 2.23;
  body.add(hair);
  return { root, body };
}
