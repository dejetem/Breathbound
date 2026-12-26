// Generative WebAudio ambient soundscape for Breathbound: Stillwater.
// Responds gently to breathing phase, heart rate / HRV coherence, blooms, and ripples.

class SanctuaryAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private padFilter: BiquadFilterNode | null = null;
  private padGain: GainNode | null = null;
  private oscillators: OscillatorNode[] = [];
  private enabled = true;
  private started = false;

  // D major / B minor warm pentatonic scale frequencies
  private readonly scale: readonly number[] = [
    293.66, 329.63, 369.99, 440.0, 493.88, 587.33, 659.25, 739.99, 880.0,
  ];

  public init(): void {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended' && this.enabled) {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.enabled ? 0.28 : 0.0;
    this.masterGain.connect(this.ctx.destination);

    // Warm breathing drone pad
    this.padFilter = this.ctx.createBiquadFilter();
    this.padFilter.type = 'lowpass';
    this.padFilter.frequency.value = 340;
    this.padFilter.Q.value = 0.7;

    this.padGain = this.ctx.createGain();
    this.padGain.gain.value = 0.22;

    this.padFilter.connect(this.padGain);
    this.padGain.connect(this.masterGain);

    const droneFreqs = [146.83, 220.0, 293.66]; // D3, A3, D4
    droneFreqs.forEach((freq, idx) => {
      if (!this.ctx || !this.padFilter) return;
      const osc = this.ctx.createOscillator();
      osc.type = idx === 1 ? 'triangle' : 'sine';
      osc.frequency.value = freq;
      osc.detune.value = (idx - 1) * 4;
      osc.connect(this.padFilter);
      osc.start();
      this.oscillators.push(osc);
    });

    this.started = true;
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = Boolean(enabled);
    if (!this.ctx || !this.masterGain) return;
    if (this.enabled && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(this.enabled ? 0.28 : 0.0, now, 0.15);
  }

  public updateBioModulation({
    breathLevel = 0.5,
    calmCoherence = 0.5,
  }: {
    breathLevel?: number;
    calmCoherence?: number;
  }): void {
    if (!this.started || !this.enabled || !this.padFilter || !this.ctx) return;
    const now = this.ctx.currentTime;
    const targetFreq = 240 + breathLevel * 320 + calmCoherence * 180;
    this.padFilter.frequency.setTargetAtTime(targetFreq, now, 0.18);
  }

  public playBloomChime(harmonyBoost = 0.5): void {
    if (!this.enabled) return;
    if (!this.started) this.init();
    if (!this.ctx || !this.masterGain) return;

    const now = this.ctx.currentTime;
    const maxIdx = Math.min(this.scale.length - 1, Math.floor(4 + harmonyBoost * 4));
    const freq = this.scale[Math.floor(Math.random() * (maxIdx + 1))];

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.16, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 1.8);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 1.9);
  }

  public playRippleBell(): void {
    if (!this.enabled) return;
    if (!this.started) this.init();
    if (!this.ctx || !this.masterGain) return;

    const now = this.ctx.currentTime;
    const notes = [440.0, 659.25]; // A4 + E5 open fifth
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.07);

      gain.gain.setValueAtTime(0.001, now + idx * 0.07);
      gain.gain.exponentialRampToValueAtTime(0.11, now + idx * 0.07 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + idx * 0.07 + 1.5);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + idx * 0.07);
      osc.stop(now + idx * 0.07 + 1.6);
    });
  }

  public playAuraChord(): void {
    if (!this.enabled) return;
    if (!this.started) this.init();
    if (!this.ctx || !this.masterGain) return;

    const now = this.ctx.currentTime;
    [293.66, 369.99, 440.0, 587.33].forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.05);

      gain.gain.setValueAtTime(0.001, now + i * 0.05);
      gain.gain.exponentialRampToValueAtTime(0.07, now + i * 0.05 + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + i * 0.05 + 2.2);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + i * 0.05);
      osc.stop(now + i * 0.05 + 2.3);
    });
  }

  public playGateCascade(): void {
    if (!this.enabled) return;
    if (!this.started) this.init();
    if (!this.ctx || !this.masterGain) return;

    const now = this.ctx.currentTime;
    // Shimmering ascending pentatonic wind-chime arpeggio
    [440.0, 587.33, 659.25, 880.0].forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.085);

      gain.gain.setValueAtTime(0.001, now + i * 0.085);
      gain.gain.exponentialRampToValueAtTime(0.11, now + i * 0.085 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + i * 0.085 + 1.9);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + i * 0.085);
      osc.stop(now + i * 0.085 + 2.0);
    });
  }
}
