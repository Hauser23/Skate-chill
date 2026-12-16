import test from 'node:test';
import assert from 'node:assert/strict';
import { SkatePhysics } from '../src/physics.js';
import { config } from '../src/config.js';
import { roadCenter } from '../src/road.js';

const flat = () => ({ height: 0, normal: { x: 0, y: 1, z: 0 } });
const idle = { push: false, brake: false, left: false, right: false };
function advance(player, seconds, input = idle) {
  for (let t = 0; t < seconds; t += 1 / 120) player.step(1 / 120, input);
}

function fromRest(sampleGround = flat) {
  const player = new SkatePhysics(sampleGround);
  player.speed = 0;
  player.cruising = false;
  return player;
}

test('the game starts and resets at 90 km/h without relocating the menu ride', () => {
  const player = new SkatePhysics(flat);
  assert.equal(player.speed * 3.6, 90);
  assert.equal(player.cruising, true);
  advance(player, 1);
  assert.equal(player.speed * 3.6, 90);
  const position = player.z;
  player.speed = 3;
  player.cruising = false;
  player.setStartSpeed();
  assert.equal(player.speed * 3.6, 90);
  assert.equal(player.cruising, true);
  assert.equal(player.z, position);
  player.reset();
  assert.equal(player.speed * 3.6, 90);
  assert.equal(player.z, 8);
});

test('push is capped, braking slows down, and reset restores the start', () => {
  const player = fromRest();
  advance(player, 10, { ...idle, push: true });
  assert.ok(player.speed > 0 && player.speed <= config.physics.maxSpeed);
  const speed = player.speed;
  advance(player, 1, { ...idle, brake: true });
  assert.ok(player.speed < speed);
  player.reset();
  assert.equal(player.speed, config.physics.startSpeed);
  assert.equal(player.z, 8);
});

test('a push accelerates at foot contact and completes after releasing W', () => {
  const player = fromRest();
  advance(player, config.physics.pushInterval * config.physics.pushContactPhase * 0.8, { ...idle, push: true });
  assert.equal(player.speed, 0);
  assert.ok(player.pushTimer > 0);
  advance(player, 0.2);
  assert.ok(player.speed > 0);
  const speed = player.speed;
  advance(player, config.physics.pushInterval);
  assert.ok(player.speed < speed);
  assert.equal(player.pushTimer, 0);
});

test('two pushes from rest reach 50 km/h on flat ground', () => {
  const player = fromRest();
  let contacts = 0;
  let wasApplied = false;
  for (let i = 0; i < 240 && contacts < 2; i++) {
    player.step(1 / 120, { ...idle, push: true });
    if (player.pushApplied && !wasApplied) contacts++;
    wasApplied = player.pushApplied;
  }
  assert.equal(contacts, 2);
  assert.equal(Math.round(player.speed * 3.6), 50);
});

test('at 60 km/h the push finishes and cruising continues until braking to a stop', () => {
  const player = fromRest();
  advance(player, 4, { ...idle, push: true });
  assert.equal(Math.round(player.speed * 3.6), 60);
  assert.equal(player.pushTimer, 0);
  assert.equal(player.cruising, true);

  advance(player, 5, { ...idle, push: true });
  assert.equal(Math.round(player.speed * 3.6), 60);
  assert.equal(player.pushTimer, 0);
  const distance = player.z;
  advance(player, 1);
  assert.ok(player.z < distance);

  advance(player, 1, { ...idle, push: true, brake: true });
  assert.ok(player.speed > 0 && player.speed < config.physics.maxSpeed);
  assert.equal(player.pushTimer, 0);
  advance(player, 5, { ...idle, push: true, brake: true });
  assert.equal(player.speed, 0);
  assert.equal(player.cruising, false);
  advance(player, 0.1, { ...idle, push: true });
  assert.ok(player.pushTimer > 0);
});

test('downhill reaching the speed limit also ends repeated pushing', () => {
  const player = fromRest(() => ({ height: 0, normal: { x: 0, y: 1, z: -0.2 } }));
  player.speed = config.physics.maxSpeed - 0.01;
  advance(player, 1, { ...idle, push: true });
  assert.equal(player.cruising, true);
  assert.equal(player.pushTimer, 0);
});

