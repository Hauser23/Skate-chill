import * as THREE from 'three';

function texture(canvas, repeatX = 1, repeatY = 1) {
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeatX, repeatY);
  map.anisotropy = 4;
  return map;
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
