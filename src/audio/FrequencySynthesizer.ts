/**
 * Pure Frequency & Harmonic Series Audio Synthesizer
 * Generates fundamental frequency f0, overtones 1f0..8f0,
 * Stereo Binaural Beat Carrier modulation (Left/Right ear offset),
 * and Active Acoustic Phase Cancellation & Heterodyne Beat Modulation.
 */

export type WaveformType = 'sine' | 'triangle' | 'sawtooth' | 'square' | 'organ';

export interface HarmonicWeights {
  h1: number; // 1f0 (Fundamental)
  h2: number; // 2f0 (Octave)
  h3: number; // 3f0 (Octave + Fifth)
  h4: number; // 4f0 (2 Octaves)
  h5: number; // 5f0 (2 Octaves + Major Third)
  h6: number; // 6f0 (2 Octaves + Fifth)
  h7: number; // 7f0 (Harmonic 7th)
  h8: number; // 8f0 (3 Octaves)
}

interface HarmonicBank {
  pan: StereoPannerNode;
  oscillators: OscillatorNode[];
  gains: GainNode[];
}

export class FrequencySynthesizer {
  private ctx: AudioContext;
  private masterGain: GainNode;
  private carrier: HarmonicBank;
  private right: HarmonicBank | null = null;
  private binauralBeatOffset = 7.83;
  private isBinauralActive = false;
  public readonly maxFrequency: number;

  // Therapy Heterodyne Modulation System
  private heterodyneLfo: OscillatorNode | null = null;
  private heterodyneGain: GainNode | null = null;

  private isPlaying = false;
  public frequency = 432; // Default Solfeggio frequency
  public waveform: WaveformType = 'sine';
  public harmonics: HarmonicWeights = {
    h1: 1, h2: 0, h3: 0, h4: 0, h5: 0, h6: 0, h7: 0, h8: 0,
  };

  constructor(audioContext: AudioContext, destinationNode: AudioNode) {
    this.ctx = audioContext;
    this.maxFrequency = Math.min(20000, this.ctx.sampleRate / 2 - 1);
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.setValueAtTime(0, this.ctx.currentTime);
    this.masterGain.connect(destinationNode);
    this.carrier = this.createBank(0);
    this.tune();
  }

