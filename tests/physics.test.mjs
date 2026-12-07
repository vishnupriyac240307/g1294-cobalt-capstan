import assert from 'node:assert/strict';
import test from 'node:test';
import { CapstanManager } from '../src/entities/CapstanManager.js';
import { LEVEL_CONFIGS } from '../src/levels/levels.js';
import { PhysicsEngine } from '../src/physics/PhysicsEngine.js';

const clone = (o) => JSON.parse(JSON.stringify(o));

function makeState(idx, physics) {
  const cfg = LEVEL_CONFIGS[idx];
  const nodes = clone(cfg.nodes).map((n) => ({ ...n, wheelAngle: 0 }));
  const barges = clone(cfg.barges).map((b) => ({
    ...b,
    spawn: { x: b.x, y: b.y },
    vel: { x: 0, y: 0 },
    angle: 0,
    angularVel: 0,
    hull: 100,
    reboundCount: 0,
    docked: false,
    destroyed: false,
  }));
  const bumpers = clone(cfg.bumpers).map((b) => ({
    ...b,
    ...physics.getSegmentEndpoints(b),
    hitFlash: 0,
    phase: 0,
  }));
  return {
    level: cfg,
    elapsed: 0,
    nodes,
    barges,
    docks: clone(cfg.docks).map((d) => ({ ...d, occupied: false, acceptedBargeId: null })),
    walls: clone(cfg.walls),
    bumpers,
    barriers: clone(cfg.barriers),
    currents: clone(cfg.currents).map((c) => ({
      ...c,
      timer: 0,
      isWarning: false,
      currentDir: c.directions[0],
    })),
    magnetics: clone(cfg.magnetics).map((m) => ({ ...m, state: 'idle', intensity: 0 })),
    fallingRocks: clone(cfg.fallingRocks).map((r) => ({ ...r, state: 'dormant', vy: 0 })),
    hazards: clone(cfg.hazards),
    chains: [],
    stats: { chainOps: 0, ratchetClicks: 0, rebounds: 0 },
  };
}

function stepSim(s, physics, seconds, callbacks = {}) {
  const dt = 1 / 120;
  for (let i = 0; i < Math.round(seconds / dt); i++) {
    s.elapsed += dt;
    physics.step(s, dt, {
      ...callbacks,
      onBargeDelivered: (b, d, spd) => {
        s.chains = s.chains.filter((c) => c.bargeId !== b.id);
        if (callbacks.onBargeDelivered) callbacks.onBargeDelivered(b, d, spd);
      },
    });
  }
}

test('Level configurations include 4 sectors, hints, and S/A/B rank thresholds', () => {
  assert.equal(LEVEL_CONFIGS.length, 4);
  for (const lvl of LEVEL_CONFIGS) {
    assert.equal(Array.isArray(lvl.hints), true);
    assert.equal(lvl.hints.length, 3);
    assert.ok(lvl.rankThresholds.S > lvl.rankThresholds.A);
    assert.ok(lvl.rankThresholds.A > lvl.rankThresholds.B);
  }
});

test('Sector 01 solves via two-node capstan and angled rebound', () => {
  const physics = new PhysicsEngine();
  const capstans = new CapstanManager(physics);
  const s = makeState(0, physics);
  s.bumpers[0].angleDeg = -32;
  assert.equal(capstans.connectChain(s, s.nodes[1], s.barges[0]).ok, true);
  for (let k = 0; k < 6; k++) capstans.stepRatchet(s, 'C2', 1);
  stepSim(s, physics, 0.7);
  capstans.unlatchChain(s, 'C2');
  stepSim(s, physics, 3.0);
  assert.equal(s.barges[0].docked, true);
  assert.ok(s.barges[0].reboundCount >= 1);
});

test('Sector 02 solves via relay routing, moving bumper, and Deflector-B', () => {
  const physics = new PhysicsEngine();
  const capstans = new CapstanManager(physics);
  const s = makeState(1, physics);
  s.bumpers[1].angleDeg = 8;
  assert.equal(capstans.connectChain(s, s.nodes[1], s.barges[0], s.nodes[3]).ok, true);
  for (let k = 0; k < 5; k++) capstans.stepRatchet(s, 'C2', 1);
  stepSim(s, physics, 0.8);
  capstans.unlatchChain(s, 'C2');
  stepSim(s, physics, 4.5);
  assert.equal(s.barges[0].docked, true);
});

