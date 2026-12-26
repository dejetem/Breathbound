// Breathbound: Stillwater — Bio-Reactive Nocturnal Lantern Sanctuary Canvas Engine.
// Live Presage SmartSpectra signals shape every layer:
//   - Breathing waveform (upperTrace) -> Lantern altitude & luminous breath ribbon
//   - Pulse & arterial pressure trace -> Lantern core heartbeat glow & water micro-ripples
//   - HRV / steadiness               -> Aurora sky vibrancy, mist clarity & koi emergence
//   - Smile / Happy expression       -> Golden Sun-Bloom Aura that blooms nearby lotuses
//   - Blink (or Space / Click)       -> Expanding Stillwater Ripple wave across the lake

interface SanctuaryVista {
  name: string;
  skyTop: string;
  skyMid: string;
  skyLow: string;
  auroraA: [number, number, number];
  auroraB: [number, number, number];
  waterTop: string;
  waterBot: string;
}

type BreathPhase = 'inhale' | 'exhale' | 'steady';

interface BioState {
  breathLevel: number;
  targetBreathLevel: number;
  breathPhase: BreathPhase;
  pulseRate: number;
  pulseWave: number;
  calmCoherence: number;
  smileGlow: number;
  hasLiveSignal: boolean;
}

interface RibbonPoint {
  x: number;
  y: number;
  alpha: number;
}

interface Star {
  x: number;
  y: number;
  r: number;
  phase: number;
  speed: number;
}

interface Lotus {
  x: number;
  yFrac: number;
  bloom: number;
  awakened: boolean;
  hue: string;
  scale: number;
  bobPhase: number;
}

interface Firefly {
  x: number;
  yFrac: number;
  phase: number;
  gathered: boolean;
  orbitAngle: number;
  orbitRadius: number;
  size: number;
}

interface KoiFish {
  x: number;
  yFrac: number;
  speed: number;
  phase: number;
  hue: string;
  size: number;
}

interface WaterRipple {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  color: string;
}

interface FloatingPetal {
  x: number;
  y: number;
  vx: number;
  vy: number;
  alpha: number;
  size: number;
  color: string;
}

interface SpiritGate {
  x: number;
  yFrac: number;
  height: number;
  passed: boolean;
  glow: number;
  kind: 'inhale' | 'exhale';
}

interface SignalCallout {
  text: string;
  x: number;
  y: number;
  alpha: number;
  color: string;
}

interface GameStats {
  blossomsAwakened: number;
  firefliesGathered: number;
  gatesAttuned: number;
  constellationStars: number;
  ripplesCast: number;
  harmony: number;
  vistaName: string;
  sessionStartMs: number;
}

// Normalized coordinates (0..1) for the 6-star Stillwater Crane constellation in the upper sky
const CONSTELLATION_NODES: readonly [number, number][] = [
  [0.24, 0.16],
  [0.33, 0.12],
  [0.42, 0.18],
  [0.51, 0.13],
  [0.59, 0.19],
  [0.46, 0.25],
];

const CONSTELLATION_EDGES: readonly [number, number][] = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [2, 5],
];

const VISTAS: readonly SanctuaryVista[] = [
  {
    name: 'Moonlit Cove',
    skyTop: '#060c1a',
    skyMid: '#0e203b',
    skyLow: '#1b3554',
    auroraA: [72, 214, 196],
    auroraB: [130, 152, 255],
    waterTop: '#0b1b32',
    waterBot: '#050b16',
  },
  {
    name: 'Aurora Marsh',
    skyTop: '#06131c',
    skyMid: '#0c2c38',
    skyLow: '#18444f',
    auroraA: [96, 239, 186],
    auroraB: [248, 200, 114],
    waterTop: '#0a222b',
    waterBot: '#040e14',
  },
  {
    name: 'Starlight Shrine',
    skyTop: '#0d0b1e',
    skyMid: '#1f183d',
    skyLow: '#342454',
    auroraA: [244, 178, 134],
    auroraB: [138, 178, 255],
    waterTop: '#16112e',
    waterBot: '#070612',
  },
];

class BreathboundGame {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly audio: SanctuaryAudio;
  private readonly onStatsUpdate?: (stats: GameStats) => void;

  private width = 1280;
  private height = 720;
  private readonly dpr: number;

  private time = 0;
  private lastFrameTs = performance.now();
  private running = false;
  private reducedMotion = false;
  private showPacer = true;
  private keyboardAssist = true;
  private vistaIndex = 0;

