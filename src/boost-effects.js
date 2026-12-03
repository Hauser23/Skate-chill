import * as THREE from 'three';

export function createBoostEffects(scene) {
  const count = 160;
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 18;
    positions[i * 3 + 1] = (Math.random() - 0.5) * 10;
    positions[i * 3 + 2] = Math.random() * 22;
    sizes[i] = 0.65 + Math.random() * 1.35;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('sparkSize', new THREE.BufferAttribute(sizes, 1));
  const material = new THREE.ShaderMaterial({
    uniforms: { intensity: { value: 0 }, travel: { value: 0 }, time: { value: 0 }, pixelRatio: { value: 1 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `uniform float travel;
      uniform float time;
      uniform float pixelRatio;
      attribute float sparkSize;
      varying float vTwinkle;
      void main() {
        vec3 p = position;
        p.z = -2.0 - mod(position.z - travel, 22.0);
        vec4 viewPosition = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * viewPosition;
        gl_PointSize = min(22.0, sparkSize * pixelRatio * 35.0 / -viewPosition.z);
        vTwinkle = 0.55 + 0.45 * sin(time * 4.0 + position.x * 8.0 + position.z);
      }`,
    fragmentShader: `uniform float intensity;
      varying float vTwinkle;
      void main() {
        vec2 p = abs(gl_PointCoord - 0.5) * 2.0;
        float glow = exp(-dot(p, p) * 5.0) * 0.55;
        float core = exp(-dot(p, p) * 28.0);
        float rays = exp(-p.x * 32.0 - p.y * 3.5) + exp(-p.y * 32.0 - p.x * 3.5);
        float alpha = intensity * vTwinkle * (glow + core + rays * 0.35);
        gl_FragColor = vec4(1.0, 0.58, 0.22, alpha);
      }`,
  });
  const particles = new THREE.Points(geometry, material);
  particles.name = 'boost-light-particles';
  particles.frustumCulled = false;
  particles.visible = false;
  scene.add(particles);

  return {
    update(dt, time, player, input, camera, pixelRatio) {
      const active = input.boost && !input.brake && !player.charging && player.speed > 1;
      const target = active ? Math.min(player.speed / 12, 1) : 0;
      material.uniforms.intensity.value = THREE.MathUtils.damp(material.uniforms.intensity.value, target, 5, dt);
      material.uniforms.travel.value = (material.uniforms.travel.value + dt * (3 + player.speed * 0.45)) % 22;
      material.uniforms.time.value = time;
      material.uniforms.pixelRatio.value = pixelRatio;
      particles.position.copy(camera.position);
      particles.quaternion.copy(camera.quaternion);
      particles.visible = material.uniforms.intensity.value > 0.005;
    },
    reset() {
      material.uniforms.intensity.value = 0;
      material.uniforms.travel.value = 0;
      particles.visible = false;
    },
  };
}
