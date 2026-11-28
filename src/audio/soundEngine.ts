import { GameSettings, WeaponId } from '../types/game';

export type CombatExertionSoundType =
  | 'melee_grunt'
  | 'sprint_breath'
  | 'jump_effort'
  | 'landing_grunt'
  | 'pain_grunt'
  | 'recoil_shout';

export interface CombatExertionSoundEvent {
  actorId: string;
  kind: CombatExertionSoundType;
  intensity: number;
  duration: number;
}

type CombatExertionListener = (event: CombatExertionSoundEvent) => void;

const EXERTION_DURATION_SEC: Record<CombatExertionSoundType, number> = {
  melee_grunt: 0.21,
  sprint_breath: 0.26,
  jump_effort: 0.18,
  landing_grunt: 0.28,
  pain_grunt: 0.3,
  recoil_shout: 0.19,
};

const EXERTION_COOLDOWN_MS: Record<CombatExertionSoundType, number> = {
  melee_grunt: 200,
  sprint_breath: 520,
  jump_effort: 220,
  landing_grunt: 260,
  pain_grunt: 220,
  recoil_shout: 380,
};

class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private lobbyLoopTimer: number | null = null;
  private masterVol = 0.8;
  private musicVol = 0.55;
  private sfxVol = 0.85;
  private muted = false;
  private hapticsEnabled = true;
  private lastDamageVibeMs = 0;
  private lastVehicleImpactMs = 0;
  private lastExertionMs = new Map<string, number>();
  private exertionListeners = new Set<CombatExertionListener>();
  private vehicleNodes: {
    type: 'car' | 'bike' | 'jeep';
    engineOsc: OscillatorNode;
    subOsc: OscillatorNode;
    engineFilter: BiquadFilterNode;
    engineGain: GainNode;
    skidSrc: AudioBufferSourceNode;
    skidFilter: BiquadFilterNode;
    skidGain: GainNode;
  } | null = null;

  private ensureCtx(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.noiseBuffer && this.ctx) {
      const len = this.ctx.sampleRate * 1.5;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }
    return this.ctx;
  }

  public syncSettings(s: GameSettings) {
    this.masterVol = s.masterVolume;
    this.musicVol = s.musicVolume;
    this.sfxVol = s.sfxVolume;
    this.hapticsEnabled = s.hapticsEnabled ?? true;
  }

  public setMuted(m: boolean) {
    this.muted = m;
    if (m) {
      this.stopLobbyMusic();
      this.stopVehicleAudio();
    }
  }

  public isMuted() {
    return this.muted;
  }

  public vibrate(pattern: number | number[]) {
    if (!this.hapticsEnabled) return;
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    try {
      navigator.vibrate(pattern);
    } catch {
      // Ignore if browser blocks vibration before user gesture
    }
  }

  private gainVal(base: number, isMusic = false): number {
    return Math.max(0.0001, base * this.masterVol * (isMusic ? this.musicVol : this.sfxVol));
  }

  public startLobbyMusic() {
    if (this.lobbyLoopTimer !== null || this.muted) return;
    const playBar = () => {
      if (this.muted) return;
      const ctx = this.ensureCtx();
      if (!ctx) return;
      const now = ctx.currentTime;
      const notes = [110, 110, 130.81, 146.83, 98, 98, 123.47, 130.81];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.35);
        g.gain.setValueAtTime(0.0001, now + idx * 0.35);
        g.gain.exponentialRampToValueAtTime(this.gainVal(0.06, true), now + idx * 0.35 + 0.04);
        g.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.35 + 0.32);
        osc.connect(g).connect(ctx.destination);
        osc.start(now + idx * 0.35);
        osc.stop(now + idx * 0.35 + 0.34);
      });
    };
    playBar();
    this.lobbyLoopTimer = window.setInterval(playBar, 2850);
  }

  public stopLobbyMusic() {
    if (this.lobbyLoopTimer !== null) {
      clearInterval(this.lobbyLoopTimer);
      this.lobbyLoopTimer = null;
    }
  }

  public playUiClick(strong = false) {
    this.vibrate(strong ? 16 : 9);
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(strong ? 760 : 680, now);
    osc.frequency.exponentialRampToValueAtTime(strong ? 420 : 340, now + 0.045);
    g.gain.setValueAtTime(this.gainVal(strong ? 0.13 : 0.11), now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public playUiConfirm() {
    this.vibrate([14, 18, 18]);
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(860, now + 0.08);
    g.gain.setValueAtTime(this.gainVal(0.13), now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.095);
  }

  public playCountdownBeep(finalTick = false) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(finalTick ? 960 : 520, now);
    g.gain.setValueAtTime(this.gainVal(0.09), now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + (finalTick ? 0.25 : 0.1));
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + (finalTick ? 0.26 : 0.12));
  }

  public playGunshot(weaponId: WeaponId, distance = 0) {
    if (distance === 0) {
      if (weaponId === 'sniper_kar98' || weaponId === 'musket_1857') {
        this.vibrate([34, 16, 20]);
      } else if (weaponId === 'shotgun_s12k') {
        this.vibrate([26, 12, 16]);
      } else if (weaponId === 'ar_akm' || weaponId === 'ar_m416') {
        this.vibrate(20);
      } else if (weaponId === 'fists') {
        this.vibrate(14);
      } else {
        this.vibrate(15);
      }
    }
    const ctx = this.ensureCtx();
    if (!ctx || !this.noiseBuffer) return;
    const falloff = Math.max(0.04, 1 / (1 + distance * 0.025));
    if (falloff < 0.05) return;

    const now = ctx.currentTime;
    if (weaponId === 'fists') {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(320, now);
      const g = ctx.createGain();
      g.gain.setValueAtTime(this.gainVal(0.18 * falloff), now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
      src.connect(filter).connect(g).connect(ctx.destination);
      src.start(now);
      src.stop(now + 0.1);
      return;
    }

    const dur =
      weaponId === 'sniper_kar98' || weaponId === 'musket_1857'
        ? 0.34
        : weaponId === 'shotgun_s12k'
        ? 0.26
        : 0.14;
    const centerFreq =
      weaponId === 'sniper_kar98' || weaponId === 'musket_1857'
        ? 450
        : weaponId === 'smg_ump45'
        ? 1450
        : weaponId === 'pistol_p92'
        ? 1100
        : 780;

    // Noise crack
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(centerFreq * 2.4, now);
    filter.frequency.exponentialRampToValueAtTime(220, now + dur);

    const g = ctx.createGain();
    g.gain.setValueAtTime(this.gainVal(0.28 * falloff), now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(filter).connect(g).connect(ctx.destination);
    src.start(now);
    src.stop(now + dur + 0.02);

    // Low punch oscillator
    const osc = ctx.createOscillator();
    const og = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(weaponId === 'sniper_kar98' ? 140 : 185, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.09);
    og.gain.setValueAtTime(this.gainVal(0.22 * falloff), now);
    og.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
    osc.connect(og).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  public playHitMarker(headshot = false) {
    this.vibrate(headshot ? [16, 18, 22] : 10);
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = headshot ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(headshot ? 1480 : 880, now);
    osc.frequency.exponentialRampToValueAtTime(headshot ? 1920 : 600, now + 0.06);
    g.gain.setValueAtTime(this.gainVal(headshot ? 0.24 : 0.16), now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playReload() {
    this.vibrate([10, 28, 12]);
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    [0, 0.22].forEach((offset, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(i === 0 ? 420 : 660, now + offset);
      g.gain.setValueAtTime(this.gainVal(0.08), now + offset);
      g.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.045);
      osc.connect(g).connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.05);
    });
  }

  public playExplosion(distance = 0) {
    if (distance < 18) this.vibrate([45, 25, 30]);
    else if (distance < 40) this.vibrate(18);
    const ctx = this.ensureCtx();
    if (!ctx || !this.noiseBuffer) return;
    const falloff = Math.max(0.08, 1 / (1 + distance * 0.02));
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(360, now);
    filter.frequency.exponentialRampToValueAtTime(45, now + 0.65);
    const g = ctx.createGain();
    g.gain.setValueAtTime(this.gainVal(0.42 * falloff), now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.7);
    src.connect(filter).connect(g).connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.72);
  }

  public playLandingImpact(heavy = false) {
    this.vibrate(heavy ? [38, 22, 20] : 16);
    const ctx = this.ensureCtx();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const og = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(heavy ? 115 : 140, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + (heavy ? 0.18 : 0.1));
    og.gain.setValueAtTime(this.gainVal(heavy ? 0.24 : 0.14), now);
    og.gain.exponentialRampToValueAtTime(0.0001, now + (heavy ? 0.2 : 0.11));
    osc.connect(og).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.22);

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(heavy ? 480 : 380, now);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(this.gainVal(heavy ? 0.18 : 0.1), now);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + (heavy ? 0.16 : 0.08));
    src.connect(filter).connect(ng).connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.18);
  }

  public playDamageImpact() {
    const nowMs = performance.now();
    if (nowMs - this.lastDamageVibeMs < 180) return;
    this.lastDamageVibeMs = nowMs;
    this.vibrate([24, 16, 22]);
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.08);
    g.gain.setValueAtTime(this.gainVal(0.14), now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playFootstep(surface: 'sand' | 'grass' | 'metal' | 'water' = 'sand') {
    const ctx = this.ensureCtx();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(
      surface === 'metal' ? 920 : surface === 'water' ? 680 : surface === 'grass' ? 520 : 410,
      now,
    );
    const g = ctx.createGain();
    g.gain.setValueAtTime(this.gainVal(0.055), now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
    src.connect(filter).connect(g).connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.07);
  }

  public playParachuteOpen() {
    this.vibrate([22, 24, 16]);
    const ctx = this.ensureCtx();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(600, now);
    filter.frequency.exponentialRampToValueAtTime(210, now + 0.35);
    const g = ctx.createGain();
    g.gain.setValueAtTime(this.gainVal(0.24), now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);
    src.connect(filter).connect(g).connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.4);
  }

  public playVehicleHorn() {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    [340, 425].forEach((freq) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(this.gainVal(0.11), now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
      osc.connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.27);
    });
  }

  public updateVehicleAudio(
    type: 'car' | 'bike' | 'jeep',
    rpmNorm: number,
    throttle: number,
    skidIntensity: number,
    surface: 'sand' | 'grass' | 'metal' | 'water' = 'sand',
  ) {
    if (this.muted) {
      this.stopVehicleAudio();
      return;
    }
    const ctx = this.ensureCtx();
    if (!ctx || !this.noiseBuffer) return;

    if (this.vehicleNodes && this.vehicleNodes.type !== type) {
      this.stopVehicleAudio();
    }

    const now = ctx.currentTime;
    if (!this.vehicleNodes) {
      const engineOsc = ctx.createOscillator();
      const subOsc = ctx.createOscillator();
      const engineFilter = ctx.createBiquadFilter();
      const engineGain = ctx.createGain();

      engineOsc.type = 'sawtooth';
      subOsc.type = type === 'bike' ? 'square' : 'triangle';
      engineFilter.type = 'lowpass';
      engineFilter.Q.value = type === 'bike' ? 3.2 : 2.1;

      const subGain = ctx.createGain();
      subGain.gain.value = type === 'jeep' ? 0.55 : type === 'bike' ? 0.22 : 0.4;

      engineGain.gain.setValueAtTime(0.0001, now);

      engineOsc.connect(engineFilter);
      subOsc.connect(subGain).connect(engineFilter);
      engineFilter.connect(engineGain).connect(ctx.destination);

      const skidSrc = ctx.createBufferSource();
      skidSrc.buffer = this.noiseBuffer;
      skidSrc.loop = true;
      const skidFilter = ctx.createBiquadFilter();
      skidFilter.type = 'bandpass';
      const skidGain = ctx.createGain();
      skidGain.gain.setValueAtTime(0.0001, now);
      skidSrc.connect(skidFilter).connect(skidGain).connect(ctx.destination);

      engineOsc.start(now);
      subOsc.start(now);
      skidSrc.start(now);

      this.vehicleNodes = {
        type,
        engineOsc,
        subOsc,
        engineFilter,
        engineGain,
        skidSrc,
        skidFilter,
        skidGain,
      };
    }

    const n = this.vehicleNodes;
    const clampedRpm = Math.min(1, Math.max(0, rpmNorm));
    const load = Math.min(1, Math.abs(throttle));

    const baseFreq =
      type === 'bike'
        ? 56 + clampedRpm * 164
        : type === 'jeep'
        ? 32 + clampedRpm * 88
        : 40 + clampedRpm * 122;
    const filterCutoff =
      type === 'bike'
        ? 320 + clampedRpm * 1150 + load * 360
        : type === 'jeep'
        ? 210 + clampedRpm * 640 + load * 240
        : 250 + clampedRpm * 820 + load * 280;

    const targetEngineGain = this.gainVal(
      (type === 'bike' ? 0.068 : 0.082) * (0.55 + clampedRpm * 0.35 + load * 0.22),
    );

    n.engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.045);
    n.subOsc.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.045);
    n.engineFilter.frequency.setTargetAtTime(filterCutoff, now, 0.05);
    n.engineGain.gain.setTargetAtTime(targetEngineGain, now, 0.05);

    const clampedSkid = Math.min(1, Math.max(0, skidIntensity));
    const skidFreq = surface === 'metal' ? 1240 : surface === 'water' ? 650 : 490;
    const skidQ = surface === 'metal' ? 4.8 : 1.45;
    const targetSkidGain =
      clampedSkid > 0.06 ? this.gainVal((surface === 'metal' ? 0.14 : 0.11) * clampedSkid) : 0.0001;

    n.skidFilter.frequency.setTargetAtTime(skidFreq, now, 0.04);
    n.skidFilter.Q.setTargetAtTime(skidQ, now, 0.04);
    n.skidGain.gain.setTargetAtTime(targetSkidGain, now, 0.04);
  }

  public stopVehicleAudio() {
    if (!this.vehicleNodes) return;
    const n = this.vehicleNodes;
    this.vehicleNodes = null;
    try {
      n.engineOsc.stop();
      n.subOsc.stop();
      n.skidSrc.stop();
      n.engineOsc.disconnect();
      n.subOsc.disconnect();
      n.engineFilter.disconnect();
      n.engineGain.disconnect();
      n.skidSrc.disconnect();
      n.skidFilter.disconnect();
      n.skidGain.disconnect();
    } catch {
      // Audio nodes may already be stopped
    }
  }

  public playVehicleImpact(impactSpeed: number, type: 'car' | 'bike' | 'jeep') {
    const nowMs = performance.now();
    if (nowMs - this.lastVehicleImpactMs < 130) return;
    this.lastVehicleImpactMs = nowMs;

    const intensity = Math.min(1, Math.max(0.22, (impactSpeed - 3.5) / 22));
    this.vibrate(intensity > 0.55 ? [35, 18, 25] : 18);

    const ctx = this.ensureCtx();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    // Metallic crunch burst
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.6;
    filter.frequency.setValueAtTime(type === 'bike' ? 1150 : 780, now);
    filter.frequency.exponentialRampToValueAtTime(190, now + 0.24);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(this.gainVal(0.28 * intensity), now);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
    src.connect(filter).connect(ng).connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.28);

    // Heavy chassis impact thud
    const osc = ctx.createOscillator();
    const og = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(type === 'jeep' ? 95 : 125, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.18);
    og.gain.setValueAtTime(this.gainVal(0.26 * intensity), now);
    og.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
    osc.connect(og).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  public playVehicleSuspensionThud(impactVy: number) {
    const intensity = Math.min(1, Math.max(0.18, (impactVy - 2.5) / 14));
    this.vibrate(intensity > 0.6 ? 22 : 10);
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(88, now);
    osc.frequency.exponentialRampToValueAtTime(30, now + 0.14);
    g.gain.setValueAtTime(this.gainVal(0.18 * intensity), now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  public playZoneAlert() {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(440, now);
    osc.frequency.linearRampToValueAtTime(660, now + 0.22);
    g.gain.setValueAtTime(this.gainVal(0.12), now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.34);
  }

  public playKillPing() {
    this.vibrate([20, 26, 30]);
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(980, now);
    osc.frequency.exponentialRampToValueAtTime(1320, now + 0.09);
    g.gain.setValueAtTime(this.gainVal(0.15), now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public onCombatExertion(listener: CombatExertionListener): () => void {
    this.exertionListeners.add(listener);
    return () => {
      this.exertionListeners.delete(listener);
    };
  }

  public playCombatExertion(
    kind: CombatExertionSoundType,
    intensity = 0.8,
    actorId = 'player',
    distance = 0,
  ): CombatExertionSoundEvent | null {
    const clampedIntensity = Math.min(1, Math.max(0.1, intensity));
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const rateKey = `${actorId}:${kind}`;
    const prevMs = this.lastExertionMs.get(rateKey) ?? -Infinity;
    if (nowMs - prevMs < EXERTION_COOLDOWN_MS[kind]) {
      return null;
    }
    this.lastExertionMs.set(rateKey, nowMs);

    const duration = EXERTION_DURATION_SEC[kind];
    const event: CombatExertionSoundEvent = {
      actorId,
      kind,
      intensity: clampedIntensity,
      duration,
    };
    this.exertionListeners.forEach((cb) => cb(event));

    // Synthesize procedural vocal formant / breath audio when in browser audio context
    if (typeof window === 'undefined' || distance > 45) {
      return event;
    }
    const falloff = Math.max(0.05, 1 / (1 + distance * 0.08));
    const ctx = this.ensureCtx();
    if (!ctx || !this.noiseBuffer) {
      return event;
    }

    const now = ctx.currentTime;
    const isBreath = kind === 'sprint_breath';

    // Breath aspiration / fricative airflow layer
    const breathSrc = ctx.createBufferSource();
    breathSrc.buffer = this.noiseBuffer;
    const f1 = ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f1.Q.value = isBreath ? 1.8 : 3.4;

    const f1Start =
      kind === 'pain_grunt'
        ? 780
        : kind === 'melee_grunt'
        ? 640
        : kind === 'landing_grunt'
        ? 520
        : kind === 'recoil_shout'
        ? 680
        : isBreath
        ? 860
        : 600;
    const f1End = isBreath ? 520 : f1Start * 0.62;
    f1.frequency.setValueAtTime(f1Start, now);
    f1.frequency.exponentialRampToValueAtTime(Math.max(120, f1End), now + duration);

    const env = ctx.createGain();
    const peakGain = this.gainVal((isBreath ? 0.085 : 0.14) * clampedIntensity * falloff);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peakGain, now + duration * 0.16);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    breathSrc.connect(f1).connect(env).connect(ctx.destination);
    breathSrc.start(now);
    breathSrc.stop(now + duration + 0.02);

    // Glottal vocal cord pulse + second oral formant (omitted for light sprint exhale)
    if (!isBreath) {
      const glottal = ctx.createOscillator();
      glottal.type = 'sawtooth';
      const pitchStart =
        kind === 'pain_grunt' ? 168 : kind === 'melee_grunt' ? 132 : kind === 'landing_grunt' ? 112 : 144;
      const pitchEnd = pitchStart * 0.68;
      glottal.frequency.setValueAtTime(pitchStart, now);
      glottal.frequency.exponentialRampToValueAtTime(pitchEnd, now + duration);

      const f2 = ctx.createBiquadFilter();
      f2.type = 'bandpass';
      f2.Q.value = 2.6;
      f2.frequency.setValueAtTime(f1Start * 1.9, now);
      f2.frequency.exponentialRampToValueAtTime(f1End * 1.6, now + duration);

      const vocalGain = ctx.createGain();
      vocalGain.gain.setValueAtTime(0.0001, now);
      vocalGain.gain.linearRampToValueAtTime(this.gainVal(0.11 * clampedIntensity * falloff), now + duration * 0.14);
      vocalGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      glottal.connect(f2).connect(vocalGain).connect(ctx.destination);
      glottal.start(now);
      glottal.stop(now + duration + 0.02);
    }

    return event;
  }
}

export const soundEngine = new SoundEngine();
