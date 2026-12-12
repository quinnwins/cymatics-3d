/**
 * High-Resolution Spectral & Transient Audio Analyzer
 * Computes 6-band perceptual log energy, spectral flux onsets, and fundamental pitch tracking.
 */

export interface AudioBands {
  subBass: number;   // 20 - 60 Hz
  bass: number;      // 60 - 250 Hz
  lowMid: number;    // 250 - 500 Hz
  mid: number;       // 500 - 2000 Hz
  highMid: number;   // 2000 - 4000 Hz
  high: number;      // 4000 - 20000 Hz
  rms: number;       // Overall RMS energy
}

export interface ShockwaveEvent {
  birthTime: number;
  strength: number;
  speed: number;
}

const bandKeys = ['subBass', 'bass', 'lowMid', 'mid', 'highMid', 'high'] as const;

export class SpectralAnalyzer {
  private analyser: AnalyserNode;
  private fftSize = 4096;
  private sampleRate: number;

  private freqData: Float32Array<ArrayBuffer>;
  private prevFreqData: Float32Array;
  private timeData: Float32Array<ArrayBuffer>;

  private binRanges: [number, number][] = [];
  public currentBands: AudioBands = { subBass: 0, bass: 0, lowMid: 0, mid: 0, highMid: 0, high: 0, rms: 0 };

  // Transient / Beat Onset Detection
  private fluxHistory: number[] = [];
  private readonly fluxHistorySize = 32;
  private lastOnsetTimestamp = 0;
  public activeShockwaves: ShockwaveEvent[] = [];

  // Pitch tracking
  public fundamentalFreq = 0;
  public pitchConfidence = 0;
  private lastFrameTime = 0;
  private lastPitchTime = -Infinity;
  private correlation: Float32Array;

  constructor(analyserNode: AnalyserNode, sampleRate = 44100) {
    this.analyser = analyserNode;
    this.sampleRate = sampleRate;
    this.analyser.fftSize = this.fftSize;
    this.analyser.smoothingTimeConstant = 0.2;

    this.freqData = new Float32Array(this.fftSize / 2);
    this.prevFreqData = new Float32Array(256);
    this.timeData = new Float32Array(this.fftSize);
    this.correlation = new Float32Array(this.fftSize);

    this.calculateBinRanges();
  }

  private calculateBinRanges(): void {
    const binWidth = this.sampleRate / this.fftSize;
    const bandFreqs: [number, number][] = [
      [20, 60],       // Sub-Bass
      [60, 250],      // Bass
      [250, 500],     // Low-Mid
      [500, 2000],    // Mid
      [2000, 4000],   // High-Mid
      [4000, 20000],  // High
    ];

    this.binRanges = bandFreqs.map(([low, high]) => [
      Math.max(1, Math.ceil(low / binWidth)),
      Math.min(this.fftSize / 2 - 1, Math.ceil(high / binWidth) - 1),
    ]);
  }

