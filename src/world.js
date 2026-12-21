import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { config } from './config.js';
import { CHUNK_LENGTH, chunkIndex, roadCenter, roadHeight } from './road.js';

const roadWidth = 12;
const segments = CHUNK_LENGTH * 2;
const sunOffset = new THREE.Vector3(21, 32, -298);
// El sol baja hasta este punto y la luna sube desde ahí hasta la posición original del sol.
const sunSetOffset = new THREE.Vector3(21, -22, -298);

function updateGeometry(geometry, vertices, uvs, indices, colors, computeNormals = true) {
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
  if (computeNormals) geometry.computeVertexNormals();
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
      uvs.push(edge / 6, z / 6);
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

function makeSunGlow(color = new THREE.Vector3(1.0, 0.35, 0.08), ring = 0) {
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    uniforms: { fade: { value: 1 }, glowColor: { value: color }, ring: { value: ring } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `varying vec2 vUv;
      void main() {
        vUv = uv - 0.5;
        vec4 center = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        center.xy += position.xy * 60.0;
        gl_Position = projectionMatrix * center;
      }`,
    fragmentShader: `uniform float fade;
      uniform vec3 glowColor;
      uniform float ring;
      varying vec2 vUv;
      void main() {
        float dist = length(vUv);
        float circle = smoothstep(0.5, 0.14, dist);
        float centerMask = mix(1.0, smoothstep(0.06, 0.20, dist), ring);
        float halo = exp(-dist * 5.0) * 0.65 * circle * centerMask;
        gl_FragColor = vec4(glowColor, halo * fade);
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
        float halo = glow(p, s, 0.28) * 0.85 + glow(p, s, 0.5) * 0.12;
        float ring = exp(-pow((radius - 0.14) * 38.0, 2.0)) * 0.22
          + exp(-pow((radius - 0.24) * 24.0, 2.0)) * 0.08;
        float ghosts = hexGhost(p, s * 0.55, 0.055) * 0.075
          + hexGhost(p, s * -0.12, 0.085) * 0.075
          + hexGhost(p, s * -0.50, 0.075) * 0.06
          + hexGhost(p, s * -0.85, 0.06) * 0.05;
        vec3 color = vec3(1.0, 0.42, 0.08) * (halo + ring + ghosts);
        gl_FragColor = vec4(color, visibility);
      }`,
  }));
  flare.name = 'sun-lens-flare';
  flare.frustumCulled = false;
  flare.renderOrder = 1000;
  return flare;
}

