import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { addGrassWind } from './wind.js';
import { config } from './config.js';
import { CHUNK_LENGTH, chunkIndex, roadCenter, roadHeight } from './road.js';

const roadWidth = 12;
const segments = CHUNK_LENGTH * 2;

function updateGeometry(geometry, vertices, uvs, indices, colors) {
  const attributes = { position: vertices, uv: uvs };
  if (colors) attributes.color = colors;
  for (const [name, values] of Object.entries(attributes)) {
    const attribute = geometry.getAttribute(name);
    if (attribute) {
      attribute.array.set(values);
      attribute.needsUpdate = true;
    } else {
      geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, name === 'uv' ? 2 : 3));
    }
  }
  if (!geometry.index) geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function stripGeometry(left, right, zStart, zEnd, yOffset = 0, geometry = new THREE.BufferGeometry()) {
  const vertices = [], uvs = [], indices = [];
  for (let i = 0; i <= segments; i++) {
    const z = zStart + (zEnd - zStart) * i / segments;
    const x = roadCenter(z);
    for (const edge of [left, right]) {
      vertices.push(x + edge, roadHeight(z) + yOffset, z);
      uvs.push(edge / 5, z / 5);
    }
    if (i < segments) {
      const n = i * 2;
      indices.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
    }
  }
  return updateGeometry(geometry, vertices, uvs, indices);
}

