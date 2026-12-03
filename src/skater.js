import * as THREE from 'three';
import { shirtGraphic } from './textures.js';

const material = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.9 });

function box(width, height, depth, color, x, y, z, parent) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material(color));
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

function limb(radiusTop, radiusBottom, length, color, x, y, z, parent) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radiusTop, radiusBottom, length, 10), material(color));
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

function deckShape() {
  const shape = new THREE.Shape();
  shape.moveTo(-0.31, -0.62);
  shape.quadraticCurveTo(-0.31, -0.92, 0, -0.94);
  shape.quadraticCurveTo(0.31, -0.92, 0.31, -0.62);
  shape.lineTo(0.31, 0.62);
  shape.quadraticCurveTo(0.31, 0.92, 0, 0.94);
  shape.quadraticCurveTo(-0.31, 0.92, -0.31, 0.62);
  shape.closePath();
  return shape;
}

function shortsTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#b7ac97';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#3a4545';
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      if ((x + y) % 2 === 0) ctx.fillRect(x * 16, y * 16, 16, 16);
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

export function createSkater() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  const deck = new THREE.Mesh(new THREE.ExtrudeGeometry(deckShape(), { depth: 0.09, bevelEnabled: false }), material('#856346'));
  deck.rotation.x = -Math.PI / 2;
  deck.position.y = -0.05;
  root.add(deck);
  const grip = new THREE.Mesh(new THREE.ShapeGeometry(deckShape()), material('#292c2b'));
  grip.rotation.x = -Math.PI / 2;
  grip.position.y = 0.045;
  root.add(grip);
  for (const z of [-0.58, 0.58]) {
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.77, 8), material('#85847b'));
    axle.rotation.z = Math.PI / 2;
    axle.position.set(0, -0.08, z);
    root.add(axle);
    for (const x of [-0.37, 0.37]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.13, 16), material('#d4c3a0'));
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(x, -0.08, z);
      root.add(wheel);
    }
  }

  root.add(body);
  const shorts = new THREE.MeshStandardMaterial({ map: shortsTexture(), roughness: 1 });
  for (const x of [-0.22, 0.22]) {
    limb(0.135, 0.115, 0.57, '#b78165', x, 0.48, 0, body);
    const short = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.17, 0.43, 10), shorts);
    short.position.set(x, 0.95, 0);
    body.add(short);
    const sock = limb(0.12, 0.12, 0.16, '#ded5bf', x, 0.23, 0, body);
    sock.position.z = 0.015;
    const shoe = box(0.29, 0.17, 0.42, '#615c50', x, 0.14, -0.035, body);
    shoe.rotation.y = x * 0.45;
    box(0.30, 0.045, 0.43, '#d6cbbb', x, 0.075, -0.035, body);
    const arm = limb(0.115, 0.075, 0.75, '#b78165', x * 2.35, 1.44, 0, body);
    arm.rotation.z = x * 0.45;
    const sleeve = limb(0.18, 0.16, 0.34, '#d5c6ad', x * 2.15, 1.78, 0, body);
    sleeve.rotation.z = x * 0.75;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), material('#b78165'));
    hand.position.set(x * 2.75, 1.05, 0);
    body.add(hand);
  }
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.39, 0.84, 12), material('#d5c6ad'));
  torso.scale.z = 0.68;
  torso.position.y = 1.57;
  body.add(torso);
  const graphic = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.45), new THREE.MeshBasicMaterial({
    map: shirtGraphic(), transparent: true, toneMapped: false,
  }));
  graphic.position.set(0, 1.55, 0.26);
  body.add(graphic);
  limb(0.1, 0.1, 0.18, '#b78165', 0, 2.08, 0, body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), material('#b78165'));
  head.scale.set(0.9, 1.1, 0.9);
  head.position.y = 2.26;
  body.add(head);
  const hairMaterial = material('#30292a');
  for (const [x, y, z, size] of [[0, 2.38, 0, 0.23], [-0.14, 2.35, 0, 0.14], [0.14, 2.35, 0, 0.14], [0, 2.32, 0.13, 0.14]]) {
    const hair = new THREE.Mesh(new THREE.IcosahedronGeometry(size, 1), hairMaterial);
    hair.position.set(x, y, z);
    body.add(hair);
  }
  root.traverse((object) => { if (object.isMesh) object.castShadow = true; });
  return { root, body };
}