  private createBank(pan: number): HarmonicBank {
    const bank: HarmonicBank = { pan: this.ctx.createStereoPanner(), oscillators: [], gains: [] };
    const now = this.ctx.currentTime;
    bank.pan.pan.setValueAtTime(pan, now);
    bank.pan.connect(this.masterGain);
    for (let i = 0; i < 8; i++) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = this.waveform === 'organ' ? 'sine' : this.waveform;
      gain.gain.setValueAtTime(0, now);
      osc.connect(gain);
      gain.connect(bank.pan);
      osc.start(now);
      bank.oscillators.push(osc);
      bank.gains.push(gain);
    }
    return bank;
  }

  private tune(rampTime = 0.025): void {
    const now = this.ctx.currentTime;
    const set = (param: AudioParam, target: number) => {
      param.cancelScheduledValues(now);
      if (this.isPlaying) param.setTargetAtTime(target, now, rampTime);
      else param.setValueAtTime(target, now);
    };

    for (const bank of [this.carrier, this.right]) {
      if (!bank) continue;
      const offset = bank === this.right ? this.binauralBeatOffset : 0;
      const fundamental = Math.min(this.maxFrequency, this.frequency + offset);
      const enabled = bank === this.carrier || this.isBinauralActive;
      // Remove inaudible overtones from both the mix and its normalization.
      const weights = Object.values(this.harmonics).map((weight, i) =>
        enabled && fundamental * (i + 1) <= this.maxFrequency ? weight : 0
      );
      const scale = 0.5 / Math.max(1, weights.reduce((sum, weight) => sum + weight, 0));
      for (let i = 0; i < bank.oscillators.length; i++) {
        set(bank.oscillators[i].frequency, Math.min(this.maxFrequency, fundamental * (i + 1)));
        set(bank.gains[i].gain, weights[i] * scale);
      }
    }
  }

  public getFrequency(): number {
    return this.frequency;
  }

  public setFrequency(freq: number, rampTime = 0.025): void {
    this.frequency = Math.max(1, Math.min(this.maxFrequency, freq));
    this.tune(rampTime);
  }

  public setBinauralBeat(offsetHz: number, active: boolean): void {
    this.binauralBeatOffset = Math.max(0.1, Math.min(60, offsetHz));
    this.isBinauralActive = active;
    if (active && !this.right) this.right = this.createBank(1);
    const now = this.ctx.currentTime;
    this.carrier.pan.pan.cancelScheduledValues(now);
    this.carrier.pan.pan.setTargetAtTime(active ? -1 : 0, now, 0.01);
    this.tune();
  }

  public setHarmonicWeight(index: number, weight: number): void {
    const key = `h${index}` as keyof HarmonicWeights;
    this.harmonics[key] = Math.max(0, Math.min(1, weight));
    this.tune();
  }

  public setWaveform(type: WaveformType): void {
    this.waveform = type;
    for (const bank of [this.carrier, this.right]) {
      if (!bank) continue;
      for (const osc of bank.oscillators) osc.type = type === 'organ' ? 'sine' : type;
    }
  }

  /**
   * Real-Time Web Audio Destructive Phase Cancellation & Heterodyne Beat Modulation
   * Computes acoustic superposition: p_net = p1 + p2
   * At deltaPhi = 180 deg (anti-phase), physical sound completely cancels in headphones/speakers!
   */
  public setTherapyAudioState(
    freqHz: number,
    phaseDeg: number,
    power: number,
    isAntiPhase: boolean,
    isHeterodyne: boolean
  ): void {
    this.setFrequency(freqHz, 0.02);

    const deltaPhiRad = isAntiPhase ? Math.PI : (phaseDeg * Math.PI) / 180.0;
    const netInterferenceMultiplier = Math.sqrt(Math.max(0, 0.5 * (1.0 + Math.cos(deltaPhiRad))));

    const now = this.ctx.currentTime;
    const targetVolume = Math.min(1.0, 0.6 * power * netInterferenceMultiplier);

    // Apply exact physical wave cancellation to synthesizer output
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(targetVolume, now, 0.03);

    // Heterodyne 11th Harmonic Beat Modulation
    if (isHeterodyne) {
      const beatFreq = Math.max(1, freqHz / 11.0);
      if (!this.heterodyneLfo || !this.heterodyneGain) {
        this.heterodyneLfo = this.ctx.createOscillator();
        this.heterodyneGain = this.ctx.createGain();
        this.heterodyneLfo.frequency.setValueAtTime(beatFreq, now);
        this.heterodyneGain.gain.setValueAtTime(0, now);
        this.heterodyneGain.gain.setTargetAtTime(0.35, now, 0.04);
        this.heterodyneLfo.connect(this.heterodyneGain);
        this.heterodyneGain.connect(this.masterGain.gain);
        try {
          this.heterodyneLfo.start();
        } catch {
          // Guard
        }
      } else {
        this.heterodyneLfo.frequency.setTargetAtTime(beatFreq, now, 0.05);
        this.heterodyneGain.gain.cancelScheduledValues(now);
        this.heterodyneGain.gain.setTargetAtTime(0.35, now, 0.04);
      }
    } else if (this.heterodyneLfo && this.heterodyneGain) {
      this.heterodyneGain.gain.cancelScheduledValues(now);
      this.heterodyneGain.gain.setTargetAtTime(0, now, 0.05);
    }
  }

  public start(volume = 0.7): void {
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(volume, now, 0.08);
    this.isPlaying = true;
  }

  public stop(): void {
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(0, now, 0.01);
    if (this.heterodyneGain) {
      this.heterodyneGain.gain.cancelScheduledValues(now);
      this.heterodyneGain.gain.setTargetAtTime(0, now, 0.05);
    }
    this.isPlaying = false;
  }

  public setVolume(vol: number): void {
    if (!this.isPlaying) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(Math.max(0, Math.min(1, vol)), now, 0.05);
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }
}
