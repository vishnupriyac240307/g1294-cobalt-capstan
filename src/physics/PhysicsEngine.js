import {
  clamp,
  closestPointOnSegment,
  dist,
  dot,
  len,
  norm,
  perp,
  reflectVelocity,
  segmentsIntersect,
} from './Vector2.js';

export const WORLD_WIDTH = 1280;
export const WORLD_HEIGHT = 720;

/**
 * Fixed-timestep 2D physics simulation for heavy cargo barges,
 * capstan anchor chains, angled bumper walls, currents, and magnetic tremors.
 */
export class PhysicsEngine {
  constructor() {
    this.bargeGravity = 235;
    this.linearDrag = 0.24;
    this.maxBargeSpeed = 860;
  }

  /**
   * Checks if a proposed chain path intersects any solid wall/rock obstacle.
   */
  isChainBlocked(p1, p2, solidWalls) {
    for (const w of solidWalls) {
      if (w.allowChainPass) continue;
      if (segmentsIntersect(p1, p2, w.a, w.b, 14)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Computes current effective angle endpoints for a bumper wall segment.
   */
  getSegmentEndpoints(seg) {
    if (seg.cx !== undefined && seg.cy !== undefined && seg.halfLen !== undefined) {
      const cx = seg.cx;
      const cy = seg.cy;
      const halfLen = seg.halfLen;
      const rad = ((seg.angleDeg ?? 0) * Math.PI) / 180;
      const dx = Math.cos(rad) * halfLen;
      const dy = Math.sin(rad) * halfLen;
      return {
        a: { x: cx - dx, y: cy - dy },
        b: { x: cx + dx, y: cy + dy },
      };
    }
    return { a: seg.a, b: seg.b };
  }

  /**
   * Advances all barges, chains, currents, tremors, and collisions by fixed dt.
   */
  step(state, dt, callbacks = {}) {
    const {
      barges,
      chains,
      walls,
      bumpers,
      barriers,
      currents,
      magnetics,
      fallingRocks,
      docks,
      hazards,
    } = state;

    // 1. Update moving bumpers & industrial barriers velocities
    const dynamicSegments = [];
    for (const b of bumpers) {
      const prevCx = b.cx;
      const prevCy = b.cy;
      if (b.oscillate) {
        b.phase = (b.phase || 0) + dt * b.oscillate.speed;
        const s = Math.sin(b.phase);
        b.cx = b.baseCx + b.oscillate.dx * s;
        b.cy = b.baseCy + b.oscillate.dy * s;
      }
      b.vx = (b.cx - prevCx) / dt;
      b.vy = (b.cy - prevCy) / dt;
      b.hitFlash = Math.max(0, (b.hitFlash || 0) - dt * 3.5);
      const pts = this.getSegmentEndpoints(b);
      b.a = pts.a;
      b.b = pts.b;
      dynamicSegments.push({ ...b, isBumper: true });
    }

    for (const bar of barriers) {
      const prevX = bar.x;
      const prevY = bar.y;
      bar.phase = (bar.phase || 0) + dt * bar.speed;
      const t = 0.5 - 0.5 * Math.cos(bar.phase);
      bar.x = bar.start.x + (bar.end.x - bar.start.x) * t;
      bar.y = bar.start.y + (bar.end.y - bar.start.y) * t;
      bar.vx = (bar.x - prevX) / dt;
      bar.vy = (bar.y - prevY) / dt;

      const rad = ((bar.angleDeg || 0) * Math.PI) / 180;
      const dx = Math.cos(rad) * bar.halfLen;
      const dy = Math.sin(rad) * bar.halfLen;
      bar.a = { x: bar.x - dx, y: bar.y - dy };
      bar.b = { x: bar.x + dx, y: bar.y + dy };
      dynamicSegments.push({
        ...bar,
        isBumper: false,
        isBarrier: true,
        restitution: 0.72,
        friction: 0.08,
      });
    }

    // 2. Update shifting current cycles
    for (const cur of currents) {
      cur.timer += dt;
      const period = cur.cyclePeriod || 7.5;
      if (cur.timer >= period) {
        cur.timer -= period;
        cur.dirIndex = (cur.dirIndex + 1) % cur.directions.length;
        if (callbacks.onCurrentShift) callbacks.onCurrentShift(cur);
      }
      const timeLeft = period - cur.timer;
      cur.isWarning = timeLeft <= 1.6;
      cur.currentDir = cur.directions[cur.dirIndex];
    }

    // 3. Update magnetic ore tremors
    for (const mag of magnetics) {
      mag.timer += dt;
      const totalCycle = mag.idleDuration + mag.warnDuration + mag.activeDuration;
      const t = mag.timer % totalCycle;
      const prevState = mag.state;
      if (t < mag.idleDuration) {
        mag.state = 'idle';
        mag.intensity = 0;
      } else if (t < mag.idleDuration + mag.warnDuration) {
        mag.state = 'warning';
        mag.intensity = (t - mag.idleDuration) / mag.warnDuration;
      } else {
        mag.state = 'active';
        const actT = (t - mag.idleDuration - mag.warnDuration) / mag.activeDuration;
        mag.intensity = Math.sin(actT * Math.PI);
      }
      if (mag.state === 'warning' && prevState === 'idle' && callbacks.onTremorWarning) {
        callbacks.onTremorWarning(mag);
      }
      if (mag.state === 'active' && prevState !== 'active' && callbacks.onTremorActive) {
        callbacks.onTremorActive(mag);
      }
    }

    // 4. Update falling rocks
    for (const rock of fallingRocks) {
      rock.timer += dt;
      const cycle = rock.interval || 8.0;
      const phase = rock.timer % cycle;
      const prevPhaseState = rock.state;
      if (phase < cycle - 3.2) {
        rock.state = 'dormant';
        rock.y = rock.startY;
        rock.vy = 0;
      } else if (phase < cycle - 1.6) {
        rock.state = 'warning';
        rock.y = rock.startY + Math.sin(phase * 38) * 2;
      } else {
        rock.state = 'falling';
        rock.vy = Math.min(540, (rock.vy || 0) + 640 * dt);
        rock.y += rock.vy * dt;
        if (rock.y > WORLD_HEIGHT + 80) {
          rock.state = 'dormant';
        }
      }
      if (rock.state === 'falling' && prevPhaseState === 'warning' && callbacks.onRockFall) {
        callbacks.onRockFall(rock);
      }
    }

    // 5. Integrate each active Cargo Barge
    const allSegments = [
      ...walls.map((w) => ({ ...w, vx: 0, vy: 0, isBumper: false })),
      ...dynamicSegments,
    ];

    for (const barge of barges) {
      if (barge.docked || barge.destroyed) continue;

      let fx = 0;
      let fy = barge.mass * this.bargeGravity;

      // Apply shifting underground currents
      for (const cur of currents) {
        if (
          barge.x >= cur.x &&
          barge.x <= cur.x + cur.w &&
          barge.y >= cur.y &&
          barge.y <= cur.y + cur.h
        ) {
          const factor = cur.isWarning ? 0.55 : 1.0;
          fx += cur.currentDir.x * cur.strength * factor * barge.mass;
          fy += cur.currentDir.y * cur.strength * factor * barge.mass;
        }
      }

      // Apply magnetic ore tremor forces
      for (const mag of magnetics) {
        if (mag.state !== 'active') continue;
        const d = dist(barge, mag);
        if (d < mag.radius && d > 8) {
          const falloff = 1 - d / mag.radius;
          const dirToMag = norm({ x: mag.x - barge.x, y: mag.y - barge.y });
          const magForce = mag.strength * falloff * (0.65 + 0.35 * mag.intensity) * barge.mass;
          if (mag.mode === 'repulse') {
            fx -= dirToMag.x * magForce;
            fy -= dirToMag.y * magForce;
          } else if (mag.mode === 'swirl') {
            const tangent = perp(dirToMag);
            fx += (dirToMag.x * 0.45 + tangent.x * 0.85) * magForce;
            fy += (dirToMag.y * 0.45 + tangent.y * 0.85) * magForce;
          } else {
            fx += dirToMag.x * magForce;
            fy += dirToMag.y * magForce;
          }
        }
      }

      // Apply capstan chain tension forces
      let inActiveTremor = false;
      for (const mag of magnetics) {
        if (mag.state === 'active' && dist(barge, mag) < mag.radius) {
          inActiveTremor = true;
          break;
        }
      }

      for (const chain of chains) {
        if (!chain.active || chain.bargeId !== barge.id) continue;

        const pullOrigin = chain.relayNode ? chain.relayNode : chain.capstanNode;
        const seg1 = chain.relayNode ? dist(chain.capstanNode, chain.relayNode) : 0;
        const seg2 = dist(pullOrigin, barge);
        const totalLen = seg1 + seg2;
        chain.currentLength = totalLen;

        // Check if rock wall now pinches the chain
        if (
          this.isChainBlocked(pullOrigin, barge, walls) ||
          (chain.relayNode && this.isChainBlocked(chain.capstanNode, chain.relayNode, walls))
        ) {
          chain.pinched = true;
        } else {
          chain.pinched = false;
        }

        const extension = totalLen - chain.targetLength;
        const boost = chain.manualCrankBoost ? 1.2 : 1.0;
        if (extension > 0) {
          const pullDir = norm({ x: pullOrigin.x - barge.x, y: pullOrigin.y - barge.y });
          // Stiff mechanical spring + velocity damping along rope axis
          const k = (chain.stiffness || 28) * boost;
          const c = chain.damping || 6.5;
          const vAlong = dot(barge.vel, pullDir);
          const springForce = clamp(extension * k - vAlong * c, 0, (chain.maxForce || 3400) * boost);

          // Add slight magnetic tremor jitter if any tremor is active nearby
          const jitter = inActiveTremor ? 1 + Math.sin(state.elapsed * 32) * 0.14 : 1;

          fx += pullDir.x * springForce * jitter;
          fy += pullDir.y * springForce * jitter;

          chain.tension = clamp(
            extension / 120 + (chain.ratchetStep / chain.maxRatchet) * 0.35,
            0.05,
            1
          );
        } else {
          chain.tension = (chain.ratchetStep / chain.maxRatchet) * 0.25;
        }

        // Accumulate chain stress when pinched by rock or overloaded during a magnetic surge
        if (chain.pinched) {
          chain.stress = Math.min(1, (chain.stress || 0) + dt * 0.58);
        } else if (inActiveTremor && chain.tension > 0.88) {
          chain.stress = Math.min(1, (chain.stress || 0) + dt * 0.45);
        } else {
          chain.stress = Math.max(0, (chain.stress || 0) - dt * 0.42);
        }

        if (chain.stress >= 1) {
          chain.active = false;
          if (callbacks.onChainSnap) {
            callbacks.onChainSnap(chain, barge);
          }
        }
      }

      // Integrate velocity & position
      barge.vel.x += (fx / barge.mass) * dt;
      barge.vel.y += (fy / barge.mass) * dt;

      const damp = Math.exp(-this.linearDrag * dt);
      barge.vel.x *= damp;
      barge.vel.y *= damp;

      const spd = len(barge.vel);
      if (spd > this.maxBargeSpeed) {
        const s = this.maxBargeSpeed / spd;
        barge.vel.x *= s;
        barge.vel.y *= s;
      }

      barge.x += barge.vel.x * dt;
      barge.y += barge.vel.y * dt;
      barge.angle += barge.angularVel * dt;
      barge.angularVel *= Math.exp(-1.8 * dt);

      // 6. Collisions against walls, angled bumpers, and moving barriers
      for (const seg of allSegments) {
        const cp = closestPointOnSegment(barge, seg.a, seg.b);
        let dx = barge.x - cp.x;
        let dy = barge.y - cp.y;
        let d = Math.hypot(dx, dy);
        const minDist = barge.radius + (seg.halfThickness || 7);

        if (d < minDist) {
          let n;
          if (d > 1e-5) {
            n = { x: dx / d, y: dy / d };
          } else {
            const t = norm({ x: seg.b.x - seg.a.x, y: seg.b.y - seg.a.y });
            n = perp(t);
          }

          const overlap = minDist - d;
          barge.x += n.x * overlap;
          barge.y += n.y * overlap;

          const relVel = {
            x: barge.vel.x - (seg.vx || 0),
            y: barge.vel.y - (seg.vy || 0),
          };
          const vn = dot(relVel, n);

          if (vn < 0) {
            const impactSpeed = -vn;
            const e = seg.restitution ?? 0.6;
            const reflectedRel = reflectVelocity(relVel, n, e);

            // Surface friction on tangent
            const tang = perp(n);
            const vt = dot(reflectedRel, tang);
            const fric = seg.friction ?? 0.06;
            const vtAfter = vt * (1 - fric);
            const finalRel = {
              x: reflectedRel.x - (vt - vtAfter) * tang.x,
              y: reflectedRel.y - (vt - vtAfter) * tang.y,
            };

            barge.vel.x = finalRel.x + (seg.vx || 0);
            barge.vel.y = finalRel.y + (seg.vy || 0);
            barge.angularVel += (vt / barge.radius) * 0.25;

            if (seg.isBumper && impactSpeed > 32) {
              barge.reboundCount = (barge.reboundCount || 0) + 1;
              barge.lastBumperId = seg.id;
              const liveBumper = bumpers.find((b) => b.id === seg.id);
              if (liveBumper) liveBumper.hitFlash = 1.0;
              if (callbacks.onBumperHit) {
                callbacks.onBumperHit(barge, seg, cp, impactSpeed, n);
              }
            } else if (!seg.isBumper && impactSpeed > 55) {
              if (impactSpeed > 440) {
                const dmg = Math.min(28, Math.round((impactSpeed - 420) * 0.08));
                barge.hull = Math.max(0, barge.hull - dmg);
              }
              if (callbacks.onWallHit) {
                callbacks.onWallHit(barge, seg, cp, impactSpeed, n);
              }
            }
          }
        }
      }

      // 7. Collisions against falling rock hazards
      for (const rock of fallingRocks) {
        if (rock.state !== 'falling') continue;
        const d = dist(barge, rock);
        const minD = barge.radius + rock.radius;
        if (d < minD && d > 1e-4) {
          const n = { x: (barge.x - rock.x) / d, y: (barge.y - rock.y) / d };
          barge.x += n.x * (minD - d);
          barge.y += n.y * (minD - d);
          barge.vel.x += n.x * 180;
          barge.vel.y += Math.max(120, n.y * 180);
          barge.hull = Math.max(0, barge.hull - 25);
          if (callbacks.onRockHitBarge) callbacks.onRockHitBarge(barge, rock);
        }
      }

      // 8. World bounds & hazard pits
      if (barge.x < barge.radius + 10) {
        barge.x = barge.radius + 10;
        barge.vel.x = Math.abs(barge.vel.x) * 0.65;
      } else if (barge.x > WORLD_WIDTH - barge.radius - 10) {
        barge.x = WORLD_WIDTH - barge.radius - 10;
        barge.vel.x = -Math.abs(barge.vel.x) * 0.65;
      }
      if (barge.y < barge.radius + 10) {
        barge.y = barge.radius + 10;
        barge.vel.y = Math.abs(barge.vel.y) * 0.65;
      }

      for (const haz of hazards) {
        if (
          barge.x + barge.radius * 0.5 > haz.x &&
          barge.x - barge.radius * 0.5 < haz.x + haz.w &&
          barge.y + barge.radius * 0.65 > haz.y
        ) {
          barge.hull = 0;
          barge.destroyed = true;
          if (callbacks.onBargeDestroyed) {
            callbacks.onBargeDestroyed(barge, haz.reason || 'Cargo barge fell into the abyssal sump.');
          }
        }
      }

      if (barge.y > WORLD_HEIGHT + 40 && !barge.destroyed) {
        barge.hull = 0;
        barge.destroyed = true;
        if (callbacks.onBargeDestroyed) {
          callbacks.onBargeDestroyed(barge, 'Cargo barge plunged out of the shaft.');
        }
      }

      if (barge.hull <= 0 && !barge.destroyed) {
        barge.destroyed = true;
        if (callbacks.onBargeDestroyed) {
          callbacks.onBargeDestroyed(barge, 'Cargo hull integrity compromised by heavy impacts.');
        }
      }

      // 9. Delivery dock detection (requires rebound & controlled entry speed)
      for (const dock of docks) {
        if (dock.acceptedBargeId && dock.acceptedBargeId !== barge.id) continue;
        if (dock.targetBargeId && dock.targetBargeId !== barge.id) continue;

        const d = dist(barge, dock);
        if (d <= dock.radius) {
          const speed = len(barge.vel);
          const maxSpeed = dock.maxEntrySpeed || 280;
          const minRebounds = dock.minRebounds ?? 1;

          if (barge.reboundCount < minRebounds) {
            // Reject direct un-rebounded entry with elastic pushback
            const push = norm({ x: barge.x - dock.x, y: barge.y - dock.y });
            barge.vel.x = push.x * 160;
            barge.vel.y = push.y * 160;
            if (callbacks.onDockRejected) {
              callbacks.onDockRejected(barge, dock, 'REBOUND REQUIRED: Bank off angled bumper wall first!');
            }
          } else if (speed > maxSpeed) {
            // Too fast: shock-absorber bounce!
            const push = norm({ x: barge.x - dock.x, y: barge.y - dock.y });
            barge.vel.x = push.x * speed * 0.55;
            barge.vel.y = push.y * speed * 0.55;
            if (callbacks.onDockRejected) {
              callbacks.onDockRejected(barge, dock, `TOO FAST (${Math.round(speed)} > ${maxSpeed})! Reduce tension or brake!`);
            }
          } else {
            // Successful safe delivery!
            barge.docked = true;
            barge.x = dock.x;
            barge.y = dock.y;
            barge.vel.x = 0;
            barge.vel.y = 0;
            barge.angularVel = 0;
            dock.occupied = true;
            dock.acceptedBargeId = barge.id;
            if (callbacks.onBargeDelivered) {
              callbacks.onBargeDelivered(barge, dock, speed);
            }
          }
        }
      }
    }

    // 10. Barge-to-barge elastic collisions
    for (let i = 0; i < barges.length; i++) {
      const b1 = barges[i];
      if (b1.docked || b1.destroyed) continue;
      for (let j = i + 1; j < barges.length; j++) {
        const b2 = barges[j];
        if (b2.docked || b2.destroyed) continue;

        const dx = b2.x - b1.x;
        const dy = b2.y - b1.y;
        const d = Math.hypot(dx, dy);
        const minDist = b1.radius + b2.radius;

        if (d < minDist) {
          const n = d > 1e-5 ? { x: dx / d, y: dy / d } : { x: 1, y: 0 };
          const overlap = minDist - d;
          const invM1 = 1 / b1.mass;
          const invM2 = 1 / b2.mass;
          const invSum = invM1 + invM2;

          b1.x -= n.x * overlap * (invM1 / invSum);
          b1.y -= n.y * overlap * (invM1 / invSum);
          b2.x += n.x * overlap * (invM2 / invSum);
          b2.y += n.y * overlap * (invM2 / invSum);

          const rvx = b2.vel.x - b1.vel.x;
          const rvy = b2.vel.y - b1.vel.y;
          const vn = rvx * n.x + rvy * n.y;

          if (vn < 0) {
            const e = 0.85;
            const impulse = (-(1 + e) * vn) / invSum;
            b1.vel.x -= impulse * invM1 * n.x;
            b1.vel.y -= impulse * invM1 * n.y;
            b2.vel.x += impulse * invM2 * n.x;
            b2.vel.y += impulse * invM2 * n.y;

            const tang = perp(n);
            const vt = rvx * tang.x + rvy * tang.y;
            b1.angularVel -= (vt / b1.radius) * 0.2;
            b2.angularVel += (vt / b2.radius) * 0.2;

            const impactSpeed = -vn;
            if (impactSpeed > 480) {
              const dmg = Math.min(18, Math.round((impactSpeed - 460) * 0.05));
              b1.hull = Math.max(0, b1.hull - dmg);
              b2.hull = Math.max(0, b2.hull - dmg);
            }
            if (impactSpeed > 45 && callbacks.onBargeCollide) {
              const contactPt = {
                x: b1.x + n.x * b1.radius,
                y: b1.y + n.y * b1.radius,
              };
              callbacks.onBargeCollide(b1, b2, contactPt, impactSpeed);
            }
          }
        }
      }
    }
  }

  /**
   * Simulates a short forward ballistic + rebound trajectory for visual aiming guides.
   */
  predictBargePath(state, barge, steps = 40, dt = 1 / 30) {
    const points = [{ x: barge.x, y: barge.y }];
    const bouncePoints = [];
    let px = barge.x;
    let py = barge.y;
    let vx = barge.vel.x;
    let vy = barge.vel.y;

    const segments = [
      ...state.walls.map((w) => ({ ...w, isBumper: false })),
      ...state.bumpers.map((b) => ({ ...b, isBumper: true })),
    ];

    for (let s = 0; s < steps; s++) {
      let fx = 0;
      let fy = barge.mass * this.bargeGravity;

      for (const cur of state.currents) {
        if (px >= cur.x && px <= cur.x + cur.w && py >= cur.y && py <= cur.y + cur.h) {
          const factor = cur.isWarning ? 0.55 : 1.0;
          fx += cur.currentDir.x * cur.strength * factor * barge.mass;
          fy += cur.currentDir.y * cur.strength * factor * barge.mass;
        }
      }

      vx += (fx / barge.mass) * dt;
      vy += (fy / barge.mass) * dt;
      const damp = Math.exp(-this.linearDrag * dt);
      vx *= damp;
      vy *= damp;
      px += vx * dt;
      py += vy * dt;

      for (const seg of segments) {
        const cp = closestPointOnSegment({ x: px, y: py }, seg.a, seg.b);
        const dx = px - cp.x;
        const dy = py - cp.y;
        const d = Math.hypot(dx, dy);
        const minDist = barge.radius + (seg.halfThickness || 7);
        if (d < minDist) {
          const n = d > 1e-5 ? { x: dx / d, y: dy / d } : perp(norm({ x: seg.b.x - seg.a.x, y: seg.b.y - seg.a.y }));
          px += n.x * (minDist - d);
          py += n.y * (minDist - d);
          const vn = vx * n.x + vy * n.y;
          if (vn < 0) {
            const refl = reflectVelocity({ x: vx, y: vy }, n, seg.restitution ?? 0.6);
            vx = refl.x;
            vy = refl.y;
            if (seg.isBumper) bouncePoints.push({ x: cp.x, y: cp.y });
          }
        }
      }

      points.push({ x: px, y: py });
      if (py > WORLD_HEIGHT + 10) break;
    }

    return { points, bouncePoints };
  }
}