test('boost reaches 120 km/h and coasts without restarting pushes after release', () => {
  const player = new SkatePhysics(flat);
  advance(player, 15, { ...idle, boost: true, push: true });
  assert.equal(player.speed, config.physics.boostMaxSpeed);
  assert.equal(player.pushTimer, 0);
  assert.equal(player.cruising, true);

  advance(player, 2, { ...idle, push: true });
  assert.equal(player.speed, config.physics.boostMaxSpeed);
  assert.equal(player.pushTimer, 0);
  advance(player, 1, { ...idle, brake: true, boost: true });
  assert.ok(player.speed < config.physics.boostMaxSpeed);
  advance(player, 10, { ...idle, brake: true, boost: true });
  assert.equal(player.speed, 0);
  assert.equal(player.cruising, false);
  player.reset();
  assert.equal(player.speed, config.physics.startSpeed);
  assert.equal(player.cruising, true);
});

test('boost does not accelerate while charging or airborne and exits manual', () => {
  const player = new SkatePhysics(flat);
  player.speed = config.physics.maxSpeed;
  player.cruising = true;
  advance(player, 1, { ...idle, manual: true });
  assert.ok(player.manual > 0.95);
  advance(player, 1, { ...idle, manual: true, boost: true });
  assert.ok(player.manual < 0.01);
  const speed = player.speed;
  player.startCharge();
  advance(player, 0.2, { ...idle, boost: true });
  assert.equal(player.speed, speed);
  player.releaseCharge();
  advance(player, 0.1, { ...idle, boost: true });
  assert.equal(player.speed, speed);
});

test('releasing boost above 60 does not snap speed down or gain speed downhill', () => {
  const player = new SkatePhysics(() => ({ height: 0, normal: { x: 0, y: 1, z: -0.2 } }));
  advance(player, 8, { ...idle, boost: true });
  assert.ok(player.speed > config.physics.maxSpeed);
  const speed = player.speed;
  advance(player, 1);
  assert.equal(player.speed, speed);
  player.reset();
  assert.equal(player.speed, config.physics.startSpeed);
});

test('braking before foot contact cancels that push impulse', () => {
  const player = fromRest();
  advance(player, 0.1, { ...idle, push: true });
  advance(player, 0.4, { ...idle, brake: true });
  advance(player, 0.5);
  assert.equal(player.speed, 0);
});

test('manual requires speed and settles when released, braking or jumping', () => {
  const player = fromRest();
  advance(player, 0.5, { ...idle, manual: true });
  assert.equal(player.manual, 0);
  player.speed = 6;
  advance(player, 1, { ...idle, manual: true });
  assert.ok(player.manual > 0.95);
  assert.ok(player.speed > 0);
  advance(player, 1);
  assert.ok(player.manual < 0.01);
  advance(player, 1, { ...idle, manual: true });
  assert.ok(player.manual > 0.95);
  advance(player, 1, { ...idle, manual: true, brake: true });
  assert.ok(player.manual < 0.01);
  player.speed = 6;
  advance(player, 1, { ...idle, manual: true });
  player.startCharge();
  player.releaseCharge();
  advance(player, 0.2, { ...idle, manual: true });
  assert.equal(player.grounded, false);
  assert.ok(player.manual < 0.4);
  player.reset();
  assert.equal(player.manual, 0);
});

test('pushing exits manual before starting a foot push', () => {
  const player = fromRest();
  player.speed = 6;
  advance(player, 1, { ...idle, manual: true });
  advance(player, 0.1, { ...idle, push: true });
  assert.equal(player.pushTimer, 0);
  advance(player, 1, { ...idle, push: true });
  assert.ok(player.speed > 6);
});

test('jumping cancels a push before contact', () => {
  const player = fromRest();
  advance(player, 0.1, { ...idle, push: true });
  player.startCharge();
  advance(player, 0.4, { ...idle, push: true });
  assert.equal(player.speed, 0);
  assert.equal(player.pushTimer, 0);
  player.releaseCharge();
  advance(player, 0.2, { ...idle, push: true });
  assert.equal(player.grounded, false);
  assert.equal(player.speed, 0);
  assert.equal(player.pushTimer, 0);
});

test('ollie charges, rises and lands; steering responds gradually', () => {
  const player = new SkatePhysics(flat);
  player.startCharge();
  advance(player, 0.5);
  player.releaseCharge();
  assert.equal(player.grounded, false);
  advance(player, 0.1, { ...idle, left: true });
  assert.ok(player.y > config.physics.boardHeight);
  assert.ok(player.turn > 0 && player.turn < 1);
  advance(player, 2);
  assert.equal(player.grounded, true);
  assert.equal(player.y, config.physics.boardHeight);
});