function makeHorizon(ocean, mobile, nightUniform, sunDirUniform, moonDirUniform, nightSky, moonTex) {
  const material = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, drift: { value: config.background.cloudDrift },
      footage: { value: ocean }, sunOffset: { value: sunOffset },
      nightSkyMap: { value: nightSky }, moonMap: { value: moonTex },
      night: nightUniform, sunDir: sunDirUniform, moonDir: moonDirUniform },
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: `varying vec3 vDirection;
      void main() {
        vDirection = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `uniform float time;
      uniform float drift;
      uniform sampler2D footage;
      uniform sampler2D nightSkyMap;
      uniform sampler2D moonMap;
      uniform vec3 sunOffset;
      uniform float night;
      uniform vec3 sunDir;
      uniform vec3 moonDir;
      varying vec3 vDirection;
      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
      }
      float clouds(vec2 p) {
        ${mobile ? `float n = noise(p) * 0.67;
        n += noise(p * 2.03) * 0.33;` : `
        float n = noise(p) * 0.55;
        n += noise(p * 2.03) * 0.27;
        n += noise(p * 4.1) * 0.12;
        n += noise(p * 8.2) * 0.06;`}
        return n;
      }
      void main() {
        vec3 d = normalize(vDirection);
        float elevation = d.y - 0.015;
        float sunAngle = length(d - normalize(sunDir));
        float sunGlow = exp(-sunAngle * 7.5);
        float angle = atan(d.z, d.x);
        vec2 videoUv = vec2(0.5 + (angle + 1.50) * 0.55,
          clamp(0.34 + elevation * 1.4, 0.34, 0.70));
        vec3 video = pow(texture2D(footage, videoUv).rgb, vec3(2.2));
        vec3 sky = video * vec3(0.72, 0.31, 0.095);
        sky += vec3(0.13, 0.025, 0.003) + vec3(0.42, 0.085, 0.006) * sunGlow;
        vec2 cloudUv = vec2(angle * 5.0 + time * drift, d.y * 7.0);
        float cloud = clouds(cloudUv);
        float coverage = smoothstep(0.39, 0.60, cloud) * smoothstep(0.045, 0.16, elevation);
        float cloudBand = smoothstep(0.12, 0.16, d.y) * (1.0 - smoothstep(0.23, 0.30, d.y));
        float bandNoise = clouds(vec2(angle * 8.0 + time * drift, d.y * 11.0 + 0.3 * sin(angle * 11.0)));
        coverage = max(coverage, cloudBand * smoothstep(0.42, 0.60, bandNoise));
        float cloudLight = ${mobile ? 'smoothstep(0.4, 0.65, cloud)' : 'clamp((clouds(cloudUv + vec2(0.0, 0.16)) - cloud) * 4.0, 0.0, 1.0)'};
        float cloudRim = smoothstep(0.37, 0.46, cloud) * (1.0 - smoothstep(0.52, 0.63, cloud));
        vec3 cloudColor = mix(vec3(0.028, 0.022, 0.035), vec3(0.16, 0.055, 0.028), cloudLight);
        cloudColor += vec3(0.38, 0.095, 0.018) * (cloudRim * 0.65 + cloudLight * 0.35) * (0.25 + 0.75 * sunGlow);
        sky = mix(sky, cloudColor, coverage * 0.9);
        vec2 layerUv = vec2(angle * 7.0 - time * drift * 0.45, d.y * 13.0 + 1.8);
        float layer = clouds(layerUv);
        float layerMask = smoothstep(0.12, 0.21, d.y) * smoothstep(0.43, 0.61, layer);
        float layerLight = ${mobile ? 'smoothstep(0.4, 0.65, layer)' : 'clamp((clouds(layerUv + vec2(0.0, 0.13)) - layer) * 5.0, 0.0, 1.0)'};
        float layerRim = smoothstep(0.42, 0.49, layer) * (1.0 - smoothstep(0.54, 0.62, layer));
        vec3 layerColor = mix(vec3(0.035, 0.024, 0.037), vec3(0.22, 0.065, 0.025), layerLight);
        layerColor += vec3(0.42, 0.11, 0.018) * layerRim * (0.35 + 0.65 * sunGlow);
        sky = mix(sky, layerColor, layerMask * 0.82);
        sky = mix(sky, vec3(3.0, 1.3, 0.3), 1.0 - smoothstep(0.028, 0.034, sunAngle));
        if (night > 0.001) {
          float elev = atan(d.y, length(d.xz));
          vec2 skyUv = vec2(0.5 + (angle + 1.5708) * 0.58, clamp((elev + 0.02) / 0.52, 0.0, 1.0));
          vec3 skyTex = texture2D(nightSkyMap, skyUv).rgb;
          float lum = dot(skyTex, vec3(0.299, 0.587, 0.114));
          vec3 nightSky = pow(max(skyTex, 0.0), vec3(1.55)) * (1.25 + 1.35 * smoothstep(0.18, 0.65, lum));
          nightSky = mix(vec3(0.012, 0.022, 0.055), nightSky, smoothstep(0.0, 0.06, d.y));
          vec3 mDir = normalize(moonDir);
          vec3 mRight = normalize(cross(vec3(0.0, 1.0, 0.0), mDir));
          vec3 mUp = cross(mDir, mRight);
          vec2 moonUv = vec2(dot(d, mRight), dot(d, mUp)) / 0.068 + 0.5;
          float moonBounds = step(0.0, moonUv.x) * step(moonUv.x, 1.0) * step(0.0, moonUv.y) * step(moonUv.y, 1.0);
          vec4 moonSample = texture2D(moonMap, clamp(moonUv, 0.0, 1.0));
          float moonVisible = smoothstep(-0.01, 0.05, d.y);
          float moonAngle = length(d - mDir);
          float moonHalo = (exp(-moonAngle * 7.5) * 0.22 + exp(-moonAngle * 2.6) * 0.06) * smoothstep(0.022, 0.048, moonAngle);
          nightSky += vec3(0.92, 0.96, 1.0) * moonHalo * moonVisible;
          vec3 moonColor = moonSample.rgb / max(moonSample.a, 0.001);
          float moonAlpha = smoothstep(0.25, 0.75, moonSample.a) * moonBounds * moonVisible;
          nightSky = mix(nightSky, moonColor * 0.78, moonAlpha);
          sky = mix(sky, nightSky, night);
        }
        gl_FragColor = vec4(sky, 1.0);
      }`,
  });
  const horizon = new THREE.Mesh(new THREE.SphereGeometry(750, 64, 32), material);
  horizon.name = 'ocean-horizon';
  horizon.renderOrder = -2;
  return horizon;
}

function makeOcean(mobile, nightUniform, sunDirUniform, moonDirUniform) {
  const detail = mobile ? 80 : 160;
  const geometry = new THREE.PlaneGeometry(2000, 2000, detail, detail);
  geometry.rotateX(-Math.PI / 2);
  const ocean = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, sunDirection: { value: new THREE.Vector2(sunOffset.x, sunOffset.z).normalize() },
      sunOffset: { value: sunOffset }, night: nightUniform,
      sunDir: sunDirUniform, moonDir: moonDirUniform },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `uniform float time;
      varying vec3 vWorld;
      varying vec2 vOcean;
      void main() {
        vOcean = position.xz;
        vec4 world = modelMatrix * vec4(position, 1.0);
        world.y += sin(vOcean.x * 0.045 + vOcean.y * 0.055 + time * 0.5) * 0.8;
        world.y += sin(vOcean.x * -0.07 + vOcean.y * 0.085 - time * 0.4) * 0.45;
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
        // The ocean is a distant backdrop and must not cover the roadside terrain.
        gl_Position.z = gl_Position.w * 0.9999;
      }`,
    fragmentShader: `uniform float time;
      uniform vec2 sunDirection;
      uniform vec3 sunOffset;
      uniform float night;
      uniform vec3 sunDir;
      uniform vec3 moonDir;
      varying vec3 vWorld;
      varying vec2 vOcean;
      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
      }
      void main() {
        vec2 p = vOcean;
        float swell = noise(p * vec2(0.025, 0.045) + vec2(time * 0.05, -time * 0.08));
        vec2 warp = vec2(swell - 0.5, noise(p * vec2(0.045, 0.08) + time * 0.06) - 0.5);
        float a = p.x * 0.045 + p.y * 0.055 + time * 0.5;
        float b = p.x * -0.07 + p.y * 0.085 - time * 0.4;
        float c = p.x * 0.16 + p.y * 0.22 + time * 0.85 + warp.x * 3.0;
        float d = p.x * -0.23 + p.y * 0.31 - time * 0.7 + warp.y * 3.0;
        vec2 slope = vec2(0.036, 0.044) * cos(a)
          + vec2(-0.0315, 0.0383) * cos(b)
          + vec2(0.055, 0.075) * cos(c)
          + vec2(-0.046, 0.062) * cos(d)
          + vec2(0.04, 0.065) * (noise(p * vec2(0.19, 0.32) + warp * 2.0 + time * 0.1) - 0.5);
        vec3 normal = normalize(vec3(-slope.x, 1.0, -slope.y));
        vec3 viewDir = normalize(cameraPosition - vWorld);
        vec3 sunLightDir = normalize(sunDir);
        float specular = pow(max(dot(reflect(-sunLightDir, normal), viewDir), 0.0), 64.0);
        float waves = clamp(0.38 + 0.20 * sin(c) + 0.12 * sin(d) + 0.18 * swell
          + 0.12 * noise(p * vec2(0.12, 0.28) + warp * 1.5 + time * 0.08), 0.0, 1.0);
        vec3 color = mix(vec3(0.045, 0.06, 0.07), vec3(0.19, 0.16, 0.13), waves);
        vec2 cameraDelta = vWorld.xz - cameraPosition.xz;
        float distanceFromSunLine = abs(cameraDelta.x * sunDirection.y - cameraDelta.y * sunDirection.x);
        float reflectionPath = (1.0 - smoothstep(11.0, 22.0, distanceFromSunLine)) *
          step(0.0, dot(cameraDelta, sunDirection));
        float shimmer = pow(clamp(waves, 0.0, 1.0), 3.0);
        color += vec3(1.0, 0.5, 0.14) * reflectionPath * (specular * 1.2 + shimmer * 0.6 + 0.10);
        float ripples = sin(p.y * 0.7 + sin(p.x * 0.18 + p.y * 0.11) * 1.6 + time * 1.2 + warp.x * 4.0);
        float breaks = noise(p * vec2(0.30, 0.18) + warp * 2.0 + vec2(time * 0.12, -time * 0.08));
        float glints = smoothstep(0.65, 0.94, ripples) * smoothstep(0.36, 0.66, breaks);
        color += vec3(2.5, 1.25, 0.42) * glints * reflectionPath;
        if (night > 0.001) {
          vec3 moonLightDir = normalize(moonDir);
          float moonSpecular = pow(max(dot(reflect(-moonLightDir, normal), viewDir), 0.0), 48.0);
          vec2 moonLineDir = normalize(moonLightDir.xz);
          float moonLine = abs(cameraDelta.x * moonLineDir.y - cameraDelta.y * moonLineDir.x);
          float moonPath = (1.0 - smoothstep(11.0, 22.0, moonLine)) * step(0.0, dot(cameraDelta, moonLineDir));
          vec3 nightColor = mix(vec3(0.03, 0.055, 0.115), vec3(0.09, 0.135, 0.22), waves);
          nightColor += vec3(0.95, 0.98, 1.0) * moonPath * (moonSpecular * 2.6 + shimmer * 1.15 + 0.14);
          nightColor += vec3(1.1, 1.15, 1.25) * glints * moonPath * 0.6;
          color = mix(color, nightColor, night);
        }
        float distanceFade = smoothstep(150.0, 1000.0, length(cameraDelta));
        vec3 farColor = mix(vec3(0.27, 0.17, 0.12), vec3(0.014, 0.026, 0.06), night);
        color = mix(color, farColor, distanceFade * mix(0.4, 0.68, night));
        float horizonFade = 1.0 - smoothstep(220.0, 780.0, length(cameraDelta));
        gl_FragColor = vec4(color, horizonFade);
      }`,
  }));
  ocean.name = 'ocean-surface';
  ocean.frustumCulled = false;
  ocean.renderOrder = -1;
  return ocean;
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

function scenicHillHeight(distance, z) {
  const phase = z / 95;
  const peak = 1 - 2 * Math.abs(phase - Math.round(phase));
  return hillHeight(distance, z, -1) + 6 * peak * smoothstep((distance - 14) / 15);
}

function palmGroundHeight(distance, z) {
  const column = (distance - 9) / 2.8;
  const d0 = 9 + Math.floor(column) * 2.8;
  const z0 = Math.ceil(z / 2) * 2;
  const x = column - Math.floor(column), t = (z0 - z) / 2;
  const a = scenicHillHeight(d0, z0), b = scenicHillHeight(d0 + 2.8, z0);
  const c = scenicHillHeight(d0, z0 - 2), d = scenicHillHeight(d0 + 2.8, z0 - 2);
  return x + t <= 1 ? a + x * (b - a) + t * (c - a) : b * (1 - t) + c * (1 - x) + d * (x + t - 1);
}

function terrain(scene, side, zStart, zEnd, material, mesh, decorative = false, detailed = false) {
  const vertices = [], uvs = [], indices = [], reliefs = [], normals = [];
  const rows = CHUNK_LENGTH / 2;
  const columns = 10;
  const heightAt = (distance, z) => decorative
    ? roadHeight(z) + (scenicHillHeight(distance, z) - roadHeight(z)) * 0.18
    : detailed && side < 0 ? scenicHillHeight(distance, z) : hillHeight(distance, z, side);
  for (let i = 0; i <= rows; i++) {
    const z = zStart + (zEnd - zStart) * i / rows;
    for (let j = 0; j <= columns; j++) {
      const distance = 9 + j * (side < 0 ? 28 : 20) / columns;
      const height = heightAt(distance, z);
      vertices.push(roadCenter(z) + side * distance, height, z);
      reliefs.push(side < 0 || decorative ? height - roadHeight(z) : 0);
      uvs.push(distance / 5, z / 5);
      if (detailed) {
        const step = 0.1;
        const across = (heightAt(distance + step, z) - heightAt(distance - step, z)) / (2 * step);
        const along = (heightAt(distance, z + step) - heightAt(distance, z - step)) / (2 * step);
        const bend = (roadCenter(z + step) - roadCenter(z - step)) / (2 * step);
        const nx = -side * across, nz = -along + side * across * bend;
        const length = Math.hypot(nx, 1, nz);
        normals.push(nx / length, 1 / length, nz / length);
      }
      if (i < rows && j < columns) {
        const n = i * (columns + 1) + j;
        if (side < 0) indices.push(n, n + columns + 1, n + 1, n + 1, n + columns + 1, n + columns + 2);
        else indices.push(n, n + 1, n + columns + 1, n + 1, n + columns + 2, n + columns + 1);
      }
    }
  }
  if (!mesh) {
    mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
    mesh.name = decorative ? 'scenic-right-hill' : side < 0 ? 'terrain-left' : 'terrain-right';
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
  updateGeometry(mesh.geometry, vertices, uvs, indices, null, !detailed);
  if (detailed) {
    const normal = mesh.geometry.getAttribute('normal');
    if (normal) {
      normal.array.set(normals);
      normal.needsUpdate = true;
    } else {
      mesh.geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    }
  }
  const relief = mesh.geometry.getAttribute('relief');
  if (relief) {
    relief.array.set(reliefs);
    relief.needsUpdate = true;
  } else {
    mesh.geometry.setAttribute('relief', new THREE.Float32BufferAttribute(reliefs, 1));
  }
  return mesh;
}

function makePalm(x, z, height, index) {
  const palm = new THREE.Group();
  palm.name = 'roadside-palm';
  const trunkMaterial = new THREE.MeshStandardMaterial({ color: '#4d3e2f', roughness: 1, vertexColors: true });
  const leafMaterial = new THREE.MeshStandardMaterial({ color: '#303b2b', roughness: 1, side: THREE.DoubleSide });
  const fadePalm = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vPalmZ;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vPalmZ = (modelMatrix * vec4(transformed, 1.0)).z;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vPalmZ;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        float palmFade = 1.0 - smoothstep(120.0, 180.0, abs(cameraPosition.z - vPalmZ));
        float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        if (palmFade <= dither) discard;`);
  };
  trunkMaterial.onBeforeCompile = fadePalm;
  leafMaterial.onBeforeCompile = fadePalm;
  const trunkGeometry = new THREE.CylinderGeometry(0.12, 0.20, height, 10, 32);
  const trunkPositions = trunkGeometry.getAttribute('position');
  const bark = [];
  for (let i = 0; i < trunkPositions.count; i++) {
    const band = 0.75 + 0.2 * (0.5 + 0.5 * Math.sin(trunkPositions.getY(i) * 18));
    bark.push(band, band * 0.93, band * 0.85);
  }
  trunkGeometry.setAttribute('color', new THREE.Float32BufferAttribute(bark, 3));
  const trunk = new THREE.Mesh(trunkGeometry, trunkMaterial);
  trunk.position.y = height / 2;
  trunk.rotation.z = 0.04;
  trunk.castShadow = true;
  palm.add(trunk);
  const crown = new THREE.Group();
  crown.position.set(-height * 0.04, height, 0);
  palm.add(crown);
  const fronds = [];
  for (let i = 0; i < 25; i++) {
    const vertices = [], indices = [];
    const tier = i < 10 ? 0 : i < 18 ? 1 : 2;
    const length = tier === 0 ? 3.4 : tier === 1 ? 2.75 : 2.15;
    const rise = tier === 0 ? 1.15 : tier === 1 ? 1.6 : 0.35;
    const droop = tier === 0 ? 1.7 : tier === 1 ? 0.9 : 2.0;
    const frondY = (t) => rise * Math.sin(t * Math.PI) - t * t * droop;
    for (let j = 0; j <= 16; j++) {
      const t = j / 16;
      const width = (1 - t) * 0.05;
      const y = frondY(t);
      vertices.push(-width, y, t * length, width, y, t * length);
      if (j < 16) {
        const n = j * 2;
        indices.push(n, n + 2, n + 1, n + 1, n + 2, n + 3);
      }
    }
    for (let j = 1; j <= 28; j++) {
      const t = j / 30;
      const y = frondY(t);
      const width = Math.pow(Math.sin(t * Math.PI), 0.7) * (0.82 + 0.08 * Math.sin(j * 2.3 + i));
      const drop = 0.22 + 0.48 * t;
      const first = vertices.length / 3;
      vertices.push(
        0, y, t * length, -width, y - drop, t * length + 0.24, 0, y, t * length + 0.18,
        0, y, t * length, 0, y, t * length + 0.18, width, y - drop, t * length + 0.24,
      );
      indices.push(first, first + 1, first + 2, first + 3, first + 4, first + 5);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    geometry.rotateY(i * 2.399963 + index * 0.3);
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

function makeStreetlight(z, bulbMaterial) {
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
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6), bulbMaterial);
  lamp.scale.set(1.6, 0.4, 1);
  lamp.position.set(-1.6, 6.35, 0);
  pole.add(lamp);
  pole.position.set(roadCenter(z) + 8.5, roadHeight(z), z);
  return pole;
}

