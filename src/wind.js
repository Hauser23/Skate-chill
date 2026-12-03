// The same clock drives every wind-affected material.
export function createWind() {
  return { time: { value: 0 } };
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
    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      '#include <common>\nuniform float windTime;',
    ).replace('#include <skinning_vertex>', `#include <skinning_vertex>
      float windGust = sin(windTime * 1.6 + position.y * 5.0)
                     + 0.35 * sin(windTime * 2.7 + position.x * 9.0);
      float windWeight = ${part === 'hair'
    ? 'smoothstep(1.63, 1.78, position.y) * 0.012'
    : part === 'top'
      ? '(1.0 - smoothstep(0.94, 1.42, position.y)) * 0.018 + smoothstep(0.31, 0.52, abs(position.x)) * 0.008'
      : '(1.0 - smoothstep(0.18, 0.8, position.y)) * 0.008'};
      vec3 windDirection = normalize(vec3(1.0, 0.0, 0.3));
      transformed.x += dot(normalize(modelMatrix[0].xyz), windDirection) * windGust * windWeight;
      transformed.z += dot(normalize(modelMatrix[2].xyz), windDirection) * windGust * windWeight;`);
  };
  material.customProgramCacheKey = () => `character-wind-${part}-v1`;
}
