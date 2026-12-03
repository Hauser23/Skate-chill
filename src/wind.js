import { config } from './config.js';

// The same clock drives every wind-affected material.
export function createWind() {
  const { x, y, z } = config.wind.seaDirection;
  const length = Math.hypot(x, y, z);
  if (!length) throw new Error('Wind direction must not be zero');
  const seaDirection = { x: x / length, y: y / length, z: z / length };
  return {
    time: { value: 0 },
    seaDirection: { value: seaDirection },
    shirtBend: { value: 0 },
    shirtDirection: { value: { ...seaDirection } },
    shirtVelocity: 0,
    hairBend: { value: 0 },
    hairDirection: { value: { ...seaDirection } },
    hairVelocity: 0,
  };
}

export function updateShirtWind(wind, dt, time, speed, direction) {
  const c = config.character;
  const w = config.wind;
  const speedRatio = Math.min(Math.max(speed / config.physics.maxSpeed, 0), 1);
  const gust = Math.sin(time * 1.6) * 0.7 + Math.sin(time * 2.7) * 0.3;
  const target = c.shirtWindBase + speedRatio * c.shirtWindSpeed + gust * c.shirtWindGust;
  const hairTarget = w.hairBase + speedRatio * w.hairSpeed + gust * w.hairGust;
  let remaining = dt;
  while (remaining > 0) {
    const step = Math.min(remaining, 1 / 120);
    wind.shirtVelocity += ((target - wind.shirtBend.value) * c.shirtSpring - wind.shirtVelocity * c.shirtDamping) * step;
    wind.shirtBend.value += wind.shirtVelocity * step;
    wind.hairVelocity += ((hairTarget - wind.hairBend.value) * w.hairSpring - wind.hairVelocity * w.hairDamping) * step;
    wind.hairBend.value += wind.hairVelocity * step;
    remaining -= step;
  }
  const sea = wind.seaDirection.value;
  const x = sea.x + direction.x * speedRatio * w.speedInfluence;
  const y = sea.y + direction.y * speedRatio * w.speedInfluence;
  const z = sea.z + direction.z * speedRatio * w.speedInfluence;
  const length = Math.hypot(x, y, z);
  const targetDirection = length > 1e-6 ? { x: x / length, y: y / length, z: z / length } : sea;
  for (const [directionUniform, response] of [
    [wind.shirtDirection, w.shirtDirectionResponse], [wind.hairDirection, w.hairDirectionResponse],
  ]) {
    const current = directionUniform.value;
    const blend = 1 - Math.exp(-response * dt);
    current.x += (targetDirection.x - current.x) * blend;
    current.y += (targetDirection.y - current.y) * blend;
    current.z += (targetDirection.z - current.z) * blend;
    const magnitude = Math.hypot(current.x, current.y, current.z);
    if (magnitude > 1e-6) {
      current.x /= magnitude;
      current.y /= magnitude;
      current.z /= magnitude;
    } else {
      Object.assign(current, targetDirection);
    }
  }
}

export function addGrassWind(material, wind) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.windTime = wind.time;
    shader.uniforms.seaDirection = wind.seaDirection;
    shader.uniforms.grassBend = { value: config.wind.grassBend };
    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      '#include <common>\nuniform float windTime;\nuniform vec3 seaDirection;\nuniform float grassBend;',
    ).replace('#include <begin_vertex>', `#include <begin_vertex>
      vec2 location = instanceMatrix[3].xz;
      float gust = 0.75 + 0.3 * sin(windTime * 1.6 + location.x * 0.16 + location.y * 0.12)
                 + 0.15 * sin(windTime * 2.7 + location.y * 0.3);
      float tip = clamp(position.y / 0.42, 0.0, 1.0);
      transformed.x += dot(normalize(instanceMatrix[0].xyz), seaDirection) * gust * tip * tip * grassBend;
      transformed.z += dot(normalize(instanceMatrix[2].xyz), seaDirection) * gust * tip * tip * grassBend;`);
  };
  material.customProgramCacheKey = () => 'grass-wind-v1';
}

export function addCharacterWind(material, wind, part) {
  const previous = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    shader.uniforms.windTime = wind.time;
    shader.uniforms.seaDirection = wind.seaDirection;
    if (part === 'top') {
      shader.uniforms.shirtBend = wind.shirtBend;
      shader.uniforms.shirtDirection = wind.shirtDirection;
    }
    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      `#include <common>
      uniform float windTime;
      uniform vec3 seaDirection;
      ${part === 'top' ? 'uniform float shirtBend; uniform vec3 shirtDirection;' : ''}`,
    ).replace('#include <skinning_vertex>', `#include <skinning_vertex>
      float windGust = sin(windTime * 1.6 + position.y * 5.0)
                     + 0.35 * sin(windTime * 2.7 + position.x * 9.0);
      float windWeight = ${part === 'hair'
    ? 'smoothstep(1.63, 1.78, position.y) * 0.012'
    : part === 'top'
      ? '0.0'
      : '(1.0 - smoothstep(0.18, 0.8, position.y)) * 0.008'};
      transformed.x += dot(normalize(modelMatrix[0].xyz), seaDirection) * windGust * windWeight;
      transformed.z += dot(normalize(modelMatrix[2].xyz), seaDirection) * windGust * windWeight;
      ${part === 'top' ? `
      float hem = (1.0 - smoothstep(0.96, 1.32, position.y)) *
        (1.0 - smoothstep(0.24, 0.32, abs(position.x)));
      float sleeves = smoothstep(0.21, 0.28, abs(position.x)) *
        (1.0 - smoothstep(0.31, 0.34, abs(position.x)));
      float flutter = sin(windTime * 4.0 + position.x * 17.0 + position.y * 8.0) * ${config.character.shirtFlutter.toFixed(5)};
      float movement = hem * (shirtBend + flutter * (0.4 + shirtBend * 8.0)) + sleeves * flutter * 0.25;
      transformed.x += dot(normalize(modelMatrix[0].xyz), shirtDirection) * movement;
      transformed.z += dot(normalize(modelMatrix[2].xyz), shirtDirection) * movement;` : ''}`);
  };
  material.customProgramCacheKey = () => `character-wind-${part}-v1`;
}

export function addHairWind(material, wind) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.windTime = wind.time;
    shader.uniforms.hairBend = wind.hairBend;
    shader.uniforms.hairDirection = wind.hairDirection;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
      uniform float windTime;
      uniform float hairBend;
      uniform vec3 hairDirection;
      attribute float hairFlex;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float flutter = sin(windTime * 3.2 + position.x * 30.0 + position.z * 20.0) * 0.012;
        float movement = hairFlex * (hairBend + flutter);
        transformed.x += dot(normalize(modelMatrix[0].xyz), hairDirection) * movement;
        transformed.y += dot(normalize(modelMatrix[1].xyz), hairDirection) * movement;
        transformed.z += dot(normalize(modelMatrix[2].xyz), hairDirection) * movement;`);
  };
  material.customProgramCacheKey = () => 'long-hair-wind-v1';
}
