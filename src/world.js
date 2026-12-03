import * as THREE from 'three';
import { groundTexture } from './textures.js';

const roadWidth = 12;
const roadStart = 35;
const roadEnd = -310;
const segments = 690;

export function roadCenter(z) {
  return 3 * Math.sin((8 - z) * 0.012) + 2 * Math.sin((8 - z) * 0.035);
}

export function roadHeight(z) {
  return z * 0.035 + 1.1 * Math.exp(-(((z + 55) / 5) ** 2));
}

function stripGeometry(left, right, yOffset = 0, heightAt = () => 0) {
  const vertices = [], uvs = [], indices = [];
  for (let i = 0; i <= segments; i++) {
    const z = roadStart + (roadEnd - roadStart) * i / segments;
    const x = roadCenter(z);
    for (const edge of [left, right]) {
      vertices.push(x + edge, roadHeight(z) + yOffset + heightAt(edge, z), z);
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

function addStrip(scene, left, right, material, offset, heightAt) {
  const mesh = new THREE.Mesh(stripGeometry(left, right, offset, heightAt), material);
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

function makeSky() {
  return new THREE.Mesh(new THREE.SphereGeometry(550, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: `varying vec3 vDirection;
      void main() {
        vDirection = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec3 vDirection;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x),
                   mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0, a = 0.5;
        for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 9.2; a *= 0.5; }
        return v;
      }
      void main() {
        vec3 dir = normalize(vDirection);
        float h = dir.y;
        vec3 color = mix(vec3(0.98, 0.58, 0.27), vec3(0.75, 0.29, 0.17), smoothstep(0.02, 0.32, h));
        color = mix(color, vec3(0.22, 0.25, 0.29), smoothstep(0.30, 0.85, h));
        vec3 sunDir = normalize(vec3(0.16, 0.08, -1.0));
        float sunAngle = length(dir - sunDir);
        color += vec3(1.0, 0.49, 0.16) * 0.35 * exp(-sunAngle * 8.0);
        color = mix(color, vec3(1.0, 0.91, 0.67), 1.0 - smoothstep(0.037, 0.042, sunAngle));
        vec2 cloudUv = vec2(atan(dir.x, -dir.z) * 1.5, h * 5.0);
        float cloud = smoothstep(0.46, 0.66, fbm(cloudUv * vec2(5.0, 2.6)));
        cloud *= smoothstep(0.11, 0.18, h) * (1.0 - smoothstep(0.70, 0.95, h));
        vec3 cloudColor = mix(vec3(0.34, 0.28, 0.29), vec3(0.64, 0.34, 0.25), 1.0 - smoothstep(0.15, 0.45, h));
        color = mix(color, cloudColor, cloud * 0.8);
        gl_FragColor = vec4(color, 1.0);
      }`,
  }));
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
        float shimmer = pow(max(0.0, waves * 0.5 + 0.3), 5.0);
        float reflection = exp(-abs(vWorld.x + vWorld.z * 0.16) * 0.025);
        float distanceFade = smoothstep(0.0, 300.0, length(vWorld - cameraPosition));
        vec3 water = mix(vec3(0.24, 0.32, 0.34), vec3(0.49, 0.39, 0.33), 0.4 + waves * 0.07);
        water += vec3(1.0, 0.63, 0.26) * shimmer * (0.25 + 0.7 * reflection);
        water = mix(water, vec3(0.76, 0.52, 0.38), distanceFade * 0.6);
        gl_FragColor = vec4(water, 1.0);
      }`,
  });
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(1000, 1000), material);
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(0, -12, -150);
  return sea;
}

function terrain(scene, side, material) {
  const vertices = [], uvs = [], indices = [], colors = [];
  const rows = 173, columns = 10;
  for (let i = 0; i <= rows; i++) {
    const z = roadStart + (roadEnd - roadStart) * i / rows;
    for (let j = 0; j <= columns; j++) {
      const distance = 9 + j * 2.8;
      const rise = (1 - Math.exp(-(distance - 9) * 0.17)) *
        (3.4 + 1.3 * Math.sin(z * 0.04) + 0.7 * Math.sin(z * 0.11));
      const detail = Math.sin(z * 0.22 + j * 1.8) * 0.18 * Math.min(j, 1);
      vertices.push(roadCenter(z) + side * distance, roadHeight(z) + rise + detail - 0.025, z);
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

function addGrass(scene, ground) {
  const geometry = new THREE.ConeGeometry(0.10, 0.55, 3);
  geometry.translate(0, 0.275, 0);
  const grass = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial({ color: '#88754e', roughness: 1 }), 1000);
  const dummy = new THREE.Object3D();
  const ray = new THREE.Raycaster();
  const origin = new THREE.Vector3();
  const down = new THREE.Vector3(0, -1, 0);
  let state = 345;
  const rand = () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 4294967296; };
  for (let i = 0; i < grass.count; i++) {
    const z = 25 - rand() * 320;
    const x = roadCenter(z) + (rand() > 0.5 ? 1 : -1) * (9.5 + rand() * 20);
    origin.set(x, 100, z);
    ray.set(origin, down);
    const hit = ray.intersectObjects(ground, false)[0];
    dummy.position.set(x, hit ? hit.point.y : roadHeight(z), z);
    dummy.rotation.set(0, rand() * Math.PI, (rand() - 0.5) * 0.3);
    dummy.scale.setScalar(0.5 + rand());
    dummy.updateMatrix();
    grass.setMatrixAt(i, dummy.matrix);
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

export function createWorld(scene) {
  scene.fog = new THREE.FogExp2('#bd8d70', 0.0038);
  scene.add(makeSky());
  const sea = makeSea();
  scene.add(sea);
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

  const road = addStrip(scene, -roadWidth / 2, roadWidth / 2, new THREE.MeshStandardMaterial({
    color: '#73635c', map: groundTexture('road'), roughness: 1,
  }), 0);
  const yellow = new THREE.MeshStandardMaterial({ color: '#d8a44e', roughness: 1 });
  addStrip(scene, -0.16, -0.045, yellow, 0.015);
  addStrip(scene, 0.045, 0.16, yellow, 0.015);
  const white = new THREE.MeshStandardMaterial({ color: '#c7b5a0', roughness: 1 });
  addStrip(scene, -5.8, -5.73, white, 0.012);
  addStrip(scene, 5.73, 5.8, white, 0.012);
  const dirt = new THREE.MeshStandardMaterial({ color: '#ac977b', map: groundTexture('dirt'), roughness: 1 });
  const leftShoulder = addStrip(scene, -9, -6, dirt, -0.025);
  const rightShoulder = addStrip(scene, 6, 9, dirt, -0.025);
  const hillMaterial = dirt.clone();
  hillMaterial.vertexColors = true;
  const bank = terrain(scene, -1, hillMaterial);
  const rightBank = terrain(scene, 1, hillMaterial);
  addGrass(scene, [bank, rightBank]);

  for (let i = 0; i < 17; i++) {
    const z = 12 - i * 18;
    const x = roadCenter(z) - 16 - (i % 3) * 3;
    scene.add(makePalm(x, z, 7 + (i % 4) * 0.9, i));
  }
  for (const z of [-20, -90, -165, -240]) scene.add(makeStreetlight(z));

  const raycaster = new THREE.Raycaster();
  const origin = new THREE.Vector3();
  const down = new THREE.Vector3(0, -1, 0);
  const roadSurfaces = [road, leftShoulder, rightShoulder];
  const banks = [bank, rightBank];
  return {
    sampleGround(x, z) {
      origin.set(x, 100, z);
      raycaster.set(origin, down);
      const hit = raycaster.intersectObjects(roadSurfaces, false)[0] || raycaster.intersectObjects(banks, false)[0];
      if (hit) return { height: hit.point.y, normal: hit.face.normal };
      return { height: roadHeight(Math.max(roadEnd, Math.min(roadStart, z))) - 0.025, normal: { x: 0, y: 1, z: -0.035 } };
    },
    update(x, y, z, time) {
      sea.material.uniforms.time.value = time;
      sunlight.position.set(x + 25, y + 34, z - 55);
      sunlight.target.position.set(x, y, z);
    },
  };
}
