export function createInputState(player, reset) {
  const booleanActions = ['push', 'brake', 'left', 'right', 'manual', 'boost'];
  const input = { push: false, brake: false, left: false, right: false, manual: false, boost: false, steer: 0 };
  const active = new Map([...booleanActions, 'ollie', 'reset'].map((action) => [action, new Set()]));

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

  function setSteer(value) {
    input.steer = value;
  }

  function clear() {
    for (const sources of active.values()) sources.clear();
    for (const action of booleanActions) input[action] = false;
    input.steer = 0;
    player.charging = false;
    player.charge = 0;
  }

  return { input, press, release, setSteer, clear };
}