  public update(currentTimeSeconds: number, active = true): void {
    if (active) {
      this.analyser.getFloatFrequencyData(this.freqData);
      this.analyser.getFloatTimeDomainData(this.timeData);
    } else {
      // A suspended audio context keeps returning the last non-silent frame.
      this.freqData.fill(-Infinity);
      this.timeData.fill(0);
    }

    // A microphone level is the waveform RMS, independent of how the
    // spectrum is divided into display bands.
    let sumSquares = 0;
    for (let i = 0; i < this.timeData.length; i++) sumSquares += this.timeData[i] ** 2;
    this.currentBands.rms = Math.sqrt(sumSquares / this.timeData.length);

    const dt = currentTimeSeconds > 0 && (currentTimeSeconds - this.lastFrameTime) > 0.001
      ? Math.min(0.1, currentTimeSeconds - this.lastFrameTime)
      : 1 / 60;
    this.lastFrameTime = currentTimeSeconds;

    const tauAttack = 0.018;  // 18ms snappy transient response
    const tauRelease = 0.220; // 220ms smooth natural organic decay
    const alphaAttack = 1.0 - Math.exp(-dt / tauAttack);
    const alphaRelease = 1.0 - Math.exp(-dt / tauRelease);

    for (let i = 0; i < bandKeys.length; i++) {
      const [start, end] = this.binRanges[i];
      let sum = 0;
      for (let k = start; k <= end; k++) {
        const db = this.freqData[k];
        if (db > -90) sum += Math.pow(10, (db + 10) / 20);
      }
      const target = Math.min(2, Math.sqrt(sum / Math.max(1, end - start + 1)) * 1.8);
      const key = bandKeys[i];
      const current = this.currentBands[key];
      const alpha = target > current ? alphaAttack : alphaRelease;
      this.currentBands[key] = current + alpha * (target - current);
    }

    // Spectral flux transient detection
    let spectralFlux = 0;
    for (let k = 0; k < this.prevFreqData.length; k++) {
      const curr = Math.max(0, this.freqData[k] + 90);
      spectralFlux += Math.max(0, curr - this.prevFreqData[k]);
      this.prevFreqData[k] = curr;
    }

    this.fluxHistory.push(spectralFlux);
    if (this.fluxHistory.length > this.fluxHistorySize) this.fluxHistory.shift();

    const meanFlux = this.fluxHistory.reduce((a, b) => a + b, 0) / this.fluxHistory.length;
    const variance = this.fluxHistory.reduce((a, b) => a + Math.pow(b - meanFlux, 2), 0) / this.fluxHistory.length;
    const stdDev = Math.sqrt(variance);
    const threshold = meanFlux + 1.5 * stdDev + 15.0;

    if (spectralFlux > threshold && (currentTimeSeconds - this.lastOnsetTimestamp) > 0.08) {
      this.lastOnsetTimestamp = currentTimeSeconds;
      const strength = Math.min(3.5, (spectralFlux - meanFlux) / (stdDev + 0.001) + this.currentBands.subBass * 1.5);

      this.activeShockwaves.unshift({
        birthTime: currentTimeSeconds,
        strength,
        speed: 7.5,
      });
      if (this.activeShockwaves.length > 4) this.activeShockwaves.pop();
    }

    // Clean up expired shockwaves older than 3 seconds
    while (this.activeShockwaves.length && currentTimeSeconds - this.activeShockwaves[this.activeShockwaves.length - 1].birthTime >= 3) {
      this.activeShockwaves.pop();
    }

    // Pitch estimation is much heavier than the spectrum. Keep the spectrum
    // at frame rate while sampling pitch up to 30 times a second.
    if (!active) {
      this.fundamentalFreq = this.pitchConfidence = 0;
      this.lastPitchTime = -Infinity;
    } else if (currentTimeSeconds - this.lastPitchTime >= 1 / 30) {
      this.detectPitch();
      this.lastPitchTime = currentTimeSeconds;
    }
  }

  private detectPitch(): void {
    const samples = this.timeData;
    const windowSize = 1024;
    const start = samples.length - windowSize;
    const maxLag = Math.min(start, Math.ceil(this.sampleRate / 20) + 1);
    this.fundamentalFreq = this.pitchConfidence = 0;

    // Use the latest samples, so the meter responds at note onset.
    let energy = 0;
    for (let i = start; i < samples.length; i++) energy += samples[i] * samples[i];
    if (Math.sqrt(energy / windowSize) < 0.015) return;

    // Slide the comparison window backwards. Ignore the initial peak at
    // zero delay, which otherwise makes very low bass look like a high note.
    const r = this.correlation;
    let lagEnergy = energy;
    let crossedZero = false;
    let strongest = 0;
    let last = maxLag;
    r[0] = 0;
    for (let lag = 1; lag <= maxLag; lag++) {
      const head = samples[start - lag];
      const tail = samples[samples.length - lag];
      lagEnergy += head * head - tail * tail;
      let cross = 0;
      for (let i = start; i < samples.length; i++) cross += samples[i] * samples[i - lag];
      if (cross <= 0) crossedZero = true;
      r[lag] = crossedZero ? cross / Math.sqrt(Math.max(1e-12, energy * lagEnergy)) : 0;
      strongest = Math.max(strongest, r[lag]);
      // An almost exact period is enough. Avoid scanning the full bass
      // range on every update for a steady note.
      if (r[lag - 1] > 0.98 && r[lag] < r[lag - 1]) {
        last = lag;
        break;
      }
    }

    // Interpolate the first strong interior peak. A truncated period at
    // either boundary is not enough evidence to report a pitch.
    const threshold = Math.max(0.35, strongest * 0.7);
    for (let lag = 2; lag < last; lag++) {
      const a = r[lag - 1], b = r[lag], c = r[lag + 1];
      if (b < threshold || b <= a || b < c) continue;
      const delta = (a - c) / (2 * (a - 2 * b + c));
      this.fundamentalFreq = this.sampleRate / (lag + delta);
      this.pitchConfidence = Math.min(1, b);
      return;
    }
  }

  public getRawFrequencyData(): Float32Array {
    return this.freqData;
  }

  public getTimeDomainData(): Float32Array {
    return this.timeData;
  }
}
