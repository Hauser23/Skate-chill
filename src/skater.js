import * as THREE from 'three';
import { shirtGraphic } from './textures.js';

export function createSkater(person, board) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  const model = person.scene;
  model.rotation.y = Math.PI;
  model.position.y = -0.02;
  model.traverse((object) => {
    if (!object.isMesh) return;
    object.castShadow = true;
    object.receiveShadow = true;
    if (object.name === 'Phone') object.visible = false;
    for (const mat of Array.isArray(object.material) ? object.material : [object.material]) {
      if (mat.name === 'Sam | original top') {
        mat.color.set('#e5d6bd');
      }
      if (mat.name === 'Sam | original bottom') {
        mat.color.set('#b5a68d');
        mat.onBeforeCompile = (shader) => {
          shader.vertexShader = shader.vertexShader.replace('void main() {', 'varying vec3 garmentPosition;\nvoid main() {\n garmentPosition = position;');
          shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'varying vec3 garmentPosition;\nvoid main() {');
          shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
            float checker = mod(floor((garmentPosition.x + garmentPosition.z) * 28.0) + floor(garmentPosition.y * 28.0), 2.0);
            diffuseColor.rgb *= mix(0.25, 1.0, checker);`);
        };
      }
    }
  });
  body.add(model);
  const graphic = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.30), new THREE.MeshStandardMaterial({
    map: shirtGraphic(), transparent: true, roughness: 1, side: THREE.DoubleSide,
  }));
  graphic.position.set(0, 1.35, 0.15);
  body.add(graphic);
  root.add(body);

  const deck = board.scene;
  deck.scale.setScalar(1.35);
  deck.position.y = -0.16;
  deck.traverse((object) => { if (object.isMesh) object.castShadow = true; });
  root.add(deck);
  const mixer = new THREE.AnimationMixer(model);
  if (person.animations.length) mixer.clipAction(person.animations[0]).play();
  return { root, body, mixer };
}