function addStrip(scene, left, right, zStart, zEnd, material, offset) {
  const mesh = new THREE.Mesh(stripGeometry(left, right, zStart, zEnd, offset), material);
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

function makeSeaMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 } },
    transparent: true,
    depthWrite: false,
    vertexShader: `varying vec3 vWorld;
      varying float vShoreDistance;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        vShoreDistance = uv.x * 5.0 - 29.0;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `uniform float time;
      varying vec3 vWorld;
      varying float vShoreDistance;
      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
      }
      void main() {
        vec2 drift = vec2(time * 0.08, -time * 0.10);
        float ripples = noise(vWorld.xz * 0.18 + drift);
        float waves = sin(vWorld.z * 0.23 + vWorld.x * 0.17 + ripples * 3.0 + time * 0.55);
        waves += 0.5 * sin(vWorld.z * 0.57 - vWorld.x * 0.31 - time * 0.4);
        waves += 0.25 * sin(vWorld.z * 1.1 + vWorld.x * 0.62 + time * 0.8);
        float shimmer = pow(clamp(waves * 0.26 + 0.5, 0.0, 1.0), 6.0)
          * (0.25 + 0.75 * noise(vWorld.xz * 0.5 - drift));
        float distanceAhead = cameraPosition.z - vWorld.z;
        float reflection = exp(-abs(vWorld.x - cameraPosition.x - distanceAhead * 0.07 - 14.0) * 0.03);
        float distanceFade = smoothstep(0.0, 300.0, length(vWorld - cameraPosition));
        float offshore = smoothstep(0.0, 120.0, vShoreDistance);
        vec3 water = mix(vec3(0.025, 0.24, 0.22), vec3(0.025, 0.11, 0.15), offshore);
        water *= 0.9 + waves * 0.06;
        water += vec3(0.10, 0.19, 0.16) * shimmer;
        water += vec3(0.9, 0.48, 0.20) * reflection * (0.05 + shimmer * 0.7);
        water = mix(water, vec3(0.28, 0.25, 0.28), distanceFade * 0.55);
        float horizonFade = 1.0 - smoothstep(250.0, 390.0, length(vWorld - cameraPosition));
        gl_FragColor = vec4(water, horizonFade);
      }`,
  });
}

function seaGeometry(zStart, zEnd, geometry = new THREE.BufferGeometry()) {
  const vertices = [], uvs = [], indices = [];
  const rows = CHUNK_LENGTH / 2;
  for (let i = 0; i <= rows; i++) {
    const z = zStart + (zEnd - zStart) * i / rows;
    for (const distance of [29, 500]) {
      vertices.push(roadCenter(z) + distance, roadHeight(z) - 5.025, z);
      uvs.push(distance / 5, z / 5);
    }
    if (i < rows) {
      const n = i * 2;
      indices.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
    }
  }
  return updateGeometry(geometry, vertices, uvs, indices);
}

function makeSunGlow() {
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `varying vec2 vUv;
      void main() {
        vUv = uv - 0.5;
        vec4 center = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        center.xy += position.xy * 42.0;
        gl_Position = projectionMatrix * center;
      }`,
    fragmentShader: `varying vec2 vUv;
      void main() {
        float halo = exp(-length(vUv) * 9.0) * 0.28;
        float streak = exp(-abs(vUv.y) * 80.0 - abs(vUv.x) * 9.0) * 0.12;
        gl_FragColor = vec4(1.0, 0.58, 0.22, halo + streak);
      }`,
  }));
  glow.frustumCulled = false;
  return glow;
}

function makeLensFlare() {
  const flare = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { sun: { value: new THREE.Vector2() }, aspect: { value: 1 }, visibility: { value: 0 } },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `varying vec2 vScreen;
      void main() {
        vScreen = position.xy;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }`,
    fragmentShader: `uniform vec2 sun;
      uniform float aspect;
      uniform float visibility;
      varying vec2 vScreen;
      float glow(vec2 p, vec2 center, float size) {
        float distanceFromCenter = length(p - center) / size;
        return exp(-distanceFromCenter * distanceFromCenter * 3.0);
      }
      float hexGhost(vec2 p, vec2 center, float size) {
        vec2 q = abs(p - center) / size;
        float edge = max(q.x * 0.866 + q.y * 0.5, q.y);
        return 1.0 - smoothstep(0.45, 1.1, edge);
      }
      void main() {
        vec2 p = vec2(vScreen.x * aspect, vScreen.y);
        vec2 s = vec2(sun.x * aspect, sun.y);
        vec2 delta = p - s;
        float radius = length(delta);
        float angle = atan(delta.y, delta.x);
        float halo = glow(p, s, 0.16) * 0.18;
        float streak = exp(-abs(delta.y) * 115.0 - abs(delta.x) * 2.7) * 0.30;
        float rays = pow(abs(cos(angle * 4.0)), 32.0) * exp(-radius * 8.0) * 0.30;
        float ghosts = hexGhost(p, s * 0.55, 0.055) * 0.020
          + hexGhost(p, s * -0.12, 0.085) * 0.020
          + hexGhost(p, s * -0.50, 0.075) * 0.017
          + hexGhost(p, s * -0.85, 0.06) * 0.014;
        vec3 color = vec3(1.0, 0.58, 0.21) * (halo + streak + rays + ghosts);
        gl_FragColor = vec4(color, visibility);
      }`,
  }));
  flare.name = 'sun-lens-flare';
  flare.frustumCulled = false;
  flare.renderOrder = 1000;
  return flare;
}

function makeDistantHills() {
  const hills = new THREE.Group();
  hills.name = 'distant-hills';
  for (const [radius, height, color] of [[420, 17, '#796f73'], [520, 25, '#8e8181']]) {
    const vertices = [], fades = [], indices = [];
    const segments = 256;
    for (let i = 0; i <= segments; i++) {
      const angle = i * Math.PI * 2 / segments;
      const ridge = height * (0.42 + 0.2 * Math.sin(angle * 9 + radius) + 0.16 * Math.sin(angle * 23) + 0.08 * Math.sin(angle * 37));
      const x = Math.sin(angle) * radius, z = Math.cos(angle) * radius;
      vertices.push(x, -18, z, x, ridge, z);
      fades.push(0, 1);
      if (i < segments) {
        const n = i * 2;
        indices.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setAttribute('fade', new THREE.Float32BufferAttribute(fades, 1));
    geometry.setIndex(indices);
    hills.add(new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      uniforms: { color: { value: new THREE.Color(color) } },
      side: THREE.DoubleSide, transparent: true, depthWrite: false,
      vertexShader: `attribute float fade;
        varying float vFade;
        void main() {
          vFade = fade;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `uniform vec3 color;
        varying float vFade;
        void main() {
          gl_FragColor = vec4(color, smoothstep(0.0, 0.7, vFade) * 0.38);
        }`,
    })));
  }
  return hills;
}