export function createWorld(scene, {
  sky, asphalt, ground, ocean, nightSky = new THREE.Texture(), moonTex = new THREE.Texture(), mobile = false,
}) {
  const nightUniform = { value: 0 };
  const sunDirAnimated = sunOffset.clone();
  const moonDirAnimated = sunSetOffset.clone();
  const sunDirUniform = { value: sunDirAnimated };
  const moonDirUniform = { value: moonDirAnimated };
  let nightMix = 0, sunSetMix = 0, moonRiseMix = 0;
  const dayFog = new THREE.Color('#bd805d'), nightFog = new THREE.Color('#080e1d');
  scene.fog = new THREE.FogExp2(dayFog.clone(), 0.0042);
  sky.mapping = THREE.EquirectangularReflectionMapping;
  scene.background = sky;
  scene.backgroundRotation.y = 2.13;
  scene.backgroundIntensity = 0.04;
  scene.environment = sky;
  scene.environmentIntensity = 0.08;
  const horizon = makeHorizon(ocean, mobile, nightUniform, sunDirUniform, moonDirUniform, nightSky, moonTex);
  const oceanSurface = makeOcean(mobile, nightUniform, sunDirUniform, moonDirUniform);
  scene.add(horizon, oceanSurface);
  const sunGlow = makeSunGlow();
  const moonGlow = makeSunGlow(new THREE.Vector3(0.92, 0.96, 1.0), 1);
  moonGlow.material.uniforms.fade.value = 0;
  const lensFlare = makeLensFlare();
  scene.add(sunGlow, moonGlow, lensFlare);
  const hemiSkyDay = new THREE.Color('#dfae9c'), hemiSkyNight = new THREE.Color('#1b2b4d');
  const hemiGroundDay = new THREE.Color('#525064'), hemiGroundNight = new THREE.Color('#080c16');
  const hemisphere = new THREE.HemisphereLight(hemiSkyDay.clone(), hemiGroundDay.clone(), 0.7);
  scene.add(hemisphere);
  const sunColorDay = new THREE.Color('#ffad63'), sunColorNight = new THREE.Color('#8aa8dc');
  const sunlight = new THREE.DirectionalLight(sunColorDay.clone(), 3.2);
  // Las 3 farolas más cercanas iluminan la calzada solo de noche, con haz acotado y fundido suave por distancia.
  const bulbDay = new THREE.Color('#5a5650'), bulbNight = new THREE.Color('#ffe2a0');
  const bulbMaterial = new THREE.MeshBasicMaterial({ color: bulbDay.clone() });
  const lampLights = Array.from({ length: 3 }, () => {
    const light = new THREE.SpotLight('#ff9e42', 0, 30, Math.PI / 2.5, 0.38, 1.6);
    scene.add(light, light.target);
    return light;
  });
  sunlight.castShadow = true;
  sunlight.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
  sunlight.shadow.camera.left = -90;
  sunlight.shadow.camera.right = 90;
  sunlight.shadow.camera.bottom = -60;
  sunlight.shadow.camera.top = 120;
  sunlight.shadow.camera.near = 1;
  sunlight.shadow.camera.far = 320;
  sunlight.shadow.camera.updateProjectionMatrix();
  sunlight.shadow.bias = -0.00015;
  sunlight.shadow.normalBias = 0.03;
  scene.add(sunlight, sunlight.target);

  const roadMaterial = new THREE.MeshStandardMaterial({
    color: '#ffffff', map: asphalt, roughness: 1,
  });
  const yellow = new THREE.MeshStandardMaterial({ color: '#d8a44e', roughness: 1 });
  const white = new THREE.MeshStandardMaterial({ color: '#c7b5a0', roughness: 1 });
  const dirt = new THREE.MeshStandardMaterial({ color: '#c4ae8e', map: ground, roughness: 1 });
  const shadowCenter = { value: new THREE.Vector2() };
  for (const material of [roadMaterial, yellow, white]) {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.skaterShadowCenter = shadowCenter;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vRoadWorld;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoadWorld = (modelMatrix * vec4(transformed, 1.0)).xz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vRoadWorld;\nuniform vec2 skaterShadowCenter;')
        .replace('#include <shadowmap_pars_fragment>', '#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>')
        .replace('#include <opaque_fragment>', `float skaterShadowArea = 1.0 - smoothstep(8.0, 16.0, distance(vRoadWorld, skaterShadowCenter));
          outgoingLight *= 1.0 - (1.0 - getShadowMask()) * skaterShadowArea * 0.6;
          #include <opaque_fragment>`);
    };
  }
  const hillMaterial = dirt.clone();
  hillMaterial.color.set('#ffffff');
  hillMaterial.flatShading = true;
  hillMaterial.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float relief;\nvarying vec2 vTerrainCoord;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vTerrainCoord = uv;
        transformed.y -= relief * smoothstep(140.0, 300.0, abs(cameraPosition.z - transformed.z));`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vTerrainCoord;
        float terrainHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float terrainPatch(vec2 p) {
          vec2 cell = floor(p), f = fract(p);
          float a = terrainHash(cell), b = terrainHash(cell + vec2(1.0, 0.0));
          float c = terrainHash(cell + vec2(0.0, 1.0)), d = terrainHash(cell + vec2(1.0, 1.0));
          return f.x + f.y <= 1.0
            ? a + f.x * (b - a) + f.y * (c - a)
            : b * (1.0 - f.y) + c * (1.0 - f.x) + d * (f.x + f.y - 1.0);
        }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float coverage = terrainPatch(vTerrainCoord * 0.32) * 0.75
          + terrainPatch(vTerrainCoord * 0.7 + 11.0) * 0.25;
        float grass = smoothstep(0.44, 0.46, coverage);
        diffuseColor.rgb *= mix(vec3(0.8, 0.61, 0.42), vec3(0.11, 0.56, 0.08), grass);`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        float sunFacing = 0.0;
        #if NUM_DIR_LIGHTS > 0
          sunFacing = smoothstep(0.2, 0.85, dot(geometryNormal, directionalLights[0].direction));
        #endif
        reflectedLight.directDiffuse *= mix(0.12, 1.25, sunFacing);
        reflectedLight.indirectDiffuse *= mix(vec3(0.035, 0.045, 0.06), vec3(0.2, 0.24, 0.3), sunFacing);
        reflectedLight.indirectSpecular *= mix(0.06, 0.3, sunFacing);`);
  };
  const palmTemplate = makePalm(0, 0, 10, 0);
  palmTemplate.position.set(0, 0, 0);
  const streetlightTemplate = makeStreetlight(0, bulbMaterial);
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
    bank.name = 'collision-left';
    rightBank.name = 'collision-right';
    bank.visible = rightBank.visible = false;
    const leftScenery = terrain(group, -1, zStart, zEnd, hillMaterial, undefined, false, true);
    const rightScenery = terrain(group, 1, zStart, zEnd, hillMaterial, undefined, false, true);
    const rightHill = terrain(group, 1, zStart, zEnd, hillMaterial, undefined, true, true);
    const palms = [];
    for (let i = 0; i < 4; i++) {
      const palm = palmTemplate.clone();
      group.add(palm);
      palms.push(palm);
    }
    const lamp = streetlightTemplate.clone();
    group.add(lamp);
    scene.add(group);
    const chunk = { group, strips, leftScenery, rightScenery, rightHill, palms, lamp,
      roads: [strips[0].mesh, strips[5].mesh, strips[6].mesh], banks: [bank, rightBank] };
    updateChunk(chunk, index, true);
    return chunk;
  }

  function updateChunk(chunk, index, initialized = false) {
    chunk.group.userData.index = index;
    const zStart = (index + 1) * CHUNK_LENGTH;
    const zEnd = index * CHUNK_LENGTH;
    if (!initialized) {
      for (const { left, right, offset, mesh } of chunk.strips) {
        stripGeometry(left, right, zStart, zEnd, offset, mesh.geometry);
      }
      terrain(chunk.group, -1, zStart, zEnd, hillMaterial, chunk.banks[0]);
      terrain(chunk.group, 1, zStart, zEnd, hillMaterial, chunk.banks[1]);
      terrain(chunk.group, -1, zStart, zEnd, hillMaterial, chunk.leftScenery, false, true);
      terrain(chunk.group, 1, zStart, zEnd, hillMaterial, chunk.rightScenery, false, true);
      terrain(chunk.group, 1, zStart, zEnd, hillMaterial, chunk.rightHill, true, true);
    }
    for (let i = 0; i < chunk.palms.length; i++) {
      const z = zEnd + 10 + i * 19;
      const distance = 16 + ((Math.abs(index * 4 + i) % 3) * 3);
      const palm = chunk.palms[i];
      palm.position.set(roadCenter(z) - distance, palmGroundHeight(distance, z), z);
      palm.userData.baseHeight = palm.position.y;
      palm.userData.relief = palm.position.y - roadHeight(z);
      palm.userData.baseScaleY = 0.85 + (Math.abs(index + i) % 4) * 0.1;
      palm.scale.set(1, palm.userData.baseScaleY, 1);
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
    const min = center - 9, max = center + 2;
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
  const lightOffset = new THREE.Vector3();
  syncChunks(8);
  return {
    sampleGround(x, z) {
      syncChunks(z);
      origin.set(x, roadHeight(z) + 100, z);
      raycaster.set(origin, down);
      const chunk = chunks.get(chunkIndex(z));
      const segment = Math.floor(((chunk.group.userData.index + 1) * CHUNK_LENGTH - z) / CHUNK_LENGTH * segments);
      const start = Math.max(0, segment - 1);
      const end = Math.min(segments, segment + 2);
      // Only nearby strip triangles can intersect a vertical ray; restore the full range before rendering.
      for (const mesh of chunk.roads) mesh.geometry.setDrawRange(start * 6, (end - start) * 6);
      let hit;
      try {
        hit = raycaster.intersectObjects(chunk.roads, false)[0];
      } finally {
        for (const mesh of chunk.roads) mesh.geometry.setDrawRange(0, Infinity);
      }
      hit ||= raycaster.intersectObjects(chunk.banks, false)[0];
      if (hit) return { height: hit.point.y, normal: hit.face.normal };
      return { height: roadHeight(z) - 0.025, normal: { x: 0, y: 1, z: 0 } };
    },
    update(x, y, z, time, camera) {
      syncChunks(z);
      shadowCenter.value.set(x, z);
      horizon.position.set(x, y, z);
      horizon.material.uniforms.time.value = time;
      oceanSurface.position.set(camera ? camera.position.x : x, y - 12, camera ? camera.position.z : z);
      oceanSurface.material.uniforms.time.value = time * 0.1;
      for (const chunk of chunks.values()) {
        for (const palm of chunk.palms) {
          const distance = Math.abs(z - palm.position.z);
          const fade = smoothstep((distance - 140) / 160);
          palm.position.y = palm.userData.baseHeight - palm.userData.relief * fade;
          palm.visible = distance < 180;
        }
      }
      sunGlow.position.set(x + sunDirAnimated.x, y + sunDirAnimated.y, z + sunDirAnimated.z);
      moonGlow.position.set(x + moonDirAnimated.x, y + moonDirAnimated.y, z + moonDirAnimated.z);
      sunlight.target.position.set(x, y, z);
      lightOffset.copy(sunDirAnimated).lerp(moonDirAnimated, nightMix);
      sunlight.position.copy(lightOffset).multiplyScalar(200 / -lightOffset.z).add(sunlight.target.position);
      if (nightMix > 0.001) {
        const nearestLamps = Array.from(chunks.values(), (c) => c.lamp)
          .sort((a, b) => Math.abs(a.position.z - z) - Math.abs(b.position.z - z));
        for (let i = 0; i < lampLights.length; i++) {
          const lamp = nearestLamps[i];
          if (lamp) {
            const dist = Math.abs(lamp.position.z - z);
            const distFade = 1 - smoothstep((dist - 45) / 55);
            lampLights[i].position.set(lamp.position.x - 1.6, lamp.position.y + 5.8, lamp.position.z);
            lampLights[i].target.position.set(lamp.position.x - 5.5, lamp.position.y, lamp.position.z);
            lampLights[i].intensity = nightMix * distFade * 190;
          } else {
            lampLights[i].intensity = 0;
          }
        }
      } else {
        for (const light of lampLights) light.intensity = 0;
      }
    },
    setNight(value, sunSet = value, moonRise = value) {
      nightMix = THREE.MathUtils.clamp(value, 0, 1);
      sunSetMix = THREE.MathUtils.clamp(sunSet, 0, 1);
      moonRiseMix = THREE.MathUtils.clamp(moonRise, 0, 1);
      sunDirAnimated.lerpVectors(sunOffset, sunSetOffset, sunSetMix);
      moonDirAnimated.lerpVectors(sunSetOffset, sunOffset, moonRiseMix);
      nightUniform.value = nightMix;
      bulbMaterial.color.copy(bulbDay).lerp(bulbNight, nightMix);
      sunGlow.material.uniforms.fade.value = 1 - sunSetMix;
      moonGlow.material.uniforms.fade.value = moonRiseMix * nightMix * 0.35;
      hemisphere.color.copy(hemiSkyDay).lerp(hemiSkyNight, nightMix);
      hemisphere.groundColor.copy(hemiGroundDay).lerp(hemiGroundNight, nightMix);
      hemisphere.intensity = THREE.MathUtils.lerp(0.7, 0.18, nightMix);
      sunlight.color.copy(sunColorDay).lerp(sunColorNight, nightMix);
      sunlight.intensity = THREE.MathUtils.lerp(3.2, 0.22, nightMix);
      scene.fog.color.copy(dayFog).lerp(nightFog, nightMix);
      scene.fog.density = THREE.MathUtils.lerp(0.0042, 0.0040, nightMix);
      scene.backgroundIntensity = THREE.MathUtils.lerp(0.04, 0.01, nightMix);
      scene.environmentIntensity = THREE.MathUtils.lerp(0.08, 0.015, nightMix);
    },
    updateLensFlare(camera) {
      camera.updateMatrixWorld();
      oceanSurface.material.uniforms.sunDirection.value
        .set(sunGlow.position.x - camera.position.x, sunGlow.position.z - camera.position.z).normalize();
      projectedSun.copy(sunGlow.position).project(camera);
      const uniforms = lensFlare.material.uniforms;
      uniforms.sun.value.set(projectedSun.x, projectedSun.y);
      uniforms.aspect.value = camera.aspect;
      uniforms.visibility.value = (projectedSun.z >= -1 && projectedSun.z <= 1 &&
        Math.abs(projectedSun.x) <= 1 && Math.abs(projectedSun.y) <= 1 ? 1 : 0) * (1 - sunSetMix);
    },
  };
}