  public readonly bio: BioState = {
    breathLevel: 0.5,
    targetBreathLevel: 0.5,
    breathPhase: 'steady',
    pulseRate: 68,
    pulseWave: 0.5,
    calmCoherence: 0.45,
    smileGlow: 0,
    hasLiveSignal: false,
  };

  private readonly lantern = {
    x: 300,
    y: 360,
    vy: 0,
    ribbon: [] as RibbonPoint[],
    auraRadius: 0,
    auraAlpha: 0,
  };

  private stars: Star[] = [];
  private lotuses: Lotus[] = [];
  private fireflies: Firefly[] = [];
  private koi: KoiFish[] = [];
  private ripples: WaterRipple[] = [];
  private petals: FloatingPetal[] = [];
  private gates: SpiritGate[] = [];
  private callouts: SignalCallout[] = [];
  private gateToggle = false;

  public readonly keys = { up: false, down: false };

  public readonly stats: GameStats = {
    blossomsAwakened: 0,
    firefliesGathered: 0,
    gatesAttuned: 0,
    constellationStars: 0,
    ripplesCast: 0,
    harmony: 0,
    vistaName: VISTAS[0].name,
    sessionStartMs: Date.now(),
  };

  constructor(
    canvas: HTMLCanvasElement,
    audio: SanctuaryAudio,
    onStatsUpdate?: (stats: GameStats) => void
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not acquire 2D context for sanctuary canvas.');
    }
    this.ctx = context;
    this.audio = audio;
    this.onStatsUpdate = onStatsUpdate;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.seedWorld();
    this.resize();
  }

  private seedWorld(): void {
    this.stars = Array.from({ length: 85 }, () => ({
      x: Math.random(),
      y: Math.random() * 0.52,
      r: 0.6 + Math.random() * 1.6,
      phase: Math.random() * Math.PI * 2,
      speed: 0.6 + Math.random() * 1.4,
    }));

    this.lotuses = Array.from({ length: 7 }, (_, i) => this.createLotus(0.25 + i * 0.16));
    this.fireflies = Array.from({ length: 14 }, () => this.createFirefly(Math.random()));
    this.gates = [this.createSpiritGate(0.82), this.createSpiritGate(1.38)];
    this.koi = Array.from({ length: 4 }, (_, i) => ({
      x: Math.random() * 1400,
      yFrac: 0.72 + i * 0.06,
      speed: 18 + Math.random() * 20,
      phase: Math.random() * Math.PI * 2,
      hue: i % 2 === 0 ? '#f7b267' : '#8ef0dc',
      size: 10 + Math.random() * 6,
    }));
  }

  private createLotus(xFrac: number): Lotus {
    return {
      x: xFrac * this.width,
      yFrac: 0.67 + Math.random() * 0.14,
      bloom: 0,
      awakened: false,
      hue: Math.random() > 0.45 ? '#f9c5d1' : '#ffe3a3',
      scale: 0.85 + Math.random() * 0.45,
      bobPhase: Math.random() * Math.PI * 2,
    };
  }

  private createFirefly(xFrac: number): Firefly {
    return {
      x: xFrac * this.width,
      yFrac: 0.18 + Math.random() * 0.42,
      phase: Math.random() * Math.PI * 2,
      gathered: false,
      orbitAngle: Math.random() * Math.PI * 2,
      orbitRadius: 34 + Math.random() * 34,
      size: 2.2 + Math.random() * 2.2,
    };
  }

  private createSpiritGate(xFrac: number): SpiritGate {
    this.gateToggle = !this.gateToggle;
    const kind: 'inhale' | 'exhale' = this.gateToggle ? 'inhale' : 'exhale';
    return {
      x: xFrac * this.width,
      yFrac: kind === 'inhale' ? 0.27 : 0.56,
      height: 112,
      passed: false,
      glow: 0,
      kind,
    };
  }

  public emitCallout(text: string, color = '#8ef0dc'): void {
    // Prevent stacking identical callouts right on top of each other
    const recent = this.callouts.at(-1);
    if (recent && recent.text === text && recent.alpha > 0.65) return;
    this.callouts.push({
      text,
      x: this.lantern.x + 28,
      y: this.lantern.y - 26,
      alpha: 1,
      color,
    });
    if (this.callouts.length > 5) {
      this.callouts.shift();
    }
  }

  public resetSession(): void {
    this.stats.blossomsAwakened = 0;
    this.stats.firefliesGathered = 0;
    this.stats.gatesAttuned = 0;
    this.stats.constellationStars = 0;
    this.stats.ripplesCast = 0;
    this.stats.harmony = 0;
    this.stats.sessionStartMs = Date.now();
    this.vistaIndex = 0;
    this.stats.vistaName = VISTAS[0].name;
    this.callouts = [];
    this.emitStats();
  }

  public resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    this.width = Math.max(320, rect.width || window.innerWidth);
    this.height = Math.max(240, rect.height || window.innerHeight);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.lantern.x = Math.min(340, this.width * 0.28);
  }

  public setAccessibility({
    reducedMotion,
    showPacer,
    keyboardAssist,
  }: {
    reducedMotion?: boolean;
    showPacer?: boolean;
    keyboardAssist?: boolean;
  }): void {
    if (typeof reducedMotion === 'boolean') this.reducedMotion = reducedMotion;
    if (typeof showPacer === 'boolean') this.showPacer = showPacer;
    if (typeof keyboardAssist === 'boolean') this.keyboardAssist = keyboardAssist;
  }

  public updateBioSignals(update: Partial<BioState>): void {
    Object.assign(this.bio, update);
  }

  public triggerRipple(source = 'blink'): void {
    const horizon = this.height * 0.62;
    const rippleY = Math.max(horizon + 12, this.lantern.y + 42);
    this.ripples.push({
      x: this.lantern.x,
      y: Math.min(this.height - 40, rippleY),
      radius: 12,
      maxRadius: 260,
      alpha: 0.85,
      color: source === 'smile' ? '#ffd98a' : '#8ef0dc',
    });
    this.stats.ripplesCast += 1;
    this.audio.playRippleBell();
    if (source === 'blink') {
      this.emitCallout('Blink Ripple', '#8ef0dc');
    }

    for (const lotus of this.lotuses) {
      const ly = this.height * lotus.yFrac;
      const dist = Math.hypot(lotus.x - this.lantern.x, ly - rippleY);
      if (dist < 220 && !lotus.awakened) {
        this.awakenLotus(lotus);
      }
    }
    this.emitStats();
  }

  public triggerSmileAura(): void {
    this.lantern.auraRadius = 180;
    this.lantern.auraAlpha = 0.9;
    this.audio.playAuraChord();
    this.emitCallout('Smile Bloom Aura', '#ffcf7d');

    for (const lotus of this.lotuses) {
      const ly = this.height * lotus.yFrac;
      if (Math.hypot(lotus.x - this.lantern.x, ly - this.lantern.y) < 250 && !lotus.awakened) {
        this.awakenLotus(lotus);
      }
    }
    for (const ff of this.fireflies) {
      const fy = this.height * ff.yFrac;
      if (!ff.gathered && Math.hypot(ff.x - this.lantern.x, fy - this.lantern.y) < 230) {
        ff.gathered = true;
        this.stats.firefliesGathered += 1;
        this.addHarmony(3);
      }
    }
    this.emitStats();
  }

  public cycleVista(): void {
    this.vistaIndex = (this.vistaIndex + 1) % VISTAS.length;
    this.stats.vistaName = VISTAS[this.vistaIndex].name;
    this.triggerRipple('vista');
    this.emitStats();
  }

  private awakenLotus(lotus: Lotus): void {
    lotus.awakened = true;
    this.stats.blossomsAwakened += 1;
    this.addHarmony(8);
    this.audio.playBloomChime(this.bio.calmCoherence);

    const ly = this.height * lotus.yFrac;
    this.ripples.push({
      x: lotus.x,
      y: ly,
      radius: 8,
      maxRadius: 110,
      alpha: 0.65,
      color: lotus.hue,
    });

    for (let i = 0; i < 6; i++) {
      this.petals.push({
        x: lotus.x + (Math.random() - 0.5) * 20,
        y: ly - 4,
        vx: (Math.random() - 0.5) * 28 - 12,
        vy: -22 - Math.random() * 34,
        alpha: 0.9,
        size: 2.5 + Math.random() * 2.5,
        color: lotus.hue,
      });
    }
    this.emitStats();
  }

  private addHarmony(amount: number): void {
    this.stats.harmony = Math.min(100, this.stats.harmony + amount);
    if (this.stats.harmony >= 70 && this.vistaIndex < 2) {
      this.vistaIndex = 2;
      this.stats.vistaName = VISTAS[2].name;
    } else if (this.stats.harmony >= 35 && this.vistaIndex < 1) {
      this.vistaIndex = 1;
      this.stats.vistaName = VISTAS[1].name;
    }
  }

  private emitStats(): void {
    if (this.onStatsUpdate) {
      this.onStatsUpdate({ ...this.stats });
    }
  }

  public start(): void {
    if (this.running) return;
    this.running = true;
    this.lastFrameTs = performance.now();
    const tick = (now: number): void => {
      if (!this.running) return;
      const dt = Math.min(0.05, (now - this.lastFrameTs) / 1000);
      this.lastFrameTs = now;
      this.update(dt);
      this.render();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  public stop(): void {
    this.running = false;
  }

  private update(dt: number): void {
    const motionScale = this.reducedMotion ? 0.35 : 1.0;
    this.time += dt * motionScale;

    if (this.keyboardAssist) {
      if (this.keys.up) {
        this.bio.targetBreathLevel = Math.min(1, this.bio.targetBreathLevel + dt * 0.95);
        this.bio.breathPhase = 'inhale';
      } else if (this.keys.down) {
        this.bio.targetBreathLevel = Math.max(0, this.bio.targetBreathLevel - dt * 0.95);
        this.bio.breathPhase = 'exhale';
      } else if (!this.bio.hasLiveSignal) {
        const gentleWave = 0.5 + 0.34 * Math.sin(this.time * 0.65);
        this.bio.targetBreathLevel += (gentleWave - this.bio.targetBreathLevel) * dt * 1.2;
        this.bio.breathPhase = Math.cos(this.time * 0.65) > 0 ? 'inhale' : 'exhale';
      }
    }

    this.bio.breathLevel +=
      (this.bio.targetBreathLevel - this.bio.breathLevel) * Math.min(1, dt * 4.2);

    const minY = this.height * 0.17;
    const maxY = this.height * 0.73;
    const targetY = maxY - this.bio.breathLevel * (maxY - minY);
    const spring = (targetY - this.lantern.y) * 5.2;
    this.lantern.vy += spring * dt;
    this.lantern.vy *= Math.pow(0.18, dt);
    this.lantern.y += this.lantern.vy * dt;

    const scrollSpeed = (56 + this.bio.calmCoherence * 32) * motionScale;
    this.lantern.ribbon.unshift({
      x: this.lantern.x,
      y: this.lantern.y,
      alpha: 0.72,
    });
    for (const pt of this.lantern.ribbon) {
      pt.x -= scrollSpeed * dt;
      pt.alpha -= dt * 0.45;
    }
    while (this.lantern.ribbon.length > 48 || (this.lantern.ribbon.at(-1)?.alpha ?? 1) <= 0) {
      this.lantern.ribbon.pop();
    }

    if (this.lantern.auraAlpha > 0) {
      this.lantern.auraAlpha = Math.max(0, this.lantern.auraAlpha - dt * 0.55);
    }

    this.audio.updateBioModulation({
      breathLevel: this.bio.breathLevel,
      calmCoherence: this.bio.calmCoherence,
    });

    for (let i = 0; i < this.lotuses.length; i++) {
      const lotus = this.lotuses[i];
      lotus.x -= scrollSpeed * 0.85 * dt;
      if (lotus.awakened && lotus.bloom < 1) {
        lotus.bloom = Math.min(1, lotus.bloom + dt * 1.4);
      }
      const ly = this.height * lotus.yFrac;
      const dist = Math.hypot(lotus.x - this.lantern.x, ly - this.lantern.y);
      if (!lotus.awakened && dist < 88) {
        this.awakenLotus(lotus);
      }
      if (lotus.x < -80) {
        this.lotuses[i] = this.createLotus(1.06 + Math.random() * 0.25);
      }
    }

    for (let i = 0; i < this.fireflies.length; i++) {
      const ff = this.fireflies[i];
      ff.phase += dt * 2.2;
      if (ff.gathered) {
        ff.orbitAngle += dt * (1.2 + this.bio.calmCoherence * 0.8);
        ff.x = this.lantern.x + Math.cos(ff.orbitAngle) * ff.orbitRadius;
        ff.yFrac =
          (this.lantern.y + Math.sin(ff.orbitAngle) * (ff.orbitRadius * 0.55)) / this.height;
      } else {
        ff.x -= scrollSpeed * 0.65 * dt;
        const fy = this.height * ff.yFrac + Math.sin(ff.phase) * 10;
        const dist = Math.hypot(ff.x - this.lantern.x, fy - this.lantern.y);
        if (dist < 76) {
          ff.gathered = true;
          this.stats.firefliesGathered += 1;
          this.addHarmony(4);
          this.audio.playBloomChime(this.bio.calmCoherence);
          this.emitStats();
        }
        if (ff.x < -40) {
          this.fireflies[i] = this.createFirefly(1.05 + Math.random() * 0.2);
        }
      }
    }

    const gathered = this.fireflies.filter((f) => f.gathered);
    if (gathered.length > 8) {
      const oldest = gathered[0];
      const idx = this.fireflies.indexOf(oldest);
      if (idx >= 0) {
        this.fireflies[idx] = this.createFirefly(1.1);
      }
    }

    for (const fish of this.koi) {
      fish.x += fish.speed * motionScale * dt;
      fish.phase += dt * 3.0;
      if (fish.x > this.width + 80) {
        fish.x = -80;
      }
    }

    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.radius += 110 * dt;
      r.alpha -= dt * 0.42;
      if (r.alpha <= 0 || r.radius >= r.maxRadius) {
        this.ripples.splice(i, 1);
      }
    }

    for (let i = this.petals.length - 1; i >= 0; i--) {
      const p = this.petals[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.alpha -= dt * 0.48;
      if (p.alpha <= 0) {
        this.petals.splice(i, 1);
      }
    }

    // Update Breath-Arc Spirit Gates
    for (let i = 0; i < this.gates.length; i++) {
      const gate = this.gates[i];
      gate.x -= scrollSpeed * 0.78 * dt;
      if (gate.passed && gate.glow < 1) {
        gate.glow = Math.min(1, gate.glow + dt * 2.2);
      }
      const gy = this.height * gate.yFrac;
      if (
        !gate.passed &&
        Math.abs(gate.x - this.lantern.x) < 26 &&
        Math.abs(gy - this.lantern.y) < gate.height * 0.56
      ) {
        gate.passed = true;
        this.stats.gatesAttuned += 1;
        this.stats.constellationStars = Math.min(
          CONSTELLATION_NODES.length,
          this.stats.constellationStars + 1
        );
        this.addHarmony(12);
        this.audio.playGateCascade();
        this.emitCallout(
          gate.kind === 'inhale' ? 'Inhale Gate Attuned ✦' : 'Exhale Gate Attuned ✦',
          gate.kind === 'inhale' ? '#8ef0dc' : '#ffcf7d'
        );
        for (let k = 0; k < 10; k++) {
          this.petals.push({
            x: gate.x,
            y: gy + (Math.random() - 0.5) * 40,
            vx: (Math.random() - 0.5) * 46 - 10,
            vy: (Math.random() - 0.5) * 46 - 14,
            alpha: 0.95,
            size: 2.2 + Math.random() * 2.4,
            color: gate.kind === 'inhale' ? '#8ef0dc' : '#ffcf7d',
          });
        }
        this.emitStats();
      }
      if (gate.x < -80) {
        this.gates[i] = this.createSpiritGate(1.12 + Math.random() * 0.18);
      }
    }

    // Update Live Signal Callouts
    for (let i = this.callouts.length - 1; i >= 0; i--) {
      const c = this.callouts[i];
      c.y -= 18 * dt;
      c.alpha -= dt * 0.42;
      if (c.alpha <= 0) {
        this.callouts.splice(i, 1);
      }
    }
  }

  private render(): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const horizon = h * 0.62;
    const vista = VISTAS[this.vistaIndex];

    const skyGrad = ctx.createLinearGradient(0, 0, 0, horizon);
    skyGrad.addColorStop(0, vista.skyTop);
    skyGrad.addColorStop(0.58, vista.skyMid);
    skyGrad.addColorStop(1, vista.skyLow);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, horizon);

    this.drawAurora(ctx, w, horizon, vista);

    // 2.5 Stillwater Sky Constellation (lights up as you pass Breath-Arc Spirit Gates)
    this.drawConstellation(ctx, w, h);

    // 3. Stars & Moon
    for (const s of this.stars) {
      const twinkle = this.reducedMotion
        ? 0.75
        : 0.45 + 0.55 * Math.sin(this.time * s.speed + s.phase);
      ctx.fillStyle = `rgba(235, 245, 255, ${(twinkle * 0.85).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(s.x * w, s.y * h, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    const moonX = w * 0.78;
    const moonY = h * 0.2;
    if (this.showPacer) {
      const pacerPhase = 0.5 + 0.5 * Math.sin((this.time * Math.PI * 2) / 10);
      const pacerR = 46 + pacerPhase * 28;
      ctx.strokeStyle = `rgba(170, 232, 224, ${(0.14 + pacerPhase * 0.16).toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(moonX, moonY, pacerR, 0, Math.PI * 2);
      ctx.stroke();
    }

    const moonGlow = ctx.createRadialGradient(moonX, moonY, 8, moonX, moonY, 90);
    moonGlow.addColorStop(0, 'rgba(255, 244, 214, 0.35)');
    moonGlow.addColorStop(1, 'rgba(255, 244, 214, 0)');
    ctx.fillStyle = moonGlow;
    ctx.beginPath();
    ctx.arc(moonX, moonY, 90, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fff5dc';
    ctx.beginPath();
    ctx.arc(moonX, moonY, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = vista.skyMid;
    ctx.beginPath();
    ctx.arc(moonX + 10, moonY - 5, 22, 0, Math.PI * 2);
    ctx.fill();

    this.drawMountains(ctx, w, horizon, 0.18, 'rgba(13, 25, 44, 0.7)', 95, 18);
    this.drawMountains(ctx, w, horizon, 0.34, 'rgba(8, 17, 32, 0.9)', 55, 36);

    const waterGrad = ctx.createLinearGradient(0, horizon, 0, h);
    waterGrad.addColorStop(0, vista.waterTop);
    waterGrad.addColorStop(1, vista.waterBot);
    ctx.fillStyle = waterGrad;
    ctx.fillRect(0, horizon, w, h - horizon);

    ctx.fillStyle = 'rgba(255, 244, 214, 0.08)';
    for (let i = 0; i < 9; i++) {
      const ry = horizon + 18 + i * 24;
      const rw = 54 - i * 4 + Math.sin(this.time * 1.5 + i) * 10;
      ctx.fillRect(moonX - rw / 2, ry, rw, 2.2);
    }

    const koiAlpha = 0.18 + this.bio.calmCoherence * 0.45;
    for (const fish of this.koi) {
      const fy = h * fish.yFrac + Math.sin(fish.phase) * 6;
      ctx.save();
      ctx.translate(fish.x, fy);
      ctx.globalAlpha = koiAlpha;
      ctx.fillStyle = fish.hue;
      ctx.beginPath();
      ctx.ellipse(0, 0, fish.size * 1.4, fish.size * 0.48, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-fish.size * 1.2, 0);
      ctx.lineTo(-fish.size * 2.1, -fish.size * 0.55 + Math.sin(fish.phase * 2) * 3);
      ctx.lineTo(-fish.size * 2.1, fish.size * 0.55 + Math.sin(fish.phase * 2) * 3);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    for (const r of this.ripples) {
      ctx.save();
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = Math.max(0, r.alpha);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, r.radius, r.radius * 0.34, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const lotus of this.lotuses) {
      this.drawLotus(ctx, lotus, h);
    }

    // 8.5 Breath-Arc Spirit Gates
    for (const gate of this.gates) {
      this.drawSpiritGate(ctx, gate, h);
    }

    if (this.lantern.ribbon.length > 2) {
      ctx.save();
      ctx.lineCap = 'round';
      for (let i = 1; i < this.lantern.ribbon.length; i++) {
        const p0 = this.lantern.ribbon[i - 1];
        const p1 = this.lantern.ribbon[i];
        const frac = 1 - i / this.lantern.ribbon.length;
        ctx.strokeStyle =
          this.bio.breathPhase === 'inhale'
            ? `rgba(142, 240, 220, ${(frac * 0.42).toFixed(3)})`
            : `rgba(255, 211, 132, ${(frac * 0.42).toFixed(3)})`;
        ctx.lineWidth = 2 + frac * 11;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    const reflY = horizon + Math.max(10, (horizon - this.lantern.y) * 0.45);
    const reflGrad = ctx.createRadialGradient(this.lantern.x, reflY, 4, this.lantern.x, reflY, 78);
    reflGrad.addColorStop(0, 'rgba(255, 206, 122, 0.30)');
    reflGrad.addColorStop(1, 'rgba(255, 206, 122, 0)');
    ctx.fillStyle = reflGrad;
    ctx.beginPath();
    ctx.ellipse(this.lantern.x, reflY, 78, 26, 0, 0, Math.PI * 2);
    ctx.fill();

    this.drawLantern(ctx);

    for (const ff of this.fireflies) {
      const fy = ff.gathered ? ff.yFrac * h : ff.yFrac * h + Math.sin(ff.phase) * 10;
      const glow = 0.55 + 0.45 * Math.sin(ff.phase * 1.5);
      const rad = ctx.createRadialGradient(ff.x, fy, 1, ff.x, fy, ff.size * 5.5);
      rad.addColorStop(0, `rgba(255, 246, 178, ${glow.toFixed(2)})`);
      rad.addColorStop(1, 'rgba(255, 246, 178, 0)');
      ctx.fillStyle = rad;
      ctx.beginPath();
      ctx.arc(ff.x, fy, ff.size * 5.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#fff9d2';
      ctx.beginPath();
      ctx.arc(ff.x, fy, ff.size, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const p of this.petals) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.alpha);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Live Signal Callouts near the lantern
    for (const c of this.callouts) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, c.alpha);
      ctx.font = '600 13px -apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif';
      ctx.fillStyle = c.color;
      ctx.shadowColor = 'rgba(4, 10, 22, 0.9)';
      ctx.shadowBlur = 8;
      ctx.fillText(c.text, c.x, c.y);
      ctx.restore();
    }
  }

  private drawConstellation(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const lit = this.stats.constellationStars;
    ctx.save();

    // Subtle connecting lines between lit constellation stars
    for (const [a, b] of CONSTELLATION_EDGES) {
      const bothLit = a < lit && b < lit;
      const [ax, ay] = CONSTELLATION_NODES[a];
      const [bx, by] = CONSTELLATION_NODES[b];
      ctx.strokeStyle = bothLit
        ? 'rgba(142, 240, 220, 0.55)'
        : 'rgba(180, 210, 235, 0.08)';
      ctx.lineWidth = bothLit ? 1.6 : 1;
      ctx.beginPath();
      ctx.moveTo(ax * w, ay * h);
      ctx.lineTo(bx * w, by * h);
      ctx.stroke();
    }

    // Constellation star nodes
    CONSTELLATION_NODES.forEach(([nx, ny], idx) => {
      const isLit = idx < lit;
      const x = nx * w;
      const y = ny * h;
      if (isLit) {
        const glow = ctx.createRadialGradient(x, y, 1, x, y, 14);
        glow.addColorStop(0, 'rgba(170, 250, 236, 0.95)');
        glow.addColorStop(1, 'rgba(170, 250, 236, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(x, y, 14, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = isLit ? '#fffbe6' : 'rgba(200, 222, 245, 0.25)';
      ctx.beginPath();
      ctx.arc(x, y, isLit ? 3.2 : 1.8, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.restore();
  }

  private drawSpiritGate(ctx: CanvasRenderingContext2D, gate: SpiritGate, h: number): void {
    const gy = h * gate.yFrac;
    const halfH = gate.height / 2;
    const color = gate.kind === 'inhale' ? '#8ef0dc' : '#ffcf7d';

    ctx.save();
    ctx.translate(gate.x, gy);

    // Outer luminous ring / spirit arch
    ctx.strokeStyle = gate.passed
      ? 'rgba(255, 248, 214, 0.9)'
      : gate.kind === 'inhale'
      ? 'rgba(142, 240, 220, 0.52)'
      : 'rgba(255, 207, 125, 0.52)';
    ctx.lineWidth = gate.passed ? 3.5 : 2.2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 18, halfH, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Top & bottom chime finials
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, -halfH, 4.5, 0, Math.PI * 2);
    ctx.arc(0, halfH, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Subtle label so player knows inhale vs exhale arc
    ctx.font = '500 10.5px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillStyle = 'rgba(235, 246, 255, 0.65)';
    ctx.textAlign = 'center';
    ctx.fillText(gate.kind === 'inhale' ? '↑ inhale' : '↓ exhale', 0, -halfH - 10);

    ctx.restore();
  }

  private drawAurora(
    ctx: CanvasRenderingContext2D,
    w: number,
    horizon: number,
    vista: SanctuaryVista
  ): void {
    const intensity = 0.14 + this.bio.calmCoherence * 0.34;
    const [r1, g1, b1] = vista.auroraA;
    const [r2, g2, b2] = vista.auroraB;

    ctx.save();
    for (let band = 0; band < 2; band++) {
      ctx.beginPath();
      const baseY = horizon * (0.28 + band * 0.16);
      ctx.moveTo(0, baseY);
      for (let x = 0; x <= w; x += 40) {
        const wave =
          Math.sin(x * 0.004 + this.time * (0.35 + band * 0.15) + band * 2) * 32 +
          Math.cos(x * 0.009 - this.time * 0.22) * 16;
        ctx.lineTo(x, baseY + wave);
      }
      ctx.lineTo(w, 0);
      ctx.lineTo(0, 0);
      ctx.closePath();

      const grad = ctx.createLinearGradient(0, baseY - 90, 0, baseY + 60);
      if (band === 0) {
        grad.addColorStop(0, `rgba(${r1}, ${g1}, ${b1}, 0)`);
        grad.addColorStop(0.5, `rgba(${r1}, ${g1}, ${b1}, ${intensity.toFixed(3)})`);
        grad.addColorStop(1, `rgba(${r1}, ${g1}, ${b1}, 0)`);
      } else {
        grad.addColorStop(0, `rgba(${r2}, ${g2}, ${b2}, 0)`);
        grad.addColorStop(0.5, `rgba(${r2}, ${g2}, ${b2}, ${(intensity * 0.75).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${r2}, ${g2}, ${b2}, 0)`);
      }
      ctx.fillStyle = grad;
      ctx.fill();
    }
    ctx.restore();
  }

  private drawMountains(
    ctx: CanvasRenderingContext2D,
    w: number,
    horizon: number,
    speedFactor: number,
    color: string,
    amp: number,
    seed: number
  ): void {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, horizon);
    const offset = this.time * 18 * speedFactor;
    for (let x = 0; x <= w; x += 28) {
      const y =
        horizon -
        (Math.sin((x + offset) * 0.0035 + seed) * 0.5 + 0.5) * amp -
        (Math.sin((x + offset) * 0.0085 + seed * 2) * 0.5 + 0.5) * (amp * 0.42);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, horizon);
    ctx.closePath();
    ctx.fill();
  }

  private drawLotus(ctx: CanvasRenderingContext2D, lotus: Lotus, h: number): void {
    const ly = h * lotus.yFrac + Math.sin(this.time * 1.4 + lotus.bobPhase) * 2.5;
    const s = lotus.scale;

    ctx.save();
    ctx.translate(lotus.x, ly);

    ctx.fillStyle = '#14383b';
    ctx.beginPath();
    ctx.ellipse(0, 5, 26 * s, 9 * s, 0, 0.15, Math.PI * 1.85);
    ctx.fill();

    if (lotus.bloom > 0.05) {
      const glow = ctx.createRadialGradient(0, -4, 2, 0, -4, 48 * s * lotus.bloom);
      glow.addColorStop(0, 'rgba(255, 224, 178, 0.55)');
      glow.addColorStop(1, 'rgba(255, 224, 178, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, -4, 48 * s * lotus.bloom, 0, Math.PI * 2);
      ctx.fill();
    }

    const petalCount = 7;
    const spread = 0.22 + lotus.bloom * 0.85;
    for (let i = 0; i < petalCount; i++) {
      const angle = (i / (petalCount - 1) - 0.5) * Math.PI * spread;
      ctx.save();
      ctx.rotate(angle);
      ctx.fillStyle = lotus.awakened ? lotus.hue : '#556c7d';
      ctx.beginPath();
      ctx.ellipse(
        0,
        -10 * s,
        (4.5 + lotus.bloom * 3) * s,
        (11 + lotus.bloom * 4) * s,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();
      ctx.restore();
    }

    if (lotus.bloom > 0.2) {
      ctx.fillStyle = '#fff5b8';
      ctx.beginPath();
      ctx.arc(0, -4 * s, 4.5 * s * lotus.bloom, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawLantern(ctx: CanvasRenderingContext2D): void {
    const { x, y } = this.lantern;
    const beatOsc = this.bio.hasLiveSignal
      ? 0.5 + 0.5 * Math.tanh((this.bio.pulseWave - 0.5) * 3)
      : 0.5 + 0.5 * Math.sin(this.time * ((this.bio.pulseRate / 60) * Math.PI * 2));
    const haloRadius = 64 + beatOsc * 22 + this.bio.smileGlow * 28;

    if (this.lantern.auraAlpha > 0.01) {
      ctx.save();
      ctx.strokeStyle = `rgba(255, 224, 138, ${this.lantern.auraAlpha.toFixed(3)})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(
        x,
        y,
        this.lantern.auraRadius * (1.15 - this.lantern.auraAlpha * 0.4),
        0,
        Math.PI * 2
      );
      ctx.stroke();
      ctx.restore();
    }

    const halo = ctx.createRadialGradient(x, y, 6, x, y, haloRadius);
    halo.addColorStop(0, 'rgba(255, 232, 168, 0.72)');
    halo.addColorStop(0.45, 'rgba(255, 178, 96, 0.26)');
    halo.addColorStop(1, 'rgba(255, 160, 72, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(x, y, haloRadius, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.max(-0.18, Math.min(0.18, this.lantern.vy * 0.0008)));

    const bodyGrad = ctx.createRadialGradient(0, 2, 2, 0, 0, 22);
    bodyGrad.addColorStop(0, '#fffbe6');
    bodyGrad.addColorStop(0.6, '#ffcf7d');
    bodyGrad.addColorStop(1, '#e88b48');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.roundRect(-14, -18, 28, 34, 11);
    ctx.fill();

    ctx.fillStyle = '#4a2b1d';
    ctx.fillRect(-10, -21, 20, 4);
    ctx.fillRect(-8, 15, 16, 3.5);

    ctx.strokeStyle = '#f2b866';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 18.5);
    ctx.lineTo(Math.sin(this.time * 2.6) * 3, 29);
    ctx.stroke();

    ctx.restore();
  }
}
