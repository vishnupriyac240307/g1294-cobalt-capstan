import { SoundEngine } from './audio/SoundEngine.js';
import { ParticleSystem } from './engine/ParticleSystem.js';
import { CapstanManager } from './entities/CapstanManager.js';
import { Engineer } from './entities/Engineer.js';
import { LEVEL_CONFIGS } from './levels/levels.js';
import { PhysicsEngine, WORLD_HEIGHT, WORLD_WIDTH } from './physics/PhysicsEngine.js';
import { clamp, closestPointOnSegment, dist } from './physics/Vector2.js';
import { Renderer } from './render/Renderer.js';
import { getThemeById, THEME_ORDER } from './themes/themes.js';

const STORAGE_KEY = 'g1294_cobalt_capstan_save_v1';

class CobaltCapstanApp {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.renderer = new Renderer(this.canvas);
    this.physics = new PhysicsEngine();
    this.capstans = new CapstanManager(this.physics);
    this.sound = new SoundEngine();

    this.screenMode = 'menu'; // menu | levels | howto | settings | intro | playing | paused | complete | gameover | victory
    this.currentLevelIdx = 0;
    this.state = null;

    this.input = {
      left: false,
      right: false,
      jumpPressed: false,
      mouseWorld: { x: 0, y: 0 },
      draggingFromNode: null,
      dragRelayNode: null,
      draggingBumper: null,
      dragMoved: false,
      dragStartPos: null,
    };

    this.settings = {
      soundEnabled: true,
      masterVol: 0.75,
      sfxVol: 0.85,
      ambVol: 0.5,
      showGuides: true,
      shakeEnabled: true,
      offlineMode: false,
      touchPad: window.matchMedia('(pointer: coarse)').matches,
      theme: 'cobalt',
      highContrast: false,
    };

    this.offlineReady = false;
    this.swRegistration = null;

    this.saveData = this._loadSave();
    this._applySettingsToAudio();
    this._applyTheme();
    this._bindDOM();
    this._bindCanvasInput();
    this._initOfflineSupport();
    this._refreshMenuStats();
    this._renderLevelCards();

