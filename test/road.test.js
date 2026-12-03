import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { roadCenter, roadHeight, CHUNK_LENGTH } from '../src/road.js';
import { createWorld } from '../src/world.js';
import { createWind } from '../src/wind.js';
import { config } from '../src/config.js';

test('procedural road stays continuous and changes along long distances', () => {
  for (const z of [-10000, -4000, -800, -160, -80, 0, 80]) {
    assert.ok(Math.abs(roadCenter(z - 0.001) - roadCenter(z + 0.001)) < 0.01);
    assert.ok(Math.abs(roadHeight(z - 0.001) - roadHeight(z + 0.001)) < 0.01);
    assert.ok(Math.abs(roadHeight(z) - config.road.descent * (z - 8)) < 3);
  }
  assert.notEqual(roadCenter(-800), roadCenter(-1600));
  for (const z of [8, -160, -800, -4000, -12000]) {
    assert.ok(roadHeight(z - CHUNK_LENGTH) < roadHeight(z) - 1, `downhill at ${z}`);
  }
  assert.ok(roadHeight(-72) < roadHeight(8) - 10, 'the first stretch has a pronounced descent');
});

test('bounded road raycasts match full geometry across strips and chunk edges', () => {
  const scene = new THREE.Scene();
  const world = createWorld(scene, {
    sky: new THREE.Texture(), asphalt: new THREE.Texture(), ground: new THREE.Texture(),
  });
  const raycaster = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  for (const z of [8, 0.001, 0, -0.001, -79.999, -80, -80.001, -4100.25]) {
    for (const offset of [-8.4, -5.9, 0, 5.9, 8.4, 16]) {
      const x = roadCenter(z) + offset;
      const actual = world.sampleGround(x, z);
      const chunk = scene.children.find((child) =>
        child.name === 'road-chunk' && child.userData.index === Math.floor(z / CHUNK_LENGTH));
      const roads = [chunk.children[0], chunk.children[5], chunk.children[6]];
      const banks = chunk.children.filter((child) => child.name === 'collision-left' || child.name === 'collision-right');
      raycaster.set(new THREE.Vector3(x, roadHeight(z) + 100, z), down);
      const hit = raycaster.intersectObjects(roads, false)[0] || raycaster.intersectObjects(banks, false)[0];
      assert.ok(hit, `missing reference hit at ${x}, ${z}`);
      assert.ok(Math.abs(actual.height - hit.point.y) < 1e-9);
      assert.ok(new THREE.Vector3(actual.normal.x, actual.normal.y, actual.normal.z).distanceTo(hit.face.normal) < 1e-9);
      assert.ok(roads.every((road) => road.geometry.drawRange.count === Infinity));
    }
  }
});

test('mobile reduces shadow, ocean and cloud complexity without changing desktop quality', () => {
  for (const [mobile, size] of [[true, 1024], [false, 2048]]) {
    const scene = new THREE.Scene();
    createWorld(scene, { sky: new THREE.Texture(), asphalt: new THREE.Texture(), ground: new THREE.Texture(), mobile });
    const sunlight = scene.children.find((child) => child.isDirectionalLight);
    assert.deepEqual(sunlight.shadow.mapSize.toArray(), [size, size]);
    const ocean = scene.getObjectByName('ocean-surface');
    assert.equal(ocean.geometry.getAttribute('position').count, mobile ? 81 * 81 : 161 * 161);
    const sky = scene.getObjectByName('ocean-horizon').material.fragmentShader;
    assert.equal(sky.includes('noise(p * 8.2)'), !mobile);
    assert.equal(sky.includes('clouds(cloudUv +'), !mobile);
  }
});

test('sun lens flare tracks the sun when visible and disappears behind the camera', () => {
  const scene = new THREE.Scene();
  const world = createWorld(scene, {
    sky: new THREE.Texture(), asphalt: new THREE.Texture(), ground: new THREE.Texture(), wind: createWind(),
  });
  const camera = new THREE.PerspectiveCamera(60, 1.5, 0.1, 1200);
  const flare = scene.getObjectByName('sun-lens-flare');
  const horizon = scene.getObjectByName('ocean-horizon');
  const ocean = scene.getObjectByName('ocean-surface');
  assert.equal(horizon.material.uniforms.sunOffset.value, ocean.material.uniforms.sunOffset.value);
  world.update(0, 0, 8, 0);
  camera.lookAt(21, 32, -290);
  world.updateLensFlare(camera);
  assert.equal(flare.material.uniforms.visibility.value, 1);
  assert.ok(flare.material.uniforms.sun.value.length() < 0.001);
  camera.lookAt(-21, -23, 290);
  world.updateLensFlare(camera);
  assert.equal(flare.material.uniforms.visibility.value, 0);
});