test('Sector 03 solves both Alpha and Beta barges with interlock array', () => {
  const physics = new PhysicsEngine();
  const capstans = new CapstanManager(physics);

  const sA = makeState(2, physics);
  sA.bumpers[0].angleDeg = -34;
  assert.equal(capstans.connectChain(sA, sA.nodes[2], sA.barges[0]).ok, false);
  assert.equal(capstans.connectChain(sA, sA.nodes[1], sA.barges[0], sA.nodes[4]).ok, true);
  for (let k = 0; k < 4; k++) capstans.stepRatchet(sA, 'C2', 1);
  stepSim(sA, physics, 0.6);
  capstans.unlatchChain(sA, 'C2');
  stepSim(sA, physics, 4.0);
  assert.equal(sA.barges[0].docked, true);

  const sB = makeState(2, physics);
  sB.bumpers[0].angleDeg = -24;
  sB.bumpers[1].angleDeg = 12;
  assert.equal(capstans.connectChain(sB, sB.nodes[1], sB.barges[0], sB.nodes[4]).ok, true);
  assert.equal(capstans.connectChain(sB, sB.nodes[2], sB.barges[1], sB.nodes[4]).ok, true);
  for (let k = 0; k < 3; k++) capstans.stepRatchet(sB, 'C3', 1);
  stepSim(sB, physics, 0.5);
  capstans.unlatchChain(sB, 'C3');
  stepSim(sB, physics, 4.5);
  assert.equal(sB.barges[1].docked, true);
});

test('Sector 04 solves both Core Cell and Ballast Unit channels', () => {
  const physics = new PhysicsEngine();
  const capstans = new CapstanManager(physics);

  const sUpper = makeState(3, physics);
  sUpper.bumpers[0].angleDeg = 15;
  sUpper.bumpers[1].angleDeg = -4;
  assert.equal(capstans.connectChain(sUpper, sUpper.nodes[2], sUpper.barges[0], sUpper.nodes[6]).ok, true);
  for (let k = 0; k < 5; k++) capstans.stepRatchet(sUpper, 'C3', 1);
  stepSim(sUpper, physics, 0.6);
  capstans.unlatchChain(sUpper, 'C3');
  stepSim(sUpper, physics, 4.5);
  assert.equal(sUpper.barges[0].docked, true);

  const sLower = makeState(3, physics);
  sLower.bumpers[2].angleDeg = -32;
  assert.equal(capstans.connectChain(sLower, sLower.nodes[1], sLower.barges[1], sLower.nodes[5]).ok, true);
  for (let k = 0; k < 5; k++) capstans.stepRatchet(sLower, 'C2', 1);
  stepSim(sLower, physics, 0.6);
  capstans.unlatchChain(sLower, 'C2');
  stepSim(sLower, physics, 4.5);
  assert.equal(sLower.barges[1].docked, true);
});

test('Direct un-rebounded dock entry is rejected', () => {
  const physics = new PhysicsEngine();
  const s = makeState(0, physics);
  let rejected = false;
  s.barges[0].x = s.docks[0].x;
  s.barges[0].y = s.docks[0].y;
  s.barges[0].vel = { x: 100, y: 0 };
  s.barges[0].reboundCount = 0;
  stepSim(s, physics, 0.05, {
    onDockRejected: () => {
      rejected = true;
    },
  });
  assert.equal(rejected, true);
  assert.equal(s.barges[0].docked, false);
});

test('Barge-to-barge collisions, chain stress snap, and trajectory predictor work', () => {
  const physics = new PhysicsEngine();
  const capstans = new CapstanManager(physics);

  const sCol = makeState(2, physics);
  sCol.barges[0].x = 200;
  sCol.barges[0].y = 500;
  sCol.barges[0].vel = { x: 240, y: 0 };
  sCol.barges[1].x = 280;
  sCol.barges[1].y = 500;
  sCol.barges[1].vel = { x: -160, y: 0 };
  let collided = false;
  stepSim(sCol, physics, 0.4, {
    onBargeCollide: () => {
      collided = true;
    },
  });
  assert.equal(collided, true);

  const sSnap = makeState(0, physics);
  capstans.connectChain(sSnap, sSnap.nodes[0], sSnap.barges[0]);
  sSnap.barges[0].x = 900;
  sSnap.barges[0].y = 200;
  let snapped = false;
  stepSim(sSnap, physics, 2.5, {
    onChainSnap: () => {
      snapped = true;
    },
  });
  assert.equal(snapped, true);

  const sPred = makeState(0, physics);
  sPred.bumpers[0].angleDeg = -32;
  sPred.barges[0].x = 700;
  sPred.barges[0].y = 515;
  sPred.barges[0].vel = { x: 420, y: 0 };
  const pred = physics.predictBargePath(sPred, sPred.barges[0], 40, 1 / 30);
  assert.ok(pred.points.length > 10);
  assert.ok(pred.bouncePoints.length >= 1);
});
