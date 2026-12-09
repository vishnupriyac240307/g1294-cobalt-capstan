import { WORLD_HEIGHT, WORLD_WIDTH } from '../physics/PhysicsEngine.js';
import { dist, norm } from '../physics/Vector2.js';

/**
 * Renders the deep-crust cobalt mine environment, machinery, chains,
 * cargo barges, hazards, engineer animations, and victory sequence.
 */
export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.ambientMotes = Array.from({ length: 48 }, () => ({
      x: Math.random() * WORLD_WIDTH,
      y: Math.random() * WORLD_HEIGHT,
      r: 1 + Math.random() * 2.2,
      vx: (Math.random() - 0.5) * 14,
      vy: -6 - Math.random() * 14,
      alpha: 0.15 + Math.random() * 0.45,
    }));
    this.menuTime = 0;
  }

  /**
   * Animated industrial background rendered behind the Main Menu.
   */
  renderMenuBackground(dt, theme = null) {
    this.menuTime += dt;
    const ctx = this.ctx;
    ctx.save();

    const grad = ctx.createLinearGradient(0, 0, 0, WORLD_HEIGHT);
    grad.addColorStop(0, theme?.bgTop || '#060a12');
    grad.addColorStop(1, theme?.bgBottom || '#0e1b30');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    // Distant mine arches and steel girders
    ctx.strokeStyle = theme?.gridLine || 'rgba(52, 130, 255, 0.08)';
    ctx.lineWidth = 2;
    for (let x = 80; x < WORLD_WIDTH; x += 220) {
      ctx.beginPath();
      ctx.moveTo(x, WORLD_HEIGHT);
      ctx.lineTo(x + 40, 120);
      ctx.lineTo(x + 140, 120);
      ctx.lineTo(x + 180, WORLD_HEIGHT);
      ctx.stroke();
    }

    // Giant rotating background capstan gears
    this._drawGear(ctx, 210, 520, 140, 14, this.menuTime * 0.15, theme?.gridLine || 'rgba(34, 227, 255, 0.08)');
    this._drawGear(ctx, 1080, 220, 175, 16, -this.menuTime * 0.12, 'rgba(255, 122, 26, 0.07)');
    this._drawGear(ctx, 640, 360, 220, 20, this.menuTime * 0.08, theme?.gridLine || 'rgba(52, 130, 255, 0.07)');

    // Glowing crystal silhouettes
    this._drawCrystalCluster(ctx, 110, 660, theme?.crystal || '#22e3ff', 1.4, this.menuTime);
    this._drawCrystalCluster(ctx, 1150, 650, theme?.primary || '#3482ff', 1.6, this.menuTime + 1.5);

    this._updateAndDrawMotes(ctx, dt, theme?.accent || '#22e3ff');
    ctx.restore();
  }

  /**
   * Full gameplay scene render.
   */
  renderScene(state, options = {}) {
    const ctx = this.ctx;
    const { level, engineer, barges, chains, docks, walls, bumpers, barriers, currents, magnetics, fallingRocks, hazards, particles } =
      state;

    ctx.save();

    // Camera micro-shake on impact or magnetic tremor
    if (options.shakeEnabled && state.shake > 0.01) {
      const sx = (Math.random() - 0.5) * state.shake * 10;
      const sy = (Math.random() - 0.5) * state.shake * 10;
      ctx.translate(sx, sy);
    }

    // 1. Background gradient & strata (tinted by active user theme when non-default)
    const t = level.theme;
    const customTheme = options.theme && options.theme.id !== 'cobalt' ? options.theme : null;
    const bg = ctx.createLinearGradient(0, 0, 0, WORLD_HEIGHT);
    bg.addColorStop(0, customTheme ? customTheme.bgTop : t.bgTop);
    bg.addColorStop(1, customTheme ? customTheme.bgBottom : t.bgBottom);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    this._drawMineBackdrop(ctx, state, customTheme);

    // 2. Central Cobalt Core Reactor (Level 4)
    if (level.hasCoreReactor) {
      this._drawCoreReactor(ctx, state);
    }

    // 3. Shifting Underground Currents
    for (const cur of currents) {
      this._drawCurrentZone(ctx, cur, state.elapsed);
    }

    // 4. Magnetic Ore Formations & Pulses
    for (const mag of magnetics) {
      this._drawMagneticNode(ctx, mag, state.elapsed);
    }

    // 5. Hazard Abyssal Sumps
    for (const haz of hazards) {
      this._drawHazardSump(ctx, haz, state.elapsed);
    }

    // 6. Delivery Docks
    for (const dock of docks) {
      this._drawDock(ctx, dock, state.elapsed);
    }

    // 7. Solid Rock Walls & Bulkheads
    for (const w of walls) {
      this._drawWallSegment(ctx, w, level.theme);
    }

    // 8. Engineer Catwalks & Unstable Platforms
    for (const plat of state.platforms) {
      this._drawPlatform(ctx, plat, state.elapsed);
    }

    // 9. Moving Industrial Barriers
    for (const bar of barriers) {
      this._drawBarrier(ctx, bar);
    }

    // 10. Angled Bumper Walls + Rebound Aim Guides
    for (const bmp of bumpers) {
      this._drawBumper(ctx, bmp, state, options.showGuides !== false);
    }

    // 11. Falling Rocks
    for (const rock of fallingRocks) {
      this._drawFallingRock(ctx, rock, state.elapsed);
    }

    // 12. Capstans & Relay Sheaves
    for (const node of state.nodes) {
      this._drawCapstanNode(ctx, node, state);
    }

    // 13. Mechanical Chains & Drag Preview
    for (const chain of chains) {
      if (chain.active) {
        const barge = barges.find((b) => b.id === chain.bargeId);
        if (barge) this._drawChain(ctx, chain, barge, state.elapsed);
      }
    }
    if (state.dragPreview) {
      this._drawDragPreview(ctx, state.dragPreview);
    }

    // 14. Dynamic Ballistic & Rebound Trajectory Predictor + Heavy Cargo Barges
    if (options.showGuides !== false && options.physics && !state.victoryCinematic) {
      for (const barge of barges) {
        if (!barge.docked && !barge.destroyed && Math.hypot(barge.vel.x, barge.vel.y) > 28) {
          this._drawPredictedTrajectory(ctx, options.physics.predictBargePath(state, barge));
        }
      }
    }

    for (const barge of barges) {
      this._drawBarge(ctx, barge, docks, state.elapsed);
    }

    // 15. Mining Engineer Character
    this._drawEngineer(ctx, engineer, state);

    // 16. Interactive Tactical Clue Overlays
    if (state.hintOpen && state.hintVisuals && !state.victoryCinematic) {
      this._drawClueOverlays(ctx, state);
    }

    // 17. Particles, Shockwaves, Floating Text + Hover Telemetry Tooltip
    particles.render(ctx);
    if (state.hoverTarget?.type === 'barge') {
      const hb = barges.find((b) => b.id === state.hoverTarget.id && !b.destroyed);
      if (hb) this._drawBargeTooltip(ctx, hb);
    }

    // 17. Ambient drifting dust & lighting vignette
    this._updateAndDrawMotes(ctx, 1 / 60, customTheme ? customTheme.crystal : level.theme.crystalColor);

    if (state.victoryCinematic) {
      this._drawVictoryCinematicOverlay(ctx, state);
    }

    ctx.restore();
  }

  _drawMineBackdrop(ctx, state, customTheme = null) {
    const t = state.elapsed;
    // Steel support ribs & industrial mining rails
    ctx.strokeStyle = customTheme ? customTheme.gridLine : 'rgba(143, 163, 188, 0.08)';
    ctx.lineWidth = 2;
    for (let x = 140; x < WORLD_WIDTH; x += 260) {
      ctx.beginPath();
      ctx.moveTo(x, 74);
      ctx.lineTo(x, 650);
      ctx.stroke();

      // Cross truss
      ctx.beginPath();
      ctx.moveTo(x - 16, 74);
      ctx.lineTo(x + 16, 120);
      ctx.moveTo(x + 16, 74);
      ctx.lineTo(x - 16, 120);
      ctx.stroke();
    }

    // Background mine haulage rail track silhouette
    ctx.strokeStyle = 'rgba(255, 176, 32, 0.09)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(40, 618);
    ctx.lineTo(1240, 618);
    ctx.stroke();

    // Rotating background gears
    this._drawGear(ctx, 310, 260, 74, 12, t * 0.25, 'rgba(143, 163, 188, 0.06)');
    this._drawGear(ctx, 980, 280, 90, 14, -t * 0.2, 'rgba(34, 227, 255, 0.05)');

    // Crystal clusters tucked in corners & ceiling shimmer
    const crystalClr = customTheme ? customTheme.crystal : state.level.theme.crystalColor;
    this._drawCrystalCluster(ctx, 88, 636, crystalClr, 0.9, t);
    this._drawCrystalCluster(ctx, 1188, 636, crystalClr, 1.0, t + 2.1);
    this._drawCrystalCluster(ctx, 360, 86, crystalClr, -0.55, t + 0.9);
    this._drawCrystalCluster(ctx, 920, 86, crystalClr, -0.6, t + 3.2);

    // Overhead amber worklights with subtle generator flicker
    for (let i = 0; i < 3; i++) {
      const lx = [220, 640, 1060][i];
      const flicker = 0.12 + 0.03 * Math.sin(t * 7.5 + i * 2.1);
      const cone = ctx.createRadialGradient(lx, 76, 6, lx, 160, 220);
      cone.addColorStop(0, `rgba(255, 196, 100, ${flicker})`);
      cone.addColorStop(1, 'rgba(255, 196, 100, 0)');
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.arc(lx, 120, 220, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _drawGear(ctx, cx, cy, r, teeth, angle, color) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
    ctx.stroke();

    for (let i = 0; i < teeth; i++) {
      const a = (i / teeth) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r * 0.75, Math.sin(a) * r * 0.75);
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawCrystalCluster(ctx, x, y, color, scale, t) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    const pulse = 0.65 + 0.35 * Math.sin(t * 2.2);
    ctx.shadowColor = color;
    ctx.shadowBlur = 12 * pulse;
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.55 + 0.25 * pulse;

    const shards = [
      [-14, 0, -6, -34, 2, 0],
      [-2, 0, 6, -46, 14, 0],
      [8, 0, 18, -26, 22, 0],
    ];
    for (const [x1, y1, x2, y2, x3, y3] of shards) {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineTo(x3, y3);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  _drawCoreReactor(ctx, state) {
    const cx = 640;
    const cy = 360;
    const active = state.victoryCinematic;
    const t = state.elapsed;

    ctx.save();
    // Outer ring
    ctx.strokeStyle = active ? '#22e3ff' : 'rgba(52, 130, 255, 0.35)';
    ctx.lineWidth = active ? 5 : 3;
    ctx.beginPath();
    ctx.arc(cx, cy, 88, 0, Math.PI * 2);
    ctx.stroke();

    // Inner turbine blades
    this._drawGear(
      ctx,
      cx,
      cy,
      68,
      12,
      active ? t * 3.8 : t * 0.15,
      active ? 'rgba(34, 227, 255, 0.85)' : 'rgba(143, 163, 188, 0.25)'
    );

    const glow = ctx.createRadialGradient(cx, cy, 6, cx, cy, active ? 130 : 65);
    glow.addColorStop(0, active ? 'rgba(34, 227, 255, 0.85)' : 'rgba(29, 95, 214, 0.28)');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, active ? 130 : 65, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = active ? '#22e3ff' : '#8fa3bc';
    ctx.fillText(active ? 'CORE ONLINE' : 'CORE DORMANT', cx, cy + 4);
    ctx.restore();
  }

  _drawCurrentZone(ctx, cur, t) {
    ctx.save();
    ctx.fillStyle = cur.isWarning ? 'rgba(255, 176, 32, 0.10)' : 'rgba(34, 227, 255, 0.08)';
    ctx.strokeStyle = cur.isWarning ? 'rgba(255, 176, 32, 0.5)' : 'rgba(34, 227, 255, 0.32)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 6]);
    ctx.fillRect(cur.x, cur.y, cur.w, cur.h);
    ctx.strokeRect(cur.x, cur.y, cur.w, cur.h);
    ctx.setLineDash([]);

    // Animated directional flow chevrons
    const dir = cur.currentDir || cur.directions[0];
    const angle = Math.atan2(dir.y, dir.x);
    const cols = Math.max(2, Math.floor(cur.w / 85));
    const rows = Math.max(2, Math.floor(cur.h / 75));
    const offset = (t * 48) % 50;

    ctx.strokeStyle = cur.isWarning ? 'rgba(255, 176, 32, 0.72)' : 'rgba(34, 227, 255, 0.55)';
    ctx.lineWidth = 2;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const bx = cur.x + ((c + 0.5) / cols) * cur.w + dir.x * (offset - 25);
        const by = cur.y + ((r + 0.5) / rows) * cur.h + dir.y * (offset - 25);
        if (bx < cur.x + 14 || bx > cur.x + cur.w - 14 || by < cur.y + 14 || by > cur.y + cur.h - 14) continue;
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(angle);
        ctx.beginPath();
        ctx.moveTo(-8, -6);
        ctx.lineTo(4, 0);
        ctx.lineTo(-8, 6);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Label & cycle timer
    const left = Math.max(0, (cur.cyclePeriod || 7) - cur.timer);
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.fillStyle = cur.isWarning ? '#ffb020' : '#22e3ff';
    ctx.fillText(`${dir.label} (${left.toFixed(1)}s)`, cur.x + 8, cur.y + 15);
    ctx.restore();
  }

  _drawMagneticNode(ctx, mag, t) {
    ctx.save();
    const isWarn = mag.state === 'warning';
    const isAct = mag.state === 'active';

    // Field boundary ring
    ctx.strokeStyle = isAct
      ? 'rgba(170, 95, 255, 0.65)'
      : isWarn
      ? 'rgba(255, 176, 32, 0.55)'
      : 'rgba(110, 140, 210, 0.18)';
    ctx.lineWidth = isAct ? 2.5 : 1.2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.arc(mag.x, mag.y, mag.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    if (isAct || isWarn) {
      const ringCount = isAct ? 3 : 2;
      for (let i = 0; i < ringCount; i++) {
        const phase = ((t * (isAct ? 1.8 : 1.0) + i / ringCount) % 1);
        const rr = phase * mag.radius;
        ctx.strokeStyle = isAct
          ? `rgba(176, 108, 255, ${(1 - phase) * 0.55})`
          : `rgba(255, 176, 32, ${(1 - phase) * 0.45})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(mag.x, mag.y, rr, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Ore core icon
    ctx.fillStyle = isAct ? '#b06cff' : isWarn ? '#ffb020' : '#3b588c';
    ctx.shadowColor = isAct ? '#b06cff' : isWarn ? '#ffb020' : '#22e3ff';
    ctx.shadowBlur = isAct ? 18 : 8;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + t * 0.4;
      const rad = i % 2 === 0 ? 18 : 11;
      const px = mag.x + Math.cos(a) * rad;
      const py = mag.y + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = isAct ? '#e2c4ff' : isWarn ? '#ffd06b' : '#8fa3bc';
    ctx.fillText(
      isAct ? `MAG ${mag.mode.toUpperCase()}!` : isWarn ? 'TREMOR IMMINENT' : 'MAG ORE',
      mag.x,
      mag.y + 30
    );
    ctx.restore();
  }

  _drawHazardSump(ctx, haz, t) {
    ctx.save();
    const grad = ctx.createLinearGradient(0, haz.y, 0, haz.y + haz.h);
    grad.addColorStop(0, 'rgba(255, 71, 87, 0.72)');
    grad.addColorStop(1, 'rgba(110, 12, 24, 0.95)');
    ctx.fillStyle = grad;
    ctx.fillRect(haz.x, haz.y, haz.w, haz.h);

    // Animated magma/acid surface ripples
    ctx.strokeStyle = '#ff9f43';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = haz.x; x <= haz.x + haz.w; x += 10) {
      const yy = haz.y + Math.sin(x * 0.08 + t * 4) * 3;
      if (x === haz.x) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();

    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd5d9';
    ctx.fillText('ABYSSAL SUMP', haz.x + haz.w * 0.5, haz.y + 22);
    ctx.restore();
  }

  _drawDock(ctx, dock, t) {
    ctx.save();
    const pulse = 0.7 + 0.3 * Math.sin(t * 3.2);
    const activeColor = dock.occupied ? '#2ee698' : '#22e3ff';

    const glow = ctx.createRadialGradient(dock.x, dock.y, 8, dock.x, dock.y, dock.radius * 1.45);
    glow.addColorStop(0, dock.occupied ? 'rgba(46, 230, 152, 0.34)' : 'rgba(34, 227, 255, 0.24)');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(dock.x, dock.y, dock.radius * 1.45, 0, Math.PI * 2);
    ctx.fill();

    // Docking cradle bracket
    ctx.strokeStyle = activeColor;
    ctx.lineWidth = 3;
    ctx.setLineDash(dock.occupied ? [] : [10, 6]);
    ctx.beginPath();
    ctx.arc(dock.x, dock.y, dock.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = `rgba(255, 255, 255, ${0.25 + 0.25 * pulse})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(dock.x, dock.y, dock.radius * 0.72, 0, Math.PI * 2);
    ctx.stroke();

    ctx.font = '700 10.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = activeColor;
    ctx.fillText(dock.occupied ? 'DOCK LOCKED ✓' : dock.label, dock.x, dock.y - dock.radius - 10);
    if (!dock.occupied) {
      ctx.font = '600 9.5px "JetBrains Mono", monospace';
      ctx.fillStyle = '#8fa3bc';
      ctx.fillText(`MAX SPD ${dock.maxEntrySpeed}`, dock.x, dock.y + dock.radius + 15);
    }
    ctx.restore();
  }

  _drawWallSegment(ctx, w, theme) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineWidth = (w.halfThickness || 10) * 2;
    ctx.strokeStyle = w.isCore ? '#182b4d' : theme.rockColor;
    ctx.beginPath();
    ctx.moveTo(w.a.x, w.a.y);
    ctx.lineTo(w.b.x, w.b.y);
    ctx.stroke();

    ctx.lineWidth = 2;
    ctx.strokeStyle = w.isBulkhead ? '#4a6890' : w.isCore ? '#3482ff' : theme.rockStroke;
    ctx.beginPath();
    ctx.moveTo(w.a.x, w.a.y);
    ctx.lineTo(w.b.x, w.b.y);
    ctx.stroke();
    ctx.restore();
  }

  _drawPlatform(ctx, plat, t) {
    if (plat.unstable && plat.state === 'collapsed') {
      // Ghost outline showing respawn timer
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 176, 32, 0.35)';
      ctx.setLineDash([5, 5]);
      ctx.strokeRect(plat.x, plat.y, plat.w, plat.h);
      ctx.restore();
      return;
    }

    ctx.save();
    let ox = 0;
    let oy = 0;
    if (plat.unstable && plat.state === 'shaking') {
      ox = Math.sin(t * 48) * 2.5;
      oy = Math.cos(t * 54) * 1.5;
    }

    ctx.fillStyle = plat.unstable ? '#3b2416' : '#1b2738';
    ctx.strokeStyle = plat.unstable ? '#ff7a1a' : '#4a6890';
    ctx.lineWidth = 2;
    ctx.fillRect(plat.x + ox, plat.y + oy, plat.w, plat.h);
    ctx.strokeRect(plat.x + ox, plat.y + oy, plat.w, plat.h);

    // Catwalk top rail ticks
    ctx.strokeStyle = plat.unstable ? 'rgba(255, 176, 32, 0.5)' : 'rgba(212, 224, 238, 0.25)';
    ctx.lineWidth = 1;
    for (let x = plat.x + 8; x < plat.x + plat.w - 4; x += 18) {
      ctx.beginPath();
      ctx.moveTo(x + ox, plat.y + oy);
      ctx.lineTo(x + ox, plat.y + oy - 6);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawBarrier(ctx, bar) {
    ctx.save();
    // Rail track
    ctx.strokeStyle = 'rgba(143, 163, 188, 0.28)';
    ctx.lineWidth = 3;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(bar.start.x, bar.start.y);
    ctx.lineTo(bar.end.x, bar.end.y);
    ctx.stroke();
    ctx.setLineDash([]);

    // Moving barrier gate
    ctx.lineCap = 'round';
    ctx.lineWidth = (bar.halfThickness || 11) * 2;
    ctx.strokeStyle = '#332022';
    ctx.beginPath();
    ctx.moveTo(bar.a.x, bar.a.y);
    ctx.lineTo(bar.b.x, bar.b.y);
    ctx.stroke();

    ctx.lineWidth = 6;
    ctx.strokeStyle = '#ff4757';
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.moveTo(bar.a.x, bar.a.y);
    ctx.lineTo(bar.b.x, bar.b.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  _drawBumper(ctx, bmp, state, showGuides) {
    ctx.save();
    const isFlash = (bmp.hitFlash || 0) > 0.05;
    const isSelected = state.selectedBumperId === bmp.id;
    const isHovered = state.hoverTarget?.type === 'bumper' && state.hoverTarget.id === bmp.id;

    // Rail track if oscillating
    if (bmp.oscillate) {
      ctx.strokeStyle = 'rgba(34, 227, 255, 0.25)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(bmp.baseCx - bmp.oscillate.dx, bmp.baseCy - bmp.oscillate.dy);
      ctx.lineTo(bmp.baseCx + bmp.oscillate.dx, bmp.baseCy + bmp.oscillate.dy);
      ctx.stroke();
    }

    // Rebound surface normal & aim guide
    const tangent = norm({ x: bmp.b.x - bmp.a.x, y: bmp.b.y - bmp.a.y });
    // Choose normal pointing toward chamber center / primary incoming side
    let normal = { x: -tangent.y, y: tangent.x };
    if (bmp.cy > 360 && normal.y > 0) normal = { x: -normal.x, y: -normal.y };
    if (bmp.cy <= 360 && normal.y < 0) normal = { x: -normal.x, y: -normal.y };

    if (showGuides) {
      // Draw subtle bounce cone from center assuming rightward incoming trajectory (1, 0)
      const incoming = { x: 1, y: 0 };
      const vn = incoming.x * normal.x + incoming.y * normal.y;
      const refl =
        vn < 0
          ? {
              x: incoming.x - 1.9 * vn * normal.x,
              y: incoming.y - 1.9 * vn * normal.y,
            }
          : normal;
      const guideDir = norm(refl);

      ctx.strokeStyle = isSelected || isHovered ? 'rgba(255, 176, 32, 0.78)' : 'rgba(255, 176, 32, 0.32)';
      ctx.lineWidth = isSelected || isHovered ? 2.4 : 1.5;
      ctx.setLineDash([7, 6]);
      ctx.beginPath();
      ctx.moveTo(bmp.cx, bmp.cy);
      ctx.lineTo(bmp.cx + guideDir.x * 165, bmp.cy + guideDir.y * 165);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Main bumper chassis
    ctx.lineCap = 'round';
    ctx.lineWidth = (bmp.halfThickness || 10) * 2 + 4;
    ctx.strokeStyle = '#1b2432';
    ctx.beginPath();
    ctx.moveTo(bmp.a.x, bmp.a.y);
    ctx.lineTo(bmp.b.x, bmp.b.y);
    ctx.stroke();

    // Glowing impact face
    ctx.shadowColor = isFlash ? '#ffffff' : bmp.adjustable ? '#ff7a1a' : '#22e3ff';
    ctx.shadowBlur = isFlash ? 22 : isHovered || isSelected ? 14 : 8;
    ctx.lineWidth = (bmp.halfThickness || 10) * 1.45;
    ctx.strokeStyle = isFlash ? '#ffffff' : bmp.adjustable ? '#ff7a1a' : '#22e3ff';
    ctx.beginPath();
    ctx.moveTo(bmp.a.x, bmp.a.y);
    ctx.lineTo(bmp.b.x, bmp.b.y);
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Pivot hub for adjustable bumpers
    if (bmp.adjustable) {
      ctx.fillStyle = '#0e141d';
      ctx.strokeStyle = isHovered || isSelected ? '#ffffff' : '#ffb020';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(bmp.cx, bmp.cy, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.font = '700 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd089';
      ctx.fillText(`↻ ${Math.round(bmp.angleDeg)}°`, bmp.cx, bmp.cy + 26);
    }

    ctx.restore();
  }

  _drawFallingRock(ctx, rock, t) {
    if (rock.state === 'dormant') return;
    ctx.save();
    if (rock.state === 'warning') {
      // Vertical danger laser line
      ctx.strokeStyle = 'rgba(255, 71, 87, 0.45)';
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(rock.x, rock.startY);
      ctx.lineTo(rock.x, 630);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.fillStyle = rock.state === 'warning' ? '#ff7a1a' : '#4a3235';
    ctx.strokeStyle = '#ff4757';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + (rock.state === 'falling' ? t * 4 : 0);
      const r = rock.radius * (i % 2 === 0 ? 1 : 0.78);
      const px = rock.x + Math.cos(a) * r;
      const py = rock.y + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  _drawCapstanNode(ctx, node, state) {
    ctx.save();
    const isRelay = node.type === 'relay';
    const isSelected = state.selectedNodeId === node.id;
    const isNear = state.nearNodeId === node.id;
    const chain = state.chains.find((c) => c.capstanId === node.id && c.active);
    const unlocked = !node.requiresNodeId || state.chains.some((c) => c.capstanId === node.requiresNodeId && c.active && c.ratchetStep >= (node.requiresMinRatchet ?? 1));

    // Selection halo
    if (isSelected || isNear) {
      ctx.strokeStyle = isSelected ? '#22e3ff' : '#ffb020';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(node.x, node.y, isRelay ? 18 : 26, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (isRelay) {
      // Relay pulley sheave
      ctx.fillStyle = '#182436';
      ctx.strokeStyle = '#8fa3bc';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(node.x, node.y, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#22e3ff';
      ctx.beginPath();
      ctx.arc(node.x, node.y, 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = '700 9.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#8fa3bc';
      ctx.fillText(node.label, node.x, node.y - 17);
      ctx.restore();
      return;
    }

    // Capstan drum
    const r = 18;
    ctx.translate(node.x, node.y);
    ctx.rotate(node.wheelAngle || 0);

    ctx.fillStyle = unlocked ? '#152338' : '#261a1d';
    ctx.strokeStyle = !unlocked ? '#ff4757' : chain ? '#22e3ff' : '#8fa3bc';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Drum spokes
    ctx.strokeStyle = !unlocked ? '#ff4757' : chain ? '#3482ff' : '#586d88';
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      ctx.lineTo(-Math.cos(a) * r, -Math.sin(a) * r);
      ctx.stroke();
    }

    ctx.fillStyle = chain ? '#22e3ff' : unlocked ? '#ffb020' : '#ff4757';
    ctx.beginPath();
    ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // Label & ratchet badge
    ctx.save();
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = !unlocked ? '#ff7a87' : chain ? '#22e3ff' : '#d4e0ee';
    ctx.fillText(node.label, node.x, node.y - 25);

    if (!unlocked) {
      ctx.fillStyle = '#ff7a87';
      ctx.fillText(`LOCKED (${node.requiresLabel})`, node.x, node.y + 34);
    } else if (chain) {
      ctx.fillStyle = isNear ? '#22e3ff' : '#ffb020';
      ctx.fillText(
        isNear
          ? `RATCHET ${chain.ratchetStep}/${chain.maxRatchet} • ×1.2`
          : `RATCHET ${chain.ratchetStep}/${chain.maxRatchet}`,
        node.x,
        node.y + 34
      );
    } else if (isNear) {
      ctx.fillStyle = '#2ee698';
      ctx.fillText('[E] RIG CHAIN (×1.2)', node.x, node.y + 34);
    }
    ctx.restore();
  }

  _drawPredictedTrajectory(ctx, prediction) {
    const { points, bouncePoints } = prediction;
    if (!points || points.length < 2) return;

    ctx.save();
    for (let i = 1; i < points.length; i += 2) {
      const p = points[i];
      const alpha = Math.max(0.08, 0.52 * (1 - i / points.length));
      ctx.fillStyle = `rgba(34, 227, 255, ${alpha})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const bp of bouncePoints) {
      ctx.strokeStyle = '#ffb020';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(bp.x, bp.y - 7);
      ctx.lineTo(bp.x + 7, bp.y);
      ctx.lineTo(bp.x, bp.y + 7);
      ctx.lineTo(bp.x - 7, bp.y);
      ctx.closePath();
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawChain(ctx, chain, barge, t) {
    const pts = chain.relayNode
      ? [chain.capstanNode, chain.relayNode, barge]
      : [chain.capstanNode, barge];

    const tension = chain.tension || 0;
    const stress = chain.stress || 0;
    const color =
      chain.pinched || stress > 0.55
        ? '#ff4757'
        : tension > 0.72
        ? '#ff7a1a'
        : tension > 0.35
        ? '#22e3ff'
        : '#8fa3bc';

    ctx.save();
    for (let s = 0; s < pts.length - 1; s++) {
      const p1 = pts[s];
      const p2 = pts[s + 1];
      const d = dist(p1, p2);
      const dir = norm({ x: p2.x - p1.x, y: p2.y - p1.y });
      const links = Math.max(4, Math.floor(d / 14));
      const vib = tension > 0.55 ? Math.sin(t * 44) * tension * 1.8 : 0;

      // Tension glow under-stroke
      if (tension > 0.25) {
        ctx.strokeStyle = color;
        ctx.globalAlpha = 0.28 + tension * 0.35;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // Metallic chain links
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.4;
      for (let i = 0; i < links; i++) {
        const f = (i + 0.5) / links;
        const lx = p1.x + (p2.x - p1.x) * f + (-dir.y * vib * Math.sin(f * Math.PI));
        const ly = p1.y + (p2.y - p1.y) * f + (dir.x * vib * Math.sin(f * Math.PI));
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(Math.atan2(dir.y, dir.x));
        ctx.beginPath();
        ctx.ellipse(0, 0, 5.2, 2.7, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Midpoint tension & stress readout
    const midX = ((chain.relayNode || chain.capstanNode).x + barge.x) * 0.5;
    const midY = ((chain.relayNode || chain.capstanNode).y + barge.y) * 0.5;
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = color;
    const label =
      stress > 0.25
        ? `${Math.round(tension * 100)}% STRESS ${Math.round(stress * 100)}%`
        : chain.manualCrankBoost
        ? `${Math.round(tension * 100)}% (×1.2)`
        : `${Math.round(tension * 100)}%`;
    ctx.fillText(label, midX, midY - 8);
    if (stress > 0.2) {
      ctx.fillStyle = 'rgba(10, 14, 22, 0.85)';
      ctx.fillRect(midX - 24, midY - 2, 48, 5);
      ctx.fillStyle = stress > 0.65 ? '#ff4757' : '#ffb020';
      ctx.fillRect(midX - 24, midY - 2, 48 * Math.min(1, stress), 5);
    }
    ctx.restore();
  }

  _drawDragPreview(ctx, preview) {
    ctx.save();
    ctx.strokeStyle = preview.valid ? '#22e3ff' : '#ff4757';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.moveTo(preview.from.x, preview.from.y);
    if (preview.relay) {
      ctx.lineTo(preview.relay.x, preview.relay.y);
    }
    ctx.lineTo(preview.to.x, preview.to.y);
    ctx.stroke();
    ctx.setLineDash([]);

    if (preview.message) {
      ctx.font = '700 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = preview.valid ? '#22e3ff' : '#ff7a87';
      ctx.fillText(preview.message, preview.to.x, preview.to.y - 16);
    }
    ctx.restore();
  }

  _drawBarge(ctx, barge, docks, t) {
    if (barge.destroyed) return;
    ctx.save();

    // Velocity vector indicator
    const spd = Math.hypot(barge.vel.x, barge.vel.y);
    if (spd > 20 && !barge.docked) {
      const dir = norm(barge.vel);
      const vecLen = Math.min(72, spd * 0.16);
      ctx.strokeStyle = 'rgba(255, 176, 32, 0.72)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(barge.x, barge.y);
      ctx.lineTo(barge.x + dir.x * vecLen, barge.y + dir.y * vecLen);
      ctx.stroke();
    }

    // Dock approach speedometer ring when near an open dock
    if (!barge.docked && Array.isArray(docks)) {
      let nearestDock = null;
      let nearestDist = 240;
      for (const d of docks) {
        if (d.occupied) continue;
        const dd = dist(barge, d);
        if (dd < nearestDist) {
          nearestDist = dd;
          nearestDock = d;
        }
      }
      if (nearestDock) {
        const maxSpd = nearestDock.maxEntrySpeed || 280;
        const minReb = nearestDock.minRebounds ?? 1;
        const speedOk = spd <= maxSpd;
        const rebOk = (barge.reboundCount || 0) >= minReb;
        const ringColor = !rebOk ? '#ffb020' : speedOk ? '#2ee698' : '#ff4757';
        const ratio = Math.min(1, spd / maxSpd);

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(barge.x, barge.y, barge.radius + 9, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = ringColor;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(
          barge.x,
          barge.y,
          barge.radius + 9,
          -Math.PI / 2,
          -Math.PI / 2 + Math.PI * 2 * Math.max(0.12, ratio)
        );
        ctx.stroke();

        if (rebOk) {
          ctx.strokeStyle = 'rgba(46, 230, 152, 0.28)';
          ctx.lineWidth = 1.5;
          ctx.setLineDash([4, 5]);
          ctx.beginPath();
          ctx.moveTo(barge.x, barge.y);
          ctx.lineTo(nearestDock.x, nearestDock.y);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
    }

    ctx.translate(barge.x, barge.y);
    ctx.rotate(barge.angle || 0);

    // Armored octagonal cargo hull
    const r = barge.radius;
    ctx.fillStyle = '#192638';
    ctx.strokeStyle = barge.docked ? '#2ee698' : barge.color || '#22e3ff';
    ctx.lineWidth = 3;
    ctx.shadowColor = barge.docked ? '#2ee698' : barge.color || '#22e3ff';
    ctx.shadowBlur = barge.docked ? 18 : 10;

    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Inner glowing cobalt ore core
    const pulse = 0.75 + 0.25 * Math.sin(t * 4);
    ctx.fillStyle = barge.color || '#22e3ff';
    ctx.globalAlpha = pulse;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Structural ribs & tow-eye rings
    ctx.strokeStyle = '#8fa3bc';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-r * 0.65, 0);
    ctx.lineTo(r * 0.65, 0);
    ctx.moveTo(0, -r * 0.65);
    ctx.lineTo(0, r * 0.65);
    ctx.stroke();

    ctx.restore();

    // Label, Rebound status & Hull bar
    ctx.save();
    ctx.font = '700 9.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#d4e0ee';
    ctx.fillText(barge.label, barge.x, barge.y - barge.radius - 13);

    if (!barge.docked) {
      const rebColor = barge.reboundCount > 0 ? '#2ee698' : '#ffb020';
      ctx.fillStyle = rebColor;
      ctx.fillText(
        barge.reboundCount > 0 ? `BANKED ×${barge.reboundCount}` : 'NEEDS REBOUND',
        barge.x,
        barge.y + barge.radius + 15
      );
    }

    if (barge.hull < 100) {
      ctx.fillStyle = '#111822';
      ctx.fillRect(barge.x - 18, barge.y - barge.radius - 8, 36, 4);
      ctx.fillStyle = barge.hull > 45 ? '#ffb020' : '#ff4757';
      ctx.fillRect(barge.x - 18, barge.y - barge.radius - 8, (36 * barge.hull) / 100, 4);
    }
    ctx.restore();
  }

  _drawEngineer(ctx, eng, state) {
    ctx.save();
    ctx.translate(eng.x, eng.y);
    ctx.scale(eng.facing, 1);

    const t = eng.animTime;
    const isMoving = eng.animState === 'walk' || eng.animState === 'run';
    const stride = isMoving ? Math.sin(t * (eng.animState === 'run' ? 16 : 10)) * 7 : 0;
    const bob = eng.animState === 'idle' ? Math.sin(t * 3) * 1.2 : isMoving ? Math.abs(stride) * 0.25 : 0;

    // Headlamp volumetric cone
    const cone = ctx.createLinearGradient(8, -14, 92, -6);
    cone.addColorStop(0, 'rgba(34, 227, 255, 0.26)');
    cone.addColorStop(1, 'rgba(34, 227, 255, 0)');
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(8, -14);
    ctx.lineTo(92, -30);
    ctx.lineTo(92, 8);
    ctx.closePath();
    ctx.fill();

    ctx.translate(0, -bob);

    // Legs
    ctx.strokeStyle = '#334863';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-3, 7);
    ctx.lineTo(-3 - stride, 19);
    ctx.moveTo(3, 7);
    ctx.lineTo(3 + stride, 19);
    ctx.stroke();

    // Armored engineering torso
    ctx.fillStyle = '#1f3654';
    ctx.strokeStyle = '#8fa3bc';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(-8, -7, 16, 16, 4);
    ctx.fill();
    ctx.stroke();

    // Chest harness orange accent
    ctx.fillStyle = '#ff7a1a';
    ctx.fillRect(-5, -3, 10, 4);

    // Mining helmet + glowing cyan visor
    ctx.fillStyle = '#ffb020';
    ctx.beginPath();
    ctx.arc(0, -13, 8, Math.PI, 0);
    ctx.lineTo(9, -11);
    ctx.lineTo(-9, -11);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#0e1622';
    ctx.fillRect(-5, -12, 10, 5);
    ctx.fillStyle = '#22e3ff';
    ctx.fillRect(0, -11, 6, 3);

    // Arm & wrench (animated for ratchet/interact/victory)
    let armAngle = isMoving ? -stride * 0.08 : 0.15;
    if (eng.animState === 'ratchet') armAngle = -0.8 + Math.sin(t * 28) * 0.55;
    else if (eng.animState === 'interact') armAngle = -0.5;
    else if (state.victoryCinematic) armAngle = -2.2 + Math.sin(t * 8) * 0.25;

    ctx.save();
    ctx.translate(3, -3);
    ctx.rotate(armAngle);
    ctx.strokeStyle = '#d4e0ee';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(11, 2);
    ctx.stroke();

    // Cobalt wrench head
    ctx.strokeStyle = '#22e3ff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(10, 2);
    ctx.lineTo(15, -2);
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  _drawBargeTooltip(ctx, barge) {
    const spd = Math.round(Math.hypot(barge.vel.x, barge.vel.y));
    const tx = Math.max(96, Math.min(WORLD_WIDTH - 96, barge.x));
    const ty = Math.max(122, barge.y - barge.radius - 58);

    ctx.save();
    ctx.fillStyle = 'rgba(8, 13, 22, 0.92)';
    ctx.strokeStyle = barge.color || '#22e3ff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(tx - 82, ty - 24, 164, 44, 6);
    ctx.fill();
    ctx.stroke();

    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${barge.label} • ${Math.round(barge.hull)}% HULL`, tx, ty - 6);
    ctx.fillStyle = '#8fa3bc';
    ctx.fillText(`SPD ${spd} • REBOUNDS ×${barge.reboundCount || 0}`, tx, ty + 10);
    ctx.restore();
  }

  _drawClueOverlays(ctx, state) {
    const clue = state.level.clueTargets?.[state.hintIdx];
    if (!clue) return;
    const t = state.elapsed;
    const pulse = 0.6 + 0.4 * Math.sin(t * 5.5);

    const drawPulseRing = (x, y, r, label) => {
      ctx.save();
      ctx.strokeStyle = `rgba(255, 176, 32, ${0.55 + 0.35 * pulse})`;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(x, y, r + pulse * 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      if (label) {
        ctx.font = '700 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffd67c';
        ctx.fillText(label, x, y - r - 12);
      }
      ctx.restore();
    };

    for (const nid of clue.nodeIds || []) {
      const node = state.nodes.find((n) => n.id === nid);
      if (!node) continue;
      let label = 'CLUE TARGET';
      if (clue.ratchetTarget) {
        const ch = state.chains.find((c) => c.capstanId === nid && c.active);
        if (!ch) label = `RIG & WIND ×${clue.ratchetTarget}`;
        else if (ch.ratchetStep < clue.ratchetTarget) label = `WIND ${ch.ratchetStep}/${clue.ratchetTarget} [R]`;
        else label = 'READY → UNLATCH [F]!';
      }
      drawPulseRing(node.x, node.y, 26, label);
    }
    for (const rid of clue.relayIds || []) {
      const rel = state.nodes.find((n) => n.id === rid);
      if (rel) drawPulseRing(rel.x, rel.y, 20, 'VIA RELAY');
    }
    if (clue.bargeId) {
      const barge = state.barges.find((b) => b.id === clue.bargeId && !b.docked);
      if (barge) {
        drawPulseRing(barge.x, barge.y, barge.radius + 8, 'TARGET CARGO');
        // Animated dashed suggested chain-route path
        const cap = state.nodes.find((n) => n.id === (clue.nodeIds || [])[0]);
        const rel = state.nodes.find((n) => n.id === (clue.relayIds || [])[0]);
        if (cap) {
          ctx.save();
          ctx.strokeStyle = 'rgba(255, 176, 32, 0.72)';
          ctx.lineWidth = 2.5;
          ctx.setLineDash([10, 8]);
          ctx.lineDashOffset = -t * 42;
          ctx.beginPath();
          ctx.moveTo(cap.x, cap.y);
          if (rel) ctx.lineTo(rel.x, rel.y);
          ctx.lineTo(barge.x, barge.y);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        }
      }
    }
    if (clue.dockId) {
      const dock = state.docks.find((d) => d.id === clue.dockId);
      if (dock) drawPulseRing(dock.x, dock.y, dock.radius + 8, 'DESTINATION');
    }
    for (const tb of clue.bumpers || []) {
      const bmp = state.bumpers.find((b) => b.id === tb.id);
      if (!bmp) continue;
      const rad = (tb.targetAngle * Math.PI) / 180;
      const dx = Math.cos(rad) * bmp.halfLen;
      const dy = Math.sin(rad) * bmp.halfLen;
      const aligned = Math.abs(bmp.angleDeg - tb.targetAngle) < 3;
      ctx.save();
      ctx.strokeStyle = aligned ? '#2ee698' : 'rgba(255, 176, 32, 0.85)';
      ctx.lineWidth = 4;
      ctx.setLineDash([8, 5]);
      ctx.beginPath();
      ctx.moveTo(bmp.cx - dx, bmp.cy - dy);
      ctx.lineTo(bmp.cx + dx, bmp.cy + dy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = '700 10.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = aligned ? '#2ee698' : '#ffd67c';
      ctx.fillText(aligned ? `ALIGNED ${tb.targetAngle}° ✓` : `TARGET ${tb.targetAngle}°`, bmp.cx, bmp.cy - 24);
      ctx.restore();
    }
  }

  _updateAndDrawMotes(ctx, dt, color) {
    ctx.save();
    ctx.fillStyle = color;
    for (const m of this.ambientMotes) {
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.y < 0) m.y = WORLD_HEIGHT;
      if (m.x < 0) m.x = WORLD_WIDTH;
      if (m.x > WORLD_WIDTH) m.x = 0;

      ctx.globalAlpha = m.alpha;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawVictoryCinematicOverlay(ctx, state) {
    const t = state.victoryTimer || 0;
    ctx.save();

    // Expanding electric cyan network pulses across all capstan nodes
    ctx.strokeStyle = '#22e3ff';
    ctx.lineWidth = 2.5;
    ctx.globalAlpha = Math.min(1, t * 0.6);
    for (let i = 0; i < state.nodes.length - 1; i++) {
      const a = state.nodes[i];
      const b = state.nodes[i + 1];
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    // Banner caption during cinematic
    ctx.globalAlpha = Math.min(1, t);
    ctx.fillStyle = 'rgba(7, 12, 22, 0.82)';
    ctx.fillRect(0, 290, WORLD_WIDTH, 110);
    ctx.strokeStyle = '#22e3ff';
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 290, WORLD_WIDTH, 110);

    ctx.font = '900 32px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#22e3ff';
    ctx.fillText('COBALT CORE REACTIVATED — NETWORK ONLINE', WORLD_WIDTH / 2, 342);
    ctx.font = '700 14px "JetBrains Mono", monospace';
    ctx.fillStyle = '#d4e0ee';
    ctx.fillText('ALL SECTOR HAULAGE ROUTES RESTORED TO FULL CAPACITY', WORLD_WIDTH / 2, 374);
    ctx.restore();
  }
}
