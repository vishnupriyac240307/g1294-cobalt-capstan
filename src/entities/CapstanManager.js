import { clamp, dist } from '../physics/Vector2.js';

/**
 * Manages capstan drums, relay pulleys, anchor chains, ratchet tension,
 * and order-of-operations interlocks across all levels.
 */
export class CapstanManager {
  constructor(physics) {
    this.physics = physics;
  }

  /**
   * Finds a capstan/anchor node near world coordinates (x, y).
   */
  findNodeAt(nodes, x, y, radius = 32) {
    let best = null;
    let bestD = radius;
    for (const node of nodes) {
      const d = dist({ x, y }, node);
      if (d <= bestD) {
        bestD = d;
        best = node;
      }
    }
    return best;
  }

  /**
   * Finds an active cargo barge near (x, y).
   */
  findBargeAt(barges, x, y, extraRadius = 18) {
    for (const b of barges) {
      if (b.docked || b.destroyed) continue;
      if (dist({ x, y }, b) <= b.radius + extraRadius) {
        return b;
      }
    }
    return null;
  }

  /**
   * Finds the nearest capstan node to the engineer within interaction distance.
   */
  findNearestCapstanToEngineer(nodes, engineer, maxDist = 85) {
    let best = null;
    let bestD = maxDist;
    for (const n of nodes) {
      if (n.type === 'relay') continue;
      const d = dist(engineer, n);
      if (d <= bestD) {
        bestD = d;
        best = n;
      }
    }
    return best;
  }

  /**
   * Checks whether a capstan node's unlock / interlock condition is satisfied.
   */
  isNodeUnlocked(node, state) {
    if (!node.requiresNodeId) return true;
    const reqChain = state.chains.find((c) => c.capstanId === node.requiresNodeId && c.active);
    if (!reqChain) return false;
    return reqChain.ratchetStep >= (node.requiresMinRatchet ?? 1);
  }

  /**
   * Attempts to attach or toggle a chain between capstanNode -> (optional relay) -> barge.
   */
  connectChain(state, capstanNode, barge, relayNode = null, callbacks = {}) {
    if (!capstanNode || !barge || barge.docked || barge.destroyed) {
      return { ok: false, reason: 'Select a valid active cargo barge.' };
    }

    if (capstanNode.type === 'relay') {
      return { ok: false, reason: 'Relay sheaves route chains from a Capstan drum.' };
    }

    if (!this.isNodeUnlocked(capstanNode, state)) {
      return {
        ok: false,
        reason: `Interlock locked: Engage ${capstanNode.requiresLabel || capstanNode.requiresNodeId} first.`,
      };
    }

    // Check max range & solid rock occlusion
    const pullOrigin = relayNode || capstanNode;
    const d1 = relayNode ? dist(capstanNode, relayNode) : 0;
    const d2 = dist(pullOrigin, barge);
    const totalDist = d1 + d2;
    const maxRange = capstanNode.maxRange || 680;

    if (totalDist > maxRange) {
      return { ok: false, reason: `Out of chain reach (${Math.round(totalDist)}/${maxRange}m).` };
    }

    if (
      this.physics.isChainBlocked(pullOrigin, barge, state.walls) ||
      (relayNode && this.physics.isChainBlocked(capstanNode, relayNode, state.walls))
    ) {
      return { ok: false, reason: 'Invalid route: Chain blocked by rock bulkhead!' };
    }

    // Remove existing chain on this capstan if re-rigging
    const existingIdx = state.chains.findIndex((c) => c.capstanId === capstanNode.id);
    if (existingIdx !== -1) {
      state.chains.splice(existingIdx, 1);
    }

    const stepPx = capstanNode.ratchetStepPx || 36;
    const newChain = {
      id: `chain_${capstanNode.id}_${barge.id}`,
      capstanId: capstanNode.id,
      capstanNode,
      relayNode,
      bargeId: barge.id,
      active: true,
      ratchetStep: 1,
      maxRatchet: capstanNode.maxRatchet || 8,
      ratchetStepPx: stepPx,
      baseLength: totalDist,
      targetLength: Math.max(58, totalDist - stepPx * 0.45),
      currentLength: totalDist,
      stiffness: capstanNode.stiffness || 28,
      damping: capstanNode.damping || 6.5,
      maxForce: capstanNode.maxForce || 3400,
      tension: 0.12,
      stress: 0,
      pinched: false,
      manualCrankBoost: false,
    };

    state.chains.push(newChain);
    state.selectedNodeId = capstanNode.id;
    state.stats.chainOps = (state.stats.chainOps || 0) + 1;

    if (callbacks.onConnect) callbacks.onConnect(newChain, capstanNode, barge);
    return { ok: true, chain: newChain };
  }

  /**
   * Adjusts ratchet tension by delta (+1 tighten, -1 slacken).
   */
  stepRatchet(state, capstanId, delta, callbacks = {}) {
    const chain = state.chains.find((c) => c.capstanId === capstanId && c.active);
    if (!chain) {
      return { ok: false, reason: 'No active chain on selected capstan.' };
    }

    const nextStep = clamp(chain.ratchetStep + delta, 0, chain.maxRatchet);
    if (nextStep === chain.ratchetStep) {
      return { ok: false, reason: delta > 0 ? 'Maximum tension reached!' : 'Chain already slack.' };
    }

    chain.ratchetStep = nextStep;
    const minLen = 54;
    // Shorten target length from baseLength proportionally to ratchet steps
    const totalShorten = nextStep * chain.ratchetStepPx;
    chain.targetLength = Math.max(minLen, chain.baseLength - totalShorten);
    chain.capstanNode.wheelAngle = (chain.capstanNode.wheelAngle || 0) + delta * 0.65;
    state.stats.ratchetClicks = (state.stats.ratchetClicks || 0) + 1;

    if (callbacks.onRatchet) callbacks.onRatchet(chain, delta);
    return { ok: true, chain };
  }

  /**
   * Unlatches/releases the pawl on a capstan chain, disconnecting it cleanly so momentum carries the barge.
   */
  unlatchChain(state, capstanId, callbacks = {}) {
    const idx = state.chains.findIndex((c) => c.capstanId === capstanId && c.active);
    if (idx === -1) return false;
    const [removed] = state.chains.splice(idx, 1);
    removed.active = false;
    removed.capstanNode.wheelAngle = (removed.capstanNode.wheelAngle || 0) - 1.2;
    if (callbacks.onUnlatch) callbacks.onUnlatch(removed);
    return true;
  }
}