test('ollie reaches maximum height without needing to charge', () => {
  function jumpHeight(charge) {
    const player = new SkatePhysics(flat);
    player.startCharge();
    advance(player, charge);
    player.releaseCharge();
    let maximum = player.y;
    while (!player.grounded) {
      player.step(1 / 120, idle);
      maximum = Math.max(maximum, player.y);
    }
    return maximum - config.physics.boardHeight;
  }
  const short = jumpHeight(0);
  const charged = jumpHeight(config.physics.maxChargeTime);
  assert.ok(short > 0.45 && short < 0.5, `tap jump should reach full height: ${short}m`);
  assert.ok(Math.abs(charged - short) < 1e-6, `charging should not change height: ${charged} vs ${short}`);
});

test('jumping keeps speed while airborne unless the rider brakes', () => {
  const player = new SkatePhysics(flat);
  player.speed = 10;
  player.cruising = false;
  player.startCharge();
  player.releaseCharge();
  const takeoffSpeed = player.speed;
  let frames = 0;
  while (!player.grounded && frames < 200) {
    player.step(1 / 120, idle);
    assert.equal(player.speed, takeoffSpeed, `speed dropped in mid-air at frame ${frames}`);
    frames++;
  }
  assert.ok(frames > 0);
});

test('downhill accelerates while uphill loses speed', () => {
  const downhill = new SkatePhysics(() => ({ height: 0, normal: { x: 0, y: 1, z: -0.2 } }));
  const uphill = new SkatePhysics(() => ({ height: 0, normal: { x: 0, y: 1, z: 0.2 } }));
  downhill.speed = uphill.speed = 4;
  advance(downhill, 1);
  advance(uphill, 1);
  assert.ok(downhill.speed > 4);
  assert.ok(uphill.speed < 4);
});

test('landing with a strong sideways turn loses speed', () => {
  const straight = new SkatePhysics(flat);
  const sideways = new SkatePhysics(flat);
  straight.speed = sideways.speed = 10;
  straight.startCharge();
  sideways.startCharge();
  straight.releaseCharge();
  sideways.releaseCharge();
  advance(straight, 1);
  advance(sideways, 1, { ...idle, left: true });
  assert.equal(sideways.grounded, true);
  assert.ok(sideways.speed < straight.speed * 0.8);
});

test('road boundaries keep riders on the road without reducing speed', () => {
  for (const z of [8, -80, -4000]) {
    for (const side of [-1, 1]) {
      for (const airborne of [false, true]) {
        const player = new SkatePhysics(flat);
        player.z = z;
        player.x = roadCenter(z) + side * (config.road.rideLimit - 0.1);
        player.speed = config.physics.boostMaxSpeed;
        player.cruising = true;
        player.heading = -side * Math.PI / 2;
        if (airborne) {
          player.startCharge();
          player.releaseCharge();
        }
        player.step(1 / 120, idle);
        assert.ok(Math.abs(player.x - roadCenter(player.z)) <= config.road.rideLimit + 1e-9);
        assert.equal(player.speed, config.physics.boostMaxSpeed);
        if (airborne) assert.equal(player.grounded, false);
        for (let i = 0; i < 120; i++) {
          player.step(1 / 120, { ...idle, left: side < 0, right: side > 0 });
          assert.ok(Math.abs(player.x - roadCenter(player.z)) <= config.road.rideLimit + 1e-9);
        }
      }
    }
  }
});

test('subtle road assist gently centers cruising riders without blocking intentional edge steering', () => {
  const assisted = new SkatePhysics(flat, () => 0);
  assisted.x = 5;
  assisted.speed = config.physics.maxSpeed;
  assisted.cruising = true;
  advance(assisted, 1.5, idle);
  assert.ok(assisted.x < 5 && assisted.x > 0, `expected gentle centering, got x=${assisted.x}`);

  const steered = new SkatePhysics(flat, () => 0);
  steered.x = 5;
  steered.speed = config.physics.maxSpeed;
  steered.cruising = true;
  advance(steered, 1.2, { ...idle, right: true });
  assert.ok(steered.x > 6.5, `expected player steering to reach edge, got x=${steered.x}`);
});
