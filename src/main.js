import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { config } from './config.js';
import { SkatePhysics } from './physics.js';
import { createWorld } from './world.js';
import { createSkater } from './skater.js';
import './style.css';

const container = document.querySelector('#game');
const speedLabel = document.querySelector('#speed');
const speedFill = document.querySelector('#speed-fill');
const error = document.querySelector('#error');

startGame().catch((cause) => {
  console.error('No se pudo iniciar Skate Chill:', cause);
  error.textContent = 'No se pudo iniciar el juego o cargar sus recursos locales. Comprueba WebGL y vuelve a cargar la página.';
  error.hidden = false;
});

async function startGame() {
  const scene = new THREE.Scene();
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const assetUrl = (file) => new URL(`assets/${file}`, document.baseURI).href;
  const gltfLoader = new GLTFLoader();
  const textureLoader = new THREE.TextureLoader();
  const [sky, asphalt, ground, person, board] = await Promise.all([
    new HDRLoader().loadAsync(assetUrl('coastal-sunset.hdr')),
    textureLoader.loadAsync(assetUrl('asphalt.jpg')),
    textureLoader.loadAsync(assetUrl('dry-ground.jpg')),
    gltfLoader.loadAsync(assetUrl('person.glb')),
    gltfLoader.loadAsync(assetUrl('skateboard.glb')),
  ]);
  for (const map of [asphalt, ground]) {
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }
  const world = createWorld(scene, { sky, asphalt, ground });
  const sampleGround = world.sampleGround;
  const player = new SkatePhysics(sampleGround);
  const skater = createSkater(person, board);
  scene.add(skater.root);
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
    const forwardLead = player.speed / c.followResponse;
    cameraPosition.set(
      player.x + Math.sin(cameraHeading.value) * c.distance - Math.sin(player.heading) * forwardLead,
      groundHeight + c.height + jumpHeight * c.jumpFollow,
      player.z + Math.cos(cameraHeading.value) * c.distance - Math.cos(player.heading) * forwardLead,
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
    world.update(player.x, player.y, player.z, now / 1000);
    skater.body.rotation.z = -player.turn * 0.12;
    const crouch = player.charging ? player.charge / config.physics.maxChargeTime : 0;
    skater.body.position.y = -0.18 * crouch - 0.12 * player.landing;
    skater.body.scale.y = 1 - 0.13 * crouch - 0.08 * player.landing;
    skater.mixer.update(elapsed);
    updateCamera(elapsed);
    const kmh = Math.round(player.speed * 3.6);
    speedLabel.textContent = String(kmh).padStart(2, '0');
    speedFill.style.width = `${player.speed / config.physics.maxSpeed * 100}%`;
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
