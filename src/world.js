import * as THREE from 'three';

const roadWidth = 12;
const roadStart = 35;
const roadEnd = -310;
const segments = 690;

export function roadCenter(z) {
  return 3 * Math.sin((8 - z) * 0.012);
}

export function roadHeight(z) {
  const ramp = 1.1 * Math.exp(-(((z + 55) / 5) ** 2));
  return z * 0.035 + ramp;
}

function stripGeometry(left, right, yOffset = 0) {
  const vertices = [];
  const indices = [];
  for (let i = 0; i <= segments; i++) {
    const z = roadStart + (roadEnd - roadStart) * i / segments;
    const x = roadCenter(z);
    const y = roadHeight(z) + yOffset;
    vertices.push(x + left, y, z, x + right, y, z);
    if (i < segments) {
      const n = i * 2;
      indices.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function addStrip(scene, left, right, material, offset) {
  const mesh = new THREE.Mesh(stripGeometry(left, right, offset), material);
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

function makeSky() {
  return new THREE.Mesh(
    new THREE.SphereGeometry(600, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color('#536477') },
        middleColor: { value: new THREE.Color('#d68062') },
        horizonColor: { value: new THREE.Color('#f6bd78') },
      },
      vertexShader: `varying vec3 vWorldPosition;
        void main() {
          vWorldPosition = (modelMatrix * vec4(position, 1.0)).xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `uniform vec3 topColor;
        uniform vec3 middleColor;
        uniform vec3 horizonColor;
        varying vec3 vWorldPosition;
        void main() {
          float h = normalize(vWorldPosition).y;
          vec3 color = mix(horizonColor, middleColor, smoothstep(-0.02, 0.28, h));
          color = mix(color, topColor, smoothstep(0.25, 0.85, h));
          gl_FragColor = vec4(color, 1.0);
        }`,
    }),
  );
}

function cloud(scene, x, y, z, scale) {
  const material = new THREE.MeshBasicMaterial({ color: '#b66f60', transparent: true, opacity: 0.28, depthWrite: false });
  const group = new THREE.Group();
  for (const [cx, cy, sx, sy] of [[0, 0, 1, 0.35], [-0.5, 0.02, 0.55, 0.25], [0.55, -0.02, 0.7, 0.2]]) {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), material);
    puff.position.set(cx, cy, 0);
    puff.scale.set(sx, sy, 0.2);
    group.add(puff);
  }
  group.position.set(x, y, z);
  group.scale.setScalar(scale);
  scene.add(group);
}

export function createWorld(scene) {
  scene.background = new THREE.Color('#e6a779');
  scene.fog = new THREE.FogExp2('#e7a97e', 0.0045);
  scene.add(makeSky());

  const sun = new THREE.Mesh(
    new THREE.CircleGeometry(17, 48),
    new THREE.MeshBasicMaterial({ color: '#ffe2a1', fog: false }),
  );
  sun.position.set(45, 28, -280);
  scene.add(sun);
  for (const [x, y, z, size] of [[-90, 46, -240, 24], [0, 65, -280, 35], [100, 52, -260, 28], [-140, 32, -220, 18], [150, 38, -280, 22]]) {
    cloud(scene, x, y, z, size);
  }

  scene.add(new THREE.HemisphereLight('#ffe3b5', '#6b6069', 2.1));
  const sunlight = new THREE.DirectionalLight('#ffca8a', 2.5);
  sunlight.position.set(35, 40, -80);
  scene.add(sunlight);

  const road = addStrip(scene, -roadWidth / 2, roadWidth / 2, new THREE.MeshStandardMaterial({ color: '#4c4a4b', roughness: 1 }), 0);
  addStrip(scene, -0.14, 0.14, new THREE.MeshStandardMaterial({ color: '#e9b65c', roughness: 1 }), 0.015);
  addStrip(scene, -roadWidth / 2 + 0.18, -roadWidth / 2 + 0.26, new THREE.MeshStandardMaterial({ color: '#d3bdaa', roughness: 1 }), 0.012);
  addStrip(scene, roadWidth / 2 - 0.26, roadWidth / 2 - 0.18, new THREE.MeshStandardMaterial({ color: '#d3bdaa', roughness: 1 }), 0.012);
  const shoulder = new THREE.MeshStandardMaterial({ color: '#b49a7e', roughness: 1 });
  addStrip(scene, -9, -roadWidth / 2, shoulder, -0.035);
  addStrip(scene, roadWidth / 2, 9, shoulder, -0.035);

  const sea = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshStandardMaterial({
    color: '#839398', roughness: 0.35, metalness: 0.15,
  }));
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(-470, -2.5, -100);
  scene.add(sea);

  // Low-poly dry coastal bank bordering the sea.
  const bankMaterial = new THREE.MeshStandardMaterial({ color: '#a48868', roughness: 1, flatShading: true });
  const bank = addStrip(scene, -19, -9, bankMaterial, -0.08);
  const positions = bank.geometry.attributes.position;
  for (let i = 0; i < positions.count; i += 2) {
    positions.setY(i, positions.getY(i) + 0.6 + 0.5 * Math.sin(i * 0.035));
  }
  positions.needsUpdate = true;
  bank.geometry.computeVertexNormals();
  addStrip(scene, 9, 50, new THREE.MeshStandardMaterial({ color: '#ac9576', roughness: 1 }), -0.08);

  const pole = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: '#535254', roughness: 0.9 });
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 6, 8), metal);
  post.position.y = 3;
  pole.add(post);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.1, 0.1), metal);
  arm.position.set(-0.8, 5.95, 0);
  pole.add(arm);
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.12, 0.3), new THREE.MeshBasicMaterial({ color: '#ffd796' }));
  lamp.position.set(-1.6, 5.88, 0);
  pole.add(lamp);
  pole.position.set(roadCenter(-35) + 8, roadHeight(-35), -35);
  scene.add(pole);

  const raycaster = new THREE.Raycaster();
  const origin = new THREE.Vector3();
  const down = new THREE.Vector3(0, -1, 0);
  return (x, z) => {
    origin.set(x, 100, z);
    raycaster.set(origin, down);
    const hit = raycaster.intersectObjects([road, bank], false)[0];
    if (hit) return { height: hit.point.y, normal: hit.face.normal };
    // Outside the rideable road, continue the terrain so the player can recover.
    return { height: roadHeight(Math.max(roadEnd, Math.min(roadStart, z))) - 0.08, normal: { x: 0, y: 1, z: -0.035 } };
  };
}