    this.lastTime = performance.now();
    this.accumulator = 0;
    requestAnimationFrame((t) => this._loop(t));
  }

  _loadSave() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.settings) Object.assign(this.settings, parsed.settings);
        return {
          bestScores: parsed.bestScores || {},
          bestRanks: parsed.bestRanks || {},
          clearedLevels: parsed.clearedLevels || [],
          totalScore: parsed.totalScore || 0,
        };
      }
    } catch {
      // Ignore storage errors
    }
    return { bestScores: {}, bestRanks: {}, clearedLevels: [], totalScore: 0 };
  }

  _persistSave() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          ...this.saveData,
          settings: this.settings,
        })
      );
    } catch {
      // Ignore storage errors
    }
  }

  _applySettingsToAudio() {
    this.sound.setSettings({
      enabled: this.settings.soundEnabled,
      masterVolume: this.settings.masterVol,
      sfxVolume: this.settings.sfxVol,
      ambVolume: this.settings.ambVol,
    });
    const muteBtn = document.getElementById('btn-hud-mute');
    if (muteBtn) muteBtn.textContent = this.settings.soundEnabled ? '🔊' : '🔇';
  }

  _bindDOM() {
    const byId = (id) => document.getElementById(id);

    // Main Menu
    byId('btn-play').addEventListener('click', () => {
      this.sound.init();
      const nextUnfinished = LEVEL_CONFIGS.findIndex((l) => !this.saveData.clearedLevels.includes(l.id));
      this.openLevelIntro(nextUnfinished === -1 ? 0 : nextUnfinished);
    });
    byId('btn-level-select').addEventListener('click', () => {
      this.sound.init();
      this._renderLevelCards();
      this._showScreen('levels');
    });
    byId('btn-how-to-play').addEventListener('click', () => {
      this.sound.init();
      this._showScreen('howto');
    });
    byId('btn-settings').addEventListener('click', () => {
      this.sound.init();
      this._syncSettingsUI();
      this._showScreen('settings');
    });

    // Close/back buttons
    document.querySelectorAll('[data-nav="menu"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.state && this.screenMode === 'settings' && this._returnToPauseAfterSettings) {
          this._returnToPauseAfterSettings = false;
          this._showScreen('paused');
        } else {
          this._showScreen('menu');
        }
      });
    });

    // Settings controls
    byId('setting-mute').checked = this.settings.soundEnabled;
    byId('setting-mute').addEventListener('change', (e) => {
      this.settings.soundEnabled = e.target.checked;
      this._applySettingsToAudio();
      this._persistSave();
    });
    byId('setting-master-vol').addEventListener('input', (e) => {
      this.settings.masterVol = Number(e.target.value) / 100;
      byId('val-master-vol').textContent = `${e.target.value}%`;
      this._applySettingsToAudio();
      this._persistSave();
    });
    byId('setting-sfx-vol').addEventListener('input', (e) => {
      this.settings.sfxVol = Number(e.target.value) / 100;
      byId('val-sfx-vol').textContent = `${e.target.value}%`;
      this._applySettingsToAudio();
      this._persistSave();
    });
    byId('setting-amb-vol').addEventListener('input', (e) => {
      this.settings.ambVol = Number(e.target.value) / 100;
      byId('val-amb-vol').textContent = `${e.target.value}%`;
      this._applySettingsToAudio();
      this._persistSave();
    });
    byId('setting-guides').addEventListener('change', (e) => {
      this.settings.showGuides = e.target.checked;
      this._persistSave();
    });
    byId('setting-theme').addEventListener('change', (e) => {
      this.settings.theme = e.target.value;
      this._applyTheme();
      this._persistSave();
    });
    byId('setting-high-contrast').addEventListener('change', (e) => {
      this.settings.highContrast = e.target.checked;
      this._applyTheme();
      this._persistSave();
    });
    byId('btn-menu-theme').addEventListener('click', () => this._cycleTheme());
    byId('setting-shake').addEventListener('change', (e) => {
      this.settings.shakeEnabled = e.target.checked;
      this._persistSave();
    });
    byId('setting-touch-pad').addEventListener('change', (e) => {
      this.settings.touchPad = e.target.checked;
      this._persistSave();
      this._syncTouchPadUI();
    });
    byId('setting-offline-mode').addEventListener('change', (e) => {
      this.settings.offlineMode = e.target.checked;
      this._persistSave();
      this._sendSwMessage({ type: 'SET_OFFLINE_MODE', enabled: this.settings.offlineMode });
      this._updateOfflineUI();
    });
    byId('btn-refresh-cache').addEventListener('click', () => {
      this._refreshOfflineCache();
    });
    byId('btn-reset-progress').addEventListener('click', () => {
      this.saveData = { bestScores: {}, bestRanks: {}, clearedLevels: [], totalScore: 0 };
      this._persistSave();
      this._refreshMenuStats();
      this._renderLevelCards();
    });

    // Level Intro
    byId('btn-intro-back').addEventListener('click', () => this._showScreen('levels'));
    byId('btn-intro-start').addEventListener('click', () => {
      this.sound.init();
      this.startLevel(this.currentLevelIdx);
    });

    // HUD buttons
    byId('btn-hud-hint').addEventListener('click', () => this.toggleHintPanel());
    byId('btn-hud-theme').addEventListener('click', () => this._cycleTheme());
    byId('btn-hint').addEventListener('click', () => this.toggleHintPanel());
    byId('btn-hint-prev').addEventListener('click', () => this.prevHint());
    byId('btn-hint-next').addEventListener('click', () => this.nextHint());
    byId('btn-hint-close').addEventListener('click', () => this.closeHintPanel());
    byId('btn-hud-keys').addEventListener('click', () => this.toggleKeysPopover());
    byId('btn-keys-close').addEventListener('click', () => this.toggleKeysPopover(false));
    byId('chk-hint-visuals').addEventListener('change', (e) => {
      if (this.state) this.state.hintVisuals = e.target.checked;
    });
    document.querySelectorAll('#hud-hint-dots .hint-dot').forEach((dot) => {
      dot.addEventListener('click', () => this.selectHint(Number(dot.dataset.clue || 0)));
    });
    byId('btn-hud-pause').addEventListener('click', () => this.togglePause());
    byId('btn-hud-mute').addEventListener('click', () => {
      this.settings.soundEnabled = !this.settings.soundEnabled;
      this._applySettingsToAudio();
      this._persistSave();
    });
    byId('btn-hud-reset-barge').addEventListener('click', () => this.recallBarge());
    byId('btn-hud-restart').addEventListener('click', () => {
      if (this.screenMode === 'playing') this.startLevel(this.currentLevelIdx);
    });
    byId('btn-ratchet-up').addEventListener('click', () => this._ratchetSelected(1));
    byId('btn-ratchet-down').addEventListener('click', () => this._ratchetSelected(-1));
    byId('btn-unlatch').addEventListener('click', () => this._unlatchSelected());

    // On-screen touch controls
    const bindHoldBtn = (id, key) => {
      const el = byId(id);
      if (!el) return;
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.sound.init();
        this.input[key] = true;
      });
      const release = () => {
        this.input[key] = false;
      };
      el.addEventListener('pointerup', release);
      el.addEventListener('pointercancel', release);
      el.addEventListener('pointerleave', release);
    };
    bindHoldBtn('touch-left', 'left');
    bindHoldBtn('touch-right', 'right');
    byId('touch-jump').addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.sound.init();
      this.input.jumpPressed = true;
    });
    byId('touch-interact').addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.sound.init();
      if (this.screenMode === 'playing' && this.state && !this.state.victoryCinematic) {
        this._handleEngineerInteract();
      }
    });
    this._syncTouchPadUI();

    // Pause Menu
    byId('btn-resume').addEventListener('click', () => this.togglePause());
    byId('btn-pause-restart').addEventListener('click', () => this.startLevel(this.currentLevelIdx));
    byId('btn-pause-settings').addEventListener('click', () => {
      this._returnToPauseAfterSettings = true;
      this._syncSettingsUI();
      this._showScreen('settings');
    });
    byId('btn-pause-menu').addEventListener('click', () => {
      this.state = null;
      this._refreshMenuStats();
      this._showScreen('menu');
    });

    // Complete / Game Over / Victory
    byId('btn-complete-replay').addEventListener('click', () => this.startLevel(this.currentLevelIdx));
    byId('btn-complete-next').addEventListener('click', () => {
      const next = this.currentLevelIdx + 1;
      if (next < LEVEL_CONFIGS.length) {
        this.openLevelIntro(next);
      } else {
        this._showScreen('victory');
      }
    });
    byId('btn-gameover-retry').addEventListener('click', () => this.startLevel(this.currentLevelIdx));
    byId('btn-gameover-menu').addEventListener('click', () => {
      this.state = null;
      this._refreshMenuStats();
      this._showScreen('menu');
    });
    byId('btn-victory-replay').addEventListener('click', () => this.startLevel(3));
    byId('btn-victory-menu').addEventListener('click', () => {
      this.state = null;
      this._refreshMenuStats();
      this._showScreen('menu');
    });

    // Keyboard controls
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape') {
        if (this.screenMode === 'playing' || this.screenMode === 'paused') {
          e.preventDefault();
          this.togglePause();
        }
        return;
      }

      if (this.screenMode === 'gameover' && e.code === 'Space') {
        e.preventDefault();
        this.startLevel(this.currentLevelIdx);
        return;
      }

      if (this.screenMode !== 'playing' || !this.state || this.state.victoryCinematic) return;
      this.sound.init();

      switch (e.code) {
        case 'KeyA':
        case 'ArrowLeft':
          this.input.left = true;
          break;
        case 'KeyD':
        case 'ArrowRight':
          this.input.right = true;
          break;
        case 'Space':
          e.preventDefault();
          this.input.jumpPressed = true;
          break;
        case 'KeyE':
          e.preventDefault();
          this._handleEngineerInteract();
          break;
        case 'KeyR':
          e.preventDefault();
          this._ratchetSelected(1);
          break;
        case 'KeyQ':
          e.preventDefault();
          if (e.shiftKey) this._unlatchSelected();
          else this._ratchetSelected(-1);
          break;
        case 'KeyF':
          e.preventDefault();
          this._unlatchSelected();
          break;
        case 'KeyB':
          e.preventDefault();
          this.recallBarge();
          break;
        case 'Tab':
          e.preventDefault();
          if (e.shiftKey) this._cycleSelectedBumper(1);
          else this._cycleSelectedNode(1);
          break;
        case 'BracketLeft':
          e.preventDefault();
          this._rotateSelectedBumper(-1);
          break;
        case 'BracketRight':
          e.preventDefault();
          this._rotateSelectedBumper(1);
          break;
        case 'KeyH':
          e.preventDefault();
          this.toggleHintPanel();
          break;
        case 'KeyT':
          e.preventDefault();
          this._cycleTheme();
          break;
        case 'Slash':
          e.preventDefault();
          this.toggleKeysPopover();
          break;
        case 'KeyM':
          this.settings.soundEnabled = !this.settings.soundEnabled;
          this._applySettingsToAudio();
          this._persistSave();
          break;
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') this.input.left = false;
      if (e.code === 'KeyD' || e.code === 'ArrowRight') this.input.right = false;
    });
  }

  _bindCanvasInput() {
    const toWorld = (ev) => {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: ((ev.clientX - rect.left) / rect.width) * WORLD_WIDTH,
        y: ((ev.clientY - rect.top) / rect.height) * WORLD_HEIGHT,
      };
    };

    this.canvas.addEventListener('pointerdown', (ev) => {
      if (this.screenMode !== 'playing' || !this.state || this.state.victoryCinematic) return;
      this.sound.init();
      const pt = toWorld(ev);
      this.input.dragStartPos = pt;
      this.input.dragMoved = false;
      this.input.activePointerId = ev.pointerId;

      // 1. Check Capstan Node click/drag
      const node = this.capstans.findNodeAt(this.state.nodes, pt.x, pt.y, 30);
      if (node && node.type !== 'relay') {
        this.state.selectedNodeId = node.id;
        this.input.draggingFromNode = node;
        this.input.dragRelayNode = null;
        this.sound.playCapstanActivate();
        return;
      }

      // 2. Check Cargo Barge click (if a capstan is already selected -> instant connect!)
      const barge = this.capstans.findBargeAt(this.state.barges, pt.x, pt.y, 20);
      if (barge && this.state.selectedNodeId) {
        const capNode = this.state.nodes.find((n) => n.id === this.state.selectedNodeId);
        if (capNode) {
          this._tryConnectChain(capNode, barge, null);
          return;
        }
      }

      // 3. Check Adjustable Bumper click/drag
      const bmp = this._findAdjustableBumperAt(pt.x, pt.y);
      if (bmp) {
        this.state.selectedBumperId = bmp.id;
        this.input.draggingBumper = bmp;
      }
    });

    this.canvas.addEventListener('pointermove', (ev) => {
      if (this.screenMode !== 'playing' || !this.state) return;
      const pt = toWorld(ev);
      this.input.mouseWorld = pt;

      if (this.input.dragStartPos && dist(pt, this.input.dragStartPos) > 10) {
        this.input.dragMoved = true;
      }

      // Hover highlight (bumper or cargo barge)
      const hovBumper = this._findAdjustableBumperAt(pt.x, pt.y);
      const hovBarge = hovBumper ? null : this.capstans.findBargeAt(this.state.barges, pt.x, pt.y, 12);
      this.state.hoverTarget = hovBumper
        ? { type: 'bumper', id: hovBumper.id }
        : hovBarge
        ? { type: 'barge', id: hovBarge.id }
        : null;

      // Dragging chain preview
      if (this.input.draggingFromNode) {
        const relay = this.capstans.findNodeAt(
          this.state.nodes.filter((n) => n.type === 'relay'),
          pt.x,
          pt.y,
          28
        );
        if (relay) {
          this.input.dragRelayNode = relay;
        }
        const barge = this.capstans.findBargeAt(this.state.barges, pt.x, pt.y, 24);
        const from = this.input.draggingFromNode;
        const relayNode = this.input.dragRelayNode;
        const targetPt = barge || pt;
        const pullOrig = relayNode || from;
        const blocked =
          this.physics.isChainBlocked(pullOrig, targetPt, this.state.walls) ||
          (relayNode && this.physics.isChainBlocked(from, relayNode, this.state.walls));
        const totalD = (relayNode ? dist(from, relayNode) : 0) + dist(pullOrig, targetPt);
        const inRange = totalD <= (from.maxRange || 620);

        this.state.dragPreview = {
          from,
          relay: relayNode,
          to: targetPt,
          valid: Boolean(barge) && !blocked && inRange,
          message: blocked
            ? 'BLOCKED BY BULKHEAD'
            : !inRange
            ? 'OUT OF REACH'
            : barge
            ? `RIG TO ${barge.label}`
            : 'DRAG TO BARGE',
        };
      } else if (this.input.draggingBumper && this.input.dragMoved) {
        const bmp = this.input.draggingBumper;
        let deg = (Math.atan2(pt.y - bmp.cy, pt.x - bmp.cx) * 180) / Math.PI;
        if (deg > 90) deg -= 180;
        if (deg < -90) deg += 180;
        const minA = Math.min(...bmp.angles) - 6;
        const maxA = Math.max(...bmp.angles) + 6;
        bmp.angleDeg = clamp(deg, minA, maxA);
      }
    });

    const handlePointerEnd = (ev) => {
      if (!this.state) return;
      if (this.input.activePointerId !== undefined && this.input.activePointerId !== ev.pointerId) return;
      this.input.activePointerId = undefined;
      const pt = toWorld(ev);

      if (this.input.draggingFromNode) {
        const barge = this.capstans.findBargeAt(this.state.barges, pt.x, pt.y, 26);
        if (barge) {
          this._tryConnectChain(this.input.draggingFromNode, barge, this.input.dragRelayNode);
        }
        this.input.draggingFromNode = null;
        this.input.dragRelayNode = null;
        this.state.dragPreview = null;
      }

      if (this.input.draggingBumper) {
        if (!this.input.dragMoved) {
          // Click/tap to cycle calibrated angles cleanly
          const bmp = this.input.draggingBumper;
          const idx = bmp.angles.findIndex((a) => Math.abs(a - bmp.angleDeg) < 4);
          const nextIdx = (idx + 1) % bmp.angles.length;
          bmp.angleDeg = bmp.angles[nextIdx];
          this.sound.playRatchetClick(nextIdx + 2, true);
          this.state.particles.emitSparks(bmp.cx, bmp.cy, 8, '#ffb020', 120);
        } else {
          this.sound.playRatchetClick(3, true);
        }
        this.input.draggingBumper = null;
      }

      this.input.dragStartPos = null;
      this.input.dragMoved = false;
    };

    window.addEventListener('pointerup', handlePointerEnd);
    window.addEventListener('pointercancel', handlePointerEnd);

    let lastWheelAt = 0;
    this.canvas.addEventListener(
      'wheel',
      (ev) => {
        if (this.screenMode !== 'playing' || !this.state || this.state.victoryCinematic) return;
        if (Math.abs(ev.deltaY) < 4) return;
        ev.preventDefault();
        const now = performance.now();
        if (now - lastWheelAt < 75) return;
        lastWheelAt = now;

        this.sound.init();
        const pt = toWorld(ev);
        const hoveredNode = this.capstans.findNodeAt(this.state.nodes, pt.x, pt.y, 34);
        if (hoveredNode && hoveredNode.type !== 'relay') {
          this.state.selectedNodeId = hoveredNode.id;
        }
        this._ratchetSelected(ev.deltaY < 0 ? 1 : -1);
      },
      { passive: false }
    );
  }

  _findAdjustableBumperAt(x, y) {
    if (!this.state) return null;
    for (const bmp of this.state.bumpers) {
      if (!bmp.adjustable) continue;
      const pts = this.physics.getSegmentEndpoints(bmp);
      const cp = closestPointOnSegment({ x, y }, pts.a, pts.b);
      if (dist({ x, y }, cp) <= 26) {
        return bmp;
      }
    }
    return null;
  }

  _syncSettingsUI() {
    document.getElementById('setting-mute').checked = this.settings.soundEnabled;
    document.getElementById('setting-master-vol').value = Math.round(this.settings.masterVol * 100);
    document.getElementById('val-master-vol').textContent = `${Math.round(this.settings.masterVol * 100)}%`;
    document.getElementById('setting-sfx-vol').value = Math.round(this.settings.sfxVol * 100);
    document.getElementById('val-sfx-vol').textContent = `${Math.round(this.settings.sfxVol * 100)}%`;
    document.getElementById('setting-amb-vol').value = Math.round(this.settings.ambVol * 100);
    document.getElementById('val-amb-vol').textContent = `${Math.round(this.settings.ambVol * 100)}%`;
    document.getElementById('setting-guides').checked = this.settings.showGuides;
    document.getElementById('setting-shake').checked = this.settings.shakeEnabled;
    document.getElementById('setting-touch-pad').checked = Boolean(this.settings.touchPad);
    document.getElementById('setting-theme').value = this.settings.theme || 'cobalt';
    document.getElementById('setting-high-contrast').checked = Boolean(this.settings.highContrast);
    document.getElementById('setting-offline-mode').checked = this.settings.offlineMode;
    this._updateOfflineUI();
  }

  _applyTheme() {
    const theme = getThemeById(this.settings.theme);
    document.documentElement.dataset.theme = theme.id;
    document.documentElement.dataset.contrast = this.settings.highContrast ? 'high' : 'normal';
    const menuBtn = document.getElementById('btn-menu-theme');
    if (menuBtn) {
      menuBtn.textContent = `🎨 THEME: ${theme.id.toUpperCase()}`;
    }
  }

  _cycleTheme() {
    const idx = THEME_ORDER.indexOf(this.settings.theme || 'cobalt');
    const nextId = THEME_ORDER[(idx + 1) % THEME_ORDER.length];
    this.settings.theme = nextId;
    this._applyTheme();
    this._persistSave();
    const sel = document.getElementById('setting-theme');
    if (sel) sel.value = nextId;
    this.sound.playCapstanActivate();
    if (this.state && this.screenMode === 'playing') {
      const t = getThemeById(nextId);
      this.state.particles.emitText(640, 108, `THEME: ${t.name.toUpperCase()}`, t.accent);
    }
  }

  _syncTouchPadUI() {
    const pad = document.getElementById('hud-touch-pad');
    if (pad) pad.classList.toggle('hidden', !this.settings.touchPad);
  }

  _initOfflineSupport() {
    window.addEventListener('online', () => this._updateOfflineUI());
    window.addEventListener('offline', () => this._updateOfflineUI());

    if ('serviceWorker' in navigator && (location.protocol === 'http:' || location.protocol === 'https:')) {
      navigator.serviceWorker
        .register('./sw.js')
        .then((reg) => {
          this.swRegistration = reg;
          this.offlineReady = true;
          this._sendSwMessage({ type: 'SET_OFFLINE_MODE', enabled: this.settings.offlineMode });
          this._updateOfflineUI();
        })
        .catch(() => {
          this.offlineReady = false;
          this._updateOfflineUI();
        });

      navigator.serviceWorker.addEventListener('message', (event) => {
        if (event.data?.type === 'CACHE_READY') {
          this.offlineReady = true;
          const statusEl = document.getElementById('setting-offline-status');
          if (statusEl) {
            statusEl.textContent = `Ready — ${event.data.count} local assets cached`;
          }
          this._updateOfflineUI();
        }
      });
    } else {
      this._updateOfflineUI();
    }
  }

  _sendSwMessage(msg) {
    const target = navigator.serviceWorker?.controller || this.swRegistration?.active;
    if (target) {
      target.postMessage(msg);
    }
  }

  _refreshOfflineCache() {
    const statusEl = document.getElementById('setting-offline-status');
    if (this.swRegistration) {
      if (statusEl) statusEl.textContent = 'Caching game files for offline play...';
      this._sendSwMessage({ type: 'REFRESH_CACHE' });
      this.swRegistration.update().catch(() => {});
    } else if (statusEl) {
      statusEl.textContent = 'Serve over http://localhost to activate Service Worker cache.';
    }
  }

  _updateOfflineUI() {
    const isOffline = !navigator.onLine || this.settings.offlineMode;
    const badge = document.getElementById('menu-offline-badge');
    const hudChip = document.getElementById('hud-offline-chip');
    const statusEl = document.getElementById('setting-offline-status');

    if (badge) {
      badge.classList.toggle('offline-active', isOffline);
      if (this.settings.offlineMode) {
        badge.textContent = 'OFFLINE MODE ACTIVE';
      } else if (!navigator.onLine) {
        badge.textContent = 'OFFLINE • CACHED PLAY';
      } else if (this.offlineReady) {
        badge.textContent = 'ONLINE • OFFLINE READY';
      } else {
        badge.textContent = 'LOCAL MODE';
      }
    }

    if (hudChip) {
      hudChip.classList.toggle('hidden', !isOffline);
    }

    if (statusEl) {
      if (!('serviceWorker' in navigator) || (location.protocol !== 'http:' && location.protocol !== 'https:')) {
        statusEl.textContent = 'Local file mode (use http://localhost for Service Worker caching)';
      } else if (this.settings.offlineMode) {
        statusEl.textContent = 'Offline-First active — serving directly from local cache';
      } else if (!navigator.onLine) {
        statusEl.textContent = 'Network disconnected — running from offline cache';
      } else if (this.offlineReady) {
        statusEl.textContent = 'Ready — all assets cached for offline play';
      } else {
        statusEl.textContent = 'Initializing offline cache...';
      }
    }
  }

  _showScreen(mode) {
    this.screenMode = mode;
    const screens = ['menu', 'levels', 'howto', 'settings', 'intro', 'pause', 'complete', 'gameover', 'victory'];
    screens.forEach((s) => {
      const el = document.getElementById(`screen-${s === 'pause' ? 'pause' : s}`);
      if (el) el.classList.toggle('hidden', mode !== (s === 'pause' ? 'paused' : s));
    });
    const hud = document.getElementById('hud');
    hud.classList.toggle('hidden', mode !== 'playing');
  }

  _refreshMenuStats() {
    const scores = Object.values(this.saveData.bestScores);
    const total = scores.reduce((acc, v) => acc + v, 0);
    document.getElementById('menu-best-score').textContent = total.toLocaleString();
    document.getElementById('menu-cleared-count').textContent = `${this.saveData.clearedLevels.length} / ${LEVEL_CONFIGS.length}`;
  }

  _computeRank(lvl, score) {
    const t = lvl.rankThresholds || { S: 3500, A: 2700, B: 1900 };
    if (score >= t.S) return 'S';
    if (score >= t.A) return 'A';
    if (score >= t.B) return 'B';
    return 'C';
  }

  _renderLevelCards() {
    const grid = document.getElementById('level-cards-grid');
    grid.innerHTML = '';
    LEVEL_CONFIGS.forEach((lvl, idx) => {
      const cleared = this.saveData.clearedLevels.includes(lvl.id);
      const best = this.saveData.bestScores[lvl.id] || 0;
      const rank = cleared ? this.saveData.bestRanks?.[lvl.id] || this._computeRank(lvl, best) : null;
      const rankBadge = rank
        ? `<span class="rank-badge rank-${rank.toLowerCase()}">RANK ${rank}</span>`
        : '';
      const card = document.createElement('div');
      card.className = `level-card${cleared ? ' cleared' : ''}${rank === 'S' ? ' rank-s-card' : ''}`;
      card.innerHTML = `
        <div class="level-card-top">
          <span class="level-num">${lvl.code} • PAR ${lvl.parTime}s</span>
          <div class="level-badges">
            ${rankBadge}
            <span class="diff-badge">${lvl.difficulty}</span>
          </div>
        </div>
        <h3>${lvl.name}</h3>
        <p>${lvl.description}</p>
        <div class="level-card-footer">
          <span>${cleared ? `CLEARED • BEST ${best}` : 'STATUS: STRANDED'}</span>
          <button class="mini-btn primary">DEPLOY ▶</button>
        </div>
      `;
      card.querySelector('button').addEventListener('click', () => {
        this.sound.init();
        this.openLevelIntro(idx);
      });
      grid.appendChild(card);
    });
  }

  openLevelIntro(idx) {
    this.currentLevelIdx = idx;
    const lvl = LEVEL_CONFIGS[idx];
    document.getElementById('intro-kicker').textContent = `${lvl.code} // ${lvl.difficulty}`;
    document.getElementById('intro-title').textContent = lvl.name;
    document.getElementById('intro-desc').textContent = lvl.description;
    const objWrap = document.getElementById('intro-objectives');
    objWrap.innerHTML = lvl.objectives.map((o) => `<div>◈ ${o}</div>`).join('');
    this._showScreen('intro');
  }

  startLevel(idx) {
    this.currentLevelIdx = idx;
    const cfg = LEVEL_CONFIGS[idx];

    // Deep clone mutable entities per run
    const clone = (o) => JSON.parse(JSON.stringify(o));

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

    const bumpers = clone(cfg.bumpers).map((b) => {
      const pts = this.physics.getSegmentEndpoints(b);
      return { ...b, a: pts.a, b: pts.b, hitFlash: 0, phase: 0 };
    });

    const platforms = clone(cfg.platforms).map((p) => ({
      ...p,
      state: 'stable',
      timer: 0,
    }));

    const currents = clone(cfg.currents).map((c) => ({
      ...c,
      timer: 0,
      isWarning: false,
      currentDir: c.directions[c.dirIndex || 0],
    }));

    const magnetics = clone(cfg.magnetics).map((m) => ({
      ...m,
      state: 'idle',
      intensity: 0,
    }));

    const fallingRocks = clone(cfg.fallingRocks).map((r) => ({
      ...r,
      state: 'dormant',
      vy: 0,
    }));

    this.state = {
      level: cfg,
      elapsed: 0,
      score: 0,
      displayScore: 0,
      shake: 0,
      engineer: new Engineer(cfg.engineerSpawn.x, cfg.engineerSpawn.y),
      platforms,
      nodes,
      barges,
      docks: clone(cfg.docks).map((d) => ({ ...d, occupied: false, acceptedBargeId: null })),
      walls: clone(cfg.walls),
      bumpers,
      barriers: clone(cfg.barriers),
      currents,
      magnetics,
      fallingRocks,
      hazards: clone(cfg.hazards),
      chains: [],
      particles: new ParticleSystem(),
      selectedNodeId: nodes[0]?.id || null,
      selectedBumperId: bumpers.find((b) => b.adjustable)?.id || null,
      nearNodeId: null,
      hoverTarget: null,
      dragPreview: null,
      tutorialIdx: 0,
      tutorialTimer: 8.5,
      hintIdx: 0,
      hintOpen: false,
      hintVisuals: document.getElementById('chk-hint-visuals')?.checked ?? true,
      victoryCinematic: false,
      victoryTimer: 0,
      stats: {
        chainOps: 0,
        ratchetClicks: 0,
        rebounds: 0,
        recalls: 0,
        hintsUsed: 0,
      },
    };

    this.closeHintPanel();
    this._updateHUD();
    this._showTutorialBanner(cfg.tutorialSteps[0]);
    this._showScreen('playing');
  }

  toggleHintPanel() {
    if (!this.state || this.screenMode !== 'playing') return;
    if (this.state.hintOpen) {
      this.closeHintPanel();
    } else {
      this.state.hintOpen = true;
      this.state.stats.hintsUsed = Math.max(this.state.stats.hintsUsed, this.state.hintIdx + 1);
      this._renderHintPanel();
      this.sound.playClueChime(this.state.hintIdx + 1);
    }
  }

  nextHint() {
    if (!this.state || this.screenMode !== 'playing') return;
    const hints = this.state.level.hints || [];
    if (hints.length === 0) return;
    this.selectHint((this.state.hintIdx + 1) % hints.length);
  }

  prevHint() {
    if (!this.state || this.screenMode !== 'playing') return;
    const hints = this.state.level.hints || [];
    if (hints.length === 0) return;
    this.selectHint((this.state.hintIdx - 1 + hints.length) % hints.length);
  }

  selectHint(idx) {
    if (!this.state || this.screenMode !== 'playing') return;
    const hints = this.state.level.hints || [];
    if (hints.length === 0) return;
    this.state.hintIdx = clamp(idx, 0, hints.length - 1);
    this.state.hintOpen = true;
    this.state.stats.hintsUsed = Math.max(this.state.stats.hintsUsed, this.state.hintIdx + 1);
    this._renderHintPanel();
    this.sound.playClueChime(this.state.hintIdx + 1);
  }

  closeHintPanel() {
    if (this.state) this.state.hintOpen = false;
    const panel = document.getElementById('hud-hint-panel');
    if (panel) panel.classList.add('hidden');
  }

  toggleKeysPopover(force = null) {
    const pop = document.getElementById('hud-keys-popover');
    if (!pop) return;
    const shouldShow = force !== null ? force : pop.classList.contains('hidden');
    pop.classList.toggle('hidden', !shouldShow);
  }

  _renderHintPanel() {
    const panel = document.getElementById('hud-hint-panel');
    const hints = this.state?.level?.hints || [];
    if (!panel || !this.state || hints.length === 0) return;
    const banner = document.getElementById('hud-tutorial-banner');
    if (banner) banner.classList.add('hidden');
    document.getElementById('hud-hint-step').textContent = `${this.state.hintIdx + 1} / ${hints.length}`;
    document.getElementById('hud-hint-text').textContent = hints[this.state.hintIdx];
    document.querySelectorAll('#hud-hint-dots .hint-dot').forEach((dot, i) => {
      dot.classList.toggle('active', i === this.state.hintIdx);
    });
    panel.classList.remove('hidden');
  }

  togglePause() {
    if (this.screenMode === 'playing') {
      this._showScreen('paused');
    } else if (this.screenMode === 'paused') {
      this._showScreen('playing');
    }
  }

  recallBarge() {
    if (!this.state || this.screenMode !== 'playing') return;
    let recalled = false;
    for (const b of this.state.barges) {
      if (!b.docked && !b.destroyed) {
        b.x = b.spawn.x;
        b.y = b.spawn.y;
        b.vel = { x: 0, y: 0 };
        b.angularVel = 0;
        b.reboundCount = 0;
        recalled = true;
        this.state.particles.emitRing(b.x, b.y, 48, '#ffb020', 0.4);
      }
    }
    if (recalled) {
      this.state.chains = [];
      this.state.stats.recalls += 1;
      this.sound.playChainMove();
      this.state.particles.emitText(640, 120, 'EMERGENCY BARGE RECALL', '#ffb020');
    }
  }

  _handleEngineerInteract() {
    const s = this.state;
    const nearNode = this.capstans.findNearestCapstanToEngineer(s.nodes, s.engineer, 88);
    if (!nearNode) {
      this.sound.playError();
      s.particles.emitText(s.engineer.x, s.engineer.y - 32, 'MOVE NEAR A CAPSTAN', '#ffb020');
      return;
    }

    s.selectedNodeId = nearNode.id;
    s.engineer.triggerAction('interact', 0.28);

    // Find closest active barge in range
    const activeBarges = s.barges.filter((b) => !b.docked && !b.destroyed);
    activeBarges.sort((a, b) => dist(nearNode, a) - dist(nearNode, b));

    // Check if already connected
    const existing = s.chains.find((c) => c.capstanId === nearNode.id && c.active);
    if (existing) {
      this.sound.playCapstanActivate();
      s.particles.emitText(nearNode.x, nearNode.y - 42, `${nearNode.label} SELECTED`, '#22e3ff');
      return;
    }

    // Try direct first, then auto-route through any relay sheave if blocked
    for (const barge of activeBarges) {
      const res = this._tryConnectChain(nearNode, barge, null, true);
      if (res.ok) return;

      const relays = s.nodes.filter((n) => n.type === 'relay');
      for (const rel of relays) {
        const resRel = this._tryConnectChain(nearNode, barge, rel, true);
        if (resRel.ok) return;
      }
    }

    // Show error if none succeeded
    if (activeBarges[0]) {
      this._tryConnectChain(nearNode, activeBarges[0], null, false);
    }
  }

  _tryConnectChain(capstanNode, barge, relayNode, silentFail = false) {
    const res = this.capstans.connectChain(this.state, capstanNode, barge, relayNode, {
      onConnect: (chain, node, b) => {
        this.sound.playChainMove();
        this.state.particles.emitSparks(node.x, node.y, 10, '#22e3ff', 140);
        this.state.particles.emitRing(b.x, b.y, 44, '#22e3ff', 0.35);
        this._advanceTutorial(1);
      },
    });
    if (!res.ok && !silentFail) {
      this.sound.playError();
      this.state.particles.emitText(capstanNode.x, capstanNode.y - 42, res.reason, '#ff7a87');
    }
    return res;
  }

  _ratchetSelected(delta) {
    const s = this.state;
    if (!s || this.screenMode !== 'playing') return;
    const nodeId = s.selectedNodeId;
    if (!nodeId) return;

    const chain = s.chains.find((c) => c.capstanId === nodeId && c.active);
    if (!chain) {
      this.sound.playError();
      const node = s.nodes.find((n) => n.id === nodeId);
      if (node) s.particles.emitText(node.x, node.y - 40, 'RIG CHAIN FIRST [E/DRAG]', '#ffb020');
      return;
    }

    if (delta < 0 && chain.ratchetStep === 0) {
      this._unlatchSelected();
      return;
    }

    const res = this.capstans.stepRatchet(s, nodeId, delta, {
      onRatchet: (ch, d) => {
        this.sound.playRatchetClick(ch.ratchetStep, d > 0);
        const n = ch.capstanNode;
        if (dist(s.engineer, n) < 95) {
          s.engineer.triggerAction('ratchet', 0.25);
        }
        s.particles.emitSparks(n.x, n.y, d > 0 ? 9 : 5, d > 0 ? '#ffb020' : '#22e3ff', 130);
      },
    });
    if (!res.ok) {
      this.sound.playError();
    }
  }

  _unlatchSelected() {
    const s = this.state;
    if (!s || this.screenMode !== 'playing') return;
    if (!s.selectedNodeId) return;

    const didUnlatch = this.capstans.unlatchChain(s, s.selectedNodeId, {
      onUnlatch: (ch) => {
        this.sound.playUnlatch();
        s.particles.emitSparks(ch.capstanNode.x, ch.capstanNode.y, 14, '#ff7a1a', 190);
        s.particles.emitRing(ch.capstanNode.x, ch.capstanNode.y, 46, '#ff7a1a', 0.35);
        this._advanceTutorial(2);
      },
    });
    if (!didUnlatch) {
      // If selected node had no chain, unlatch the most recently active chain
      const fallback = s.chains.find((c) => c.active);
      if (fallback) {
        s.selectedNodeId = fallback.capstanId;
        this._unlatchSelected();
      }
    }
  }

  _cycleSelectedNode(dir = 1) {
    const s = this.state;
    if (!s) return;
    const capNodes = s.nodes.filter((n) => n.type !== 'relay');
    if (capNodes.length === 0) return;
    const idx = capNodes.findIndex((n) => n.id === s.selectedNodeId);
    const next = capNodes[(idx + dir + capNodes.length) % capNodes.length];
    s.selectedNodeId = next.id;
    this.sound.playCapstanActivate();
    s.particles.emitRing(next.x, next.y, 34, '#22e3ff', 0.25);
    s.particles.emitText(next.x, next.y - 36, `SELECTED ${next.label}`, '#22e3ff');
  }

  _cycleSelectedBumper(dir = 1) {
    const s = this.state;
    if (!s) return;
    const adj = s.bumpers.filter((b) => b.adjustable);
    if (adj.length === 0) return;
    const idx = adj.findIndex((b) => b.id === s.selectedBumperId);
    const next = adj[(idx + dir + adj.length) % adj.length];
    s.selectedBumperId = next.id;
    this.sound.playCapstanActivate();
    s.particles.emitRing(next.cx, next.cy, 38, '#ffb020', 0.25);
    s.particles.emitText(next.cx, next.cy - 28, `AIMING ${next.label}`, '#ffb020');
  }

  _rotateSelectedBumper(dir = 1) {
    const s = this.state;
    if (!s) return;
    const adj = s.bumpers.filter((b) => b.adjustable);
    if (adj.length === 0) return;
    let bmp = adj.find((b) => b.id === s.selectedBumperId) || adj[0];
    s.selectedBumperId = bmp.id;
    const angles = bmp.angles || [bmp.angleDeg];
    const idx = angles.findIndex((a) => Math.abs(a - bmp.angleDeg) < 4);
    const baseIdx = idx === -1 ? 0 : idx;
    const nextIdx = (baseIdx + dir + angles.length) % angles.length;
    bmp.angleDeg = angles[nextIdx];
    this.sound.playRatchetClick(nextIdx + 2, dir > 0);
    s.particles.emitSparks(bmp.cx, bmp.cy, 7, '#ffb020', 110);
  }

  _advanceTutorial(minIndex) {
    if (!this.state) return;
    const steps = this.state.level.tutorialSteps || [];
    if (this.state.tutorialIdx < minIndex && minIndex < steps.length) {
      this.state.tutorialIdx = minIndex;
      this.state.tutorialTimer = 8.5;
      this._showTutorialBanner(steps[minIndex]);
    }
  }

  _showTutorialBanner(text) {
    const banner = document.getElementById('hud-tutorial-banner');
    const span = document.getElementById('hud-tutorial-text');
    if (!text) {
      banner.classList.add('hidden');
      return;
    }
    span.textContent = text;
    banner.classList.remove('hidden');
  }

  _loop(now) {
    const rawDt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    const activeTheme = getThemeById(this.settings.theme);
    if (this.screenMode === 'menu' || this.screenMode === 'levels' || this.screenMode === 'howto' || this.screenMode === 'settings') {
      this.renderer.renderMenuBackground(rawDt, activeTheme);
    } else if (this.state) {
      if (this.screenMode === 'playing') {
        this._updateGameplay(rawDt);
      }
      this.renderer.renderScene(this.state, {
        showGuides: this.settings.showGuides,
        shakeEnabled: this.settings.shakeEnabled,
        physics: this.physics,
        theme: activeTheme,
      });
    }

    requestAnimationFrame((t) => this._loop(t));
  }

  _updateGameplay(dt) {
    const s = this.state;
    s.elapsed += dt;
    s.shake = Math.max(0, s.shake - dt * 2.8);

    // Handle Victory Cinematic for Level 4
    if (s.victoryCinematic) {
      s.victoryTimer += dt;
      s.particles.update(dt);
      s.engineer.animTime += dt;
      if (Math.random() < 0.35) {
        this.state.particles.emitSparks(
          640 + (Math.random() - 0.5) * 420,
          360 + (Math.random() - 0.5) * 240,
          4,
          Math.random() > 0.4 ? '#22e3ff' : '#ffb020',
          190
        );
      }
      if (s.victoryTimer >= 3.4) {
        s.victoryCinematic = false;
        this._showFinalVictoryScreen();
      }
      return;
    }

    // Tutorial auto-fade
    if (s.tutorialTimer > 0) {
      s.tutorialTimer -= dt;
      if (s.tutorialTimer <= 0) {
        document.getElementById('hud-tutorial-banner').classList.add('hidden');
      }
    }

    // Engineer update
    s.engineer.update(dt, this.input, s.platforms, {
      onStep: () => {
        this.sound.playStep();
        s.particles.emitDust(s.engineer.x, s.engineer.y + 18, 2);
      },
      onJump: () => {
        this.sound.playJump();
        s.particles.emitDust(s.engineer.x, s.engineer.y + 18, 5);
      },
      onLand: () => {
        s.particles.emitDust(s.engineer.x, s.engineer.y + 18, 5);
      },
      onPlatformShake: (p) => {
        s.particles.emitText(p.x + p.w * 0.5, p.y - 12, 'UNSTABLE!', '#ffb020');
      },
      onPlatformCollapse: (p) => {
        this.sound.playRockCollapse();
        s.particles.emitDust(p.x + p.w * 0.5, p.y, 10, 'rgba(255, 122, 26, 0.55)');
      },
    });
    this.input.jumpPressed = false;

    const near = this.capstans.findNearestCapstanToEngineer(s.nodes, s.engineer, 88);
    s.nearNodeId = near ? near.id : null;
    let highStress = false;
    for (const ch of s.chains) {
      ch.manualCrankBoost = ch.capstanId === s.nearNodeId;
      if ((ch.stress || 0) > 0.65) highStress = true;
    }
    if (highStress) {
      s.stressAlertCooldown = (s.stressAlertCooldown || 0) - dt;
      if (s.stressAlertCooldown <= 0) {
        s.stressAlertCooldown = 0.55;
        this.sound.playStressAlert();
      }
    }

    // Fixed-timestep physics substeps
    const FIXED_DT = 1 / 120;
    this.accumulator += dt;
    let substeps = 0;
    while (this.accumulator >= FIXED_DT && substeps < 6) {
      this.physics.step(s, FIXED_DT, {
        onBumperHit: (barge, seg, cp, speed, normal) => {
          this.sound.playBumperRebound(speed);
          s.shake = Math.min(1, s.shake + speed / 600);
          s.stats.rebounds += 1;
          s.score += 150;
          s.particles.emitSparks(cp.x, cp.y, 14, '#ff7a1a', 220, Math.atan2(normal.y, normal.x));
          s.particles.emitRing(cp.x, cp.y, 52, '#ffb020', 0.35);
          s.particles.emitText(cp.x, cp.y - 18, 'BANK +150', '#ffb020');
        },
        onBargeCollide: (b1, b2, cp, speed) => {
          this.sound.playMetalCollision(speed);
          s.shake = Math.min(1, s.shake + speed / 650);
          s.particles.emitSparks(cp.x, cp.y, 14, '#22e3ff', 190);
          s.particles.emitRing(cp.x, cp.y, 44, '#22e3ff', 0.3);
        },
        onChainSnap: (chain, barge) => {
          this.sound.playUnlatch();
          s.shake = Math.min(1, s.shake + 0.45);
          s.particles.emitSparks(chain.capstanNode.x, chain.capstanNode.y, 16, '#ff4757', 210);
          s.particles.emitText(barge.x, barge.y - 34, 'CHAIN SNAPPED!', '#ff4757');
          s.chains = s.chains.filter((c) => c.active);
        },
        onWallHit: (barge, seg, cp, speed) => {
          this.sound.playMetalCollision(speed);
          if (speed > 260) {
            s.shake = Math.min(1, s.shake + speed / 750);
          }
          s.particles.emitSparks(cp.x, cp.y, 7, '#8fa3bc', 140);
        },
        onTremorWarning: (mag) => {
          this.sound.playTremorWarning();
          s.particles.emitText(mag.x, mag.y - 36, 'MAG TREMOR INCOMING!', '#ffb020');
        },
        onCurrentShift: (cur) => {
          this.sound.playCurrentShift();
          const cx = cur.x + cur.w * 0.5;
          const cy = cur.y + cur.h * 0.5;
          s.particles.emitRing(cx, cy, Math.min(cur.w, cur.h) * 0.55, '#22e3ff', 0.5);
          s.particles.emitText(cx, cur.y + 18, `CURRENT → ${cur.currentDir.label}`, '#22e3ff');
        },
        onTremorActive: (mag) => {
          this.sound.playTremorActive();
          s.shake = Math.min(1, s.shake + 0.45);
          s.particles.emitRing(mag.x, mag.y, mag.radius, '#b06cff', 0.6);
        },
        onRockFall: () => {
          this.sound.playRockCollapse();
        },
        onRockHitBarge: (barge, rock) => {
          this.sound.playMetalCollision(380);
          s.shake = 0.7;
          s.particles.emitSparks(rock.x, rock.y, 18, '#ff4757', 240);
          s.particles.emitText(barge.x, barge.y - 26, 'ROCK IMPACT -25% HULL', '#ff4757');
        },
        onDockRejected: (barge, dock, msg) => {
          this.sound.playError();
          s.particles.emitRing(dock.x, dock.y, dock.radius * 1.2, '#ff4757', 0.35);
          s.particles.emitText(dock.x, dock.y - 54, msg, '#ff7a87');
        },
        onBargeDelivered: (barge, dock, speed) => {
          this.sound.playDelivery();
          // Detach any chains attached to this barge
          s.chains = s.chains.filter((c) => c.bargeId !== barge.id);
          const speedBonus = Math.round(Math.max(0, (dock.maxEntrySpeed - speed) * 1.5));
          s.score += 1000 + speedBonus;
          s.particles.emitRing(dock.x, dock.y, 85, '#2ee698', 0.6);
          s.particles.emitSparks(dock.x, dock.y, 24, '#2ee698', 240);
          s.particles.emitText(dock.x, dock.y - 58, `CARGO SECURED +${1000 + speedBonus}`, '#2ee698');
          this._checkLevelCompletion();
        },
        onBargeDestroyed: (barge, reason) => {
          this.sound.playRockCollapse();
          s.shake = 0.9;
          s.particles.emitSparks(barge.x, barge.y, 26, '#ff4757', 260);
          this._triggerGameOver(reason);
        },
      });
      this.accumulator -= FIXED_DT;
      substeps++;
    }

    s.particles.update(dt);
    if (s.displayScore < s.score) {
      s.displayScore = Math.min(s.score, s.displayScore + Math.max(12, Math.ceil((s.score - s.displayScore) * 0.2)));
    }
    this._updateHUD();
  }

  _checkLevelCompletion() {
    const s = this.state;
    const allDocked = s.barges.every((b) => b.docked);
    if (!allDocked) return;

    // Calculate bonuses
    const lvl = s.level;
    const deliveryPts = s.barges.length * 1000;
    const reboundBonus = s.stats.rebounds * 150;
    const timeBonus = Math.max(0, Math.round((lvl.parTime * 2 - s.elapsed) * 12));
    const efficiencyBonus = s.stats.chainOps <= lvl.parOps + 2 ? 400 : Math.max(100, 400 - (s.stats.chainOps - lvl.parOps) * 35);
    const avgHull = s.barges.reduce((a, b) => a + b.hull, 0) / s.barges.length;
    const integrityBonus = s.stats.recalls === 0 ? Math.round(avgHull * 5) : 100;
    const hintsUsed = s.stats.hintsUsed || 0;
    const noHintBonus = hintsUsed === 0 ? 250 : 0;

    const totalLevelScore = deliveryPts + reboundBonus + timeBonus + efficiencyBonus + integrityBonus + noHintBonus;
    s.score = totalLevelScore;

    if (!this.saveData.clearedLevels.includes(lvl.id)) {
      this.saveData.clearedLevels.push(lvl.id);
    }
    const prevBest = this.saveData.bestScores[lvl.id] || 0;
    const bestScore = Math.max(prevBest, totalLevelScore);
    this.saveData.bestScores[lvl.id] = bestScore;
    if (!this.saveData.bestRanks) this.saveData.bestRanks = {};
    this.saveData.bestRanks[lvl.id] = this._computeRank(lvl, bestScore);
    const runRank = this._computeRank(lvl, totalLevelScore);
    this._persistSave();

    this.sound.playLevelComplete();

    if (lvl.id === 4) {
      // Trigger Level 4 Cinematic Victory Sequence first!
      s.victoryCinematic = true;
      s.victoryTimer = 0;
      this.sound.playVictoryFanfare();
      return;
    }

    const hintRow =
      hintsUsed === 0
        ? `<div class="breakdown-row"><span>No-Hint Mastery Bonus</span><span>+${noHintBonus}</span></div>`
        : `<div class="breakdown-row"><span>Clues Used (${hintsUsed})</span><span>+0</span></div>`;

    const breakdown = document.getElementById('complete-breakdown');
    breakdown.innerHTML = `
      <div class="breakdown-row"><span>Cargo Delivery (${s.barges.length} Barge${s.barges.length > 1 ? 's' : ''})</span><span>+${deliveryPts}</span></div>
      <div class="breakdown-row"><span>Indirect Rebound Bonus (×${s.stats.rebounds})</span><span>+${reboundBonus}</span></div>
      <div class="breakdown-row"><span>Chain Efficiency (${s.stats.chainOps} ops)</span><span>+${efficiencyBonus}</span></div>
      <div class="breakdown-row"><span>Time Bonus (${s.elapsed.toFixed(1)}s)</span><span>+${timeBonus}</span></div>
      <div class="breakdown-row"><span>Hull Integrity Bonus (${Math.round(avgHull)}%)</span><span>+${integrityBonus}</span></div>
      ${hintRow}
      <div class="breakdown-row"><span>Sector Certification Rank</span><span>MEDAL ${runRank}</span></div>
      <div class="breakdown-row total"><span>TOTAL SECTOR SCORE</span><span>${totalLevelScore}</span></div>
    `;
    document.getElementById('complete-title').textContent = `${lvl.code}: ${lvl.name} CLEARED`;
    const nextLvl = LEVEL_CONFIGS[this.currentLevelIdx + 1];
    const nextPreview = document.getElementById('complete-next-preview');
    if (nextPreview) {
      if (nextLvl) {
        nextPreview.innerHTML = `<strong>NEXT: ${nextLvl.code} — ${nextLvl.name} (${nextLvl.difficulty})</strong><br/>${nextLvl.description}`;
        nextPreview.classList.remove('hidden');
      } else {
        nextPreview.classList.add('hidden');
      }
    }
    this._showScreen('complete');
  }

  _showFinalVictoryScreen() {
    const scores = LEVEL_CONFIGS.map((l) => this.saveData.bestScores[l.id] || 0);
    const grandTotal = scores.reduce((a, b) => a + b, 0);
    const rank = grandTotal >= 12000 ? 'S — MASTER ENGINEER' : grandTotal >= 9500 ? 'A — SENIOR RIGGER' : 'B — FIELD OPERATOR';

    document.getElementById('victory-stats').innerHTML = `
      <div class="breakdown-row"><span>Sector 01 – The First Capstan</span><span>${scores[0]}</span></div>
      <div class="breakdown-row"><span>Sector 02 – The Shifting Veins</span><span>${scores[1]}</span></div>
      <div class="breakdown-row"><span>Sector 03 – The Fractured Deep Mine</span><span>${scores[2]}</span></div>
      <div class="breakdown-row"><span>Sector 04 – The Cobalt Core</span><span>${scores[3]}</span></div>
      <div class="breakdown-row"><span>Engineering Certification Rank</span><span>${rank}</span></div>
      <div class="breakdown-row total"><span>CAMPAIGN TOTAL SCORE</span><span>${grandTotal}</span></div>
    `;
    this._showScreen('victory');
  }

  _triggerGameOver(reason) {
    if (this.screenMode !== 'playing') return;
    document.getElementById('gameover-reason').textContent = reason;
    this._showScreen('gameover');
  }

  _updateHUD() {
    const s = this.state;
    if (!s) return;

    document.getElementById('hud-level-num').textContent = String(s.level.id).padStart(2, '0');
    document.getElementById('hud-level-name').textContent = s.level.name;

    const docked = s.barges.filter((b) => b.docked).length;
    const total = s.barges.length;
    document.getElementById('hud-cargo-count').textContent = `${docked}/${total}`;
    document.getElementById('hud-cargo-progress').style.width = `${(docked / total) * 100}%`;

    const timerEl = document.getElementById('hud-timer');
    if (timerEl) {
      const mins = Math.floor(s.elapsed / 60);
      const secs = Math.floor(s.elapsed % 60);
      timerEl.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
      timerEl.classList.toggle('over-par', s.elapsed > (s.level.parTime || 60));
    }

    const selNode = s.nodes.find((n) => n.id === s.selectedNodeId);
    document.getElementById('hud-active-node').textContent = selNode ? selNode.label : 'NONE';

    const activeChain = s.chains.find((c) => c.capstanId === s.selectedNodeId && c.active) || s.chains[0];
    const tensionPct = activeChain ? Math.round((activeChain.tension || 0) * 100) : 0;
    document.getElementById('hud-tension-bar').style.width = `${tensionPct}%`;
    document.getElementById('hud-tension-val').textContent = `${tensionPct}%`;
    document.getElementById('hud-ratchet-val').textContent = activeChain
      ? `${activeChain.ratchetStep} / ${activeChain.maxRatchet}`
      : '0 / 8';

    // Momentum of primary moving barge
    const activeBarge = s.barges.find((b) => !b.docked && !b.destroyed) || s.barges[0];
    const mom = activeBarge ? Math.round(Math.hypot(activeBarge.vel.x, activeBarge.vel.y) * activeBarge.mass) : 0;
    document.getElementById('hud-momentum-val').textContent = `${mom} kN·s`;

    const avgHull = Math.round(s.barges.reduce((acc, b) => acc + Math.max(0, b.hull), 0) / s.barges.length);
    const hullBar = document.getElementById('hud-hull-bar');
    const hullVal = document.getElementById('hud-hull-val');
    if (hullBar && hullVal) {
      hullBar.style.width = `${avgHull}%`;
      hullVal.textContent = `${avgHull}%`;
      hullVal.className = `telemetry-value ${avgHull > 60 ? 'emerald' : avgHull > 30 ? 'amber' : ''}`;
    }

    // Environmental current HUD
    const curChip = document.getElementById('hud-current-chip');
    const curText = document.getElementById('hud-current-dir');
    if (s.currents.length > 0) {
      const c = s.currents[0];
      curText.textContent = `CURRENT: ${c.currentDir.label}`;
      curChip.className = `env-chip ${c.isWarning ? 'warn-amber' : 'active-cyan'}`;
    } else {
      curText.textContent = 'CURRENT: CALM';
      curChip.className = 'env-chip';
    }

    // Magnetic tremor HUD
    const magChip = document.getElementById('hud-tremor-chip');
    const magText = document.getElementById('hud-tremor-status');
    const anyAct = s.magnetics.some((m) => m.state === 'active');
    const anyWarn = s.magnetics.some((m) => m.state === 'warning');
    if (anyAct) {
      magText.textContent = 'MAG: SURGE ACTIVE';
      magChip.className = 'env-chip alert-danger';
    } else if (anyWarn) {
      magText.textContent = 'MAG: TREMOR WARNING';
      magChip.className = 'env-chip warn-amber';
    } else if (s.magnetics.length > 0) {
      magText.textContent = 'MAG: CHARGING';
      magChip.className = 'env-chip';
    } else {
      magText.textContent = 'MAG: NONE';
      magChip.className = 'env-chip';
    }

    const scoreEl = document.getElementById('hud-score');
    const shownScore = Math.round(s.displayScore ?? s.score);
    scoreEl.textContent = String(shownScore).padStart(5, '0');
    scoreEl.classList.toggle('bump', shownScore < s.score);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new CobaltCapstanApp();
});
