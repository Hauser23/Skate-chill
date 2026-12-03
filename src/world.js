import * as THREE from 'three';
import { addGrassWind } from './wind.js';
import { config } from './config.js';
import { CHUNK_LENGTH, chunkIndex, roadCenter, roadHeight } from './road.js';

const roadWidth = 12;
const segments = CHUNK_LENGTH * 2;

function stripGeometry(left, right, zStart, zEnd, yOffset = 0) {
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
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function addStrip(scene, left, right, zStart, zEnd, material, offset) {
  const mesh = new THREE.Mesh(stripGeometry(left, right, zStart, zEnd, offset), material);
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

function makeSea() {
  const material = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 } },
    vertexShader: `varying vec3 vWorld;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `uniform float time;
      varying vec3 vWorld;
      void main() {
        float waves = sin(vWorld.z * 1.15 + sin(vWorld.x * 0.18) * 1.5 + time * 0.55);
        waves += 0.45 * sin(vWorld.z * 2.7 + vWorld.x * 0.35 - time * 0.35);
        float shimmer = pow(max(0.0, waves * 0.4 + 0.3), 4.0);
        float reflection = exp(-abs(vWorld.x + vWorld.z * 0.16) * 0.025);
        float distanceFade = smoothstep(0.0, 300.0, length(vWorld - cameraPosition));
        vec3 water = mix(vec3(0.24, 0.32, 0.34), vec3(0.49, 0.39, 0.33), 0.4 + waves * 0.07);
        water += vec3(1.0, 0.63, 0.26) * shimmer * (0.15 + 0.3 * reflection);
        water = mix(water, vec3(0.76, 0.52, 0.38), distanceFade * 0.6);
        gl_FragColor = vec4(water, 1.0);
      }`,
  });
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(1000, 1000), material);
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(0, -12, -150);
  return sea;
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
      void main() {
        vec2 p = vec2(vScreen.x * aspect, vScreen.y);
        vec2 s = vec2(sun.x * aspect, sun.y);
        float halo = glow(p, s, 0.27) * 0.28;
        float streak = exp(-abs(p.y - s.y) * 90.0 - abs(p.x - s.x) * 3.0) * 0.38;
        float ghost1 = glow(p, s * 0.58, 0.09) * 0.28;
        float ghost2 = glow(p, s * -0.32, 0.13) * 0.20;
        float ghost3 = glow(p, s * -0.8, 0.07) * 0.24;
        float ring = exp(-abs(length(p - s * -0.15) - 0.18) * 55.0) * 0.08;
        vec3 color = vec3(1.0, 0.55, 0.24) * (halo + streak + ghost1)
          + vec3(0.55, 0.72, 1.0) * (ghost2 + ring) + vec3(1.0, 0.72, 0.38) * ghost3;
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
        gl_FragColor = vec4(0.85, 0.55, 0.38, cloud * opacity);
      }`,
  });
  const clouds = new THREE.Mesh(new THREE.SphereGeometry(750, 48, 24), material);
  clouds.name = 'moving-clouds';
  return clouds;
}

function hillHeight(distance, z) {
  const rise = (1 - Math.exp(-(distance - 9) * 0.17)) *
    (3.4 + 1.3 * Math.sin(z * 0.04) + 0.7 * Math.sin(z * 0.11));
  const column = (distance - 9) / 2.8;
  return roadHeight(z) + rise + Math.sin(z * 0.22 + column * 1.8) * 0.18 * Math.min(column, 1) - 0.025;
}

function terrain(scene, side, zStart, zEnd, material) {
  const vertices = [], uvs = [], indices = [], colors = [];
  const rows = CHUNK_LENGTH / 2, columns = 10;
  for (let i = 0; i <= rows; i++) {
    const z = zStart + (zEnd - zStart) * i / rows;
    for (let j = 0; j <= columns; j++) {
      const distance = 9 + j * 2.8;
      vertices.push(roadCenter(z) + side * distance, hillHeight(distance, z), z);
      uvs.push(distance / 5, z / 5);
      const shade = 0.7 + 0.22 * (0.5 + 0.5 * Math.sin(z * 0.18 + j * 2.5)) + 0.08 * Math.sin(z * 0.43 + j);
      colors.push(shade, shade * 0.94, shade * 0.82);
      if (i < rows && j < columns) {
        const n = i * (columns + 1) + j;
        if (side < 0) indices.push(n, n + columns + 1, n + 1, n + 1, n + columns + 1, n + columns + 2);
        else indices.push(n, n + 1, n + columns + 1, n + 1, n + columns + 2, n + columns + 1);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

function makeGrassResources(wind) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    -0.05, 0, 0, 0.05, 0, 0, 0.03, 0.3, 0,
    0, 0, -0.05, 0, 0, 0.05, 0, 0.28, 0.02,
    -0.07, 0, -0.03, 0.03, 0, 0.05, -0.02, 0.24, 0.02,
  ], 3));
  geometry.computeVertexNormals();
  const grassMaterial = new THREE.MeshStandardMaterial({ color: '#a2a174', roughness: 1, side: THREE.DoubleSide });
  addGrassWind(grassMaterial, wind);
  return { geometry, material: grassMaterial };
}

