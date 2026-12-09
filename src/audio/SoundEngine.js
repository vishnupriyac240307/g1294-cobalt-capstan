/**
 * Procedural Web Audio API sound synthesizer for underground industrial acoustics.
 * Requires zero external audio files and works cleanly offline.
 */
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.sfxGain = null;
    this.ambGain = null;

    this.enabled = true;
    this.masterVolume = 0.75;
    this.sfxVolume = 0.85;
    this.ambVolume = 0.5;
    this.ambStarted = false;
    this.ambNodes = [];
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.sfxGain = this.ctx.createGain();
    this.ambGain = this.ctx.createGain();

    this.sfxGain.connect(this.masterGain);
    this.ambGain.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);

    this.applyVolumes();
    this.startAmbience();
  }

  applyVolumes() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.enabled ? this.masterVolume : 0, now, 0.04);
    this.sfxGain.gain.setTargetAtTime(this.sfxVolume, now, 0.04);
    this.ambGain.gain.setTargetAtTime(this.ambVolume, now, 0.08);
  }

  setSettings({ enabled, masterVolume, sfxVolume, ambVolume }) {
    if (enabled !== undefined) this.enabled = enabled;
    if (masterVolume !== undefined) this.masterVolume = masterVolume;
    if (sfxVolume !== undefined) this.sfxVolume = sfxVolume;
    if (ambVolume !== undefined) this.ambVolume = ambVolume;
    this.applyVolumes();
  }

  startAmbience() {
    if (!this.ctx || this.ambStarted) return;
    this.ambStarted = true;

    // Deep cavern low-frequency drone
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const droneGain = this.ctx.createGain();

    osc1.type = 'sawtooth';
    osc1.frequency.value = 46;
    osc2.type = 'triangle';
    osc2.frequency.value = 69.2;

    filter.type = 'lowpass';
    filter.frequency.value = 135;
    filter.Q.value = 2.2;

    droneGain.gain.value = 0.14;

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(droneGain);
    droneGain.connect(this.ambGain);

    osc1.start();
    osc2.start();
    this.ambNodes.push(osc1, osc2);
  }

  _tone({ freq = 440, endFreq = null, type = 'sine', dur = 0.15, vol = 0.25, delay = 0 }) {
    if (!this.ctx || !this.enabled) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);
    }
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  _noise({ dur = 0.12, filterFreq = 800, filterType = 'bandpass', vol = 0.18 }) {
    if (!this.ctx || !this.enabled) return;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = filterFreq;
    const gain = this.ctx.createGain();
    gain.gain.value = vol;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start();
  }

  playStep() {
    this._noise({ dur: 0.05, filterFreq: 420, vol: 0.09 });
  }

  playJump() {
    this._tone({ freq: 180, endFreq: 340, type: 'triangle', dur: 0.12, vol: 0.14 });
  }

  playCapstanActivate() {
    this._tone({ freq: 110, endFreq: 220, type: 'sawtooth', dur: 0.18, vol: 0.16 });
    this._tone({ freq: 440, endFreq: 520, type: 'sine', dur: 0.14, vol: 0.12, delay: 0.04 });
  }

  playChainMove() {
    this._noise({ dur: 0.14, filterFreq: 1900, filterType: 'bandpass', vol: 0.16 });
    this._tone({ freq: 620, endFreq: 420, type: 'square', dur: 0.08, vol: 0.08 });
  }

  playRatchetClick(step = 1, up = true) {
    const base = up ? 310 + step * 48 : 260 + step * 24;
    this._tone({ freq: base, endFreq: base * (up ? 1.25 : 0.75), type: 'square', dur: 0.055, vol: 0.15 });
    this._noise({ dur: 0.035, filterFreq: 2600, vol: 0.12 });
  }

  playUnlatch() {
    this._noise({ dur: 0.16, filterFreq: 1100, vol: 0.2 });
    this._tone({ freq: 520, endFreq: 140, type: 'sawtooth', dur: 0.2, vol: 0.16 });
  }

  playBumperRebound(speed = 200) {
    const intensity = Math.min(1, speed / 450);
    const pitch = 290 + intensity * 260;
    this._tone({ freq: pitch, endFreq: pitch * 0.72, type: 'triangle', dur: 0.24, vol: 0.26 * (0.5 + 0.5 * intensity) });
    this._tone({ freq: pitch * 1.5, endFreq: pitch * 1.4, type: 'sine', dur: 0.18, vol: 0.15 });
  }

  playMetalCollision(speed = 150) {
    const intensity = Math.min(1, speed / 420);
    this._noise({ dur: 0.12, filterFreq: 750, vol: 0.22 * intensity });
    this._tone({ freq: 115, endFreq: 58, type: 'sawtooth', dur: 0.16, vol: 0.18 * intensity });
  }

  playTremorWarning() {
    this._tone({ freq: 240, endFreq: 310, type: 'sine', dur: 0.22, vol: 0.16 });
    this._tone({ freq: 240, endFreq: 310, type: 'sine', dur: 0.22, vol: 0.16, delay: 0.28 });
  }

  playTremorActive() {
    this._tone({ freq: 62, endFreq: 48, type: 'sawtooth', dur: 0.55, vol: 0.22 });
    this._noise({ dur: 0.45, filterFreq: 220, filterType: 'lowpass', vol: 0.16 });
  }

  playRockCollapse() {
    this._noise({ dur: 0.4, filterFreq: 260, filterType: 'lowpass', vol: 0.28 });
    this._tone({ freq: 95, endFreq: 35, type: 'triangle', dur: 0.35, vol: 0.22 });
  }

  playCurrentShift() {
    this._noise({ dur: 0.32, filterFreq: 680, filterType: 'bandpass', vol: 0.16 });
    this._tone({ freq: 210, endFreq: 330, type: 'sine', dur: 0.26, vol: 0.13 });
  }

  playClueChime(step = 1) {
    const f = 480 + step * 75;
    this._tone({ freq: f, type: 'sine', dur: 0.14, vol: 0.14 });
    this._tone({ freq: f * 1.25, type: 'triangle', dur: 0.18, vol: 0.11, delay: 0.05 });
  }

  playStressAlert() {
    this._tone({ freq: 580, endFreq: 420, type: 'sawtooth', dur: 0.09, vol: 0.11 });
  }

  playDelivery() {
    [440, 554.37, 659.25, 880].forEach((f, idx) => {
      this._tone({ freq: f, type: 'triangle', dur: 0.24, vol: 0.2, delay: idx * 0.065 });
    });
  }

  playLevelComplete() {
    const notes = [392, 493.88, 587.33, 783.99, 987.77];
    notes.forEach((f, idx) => {
      this._tone({ freq: f, type: 'triangle', dur: 0.34, vol: 0.22, delay: idx * 0.085 });
    });
  }

  playVictoryFanfare() {
    const chord = [261.63, 329.63, 392.0, 523.25, 659.25, 783.99, 1046.5];
    chord.forEach((f, idx) => {
      this._tone({ freq: f, type: 'triangle', dur: 0.75, vol: 0.18, delay: idx * 0.09 });
    });
  }

  playError() {
    this._tone({ freq: 190, endFreq: 130, type: 'sawtooth', dur: 0.14, vol: 0.16 });
  }
}