test('ocean horizon follows the player and animates while nearby chunks stay in place', () => {
  const scene = new THREE.Scene();
  const ocean = new THREE.Texture();
  const world = createWorld(scene, {
    sky: new THREE.Texture(), asphalt: new THREE.Texture(), ground: new THREE.Texture(), ocean,
  });
  const horizon = scene.getObjectByName('ocean-horizon');
  const surface = scene.getObjectByName('ocean-surface');
  const chunks = scene.children.filter((child) => child.name === 'road-chunk');
  world.update(0, 0, 8, 0);
  world.update(20, 2, -10, 30);
  assert.deepEqual(horizon.position.toArray(), [20, 2, -10]);
  assert.equal(horizon.material.uniforms.time.value, 30);
  assert.equal(horizon.material.uniforms.footage.value, ocean);
  assert.deepEqual(surface.position.toArray(), [20, -10, -10]);
  assert.ok(Math.abs(surface.material.uniforms.time.value - 3) < 1e-9);
  assert.ok(surface.geometry.getAttribute('position').count > 1000);
  assert.ok(!chunks.some((chunk) => chunk.children.includes(surface)));
  assert.equal(scene.getObjectByName('distant-hills'), undefined);
  assert.equal(scene.getObjectByName('coastal-water'), undefined);
  assert.ok(chunks.every((chunk) => chunk.position.length() === 0));
});

test('ocean waves follow the camera rather than speeding up with player movement', () => {
  const scene = new THREE.Scene();
  const world = createWorld(scene, {
    sky: new THREE.Texture(), asphalt: new THREE.Texture(), ground: new THREE.Texture(),
  });
  const surface = scene.getObjectByName('ocean-surface');
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(5, 3, 10);
  world.update(0, 0, 8, 10, camera);
  const firstTime = surface.material.uniforms.time.value;
  assert.equal(surface.position.x, camera.position.x);
  assert.equal(surface.position.z, camera.position.z);
  camera.position.set(100, 3, -300);
  world.update(95, 0, -302, 10, camera);
  assert.equal(surface.position.x, camera.position.x);
  assert.equal(surface.position.z, camera.position.z);
  assert.equal(surface.material.uniforms.time.value, firstTime);
  world.update(95, 0, -302, 11, camera);
  assert.ok(Math.abs(surface.material.uniforms.time.value - firstTime - 0.1) < 1e-9);
  world.update(95, 0, -302, 15, camera);
  assert.ok(Math.abs(surface.material.uniforms.time.value - firstTime - 0.5) < 1e-9);
  assert.match(surface.material.vertexShader, /vOcean = position\.xz/);
  assert.match(surface.material.fragmentShader, /vec2 p = vOcean/);
});

test('ocean reflection follows the line from the camera to the sun', () => {
  const scene = new THREE.Scene();
  const world = createWorld(scene, {
    sky: new THREE.Texture(), asphalt: new THREE.Texture(), ground: new THREE.Texture(),
  });
  const surface = scene.getObjectByName('ocean-surface');
  const camera = new THREE.PerspectiveCamera();
  for (const [x, z] of [[0, 0], [25, 30], [-40, -80]]) {
    camera.position.set(x, 3, z);
    world.update(10, 0, -20, 10, camera);
    world.updateLensFlare(camera);
    const expected = new THREE.Vector2(31 - x, -318 - z).normalize();
    assert.ok(surface.material.uniforms.sunDirection.value.distanceTo(expected) < 1e-9);
  }
});

