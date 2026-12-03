import * as THREE from 'three';

function random(seed) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function texture(canvas, repeatX = 1, repeatY = 1) {
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeatX, repeatY);
  map.anisotropy = 4;
  return map;
}

export function groundTexture(kind) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const rand = random(kind === 'road' ? 42 : 219);
  ctx.fillStyle = kind === 'road' ? '#605d5a' : '#927959';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < (kind === 'road' ? 26000 : 16000); i++) {
    const light = rand() > 0.5;
    ctx.fillStyle = light ? `rgba(242,211,171,${rand() * 0.08})` : `rgba(30,24,24,${rand() * 0.12})`;
    const size = kind === 'road' ? rand() * 2 + 0.3 : rand() * 5 + 0.5;
    ctx.fillRect(rand() * 512, rand() * 512, size, size * (kind === 'road' ? 1 : 0.35));
  }
  if (kind === 'road') {
    for (let i = 0; i < 30; i++) {
      ctx.strokeStyle = `rgba(30,25,24,${rand() * 0.13})`;
      ctx.lineWidth = rand() * 0.8;
      ctx.beginPath();
      const x = rand() * 512, y = rand() * 512;
      ctx.moveTo(x, y);
      ctx.lineTo(x + rand() * 12 - 6, y + rand() * 35);
      ctx.stroke();
    }
  }
  return texture(canvas);
}

export function shirtGraphic() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);
  ctx.fillStyle = '#d1a26d';
  ctx.fillRect(12, 12, 232, 232);
  ctx.fillStyle = '#e9c78e';
  ctx.beginPath();
  ctx.arc(128, 104, 49, 0, Math.PI * 2);
  ctx.fill();
  for (const [y, color] of [[137, '#ba795e'], [157, '#945d5c'], [179, '#674e5b'], [199, '#48545b']]) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(12, y + 11);
    ctx.lineTo(75, y - 5);
    ctx.lineTo(137, y + 7);
    ctx.lineTo(193, y - 4);
    ctx.lineTo(244, y + 6);
    ctx.lineTo(244, y + 24);
    ctx.lineTo(12, y + 24);
    ctx.fill();
  }
  return texture(canvas);
}
