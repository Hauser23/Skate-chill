export function createRenderQuality(mobile, devicePixelRatio) {
  const maxRatio = Math.min(devicePixelRatio || 1, mobile ? 0.85 : 2);
  let ratio = maxRatio;
  let start = null;
  let last = null;
  let frames = 0;
  let fastWindows = 0;

  function reset() {
    start = null;
    last = null;
    frames = 0;
    fastWindows = 0;
  }

  function sample(now) {
    if (!mobile) return null;
    if (last !== null && now - last > 5000) reset();
    last = now;
    if (start === null) {
      start = now;
      return null;
    }
    frames++;
    const elapsed = now - start;
    if (elapsed < 2000) return null;
    const fps = frames * 1000 / elapsed;
    let next = ratio;
    if (fps < 50) {
      next = Math.max(Math.min(0.5, maxRatio), ratio - 0.15);
      fastWindows = 0;
    } else if (fps >= 58) {
      fastWindows++;
      if (fastWindows >= 2) {
        next = Math.min(maxRatio, ratio + 0.1);
        fastWindows = 0;
      }
    } else {
      fastWindows = 0;
    }
    start = now;
    frames = 0;
    if (Math.abs(next - ratio) < 0.001) return null;
    ratio = next;
    return ratio;
  }

  return { get pixelRatio() { return ratio; }, sample, reset };
}