test('road shadow contrast follows the skater and covers the road markings', () => {
  const scene = new THREE.Scene();
  const world = createWorld(scene, {
    sky: new THREE.Texture(), asphalt: new THREE.Texture(), ground: new THREE.Texture(),
  });
  const chunk = scene.children.find((child) => child.name === 'road-chunk');
  const shaders = chunk.children.slice(0, 5).map((mesh) => {
    const shader = {
      uniforms: {},
      vertexShader: '#include <common>\n#include <begin_vertex>',
      fragmentShader: '#include <common>\n#include <shadowmap_pars_fragment>\n#include <opaque_fragment>',
    };
    mesh.material.onBeforeCompile(shader);
    return shader;
  });
  world.update(12, 0, -30, 0);
  for (const shader of shaders) {
    assert.deepEqual(shader.uniforms.skaterShadowCenter.value.toArray(), [12, -30]);
    assert.match(shader.fragmentShader, /getShadowMask\(\)/);
  }
  world.update(-7, 0, -70, 0);
  for (const shader of shaders) {
    assert.deepEqual(shader.uniforms.skaterShadowCenter.value.toArray(), [-7, -70]);
  }
});

test('sun shadow camera covers distant palms and the skater along the road', () => {
  const scene = new THREE.Scene();
  const world = createWorld(scene, {
    sky: new THREE.Texture(), asphalt: new THREE.Texture(), ground: new THREE.Texture(),
  });
  const sunlight = scene.children.find((child) => child.isDirectionalLight);
  for (const z of [8, -4000, -12000]) {
    const player = new THREE.Vector3(roadCenter(z), roadHeight(z), z);
    world.update(player.x, player.y, player.z, 0);
    scene.updateMatrixWorld(true);
    sunlight.shadow.updateMatrices(sunlight);
    const insideShadowMap = (point) => point.project(sunlight.shadow.camera).toArray()
      .every((coordinate) => coordinate >= -1 && coordinate <= 1);
    assert.ok(insideShadowMap(player.clone()));
    const palms = [];
    scene.traverse((object) => {
      if (object.name === 'roadside-palm' && object.visible && z - object.position.z > 60 && z - object.position.z < 150) {
        palms.push(object);
      }
    });
    assert.ok(palms.length > 0);
    for (const palm of palms) {
      for (const point of [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 10, 0)]) {
        assert.ok(insideShadowMap(palm.localToWorld(point)), `palm ${z - palm.position.z} units ahead`);
      }
    }
  }
});

test('sunlight and shadows stay aligned with the visible sun regardless of the camera', () => {
  const scene = new THREE.Scene();
  const world = createWorld(scene, {
    sky: new THREE.Texture(), asphalt: new THREE.Texture(), ground: new THREE.Texture(),
  });
  const sunlight = scene.children.find((child) => child.isDirectionalLight);
  const sunOffset = scene.getObjectByName('ocean-horizon').material.uniforms.sunOffset.value;
  const camera = new THREE.PerspectiveCamera();
  let firstDirection;
  for (const [x, y, z, cameraX] of [[0, 0, 8, 0], [15, -20, -120, 40], [-8, -200, -1240, -30]]) {
    camera.position.set(cameraX, y + 3, z + 6);
    world.update(x, y, z, 0, camera);
    const direction = sunlight.position.clone().sub(sunlight.target.position).normalize();
    assert.ok(direction.distanceTo(sunOffset.clone().normalize()) < 1e-10);
    if (firstDirection) assert.ok(direction.distanceTo(firstDirection) < 1e-10);
    firstDirection = direction;
  }
});

test('road chunks remain rideable across boundaries and are recycled', () => {
  const scene = new THREE.Scene();
  const world = createWorld(scene, {
    sky: new THREE.Texture(), asphalt: new THREE.Texture(), ground: new THREE.Texture(), wind: createWind(),
  });
  const initialChildren = scene.children.length;
  for (const z of [8, -CHUNK_LENGTH + 0.001, -CHUNK_LENGTH - 0.001, -450, -4000, -12000, 4000, 8]) {
    const hit = world.sampleGround(roadCenter(z), z);
    assert.ok(Math.abs(hit.height - roadHeight(z)) < 0.02, `road height at ${z}`);
    assert.ok(hit.normal.y > 0.9, `road normal at ${z}`);
    assert.equal(scene.children.length, initialChildren);
  }
});

