import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { config } from './config.js';
import { SkatePhysics } from './physics.js';
import { createWorld } from './world.js';
import { createSkater } from './skater.js';
import { createWind } from './wind.js';
import { createBoostEffects } from './boost-effects.js';
import './style.css';

const container = document.querySelector('#game');
const speedLabel = document.querySelector('#speed');
const speedFill = document.querySelector('#speed-fill');
const moveStatus = document.querySelector('#move-status');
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
  const oceanVideo = document.createElement('video');
  oceanVideo.muted = true;
  oceanVideo.loop = true;
  oceanVideo.playsInline = true;
  oceanVideo.preload = 'auto';
  oceanVideo.src = assetUrl('ocean-sunset.mp4');
  const oceanReady = new Promise((resolve, reject) => {
    oceanVideo.addEventListener('loadeddata', resolve, { once: true });
    oceanVideo.addEventListener('error', () => reject(new Error('No se pudo cargar el video local del océano.')), { once: true });
  });
  oceanVideo.load();
  const gltfLoader = new GLTFLoader();
  const textureLoader = new THREE.TextureLoader();
  const [sky, asphalt, ground, person, board] = await Promise.all([
    new HDRLoader().loadAsync(assetUrl('coastal-sunset.hdr')),
    textureLoader.loadAsync(assetUrl('asphalt.jpg')),
    textureLoader.loadAsync(assetUrl('dry-ground.jpg')),
    gltfLoader.loadAsync(assetUrl('person.glb')),
    gltfLoader.loadAsync(assetUrl('skateboard.glb')),
    oceanReady,
  ]);
  await oceanVideo.play();
  const ocean = new THREE.VideoTexture(oceanVideo);
  ocean.colorSpace = THREE.SRGBColorSpace;
  ocean.wrapS = THREE.MirroredRepeatWrapping;
  for (const map of [asphalt, ground]) {
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }
  const wind = createWind();
  const world = createWorld(scene, { sky, asphalt, ground, ocean });
  const sampleGround = world.sampleGround;
  const player = new SkatePhysics(sampleGround);
  const skater = createSkater(person, board, wind);
  scene.add(skater.root);
  const cameraFov = THREE.MathUtils.radToDeg(2 * Math.atan(
    Math.tan(THREE.MathUtils.degToRad(config.camera.fov) * 0.5) * (1 + config.camera.planetCurvature),
  ));
  const camera = new THREE.PerspectiveCamera(cameraFov, window.innerWidth / window.innerHeight, 0.1, 1200);
  const boostEffects = createBoostEffects(scene);
  const composer = new EffectComposer(renderer);
  composer.renderTarget1.samples = 4;
  composer.renderTarget2.samples = 4;
  composer.addPass(new RenderPass(scene, camera));
  const planet = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      curvature: { value: config.camera.planetCurvature },
      aspect: { value: camera.aspect },
    },
    vertexShader: `varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `uniform sampler2D tDiffuse;
      uniform float curvature;
      uniform float aspect;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float radiusSquared = (p.x * p.x * aspect * aspect + p.y * p.y) / (aspect * aspect + 1.0);
        vec2 sampleUv = 0.5 + 0.5 * p * (1.0 + curvature * radiusSquared) / (1.0 + curvature);
        gl_FragColor = texture2D(tDiffuse, sampleUv);
      }`,
  });
  composer.addPass(planet);
  composer.addPass(new OutputPass());
  const crt = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      strength: { value: config.camera.crtStrength },
      resolution: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) },
      time: { value: 0 },
    },
    vertexShader: `varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `uniform sampler2D tDiffuse;
      uniform float strength;
      uniform vec2 resolution;
      uniform float time;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        vec2 curved = p * (1.0 + strength * 0.025 * dot(p, p));
        vec2 uv = curved * 0.5 + 0.5;
        if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
          gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
          return;
        }
        float tracking = smoothstep(0.94, 0.995, sin(uv.y * 19.0 - time * 0.7));
        float trackingShift = sin(uv.y * 120.0 + time * 1.8);
        uv.x = clamp(uv.x + trackingShift * tracking * strength * 0.003, 0.0, 1.0);
        float fringe = strength * 0.8 / resolution.x;
        vec3 color = vec3(texture2D(tDiffuse, uv + vec2(fringe, 0.0)).r,
          texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - vec2(fringe, 0.0)).b);
        float scanline = 0.5 + 0.5 * cos(uv.y * min(resolution.y * 0.5, 360.0) * 6.2831853);
        color *= 1.0 - strength * 0.18 * scanline;
        color *= 1.0 - strength * 0.16 * tracking;
        float vignette = clamp(1.0 - 0.24 * dot(curved, curved), 0.0, 1.0);
        color *= mix(1.0, vignette, strength);
        gl_FragColor = vec4(color, 1.0);
      }`,
  });
  composer.addPass(crt);
  const cameraHeading = { value: 0 };
  const target = new THREE.Vector3();
  const cameraPosition = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const normal = new THREE.Vector3();
  const input = { push: false, brake: false, left: false, right: false, manual: false, boost: false };
  const held = new Set();
  const keyMap = { KeyW: 'push', KeyS: 'brake', KeyA: 'left', KeyD: 'right', KeyM: 'manual', ShiftLeft: 'boost', ShiftRight: 'boost' };

  function reset() {
    player.reset();
    boostEffects.reset();
    cameraHeading.value = 0;
    updateCamera(1, true);
  }

  window.addEventListener('keydown', (event) => {
    if (event.code in keyMap || ['Space', 'KeyR'].includes(event.code)) event.preventDefault();
    if (held.has(event.code)) return;
    held.add(event.code);
    if (event.code in keyMap) input[keyMap[event.code]] = true;
    if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') input.boost = true;
    if (event.code === 'Space') player.startCharge();
    if (event.code === 'KeyR') reset();
  });
  window.addEventListener('keyup', (event) => {
    held.delete(event.code);
    if (event.code in keyMap) input[keyMap[event.code]] = false;
    if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') input.boost = held.has('ShiftLeft') || held.has('ShiftRight');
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
    composer.setSize(window.innerWidth, window.innerHeight);
    planet.uniforms.aspect.value = camera.aspect;
    crt.uniforms.resolution.value.set(window.innerWidth, window.innerHeight);
  });

  function updateCamera(dt, instant = false) {
    const c = config.camera;
    const angleDelta = Math.atan2(Math.sin(player.heading - cameraHeading.value), Math.cos(player.heading - cameraHeading.value));
    cameraHeading.value += angleDelta * (instant ? 1 : 1 - Math.exp(-c.directionResponse * dt));
    const groundHeight = sampleGround(player.x, player.z).height;
    const jumpHeight = Math.max(0, player.y - groundHeight - config.physics.boardHeight);
    const forwardLead = player.speed / c.followResponse;
    const slope = (-player.normal.x * Math.sin(player.heading) - player.normal.z * Math.cos(player.heading)) /
      Math.max(player.normal.y, config.physics.minGroundNormalY);
    cameraPosition.set(
      player.x + Math.sin(cameraHeading.value) * c.distance - Math.sin(player.heading) * forwardLead,
      groundHeight + c.height + jumpHeight * c.jumpFollow - forwardLead * slope,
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
    const time = now / 1000;
    wind.time.value = time;
    crt.uniforms.time.value = time;
    skater.update(elapsed, time, player, input);
    updateCamera(elapsed);
    boostEffects.update(elapsed, time, player, input, camera, renderer.getPixelRatio());
    world.update(player.x, player.y, player.z, time, camera);
    world.updateLensFlare(camera);
    const kmh = Math.round(player.speed * 3.6);
    speedLabel.textContent = String(kmh).padStart(2, '0');
    speedFill.style.width = `${player.speed / config.physics.boostMaxSpeed * 100}%`;
    moveStatus.textContent = player.manual > 0.5 ? 'MANUAL' : input.boost ? 'IMPULSO EXTRA' : 'A TU PROPIO RITMO';
    composer.render();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
