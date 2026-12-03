import { config } from './config.js';

// The same clock drives every wind-affected material.
export function createWind() {
  return {
    time: { value: 0 },
    shirtBend: { value: 0 },
    shirtDirection: { value: { x: 0, y: 0, z: 1 } },
    shirtVelocity: 0,
  };
}

export function updateShirtWind(wind, dt, time, speed, direction) {
  const c = config.character;
  const target = c.shirtWindBase + Math.min(Math.max(speed / config.physics.maxSpeed, 0), 1) * c.shirtWindSpeed +
    Math.sin(time * 1.6) * c.shirtWindGust;
  let remaining = dt;
  while (remaining > 0) {
    const step = Math.min(remaining, 1 / 120);
    wind.shirtVelocity += ((target - wind.shirtBend.value) * c.shirtSpring - wind.shirtVelocity * c.shirtDamping) * step;
    wind.shirtBend.value += wind.shirtVelocity * step;
    remaining -= step;
  }
  Object.assign(wind.shirtDirection.value, { x: direction.x, y: direction.y, z: direction.z });
}

export function addGrassWind(material, wind) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.windTime = wind.time;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      '#include <common>\nuniform float windTime;',
    ).replace('#include <begin_vertex>', `#include <begin_vertex>
      vec2 location = instanceMatrix[3].xz;
      float gust = sin(windTime * 1.6 + location.x * 0.16 + location.y * 0.12)
                 + 0.35 * sin(windTime * 2.7 + location.y * 0.3);
      float tip = clamp(position.y / 0.3, 0.0, 1.0);
      vec3 windDirection = normalize(vec3(1.0, 0.0, 0.3));
      transformed.x += dot(normalize(instanceMatrix[0].xyz), windDirection) * gust * tip * tip * 0.12;
      transformed.z += dot(normalize(instanceMatrix[2].xyz), windDirection) * gust * tip * tip * 0.12;`);
  };
  material.customProgramCacheKey = () => 'grass-wind-v1';
}

export function addCharacterWind(material, wind, part) {
  const previous = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    shader.uniforms.windTime = wind.time;
    if (part === 'top') {
      shader.uniforms.shirtBend = wind.shirtBend;
      shader.uniforms.shirtDirection = wind.shirtDirection;
    }
    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      `#include <common>
      uniform float windTime;
      ${part === 'top' ? 'uniform float shirtBend; uniform vec3 shirtDirection;' : ''}`,
    ).replace('#include <skinning_vertex>', `#include <skinning_vertex>
      float windGust = sin(windTime * 1.6 + position.y * 5.0)
                     + 0.35 * sin(windTime * 2.7 + position.x * 9.0);
      float windWeight = ${part === 'hair'
    ? 'smoothstep(1.63, 1.78, position.y) * 0.012'
    : part === 'top'
      ? '0.0'
      : '(1.0 - smoothstep(0.18, 0.8, position.y)) * 0.008'};
      vec3 windDirection = normalize(vec3(1.0, 0.0, 0.3));
      transformed.x += dot(normalize(modelMatrix[0].xyz), windDirection) * windGust * windWeight;
      transformed.z += dot(normalize(modelMatrix[2].xyz), windDirection) * windGust * windWeight;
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