test('scenic right hills preserve the ground surface and join across chunks', () => {
  const scene = new THREE.Scene();
  const world = createWorld(scene, {
    sky: new THREE.Texture(), asphalt: new THREE.Texture(), ground: new THREE.Texture(), wind: createWind(),
  });
  for (const z of [-160, -80, 0]) {
    for (const side of [-1, 1]) {
      const distance = side < 0 ? 25 : 20;
      const before = world.sampleGround(roadCenter(z - 0.001) + side * distance, z - 0.001).height;
      const after = world.sampleGround(roadCenter(z + 0.001) + side * distance, z + 0.001).height;
      assert.ok(Math.abs(before - after) < 0.01, `bank continuity at ${z}, side ${side}`);
      if (side < 0) assert.ok(before > roadHeight(z) + 10);
      else assert.ok(before < roadHeight(z) - 2);
    }
  }
  const chunks = scene.children.filter((child) => child.name === 'road-chunk');
  for (const chunk of chunks) {
    const bank = chunk.getObjectByName('terrain-right').geometry.getAttribute('position');
    const scenic = chunk.getObjectByName('scenic-right-hill').geometry.getAttribute('position');
    const row = 10 * 11;
    assert.ok(scenic.getY(row + 10) > bank.getY(row + 10));
    assert.ok(scenic.getY(row + 10) - scenic.getY(row) < 5);
    const next = chunks.find((other) => other.userData.index === chunk.userData.index + 1);
    if (!next) continue;
    const hill = chunk.getObjectByName('scenic-right-hill').geometry.getAttribute('position');
    const nextHill = next.getObjectByName('scenic-right-hill').geometry.getAttribute('position');
    for (let col = 0; col <= 10; col++) {
      const last = CHUNK_LENGTH / 2 * 11 + col;
      assert.ok(Math.abs(hill.getX(col) - nextHill.getX(last)) < 0.001);
      assert.ok(Math.abs(hill.getY(col) - nextHill.getY(last)) < 0.001);
      assert.ok(Math.abs(hill.getZ(col) - nextHill.getZ(last)) < 0.001);
    }
  }
});

test('faceted hills join across chunk boundaries and recycle far ahead without changing collision', () => {
  const scene = new THREE.Scene();
  const world = createWorld(scene, {
    sky: new THREE.Texture(), asphalt: new THREE.Texture(), ground: new THREE.Texture(),
  });
  const chunks = scene.children.filter((child) => child.name === 'road-chunk');
  const original = new Map(chunks.map((chunk) => [chunk, chunk.userData.index]));
  const z = -0.001;
  const collision = world.sampleGround(roadCenter(z) - 25, z);
  const recycled = chunks.find((chunk) => chunk.userData.index !== original.get(chunk));
  assert.ok(recycled);
  assert.ok(recycled.userData.index * CHUNK_LENGTH <= z - 640);
  assert.equal(scene.children.filter((child) => child.name === 'road-chunk').length, chunks.length);

  for (const chunk of chunks) {
    const next = chunks.find((other) => other.userData.index === chunk.userData.index + 1);
    if (!next) continue;
    for (const name of ['terrain-left', 'terrain-right', 'scenic-right-hill']) {
      const currentGeometry = chunk.getObjectByName(name).geometry;
      const nextGeometry = next.getObjectByName(name).geometry;
      for (const attribute of ['position', 'normal', 'uv']) {
        const current = currentGeometry.getAttribute(attribute);
        const adjacent = nextGeometry.getAttribute(attribute);
        for (let col = 0; col <= 10; col++) {
          const last = CHUNK_LENGTH / 2 * 11 + col;
          for (let axis = 0; axis < current.itemSize; axis++) {
            assert.ok(Math.abs(current.getComponent(col, axis) - adjacent.getComponent(last, axis)) < 0.001);
          }
        }
      }
    }
  }
  world.update(0, 0, -4000, 0);
  const restored = world.sampleGround(roadCenter(z) - 25, z);
  assert.ok(Math.abs(restored.height - collision.height) < 0.0001);
  assert.ok(restored.normal.distanceTo(collision.normal) < 0.0001);
});