function makeCloudLayer() {
  const material = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, drift: { value: config.background.cloudDrift }, opacity: { value: config.background.cloudOpacity } },
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    vertexShader: `varying vec3 vDirection;
      void main() {
        vDirection = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `uniform float time;
      uniform float drift;
      uniform float opacity;
      varying vec3 vDirection;
      void main() {
        vec3 d = normalize(vDirection);
        float angle = atan(d.z, d.x) + time * drift;
        float bands = sin(angle * 9.0 + sin(d.y * 11.0) * 2.0) +
          0.5 * sin(angle * 17.0 - d.y * 14.0) + 0.3 * sin(angle * 29.0 + d.y * 20.0);
        float cloud = smoothstep(0.55, 1.35, bands) * smoothstep(0.05, 0.25, d.y);
        gl_FragColor = vec4(0.83, 0.52, 0.49, cloud * opacity);
      }`,
  });
  const clouds = new THREE.Mesh(new THREE.SphereGeometry(750, 48, 24), material);
  clouds.name = 'moving-clouds';
  return clouds;
}

function smoothstep(value) {
  const t = THREE.MathUtils.clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
}

function hillHeight(distance, z, side) {
  const d = distance - 9;
  if (side > 0) return roadHeight(z) - 0.025 - 5 * smoothstep((d - 2) / 18);
  const foothill = smoothstep(d / 7);
  const ridge = smoothstep((d - 9) / 13);
  const relief = 7.5 + 2.2 * Math.sin(z * 0.025) + 1.2 * Math.sin(z * 0.065);
  const rock = Math.abs(Math.sin(z * 0.075 + d * 0.15)) * 3.5 * smoothstep(d / 15);
  return roadHeight(z) - 0.025 + foothill * relief + ridge * (8.5 + rock);
}

function surfaceHeight(distance, z, side) {
  const step = side < 0 ? 2.8 : 2;
  const column = (distance - 9) / step;
  const d0 = 9 + Math.floor(column) * step;
  const z0 = Math.ceil(z / 2) * 2;
  const x = column - Math.floor(column), t = (z0 - z) / 2;
  const a = hillHeight(d0, z0, side), b = hillHeight(d0 + step, z0, side);
  const c = hillHeight(d0, z0 - 2, side), d = hillHeight(d0 + step, z0 - 2, side);
  return x + t <= 1 ? a + x * (b - a) + t * (c - a) : b * (1 - t) + c * (1 - x) + d * (x + t - 1);
}

function terrain(scene, side, zStart, zEnd, material, mesh) {
  const vertices = [], uvs = [], indices = [], colors = [];
  const rows = CHUNK_LENGTH / 2, columns = 10;
  for (let i = 0; i <= rows; i++) {
    const z = zStart + (zEnd - zStart) * i / rows;
    for (let j = 0; j <= columns; j++) {
      const distance = 9 + j * (side < 0 ? 2.8 : 2);
      vertices.push(roadCenter(z) + side * distance, hillHeight(distance, z, side), z);
      uvs.push(distance / 5, z / 5);
      const rock = side < 0 ? smoothstep((j - 1) / 3) : 0;
      const shade = 0.72 + 0.12 * Math.sin(z * 0.16 + j * 2.1) + 0.08 * Math.sin(z * 0.37 - j) -
        rock * 0.12 * (0.5 + 0.5 * Math.sin(j * 2.4 + z * 0.035));
      colors.push(shade * (1 - rock * 0.12), shade * (0.92 - rock * 0.13), shade * (0.78 - rock * 0.12));
      if (i < rows && j < columns) {
        const n = i * (columns + 1) + j;
        if (side < 0) indices.push(n, n + columns + 1, n + 1, n + 1, n + columns + 1, n + columns + 2);
        else indices.push(n, n + 1, n + columns + 1, n + 1, n + columns + 2, n + columns + 1);
      }
    }
  }
  if (!mesh) {
    mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
    mesh.name = side < 0 ? 'terrain-left' : 'terrain-right';
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
  updateGeometry(mesh.geometry, vertices, uvs, indices, colors);
  return mesh;
}

function makeGrassResources(wind) {
  const positions = [], colors = [], indices = [];
  const baseColor = new THREE.Color('#8a8051');
  const midColor = new THREE.Color('#bbc492');
  const tipColor = new THREE.Color('#e0d7a4');
  for (let blade = 0; blade < 6; blade++) {
    const angle = blade * Math.PI * 2 / 6;
    const rightX = Math.cos(angle), rightZ = Math.sin(angle);
    const leanX = Math.sin(angle) * 0.045, leanZ = -Math.cos(angle) * 0.045;
    const height = 0.32 + (blade % 3) * 0.055;
    const n = positions.length / 3;
    positions.push(
      -rightX * 0.025, 0, -rightZ * 0.025, rightX * 0.025, 0, rightZ * 0.025,
      leanX - rightX * 0.018, height * 0.55, leanZ - rightZ * 0.018,
      leanX + rightX * 0.018, height * 0.55, leanZ + rightZ * 0.018,
      leanX * 2.2, height, leanZ * 2.2,
    );
    for (const color of [baseColor, baseColor, midColor, midColor, tipColor]) colors.push(color.r, color.g, color.b);
    indices.push(n, n + 1, n + 2, n + 1, n + 3, n + 2, n + 2, n + 3, n + 4);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const grassMaterial = new THREE.MeshStandardMaterial({ color: '#ece6c6', vertexColors: true, roughness: 1, side: THREE.DoubleSide });
  addGrassWind(grassMaterial, wind);
  return { geometry, material: grassMaterial };
}

function addGrass(scene, index, resources, grass) {
  if (!grass) {
    grass = new THREE.InstancedMesh(resources.geometry, resources.material, config.wind.grassPerChunk);
    scene.add(grass);
  }
  const dummy = new THREE.Object3D();
  let state = (Math.imul(index, 2654435761) + 345) >>> 0;
  const rand = () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 4294967296; };
  let centerZ = 0, centerDistance = 0, side = 0;
  for (let i = 0; i < grass.count; i++) {
    if (i % 45 === 0) {
      centerZ = index * CHUNK_LENGTH + rand() * CHUNK_LENGTH;
      side = rand() < 0.85 ? -1 : 1;
      centerDistance = 11 + rand() * (side < 0 ? 23 : 14);
    }
    const z = THREE.MathUtils.clamp(centerZ + (rand() - 0.5) * 9, index * CHUNK_LENGTH, (index + 1) * CHUNK_LENGTH);
    const distance = THREE.MathUtils.clamp(centerDistance + (rand() - 0.5) * 5, 9.2, side < 0 ? 36.8 : 28.8);
    const x = roadCenter(z) + side * distance;
    dummy.position.set(x, surfaceHeight(distance, z, side), z);
    dummy.rotation.set(0, rand() * Math.PI, (rand() - 0.5) * 0.3);
    dummy.scale.setScalar(0.7 + rand() * 1.2);
    dummy.updateMatrix();
    grass.setMatrixAt(i, dummy.matrix);
    const color = new THREE.Color().setHSL(0.12 + rand() * 0.08, 0.18 + rand() * 0.12, 0.53 + rand() * 0.22);
    grass.setColorAt(i, color);
  }
  grass.instanceMatrix.needsUpdate = true;
  grass.instanceColor.needsUpdate = true;
  grass.computeBoundingSphere();
  grass.boundingSphere.radius += config.wind.grassBend * 2;
  return grass;
}

function makePalm(x, z, height, index) {
  const palm = new THREE.Group();
  const trunkMaterial = new THREE.MeshStandardMaterial({ color: '#584533', roughness: 1 });
  const leafMaterial = new THREE.MeshStandardMaterial({ color: '#3e4840', roughness: 1, side: THREE.DoubleSide });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.23, height, 7, 5), trunkMaterial);
  trunk.position.y = height / 2;
  trunk.rotation.z = 0.04;
  trunk.castShadow = true;
  palm.add(trunk);
  const crown = new THREE.Group();
  crown.position.set(-height * 0.04, height, 0);
  palm.add(crown);
  const fronds = [];
  for (let i = 0; i < 9; i++) {
    const vertices = [], indices = [];
    for (let j = 0; j <= 10; j++) {
      const t = j / 10;
      const width = Math.sin(t * Math.PI) * 0.16;
      const y = 0.35 * Math.sin(t * Math.PI) - t * t * 1.1;
      vertices.push(-width, y, t * 3.2, width, y, t * 3.2);
      if (j < 10) {
        const n = j * 2;
        indices.push(n, n + 2, n + 1, n + 1, n + 2, n + 3);
      }
    }
    for (let j = 1; j <= 7; j++) {
      const t = j / 9;
      const y = 0.35 * Math.sin(t * Math.PI) - t * t * 1.1;
      const width = Math.sin(t * Math.PI) * 0.65;
      const first = vertices.length / 3;
      vertices.push(
        0, y, t * 3.2, -width, y - 0.27, t * 3.2 + 0.32, 0, y, t * 3.2 + 0.28,
        0, y, t * 3.2, 0, y, t * 3.2 + 0.28, width, y - 0.27, t * 3.2 + 0.32,
      );
      indices.push(first, first + 1, first + 2, first + 3, first + 4, first + 5);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    geometry.rotateY(i * Math.PI * 2 / 9 + index * 0.3);
    fronds.push(geometry);
  }
  const crownGeometry = mergeGeometries(fronds);
  for (const geometry of fronds) geometry.dispose();
  const leaf = new THREE.Mesh(crownGeometry, leafMaterial);
  leaf.castShadow = true;
  crown.add(leaf);
  palm.position.set(x, roadHeight(z) + 2.5, z);
  return palm;
}

function makeStreetlight(z) {
  const pole = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: '#454342', roughness: 0.8 });
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.09, 6, 8), metal);
  post.position.y = 3;
  post.castShadow = true;
  pole.add(post);
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 5.5, 0), new THREE.Vector3(-0.2, 6.1, 0),
    new THREE.Vector3(-0.9, 6.4, 0), new THREE.Vector3(-1.6, 6.4, 0),
  ]);
  pole.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.045, 6), metal));
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffe2a0' }));
  lamp.scale.set(1.6, 0.4, 1);
  lamp.position.set(-1.6, 6.35, 0);
  pole.add(lamp);
  pole.position.set(roadCenter(z) + 8.5, roadHeight(z), z);
  return pole;
}

export function createWorld(scene, { sky, asphalt, ground, wind }) {
  scene.fog = new THREE.FogExp2('#bf9290', 0.0042);
  sky.mapping = THREE.EquirectangularReflectionMapping;
  scene.background = sky;
  scene.backgroundRotation.y = 2.13;
  scene.backgroundIntensity = 0.04;
  scene.environment = sky;
  scene.environmentIntensity = 0.25;
  const seaMaterial = makeSeaMaterial();
  const hills = makeDistantHills();
  const clouds = makeCloudLayer();
  scene.add(hills, clouds);
  const sunGlow = makeSunGlow();
  const lensFlare = makeLensFlare();
  scene.add(sunGlow, lensFlare);
  scene.add(new THREE.HemisphereLight('#ffdfc3', '#64525f', 1.4));
  const sunlight = new THREE.DirectionalLight('#ffcb91', 2.6);
  sunlight.castShadow = true;
  sunlight.shadow.mapSize.set(1024, 1024);
  sunlight.shadow.camera.left = sunlight.shadow.camera.bottom = -24;
  sunlight.shadow.camera.right = sunlight.shadow.camera.top = 24;
  sunlight.shadow.camera.near = 1;
  sunlight.shadow.camera.far = 120;
  sunlight.shadow.bias = -0.00015;
  sunlight.shadow.normalBias = 0.03;
  scene.add(sunlight, sunlight.target);

  const roadMaterial = new THREE.MeshStandardMaterial({
    color: '#817770', map: asphalt, roughness: 1,
  });
  const yellow = new THREE.MeshStandardMaterial({ color: '#d8a44e', roughness: 1 });
  const white = new THREE.MeshStandardMaterial({ color: '#c7b5a0', roughness: 1 });
  const dirt = new THREE.MeshStandardMaterial({ color: '#c4ae8e', map: ground, roughness: 1 });
  const hillMaterial = dirt.clone();
  hillMaterial.vertexColors = true;
  hillMaterial.flatShading = true;
  const grassResources = makeGrassResources(wind);
  const palmTemplate = makePalm(0, 0, 8, 0);
  palmTemplate.position.set(0, 0, 0);
  const streetlightTemplate = makeStreetlight(0);
  streetlightTemplate.position.set(0, 0, 0);
  const chunks = new Map();
  let currentChunk = null;

  function createChunk(index) {
    const group = new THREE.Group();
    group.name = 'road-chunk';
    const zStart = (index + 1) * CHUNK_LENGTH;
    const zEnd = index * CHUNK_LENGTH;
    const strips = [
      [-roadWidth / 2, roadWidth / 2, roadMaterial, 0],
      [-0.16, -0.045, yellow, 0.015], [0.045, 0.16, yellow, 0.015],
      [-5.8, -5.73, white, 0.012], [5.73, 5.8, white, 0.012],
      [-9, -6, dirt, -0.025], [6, 9, dirt, -0.025],
    ].map(([left, right, material, offset]) => ({
      left, right, offset, mesh: addStrip(group, left, right, zStart, zEnd, material, offset),
    }));
    const bank = terrain(group, -1, zStart, zEnd, hillMaterial);
    const rightBank = terrain(group, 1, zStart, zEnd, hillMaterial);
    const sea = new THREE.Mesh(seaGeometry(zStart, zEnd), seaMaterial);
    sea.name = 'coastal-water';
    group.add(sea);
    const grass = addGrass(group, index, grassResources);
    const palms = [];
    for (let i = 0; i < 4; i++) {
      const palm = palmTemplate.clone();
      group.add(palm);
      palms.push(palm);
    }
    const lamp = streetlightTemplate.clone();
    group.add(lamp);
    scene.add(group);
    const chunk = { group, strips, sea, grass, palms, lamp,
      roads: [strips[0].mesh, strips[5].mesh, strips[6].mesh], banks: [bank, rightBank] };
    updateChunk(chunk, index);
    return chunk;
  }

  function updateChunk(chunk, index) {
    chunk.group.userData.index = index;
    const zStart = (index + 1) * CHUNK_LENGTH;
    const zEnd = index * CHUNK_LENGTH;
    for (const { left, right, offset, mesh } of chunk.strips) {
      stripGeometry(left, right, zStart, zEnd, offset, mesh.geometry);
    }
    terrain(chunk.group, -1, zStart, zEnd, hillMaterial, chunk.banks[0]);
    terrain(chunk.group, 1, zStart, zEnd, hillMaterial, chunk.banks[1]);
    seaGeometry(zStart, zEnd, chunk.sea.geometry);
    addGrass(chunk.group, index, grassResources, chunk.grass);
    for (let i = 0; i < chunk.palms.length; i++) {
      const z = zEnd + 10 + i * 19;
      const distance = 16 + ((Math.abs(index * 4 + i) % 3) * 3);
      const palm = chunk.palms[i];
      palm.position.set(roadCenter(z) - distance, surfaceHeight(distance, z, -1), z);
      palm.scale.y = 0.85 + (Math.abs(index + i) % 4) * 0.1;
      palm.rotation.y = (index + i) * 0.6;
    }
    const lampZ = zEnd + 30;
    chunk.lamp.position.set(roadCenter(lampZ) + 8.5, roadHeight(lampZ), lampZ);
    chunk.group.updateMatrixWorld(true);
  }

  function syncChunks(z) {
    const center = chunkIndex(z);
    if (center === currentChunk) return;
    currentChunk = center;
    const min = center - 5, max = center + 2;
    const available = [];
    for (const [index, chunk] of chunks) {
      if (index >= min && index <= max) continue;
      chunks.delete(index);
      available.push(chunk);
    }
    for (let index = min; index <= max; index++) {
      if (chunks.has(index)) continue;
      const chunk = available.pop();
      if (chunk) {
        updateChunk(chunk, index);
        chunks.set(index, chunk);
      } else {
        chunks.set(index, createChunk(index));
      }
    }
  }

  const raycaster = new THREE.Raycaster();
  const origin = new THREE.Vector3();
  const down = new THREE.Vector3(0, -1, 0);
  const projectedSun = new THREE.Vector3();
  syncChunks(8);
  return {
    sampleGround(x, z) {
      syncChunks(z);
      origin.set(x, roadHeight(z) + 100, z);
      raycaster.set(origin, down);
      const chunk = chunks.get(chunkIndex(z));
      const hit = raycaster.intersectObjects(chunk.roads, false)[0] || raycaster.intersectObjects(chunk.banks, false)[0];
      if (hit) return { height: hit.point.y, normal: hit.face.normal };
      return { height: roadHeight(z) - 0.025, normal: { x: 0, y: 1, z: 0 } };
    },
    update(x, y, z, time) {
      syncChunks(z);
      seaMaterial.uniforms.time.value = time;
      hills.position.set(x, roadHeight(z), z);
      hills.rotation.y = Math.sin(z * config.background.hillParallax) * 0.1;
      clouds.position.set(x, y, z);
      clouds.material.uniforms.time.value = time;
      sunGlow.position.set(x + 21, y + 23, z - 298);
      sunlight.position.set(x + 7, y + 18, z - 100);
      sunlight.target.position.set(x, y, z);
    },
    updateLensFlare(camera) {
      camera.updateMatrixWorld();
      projectedSun.copy(sunGlow.position).project(camera);
      const uniforms = lensFlare.material.uniforms;
      uniforms.sun.value.set(projectedSun.x, projectedSun.y);
      uniforms.aspect.value = camera.aspect;
      uniforms.visibility.value = projectedSun.z >= -1 && projectedSun.z <= 1 &&
        Math.abs(projectedSun.x) <= 1 && Math.abs(projectedSun.y) <= 1 ? 1 : 0;
    },
  };
}
