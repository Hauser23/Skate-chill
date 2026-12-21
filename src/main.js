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
import { createMusicPlayer } from './music.js';
import { createInputState } from './controls.js';
import { createTouchGestures } from './touch-gestures.js';
import { createTouchJoystick } from './touch-joystick.js';
import { createRenderQuality } from './render-quality.js';
import './style.css';

const container = document.querySelector('#game');
const speedLabel = document.querySelector('#speed');
const error = document.querySelector('#error');
const preloader = document.querySelector('#preloader');
const minPreloaderDelay = new Promise((resolve) => setTimeout(resolve, 700));
let preloaderDismissed = false;
let preloaderVisible = true;

function hidePreloader() {
  if (!preloader || preloaderDismissed) return;
  preloaderDismissed = true;
  minPreloaderDelay.then(() => {
    preloader.classList.add('is-hidden');
    preloaderVisible = false;
    setTimeout(() => { preloader.hidden = true; }, 400);
  });
}

createMusicPlayer();
startGame().catch((cause) => {
  console.error('No se pudo iniciar Skate Chill:', cause);
  error.textContent = 'No se pudo iniciar el juego o cargar sus recursos locales. Comprueba WebGL y vuelve a cargar la página.';
  error.hidden = false;
  hidePreloader();
});

async function startGame() {
  const scene = new THREE.Scene();
  const mobile = window.matchMedia('(pointer: coarse)').matches;
  const quality = createRenderQuality(mobile, window.devicePixelRatio);
  // En móvil DPR suele ser 3 y el adaptativo tarda un par de segundos en bajar a 2.
  // Arrancamos directamente en 1.5: ~44% menos píxeles desde el primer frame.
  const maxMobileRatio = 1.5;
  const effectiveRatio = (ratio) => (mobile ? Math.min(ratio, maxMobileRatio) : ratio);
  // El composer ya renderiza a sus propios targets: el MSAA del framebuffer por defecto
  // es coste desperdiciado, especialmente en móvil.
  const renderer = new THREE.WebGLRenderer({ antialias: !mobile, powerPreference: 'high-performance' });
  renderer.setPixelRatio(effectiveRatio(quality.pixelRatio));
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
  oceanVideo.addEventListener('error', () => {
    console.warn('El fondo animado no está disponible; se mantiene la escena estática.');
  }, { once: true });
  oceanVideo.load();
  const gltfLoader = new GLTFLoader();
  const textureLoader = new THREE.TextureLoader();
  // El vídeo se descarga en paralelo pero NO bloquea el arranque: la VideoTexture
  // se actualiza sola cuando llega el primer frame.
  const [sky, asphalt, ground, nightSky, moonTex, person, board] = await Promise.all([
    new HDRLoader().loadAsync(assetUrl('coastal-sunset.hdr')),
    textureLoader.loadAsync(assetUrl('street-asphalt-dark.jpg?v=4')),
    textureLoader.loadAsync(assetUrl('dry-ground.jpg')),
    textureLoader.loadAsync(assetUrl('galaxia_noche.webp')),
    textureLoader.loadAsync(assetUrl('luna.webp')),
    gltfLoader.loadAsync(assetUrl('person.glb')),
    gltfLoader.loadAsync(assetUrl('skateboard.glb')),
  ]);
  const ocean = new THREE.VideoTexture(oceanVideo);
  oceanVideo.play().catch((cause) => {
    console.warn('El fondo animado espera una interacción:', cause);
    document.querySelector('#welcome-video-status').textContent = 'Pulsa empezar para activar el fondo animado.';
  });
  ocean.colorSpace = THREE.SRGBColorSpace;
  ocean.wrapS = THREE.MirroredRepeatWrapping;
  for (const map of [asphalt, ground]) {
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = map.wrapT = map === asphalt ? THREE.MirroredRepeatWrapping : THREE.RepeatWrapping;
    map.anisotropy = Math.min(mobile ? 4 : 8, renderer.capabilities.getMaxAnisotropy());
  }
  nightSky.colorSpace = THREE.SRGBColorSpace;
  nightSky.wrapS = THREE.MirroredRepeatWrapping;
  nightSky.wrapT = THREE.ClampToEdgeWrapping;
  moonTex.colorSpace = THREE.SRGBColorSpace;
  const wind = createWind();
  const world = createWorld(scene, { sky, asphalt, ground, ocean, nightSky, moonTex, mobile });
  const sampleGround = world.sampleGround;
  const player = new SkatePhysics(sampleGround);
  const skater = createSkater(person, board, wind);
  scene.add(skater.root);
  const cameraFov = THREE.MathUtils.radToDeg(2 * Math.atan(
    Math.tan(THREE.MathUtils.degToRad(config.camera.fov) * 0.5) * (1 + config.camera.planetCurvature),
  ));
  // Al quitar el resize artificial hay que aplicar aquí la corrección de FOV
  // según el aspecto (importante en móvil, donde la pantalla es vertical).
  const fovForAspect = (aspect) => Math.min(100, THREE.MathUtils.radToDeg(2 * Math.atan(
    Math.tan(THREE.MathUtils.degToRad(cameraFov) * 0.5) * Math.max(1, 1.4 / aspect),
  )));
  const camera = new THREE.PerspectiveCamera(
    fovForAspect(window.innerWidth / window.innerHeight), window.innerWidth / window.innerHeight, 0.1, 1200,
  );
  // En móvil la cámara se baja y se acerca: desde arriba el patinador se ve pequeño.
  const cameraConfig = mobile
    ? { ...config.camera, height: 1.8, distance: 3.6, lookAhead: 7.5, lookHeight: 0.12 }
    : config.camera;
  const boostEffects = createBoostEffects(scene);
  const composer = new EffectComposer(renderer);
  composer.renderTarget1.samples = mobile ? 2 : 4;
  composer.renderTarget2.samples = mobile ? 2 : 4;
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
  if (!mobile) composer.addPass(crt);
  const cameraHeading = { value: 0 };
  const target = new THREE.Vector3();
  const cameraPosition = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const normal = new THREE.Vector3();
  let playing = false;
  let playTime = 0;
  const controls = createInputState(player, reset);
  const gestures = createTouchGestures(controls, () => window.innerWidth);
  const input = controls.input;
  const demoInput = { push: true, brake: false, left: false, right: false, manual: false, boost: false };
  const keyMap = {
    KeyW: 'push', KeyS: 'brake', KeyA: 'left', KeyD: 'right', KeyM: 'manual',
    ShiftLeft: 'boost', ShiftRight: 'boost', Space: 'ollie', KeyR: 'reset'
  };
  const pointers = new Map();
  const touchButtons = document.querySelectorAll('.touch-controls [data-action]');
  const joystickElement = document.querySelector('.touch-joystick');
  const joystickKnob = document.querySelector('.touch-joystick-knob');
  const joystick = joystickElement && joystickKnob
    ? createTouchJoystick(joystickElement, joystickKnob, controls, () => playing)
    : null;
  const startButton = document.querySelector('#start');

  function reset() {
    gestures.clear();
    player.reset();
    skater.reset();
    boostEffects.reset();
    playTime = 0;
    world.setNight(0);
    cameraHeading.value = 0;
    updateCamera(1, true);
  }

  window.addEventListener('keydown', (event) => {
    if (!playing) return;
    if (event.target instanceof Element && event.target.closest('button, a, input, select, textarea, [contenteditable="true"]')
      && (event.code === 'Space' || event.code === 'Enter')) return;
    if (!(event.code in keyMap)) return;
    event.preventDefault();
    controls.press(keyMap[event.code], `key:${event.code}`);
  });
  window.addEventListener('keyup', (event) => {
    if (event.code in keyMap) controls.release(keyMap[event.code], `key:${event.code}`);
  });
  for (const button of touchButtons) {
    button.addEventListener('keydown', (event) => {
      if (!playing || !['Space', 'Enter'].includes(event.code)) return;
      event.preventDefault();
      if (['manual', 'boost', 'brake'].includes(button.dataset.action)) gestures.stopDrive();
      controls.press(button.dataset.action, `button:${event.code}`);
      button.dataset.pressed = 'true';
    });
    button.addEventListener('keyup', (event) => {
      if (!['Space', 'Enter'].includes(event.code)) return;
      event.preventDefault();
      controls.release(button.dataset.action, `button:${event.code}`);
      button.dataset.pressed = String([...pointers.values()].includes(button));
    });
    button.addEventListener('blur', () => {
      controls.release(button.dataset.action, 'button:Space', true);
      controls.release(button.dataset.action, 'button:Enter', true);
      button.dataset.pressed = String([...pointers.values()].includes(button));
    });
    button.addEventListener('pointerdown', (event) => {
      if (!playing || event.button !== 0 || pointers.has(event.pointerId)) return;
      event.preventDefault();
      if (['manual', 'boost', 'brake'].includes(button.dataset.action)) gestures.stopDrive();
      button.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, button);
      button.dataset.pressed = 'true';
      controls.press(button.dataset.action, `pointer:${event.pointerId}`);
    });
    const release = (event, cancelled) => {
      if (pointers.get(event.pointerId) !== button) return;
      pointers.delete(event.pointerId);
      button.dataset.pressed = String([...pointers.values()].includes(button));
      controls.release(button.dataset.action, `pointer:${event.pointerId}`, cancelled);
    };
    button.addEventListener('pointerup', (event) => release(event, false));
    button.addEventListener('pointercancel', (event) => release(event, true));
    button.addEventListener('lostpointercapture', (event) => release(event, true));
  }
  function clearControls() {
    pointers.clear();
    for (const button of touchButtons) button.dataset.pressed = 'false';
    joystick?.clear();
    gestures.clear();
    controls.clear();
  }
  const canvas = renderer.domElement;
  canvas.addEventListener('pointerdown', (event) => {
    if (!playing || event.pointerType !== 'touch') return;
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    gestures.start(event);
  });
  canvas.addEventListener('pointerup', (event) => {
    if (event.pointerType === 'touch') gestures.end(event);
  });
  canvas.addEventListener('pointercancel', (event) => gestures.cancel(event));
  canvas.addEventListener('lostpointercapture', (event) => gestures.cancel(event));
  window.addEventListener('blur', clearControls);
  document.addEventListener('visibilitychange', () => {
    quality.reset();
    if (document.hidden) clearControls();
  });
  startButton.addEventListener('click', () => {
    oceanVideo.play().catch((cause) => {
      console.error('No se pudo reproducir el fondo del océano:', cause);
      error.textContent = 'No se pudo reproducir el fondo del océano. El juego seguirá disponible.';
      error.hidden = false;
    });
    playing = true;
    clearControls();
    player.setStartSpeed();
    document.body.classList.add('playing');
    document.querySelector('#welcome').hidden = true;
    startButton.blur();
  }, { once: true });
  let lastWidth = window.innerWidth;
  let lastHeight = window.innerHeight;
  let resizeTimer = null;
  function applyViewportSize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    if (width === lastWidth && height === lastHeight) return;
    lastWidth = width;
    lastHeight = height;
    camera.aspect = width / height;
    camera.fov = fovForAspect(camera.aspect);
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
    composer.setSize(width, height);
    planet.uniforms.aspect.value = camera.aspect;
    crt.uniforms.resolution.value.set(width, height);
  }
  window.addEventListener('resize', () => {
    // La barra de URL móvil dispara resize constantemente: se ignora si el tamaño
    // no cambió y se agrupan los cambios para no realojar render targets a cada evento.
    if (window.innerWidth === lastWidth && window.innerHeight === lastHeight) return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(applyViewportSize, 120);
  });

  function updateCamera(dt, instant = false) {
    const c = cameraConfig;
    const angleDelta = Math.atan2(Math.sin(player.heading - cameraHeading.value), Math.cos(player.heading - cameraHeading.value));
    cameraHeading.value += angleDelta * (instant ? 1 : 1 - Math.exp(-c.directionResponse * dt));
    const groundHeight = sampleGround(player.x, player.z).height;
    const jumpHeight = Math.max(0, player.y - groundHeight - config.physics.boardHeight);
    const forwardLead = instant ? 0 : player.speed / c.followResponse;
    const slope = (-player.normal.x * Math.sin(player.heading) - player.normal.z * Math.cos(player.heading)) /
      Math.max(player.normal.y, config.physics.minGroundNormalY);
    cameraPosition.set(
      player.x + Math.sin(cameraHeading.value) * c.distance - Math.sin(player.heading) * forwardLead,
      groundHeight + c.height + jumpHeight * c.jumpFollow - forwardLead * slope,
      player.z + Math.cos(cameraHeading.value) * c.distance - Math.cos(player.heading) * forwardLead,
    );
    if (!instant) cameraPosition.y -= (player.landing || 0) * c.landingPunch;
    camera.position.lerp(cameraPosition, instant ? 1 : 1 - Math.exp(-c.followResponse * dt));
    const airborneLead = player.grounded ? 0 : THREE.MathUtils.clamp(player.verticalSpeed / 4, -1, 1) * c.jumpLook;
    target.set(
      player.x - Math.sin(cameraHeading.value) * c.lookAhead,
      player.y + c.lookHeight + airborneLead,
      player.z - Math.cos(cameraHeading.value) * c.lookAhead,
    );
    camera.lookAt(target);
  }

  reset();
  startButton.disabled = false;
  // compile() bloquea el hilo principal compilando todas las variantes de shader
  // (ropa, viento, sombras...). compileAsync reparte ese trabajo sin congelar el inicio.
  await renderer.compileAsync(scene, camera);
  startButton.textContent = 'Empezar el paseo';
  let lastTime = performance.now();
  let firstFrame = true;
  let lastSpeed = -1;
  function frame(now) {
    const rawElapsed = (now - lastTime) / 1000;
    const elapsed = Math.min(rawElapsed, 0.05);
    lastTime = now;
    let remaining = elapsed;
    while (remaining > 0) {
      const dt = Math.min(remaining, config.physics.maxStep);
      player.step(dt, playing ? input : demoInput);
      remaining -= dt;
    }

    skater.root.position.set(player.x, player.y, player.z);
    normal.set(player.normal.x, player.normal.y, player.normal.z).normalize();
    skater.root.quaternion.setFromUnitVectors(up, normal);
    skater.root.rotateY(player.heading);
    const time = now / 1000;
    wind.time.value = time;
    crt.uniforms.time.value = time;
    skater.update(elapsed, time, player, playing ? input : demoInput);
    updateCamera(elapsed);
    boostEffects.update(elapsed, time, player, input, camera, renderer.getPixelRatio());
    if (playing) {
      playTime += Math.min(rawElapsed, 0.25);
      // Ciclo de 102 s: 32 s día, 10 s ocaso, 8 s sin sol ni luna, 10 s salida de luna, 32 s noche, 10 s amanecer.
      const ease = (u) => 0.5 - 0.5 * Math.cos(Math.PI * THREE.MathUtils.clamp(u, 0, 1));
      const cycle = playTime % 102;
      let night = 0, sunSet = 0, moonRise = 0;
      if (cycle < 32) {
        night = 0; sunSet = 0; moonRise = 0;
      } else if (cycle < 42) {
        const k = ease((cycle - 32) / 10);
        night = k * 0.65; sunSet = k; moonRise = 0;
      } else if (cycle < 50) {
        const k = ease((cycle - 42) / 8);
        night = 0.65 + k * 0.23; sunSet = 1; moonRise = 0;
      } else if (cycle < 60) {
        const k = ease((cycle - 50) / 10);
        night = 0.88 + k * 0.12; sunSet = 1; moonRise = k;
      } else if (cycle < 92) {
        night = 1; sunSet = 1; moonRise = 1;
      } else {
        const k = ease((cycle - 92) / 10);
        night = 1 - k; sunSet = 1 - k; moonRise = 1 - k;
      }
      world.setNight(night, sunSet, moonRise);
    }
    world.update(player.x, player.y, player.z, time, camera);
    world.updateLensFlare(camera);
    const kmh = String(Math.round(player.speed * 3.6));
    if (kmh !== lastSpeed) {
      speedLabel.textContent = kmh;
      lastSpeed = kmh;
    }
    // Mientras el preloader tapa la pantalla no tiene sentido pagar un frame
    // completo con desenfoque a pantalla completa por detrás.
    if (firstFrame || !preloaderVisible) composer.render();
    const pixelRatio = quality.sample(now);
    if (pixelRatio !== null) {
      const ratio = effectiveRatio(pixelRatio);
      renderer.setPixelRatio(ratio);
      composer.setPixelRatio(ratio);
    }
    if (firstFrame) {
      container.classList.add('ready');
      firstFrame = false;
      hidePreloader();
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

