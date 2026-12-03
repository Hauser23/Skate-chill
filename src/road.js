import { config } from './config.js';

export const CHUNK_LENGTH = 80;

function hash(index, seed) {
  let value = Math.imul(index ^ seed, 0x45d9f3b);
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967295;
}

function smoothNoise(position, scale, seed) {
  const p = position / scale;
  const index = Math.floor(p);
  const fraction = p - index;
  const blend = fraction * fraction * (3 - 2 * fraction);
  return (hash(index, seed) * (1 - blend) + hash(index + 1, seed) * blend) * 2 - 1;
}

export function roadCenter(z) {
  return 7 * smoothNoise(z - 8, 95, 715) - 7 * smoothNoise(0, 95, 715)
    + 2 * Math.sin((8 - z) * 0.025);
}

export function roadHeight(z) {
  const descent = config.road.descent * (z - 8);
  const rolling = 0.65 * (smoothNoise(z - 8, 85, 918) - smoothNoise(0, 85, 918));
  const ramp = 1.1 * Math.exp(-(((z + 55) / 5) ** 2));
  return descent + rolling + ramp;
}

export function chunkIndex(z) {
  return Math.floor(z / CHUNK_LENGTH);
}
