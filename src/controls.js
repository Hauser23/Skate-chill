export function createInputState(player, reset) {
  const input = { push: false, brake: false, left: false, right: false, manual: false, boost: false };
  const active = new Map([...Object.keys(input), 'ollie', 'reset'].map((action) => [action, new Set()]));

  function press(action, source) {
    const sources = active.get(action);
    if (!sources || sources.has(source)) return;
    const first = sources.size === 0;
    sources.add(source);
    if (action in input) input[action] = true;
    if (first && action === 'ollie') player.startCharge();
    if (first && action === 'reset') reset();
  }

  function release(action, source, cancelled = false) {
    const sources = active.get(action);
    if (!sources || !sources.delete(source) || sources.size) return;
    if (action in input) input[action] = false;
    if (action === 'ollie') {
      if (cancelled) {
        player.charging = false;
        player.charge = 0;
      } else {
        player.releaseCharge();
      }
    }
  }

  function clear() {
    for (const sources of active.values()) sources.clear();
    for (const action of Object.keys(input)) input[action] = false;
    player.charging = false;
    player.charge = 0;
  }

  return { input, press, release, clear };
}