test('visual hills form pointed ridges while roadside palms stay on the terrain', () => {
  const scene = new THREE.Scene();
  const world = createWorld(scene, {
    sky: new THREE.Texture(), asphalt: new THREE.Texture(), ground: new THREE.Texture(),
  });
  world.update(0, 0, 0, 0);
  const chunk = scene.children.find((child) => child.name === 'road-chunk' && child.userData.index === -1);
  const visual = chunk.getObjectByName('terrain-left');
  const collision = chunk.getObjectByName('collision-left');
  const visualPosition = visual.geometry.getAttribute('position');
  const collisionPosition = collision.geometry.getAttribute('position');
  const crest = 8;
  const valley = 24 * 11 + 8;
  assert.ok(visual.material.flatShading);
  assert.ok(visualPosition.getY(crest) - collisionPosition.getY(crest) > 4);
  assert.ok(Math.abs(visualPosition.getY(valley) - collisionPosition.getY(valley)) < 0.2);
  scene.updateMatrixWorld(true);
  const raycaster = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
  for (const palm of chunk.children.filter((child) => child.name === 'roadside-palm')) {
    raycaster.ray.origin.set(palm.position.x, palm.position.y + 10, palm.position.z);
    const hit = raycaster.intersectObject(visual)[0];
    assert.ok(hit && Math.abs(hit.point.y - palm.position.y) < 0.01);
  }
});

test('chunks reuse textured terrain and palms over long journeys without grass meshes', () => {
  const scene = new THREE.Scene();
  const world = createWorld(scene, {
    sky: new THREE.Texture(), asphalt: new THREE.Texture(), ground: new THREE.Texture(), wind: createWind(),
  });
  const chunks = scene.children.filter((child) => child.name === 'road-chunk');
  const terrain = chunks.map((chunk) => chunk.getObjectByName('terrain-left').geometry);
  const palms = chunks.map((chunk) => chunk.children.find((child) => child.isGroup));
  for (const z of [-80, -4000, -12000, 4000, 8]) {
    world.update(roadCenter(z), roadHeight(z), z, 0);
    const current = scene.children.filter((child) => child.name === 'road-chunk');
    assert.equal(current.length, chunks.length);
    assert.ok(current.every((chunk) => chunks.includes(chunk)));
    assert.ok(current.every((chunk) => terrain.includes(chunk.getObjectByName('terrain-left').geometry)));
    assert.ok(current.every((chunk) => palms.includes(chunk.children.find((child) => child.isGroup))));
    assert.ok(current.every((chunk) => !chunk.children.some((child) => child.isInstancedMesh)));
  }
  const centerChunk = chunks.find((chunk) => chunk.userData.index === 0);
  const bank = centerChunk.getObjectByName('terrain-left');
  assert.ok(bank.material.map);
  assert.equal(bank.material.vertexColors, false);
  assert.equal(bank.geometry.getAttribute('color'), undefined);
  const shader = {
    vertexShader: '#include <common>\n#include <begin_vertex>',
    fragmentShader: '#include <common>\n#include <map_fragment>',
  };
  bank.material.onBeforeCompile(shader);
  assert.match(shader.vertexShader, /vTerrainCoord = uv/);
  assert.match(shader.fragmentShader, /terrainPatch\(vTerrainCoord/);
  assert.match(shader.fragmentShader, /diffuseColor\.rgb \*= mix/);
});

test('distant palms disappear and reappear beside recycled terrain', () => {
  const scene = new THREE.Scene();
  const world = createWorld(scene, {
    sky: new THREE.Texture(), asphalt: new THREE.Texture(), ground: new THREE.Texture(), ocean: new THREE.Texture(),
  });
  for (const z of [8, -4000, 8]) {
    world.update(roadCenter(z), roadHeight(z), z, 10);
    const palms = scene.children
      .filter((child) => child.name === 'road-chunk')
      .flatMap((chunk) => chunk.children.filter((child) => child.name === 'roadside-palm'));
    const near = palms.filter((palm) => Math.abs(palm.position.z - z) < 40);
    const distant = palms.filter((palm) => Math.abs(palm.position.z - z) >= 180);
    assert.ok(near.length > 0 && near.every((palm) => palm.visible));
    assert.ok(distant.length > 0 && distant.every((palm) => !palm.visible));
  }
});