function addGrass(scene, index, resources) {
  const grass = new THREE.InstancedMesh(resources.geometry, resources.material, 450);
  const dummy = new THREE.Object3D();
  let state = (Math.imul(index, 2654435761) + 345) >>> 0;
  const rand = () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 4294967296; };
  for (let i = 0; i < grass.count; i++) {
    const z = index * CHUNK_LENGTH + rand() * CHUNK_LENGTH;
    const distance = 9.5 + rand() * 20;
    const x = roadCenter(z) + (rand() > 0.5 ? 1 : -1) * distance;
    dummy.position.set(x, hillHeight(distance, z), z);
    dummy.rotation.set(0, rand() * Math.PI, (rand() - 0.5) * 0.3);
    dummy.scale.setScalar(0.5 + rand());
    dummy.updateMatrix();
    grass.setMatrixAt(i, dummy.matrix);
    const color = new THREE.Color().setHSL(0.12 + rand() * 0.06, 0.22, 0.38 + rand() * 0.2);
    grass.setColorAt(i, color);
  }
  grass.instanceMatrix.needsUpdate = true;
  scene.add(grass);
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
  for (let i = 0; i < 9; i++) {
    const frond = new THREE.Group();
    frond.rotation.y = i * Math.PI * 2 / 9 + index * 0.3;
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
    const leaf = new THREE.Mesh(geometry, leafMaterial);
    leaf.castShadow = true;
    frond.add(leaf);
    crown.add(frond);
  }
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
  scene.fog = new THREE.FogExp2('#bd8d70', 0.0038);
  sky.mapping = THREE.EquirectangularReflectionMapping;
  scene.background = sky;
  scene.backgroundRotation.y = 2.13;
  scene.backgroundIntensity = 0.04;
  scene.environment = sky;
  scene.environmentIntensity = 0.25;
  const sea = makeSea();
  scene.add(sea);
  const hills = makeDistantHills();
  const clouds = makeCloudLayer();
  scene.add(hills, clouds);
  const sunGlow = makeSunGlow();
  const lensFlare = makeLensFlare();
  scene.add(sunGlow, lensFlare);
  scene.add(new THREE.HemisphereLight('#ffe0b1', '#594d50', 1.4));
  const sunlight = new THREE.DirectionalLight('#ffd29a', 2.6);
  sunlight.castShadow = true;
  sunlight.shadow.mapSize.set(2048, 2048);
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
  const grassResources = makeGrassResources(wind);
  const palmTemplate = makePalm(0, 0, 8, 0);
  palmTemplate.position.set(0, 0, 0);
  const streetlightTemplate = makeStreetlight(0);
  streetlightTemplate.position.set(0, 0, 0);
  const chunks = new Map();
  let currentChunk = null;

  function createChunk(index) {
    const group = new THREE.Group();
    const zStart = (index + 1) * CHUNK_LENGTH;
    const zEnd = index * CHUNK_LENGTH;
    const road = addStrip(group, -roadWidth / 2, roadWidth / 2, zStart, zEnd, roadMaterial, 0);
    addStrip(group, -0.16, -0.045, zStart, zEnd, yellow, 0.015);
    addStrip(group, 0.045, 0.16, zStart, zEnd, yellow, 0.015);
    addStrip(group, -5.8, -5.73, zStart, zEnd, white, 0.012);
    addStrip(group, 5.73, 5.8, zStart, zEnd, white, 0.012);
    const leftShoulder = addStrip(group, -9, -6, zStart, zEnd, dirt, -0.025);
    const rightShoulder = addStrip(group, 6, 9, zStart, zEnd, dirt, -0.025);
    const bank = terrain(group, -1, zStart, zEnd, hillMaterial);
    const rightBank = terrain(group, 1, zStart, zEnd, hillMaterial);
    const geometries = group.children.map((mesh) => mesh.geometry);
    addGrass(group, index, grassResources);

    for (let i = 0; i < 4; i++) {
      const z = zEnd + 10 + i * 19;
      const distance = 16 + ((Math.abs(index * 4 + i) % 3) * 3);
      const palm = palmTemplate.clone();
      palm.position.set(roadCenter(z) - distance, hillHeight(distance, z), z);
      palm.scale.y = 0.85 + (Math.abs(index + i) % 4) * 0.1;
      palm.rotation.y = (index + i) * 0.6;
      group.add(palm);
    }
    const lampZ = zEnd + 30;
    const lamp = streetlightTemplate.clone();
    lamp.position.set(roadCenter(lampZ) + 8.5, roadHeight(lampZ), lampZ);
    group.add(lamp);
    scene.add(group);
    group.updateMatrixWorld(true);
    return { group, geometries, roads: [road, leftShoulder, rightShoulder], banks: [bank, rightBank] };
  }

  function syncChunks(z) {
    const center = chunkIndex(z);
    if (center === currentChunk) return;
    currentChunk = center;
    const min = center - 5, max = center + 2;
    for (let index = min; index <= max; index++) {
      if (!chunks.has(index)) chunks.set(index, createChunk(index));
    }
    for (const [index, chunk] of chunks) {
      if (index >= min && index <= max) continue;
      scene.remove(chunk.group);
      for (const geometry of chunk.geometries) geometry.dispose();
      chunk.group.traverse((object) => { if (object.isInstancedMesh) object.dispose(); });
      chunks.delete(index);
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
      sea.material.uniforms.time.value = time;
      sea.position.x = x;
      sea.position.y = roadHeight(z) - 12;
      sea.position.z = z;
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
