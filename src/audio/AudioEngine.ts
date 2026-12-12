/**
 * AudioEngine.ts
 * Master Unified Audio Engine
 * Coordinates Web Audio Context, AnalyserNode, Tone Synthesizer, Demo Tracks, Mic Stream, File Player, Voice Biometrics, and Sound Medicine.
 */

import { FrequencySynthesizer } from './FrequencySynthesizer';
import { SpectralAnalyzer, AudioBands, ShockwaveEvent } from './SpectralAnalyzer';
import { DemoAudioGenerator } from './DemoAudioGenerator';
import { VoiceBiometricAnalyzer } from './VoiceBiometricAnalyzer';
import { SoundMedicineSynthesizer } from './SoundMedicineSynthesizer';
import { VocalBiomarkerReport } from '../math/VoiceBiometricsPhysics';
import type { StreamingTrack } from './connectors/types';

export type AudioInputMode = 'frequency-lab' | 'demo-track' | 'file-upload' | 'microphone' | 'sound-medicine' | StreamingTrack['source'];
type PreviewResolver = (track: StreamingTrack) => Promise<string | undefined>;

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private analyserNode: AnalyserNode | null = null;

  public synthesizer: FrequencySynthesizer | null = null;
  public analyzer: SpectralAnalyzer | null = null;
  public demoGenerator: DemoAudioGenerator | null = null;
  public voiceBiometrics: VoiceBiometricAnalyzer | null = null;
  public soundMedicine: SoundMedicineSynthesizer | null = null;
  private selectedDemoId = 'cosmic-odyssey';
  private playbackError: string | null = null;

  // Provider clips never connect to the Web Audio graph, even after a local file.
  private readonly previewElement = new Audio();
  private activeStreamingTrack: StreamingTrack | null = null;
  private readonly fileElement = new Audio();
  private audioSourceNode: MediaElementAudioSourceNode | null = null;

  // Microphone stream
  private micStream: MediaStream | null = null;
  private micSourceNode: MediaStreamAudioSourceNode | null = null;

  private currentMode: AudioInputMode = 'demo-track';
  private isInitialized = false;
  private isMuted = false;
  private masterVolume = 0.8;
  private playbackSpeed = 1.0;
  private activeBlobUrl: string | null = null;
  private loadedFileName: string | null = null;
  private listeners: Set<() => void> = new Set();
  private sourceRevision = 0;

  constructor() {
    this.fileElement.loop = true;
    this.fileElement.preservesPitch = true;
    this.previewElement.volume = this.masterVolume;
    for (const media of [this.fileElement, this.previewElement]) {
      for (const event of ['timeupdate', 'durationchange', 'loadedmetadata', 'ended', 'playing', 'pause']) {
        media.addEventListener(event, () => {
          if (this.getAudioElement() === media) this.notifyChange();
        });
      }
    }
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public notifyChange(): void {
    this.listeners.forEach(l => {
      try {
        l();
      } catch (e) {
        console.error('Error in AudioEngine subscriber', e);
      }
    });
  }

  public ensureInitializedSync(): void {
    if (this.isInitialized && this.ctx && this.ctx.state !== 'closed') {
      if (this.ctx.state === 'suspended' && !this.demoGenerator?.getIsPaused()) {
        this.ctx.resume().catch(e => console.warn('AudioContext resume deferred', e));
      }
      return;
    }

    try {
      const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!this.ctx || this.ctx.state === 'closed') {
        this.ctx = new AudioContextClass();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }

      if (!this.analyserNode) {
        this.analyserNode = this.ctx.createAnalyser();
        this.analyserNode.fftSize = 4096;
        this.analyserNode.smoothingTimeConstant = 0.2;

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.setValueAtTime(this.isMuted ? 0 : this.masterVolume, this.ctx.currentTime);

        this.masterGain.connect(this.ctx.destination);
        this.masterGain.connect(this.analyserNode);

        this.synthesizer = new FrequencySynthesizer(this.ctx, this.masterGain);
        this.analyzer = new SpectralAnalyzer(this.analyserNode, this.ctx.sampleRate);
        this.demoGenerator = new DemoAudioGenerator(this.ctx, this.masterGain);
        this.demoGenerator.setPlaybackSpeed(this.playbackSpeed);
        this.voiceBiometrics = new VoiceBiometricAnalyzer(this.ctx);
        this.soundMedicine = new SoundMedicineSynthesizer(this.ctx, this.masterGain);
      }

      this.isInitialized = true;
    } catch (err) {
      console.warn('AudioContext initialization deferred until direct user activation', err);
    }
  }

  public async initialize(): Promise<void> {
    this.ensureInitializedSync();
  }

  public setMode(mode: AudioInputMode): void {
    if (this.currentMode === mode) return;
    this.stopSources();
    this.currentMode = mode;
    this.notifyChange();
  }

  private stopSources(): void {
    this.sourceRevision++;
    this.synthesizer?.stop();
    this.demoGenerator?.stop();
    this.soundMedicine?.stop();
    this.releaseMedia();
    this.stopMicrophoneInternal();
    this.voiceBiometrics?.stopMicrophone();
    this.playbackError = null;
  }

  public getPlaybackError(): string | null {
    return this.playbackError;
  }

  public getMode(): AudioInputMode {
    return this.currentMode;
  }

  public getLoadedFileName(): string | null {
    return this.currentMode === 'file-upload' ? this.loadedFileName : null;
  }

  public isMicrophoneActive(): boolean {
    return this.currentMode === 'microphone' && (this.micStream !== null || !!this.voiceBiometrics?.getIsLiveMic());
  }

  public getActiveTrackId(): string {
    return this.selectedDemoId;
  }

  public selectDemoTrack(trackId = 'cosmic-odyssey'): void {
    this.stopSources();
    this.currentMode = 'demo-track';
    this.selectedDemoId = trackId;
    this.notifyChange();
  }

  public playDemoTrack(trackId = this.selectedDemoId): void {
    this.ensureInitializedSync();
    this.setMode('demo-track');
    this.playbackError = null;
    this.demoGenerator?.play(trackId);
    this.selectedDemoId = this.demoGenerator?.getActiveTrackId() ?? trackId;
    this.notifyChange();
  }

  public stopDemoTrack(): void {
    this.demoGenerator?.stop();
    this.notifyChange();
  }

  public stopAll(): void {
    this.selectDemoTrack(this.selectedDemoId);
  }

  // --- Frequency Synthesizer Control ---
  public startFrequencyTone(freqHz: number): void {
    this.ensureInitializedSync();
    this.setMode('frequency-lab');
    this.synthesizer?.setFrequency(freqHz);
    this.synthesizer?.start();
    this.notifyChange();
  }

  public playFrequency(freqHz: number): void {
    this.startFrequencyTone(freqHz);
  }

  public setTherapyAudioState(
    freqHz: number,
    phaseDeg: number,
    power: number,
    isAntiPhase: boolean,
    isHeterodyne: boolean
  ): void {
    this.ensureInitializedSync();
    if (this.currentMode !== 'frequency-lab') {
      this.setMode('frequency-lab');
    }
    this.synthesizer?.setFrequency(freqHz);
    this.synthesizer?.setTherapyAudioState(freqHz, phaseDeg, power, isAntiPhase, isHeterodyne);
    if (!this.synthesizer?.getIsPlaying() && power > 0.01) {
      this.synthesizer?.start(this.masterVolume * power);
    }
    this.notifyChange();
  }

  public stopFrequency(): void {
    this.synthesizer?.stop();
    this.notifyChange();
  }

  // --- Acoustic Entrainment & Harmonic Resonance Playback ---
  public async playPersonalizedSoundMedicine(
    prescription: VocalBiomarkerReport['soundMedicinePrescription']
  ): Promise<void> {
    this.ensureInitializedSync();
    this.setMode('sound-medicine');
    this.soundMedicine?.playPrescription(prescription);
    this.notifyChange();
  }

  public stopPersonalizedSoundMedicine(): void {
    this.soundMedicine?.stop();
    this.notifyChange();
  }

  public isPersonalizedSoundMedicinePlaying(): boolean {
    return this.soundMedicine?.getIsPlaying() ?? false;
  }

  // --- File and preview transport ---
  public getActiveStreamingTrack(): StreamingTrack | null {
    return this.activeStreamingTrack;
  }

  public getStreamingTrackTitle(): string | null {
    return this.activeStreamingTrack?.title ?? null;
  }

  public getStreamingTrackArtist(): string | null {
    return this.activeStreamingTrack?.artist ?? null;
  }

  public getStreamingTrackArtwork(): string | null {
    return this.activeStreamingTrack?.artworkUrl ?? null;
  }

  private releaseMedia(): void {
    if (!this.activeBlobUrl && !this.activeStreamingTrack) return;
    const media = this.getAudioElement();
    media.pause();
    media.removeAttribute('src');
    media.load();
    if (this.activeBlobUrl) URL.revokeObjectURL(this.activeBlobUrl);
    this.activeBlobUrl = null;
    this.loadedFileName = null;
    this.activeStreamingTrack = null;
  }

  public async loadAudioFile(file: File): Promise<string> {
    this.ensureInitializedSync();
    this.stopSources();
    this.currentMode = 'file-upload';
    this.activeBlobUrl = URL.createObjectURL(file);
    this.loadedFileName = file.name;
    this.fileElement.src = this.activeBlobUrl;
    this.fileElement.playbackRate = this.playbackSpeed;

    if (this.ctx && this.masterGain && !this.audioSourceNode) {
      this.audioSourceNode = this.ctx.createMediaElementSource(this.fileElement);
      this.audioSourceNode.connect(this.masterGain);
    }

    await this.playMedia();
    return file.name;
  }

  public async loadStreamTrack(track: StreamingTrack, resolvePreview?: PreviewResolver): Promise<void> {
    this.stopSources();
    this.currentMode = track.source;
    this.activeStreamingTrack = track;
    if (track.previewUrl) this.previewElement.src = track.previewUrl;
    this.notifyChange();
    await this.playMedia(resolvePreview);
  }

  private async playMedia(resolvePreview?: PreviewResolver): Promise<void> {
    const media = this.getAudioElement();
    const track = this.activeStreamingTrack;
    const request = this.sourceRevision;
    this.playbackError = null;
    try {
      // Renew a missing or expired preview once, only while it is still selected.
      if (media.src) {
        try {
          await media.play();
          this.notifyChange();
          return;
        } catch (err) {
          if (!resolvePreview || (err instanceof DOMException && ['AbortError', 'NotAllowedError'].includes(err.name))) throw err;
        }
      }
      if (!track || !resolvePreview || request !== this.sourceRevision) throw new Error('Preview unavailable');
      const url = await resolvePreview(track);
      if (request !== this.sourceRevision) return;
      if (!url || url === media.src) throw new Error('Preview unavailable');
      media.src = url;
      await media.play();
    } catch (err) {
      if (request !== this.sourceRevision || (err instanceof DOMException && err.name === 'AbortError')) return;
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        this.playbackError = 'Press play to start listening.';
      } else {
        this.releaseMedia();
        this.currentMode = 'demo-track';
        this.playbackError = track
          ? 'Preview unavailable. Try another track.'
          : 'This file couldn’t play. Try another audio file.';
      }
    }
    this.notifyChange();
  }

  public getCurrentTime(): number {
    return this.loadedFileName || this.activeStreamingTrack ? this.getAudioElement().currentTime || 0 : 0;
  }

  public getDuration(): number {
    const duration = this.getAudioElement().duration;
    return (this.loadedFileName || this.activeStreamingTrack) && Number.isFinite(duration) ? duration : 0;
  }

  public seek(seconds: number): void {
    if (!this.isSeekable()) return;
    this.getAudioElement().currentTime = Math.max(0, Math.min(this.getDuration(), seconds));
    this.notifyChange();
  }

  public getProgress(): number {
    const dur = this.getDuration();
    return dur > 0 ? Math.max(0, Math.min(1, this.getCurrentTime() / dur)) : 0;
  }

  public isSeekable(): boolean {
    return this.getDuration() > 0;
  }

  public togglePlayPause(): boolean {
    this.ensureInitializedSync();

    if (this.currentMode === 'demo-track') {
      if (this.demoGenerator?.getIsPlaying()) {
        this.demoGenerator.pause();
      } else if (this.demoGenerator?.getIsPaused()) {
        this.demoGenerator.resume();
      } else {
        this.playDemoTrack();
        return this.getIsPlaying();
      }
      this.notifyChange();
      return this.getIsPlaying();
    }

    if (this.currentMode === 'file-upload' || this.activeStreamingTrack) {
      const media = this.getAudioElement();
      this.sourceRevision++;
      if (!media.src) {
        this.stopAll();
        return false;
      }
      if (media.paused) {
        void this.playMedia();
      } else {
        media.pause();
      }
      this.notifyChange();
      return this.getIsPlaying();
    }

    if (this.currentMode === 'microphone') {
      this.stopAll();
      return false;
    }

    if (this.currentMode === 'frequency-lab') {
      if (this.synthesizer?.getIsPlaying()) {
        this.synthesizer.stop();
        this.notifyChange();
        return false;
      } else {
        this.synthesizer?.start();
        this.notifyChange();
        return true;
      }
    }

    if (this.currentMode === 'sound-medicine') {
      if (this.soundMedicine?.getIsPlaying()) {
        this.soundMedicine.stop();
        this.notifyChange();
        return false;
      } else if (this.soundMedicine?.getActivePrescription()) {
        this.soundMedicine.playPrescription(this.soundMedicine.getActivePrescription()!);
        this.notifyChange();
        return true;
      }
    }

    return false;
  }

  // --- Live microphone input ---
  private prepareMicrophone(): number {
    this.ensureInitializedSync();
    this.stopSources();
    this.currentMode = 'microphone';
    this.notifyChange();
    return this.sourceRevision;
  }

  private microphoneEnded(request: number): void {
    if (request !== this.sourceRevision) return;
    this.stopSources();
    this.currentMode = 'demo-track';
    this.playbackError = 'Microphone disconnected. Check your input and try again.';
    this.notifyChange();
  }

  public async startMicrophone(): Promise<boolean> {
    const request = this.prepareMicrophone();
    if (!this.ctx || !this.analyserNode) {
      this.microphoneEnded(request);
      return false;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      // The browser's permission prompt can outlive the user's selection.
      if (request !== this.sourceRevision) {
        stream.getTracks().forEach(track => track.stop());
        return false;
      }

      this.micStream = stream;
      for (const track of stream.getTracks()) track.onended = () => this.microphoneEnded(request);
      this.micSourceNode = this.ctx.createMediaStreamSource(stream);
      this.micSourceNode.connect(this.analyserNode);
      this.notifyChange();
      return true;
    } catch (err) {
      if (request === this.sourceRevision) {
        this.stopSources();
        this.currentMode = 'demo-track';
        this.playbackError = err instanceof DOMException && err.name === 'NotAllowedError'
          ? 'Allow microphone access in your browser to listen.'
          : 'No microphone available. Check your input and try again.';
        this.notifyChange();
      }
      return false;
    }
  }

  public stopMicrophone(): void {
    if (this.currentMode === 'microphone') this.stopAll();
  }

  private stopMicrophoneInternal(): void {
    this.micSourceNode?.disconnect();
    this.micSourceNode = null;
    this.micStream?.getTracks().forEach(track => track.stop());
    this.micStream = null;
  }

  public async startVoiceBiometrics(): Promise<boolean> {
    const request = this.prepareMicrophone();
    const ok = await this.voiceBiometrics?.startMicrophone(() => this.microphoneEnded(request)) ?? false;
    if (request !== this.sourceRevision) return false;
    if (!ok) {
      this.currentMode = 'demo-track';
      this.playbackError = 'Check your microphone and browser permissions.';
    }
    this.notifyChange();
    return ok;
  }

  public stopVoiceBiometrics(): void {
    this.stopMicrophone();
  }

  // --- Global Audio Properties ---
  public setMasterVolume(vol: number): void {
    this.masterVolume = Math.max(0, Math.min(1, vol));
    this.previewElement.volume = this.masterVolume;
    this.previewElement.muted = this.isMuted;
    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      const target = this.isMuted ? 0 : this.masterVolume;
      this.masterGain.gain.cancelScheduledValues(now);
      if (typeof this.masterGain.gain.setTargetAtTime === 'function') {
        this.masterGain.gain.setTargetAtTime(target, now, 0.02);
      } else {
        this.masterGain.gain.setValueAtTime(target, now);
      }
    }
  }

  public toggleMute(): boolean {
    this.isMuted = !this.isMuted;
    this.setMasterVolume(this.masterVolume);
    this.notifyChange();
    return this.isMuted;
  }

  public getMasterVolume(): number {
    return this.masterVolume;
  }

  public getIsMuted(): boolean {
    return this.isMuted;
  }

  public setPlaybackSpeed(speed: number): void {
    const clamped = Math.max(0.1, Math.min(4.0, speed));
    if (this.playbackSpeed === clamped) return;
    this.playbackSpeed = clamped;

    if (this.fileElement) {
      this.fileElement.playbackRate = this.playbackSpeed;
      this.fileElement.defaultPlaybackRate = this.playbackSpeed;
      this.fileElement.preservesPitch = true;
    }

    if (this.demoGenerator) {
      this.demoGenerator.setPlaybackSpeed(this.playbackSpeed);
    }

    this.notifyChange();
  }

  public getPlaybackSpeed(): number {
    return this.playbackSpeed;
  }

  public getIsPlaying(): boolean {
    if (this.currentMode === 'demo-track') {
      return this.demoGenerator?.getIsPlaying() ?? false;
    }
    if (this.currentMode === 'file-upload' || this.activeStreamingTrack) {
      const media = this.getAudioElement();
      return !media.paused && media.readyState >= 2 && !media.error;
    }
    if (this.currentMode === 'frequency-lab') {
      return this.synthesizer?.getIsPlaying() ?? false;
    }
    if (this.currentMode === 'sound-medicine') {
      return this.soundMedicine?.getIsPlaying() ?? false;
    }
    if (this.currentMode === 'microphone') {
      return this.isMicrophoneActive();
    }
    return false;
  }

  // --- Per-Frame Update Hook ---
  public update(currentTimeSeconds: number): void {
    if (!this.isInitialized || !this.analyzer) return;

    this.analyzer.update(currentTimeSeconds, !this.activeStreamingTrack && !this.demoGenerator?.getIsPaused());
  }

  public getCurrentBands(): AudioBands {
    return this.analyzer ? this.analyzer.currentBands : { subBass: 0, bass: 0, lowMid: 0, mid: 0, highMid: 0, high: 0, rms: 0 };
  }

  public getAudioBands(): AudioBands {
    return this.getCurrentBands();
  }

  public getActiveShockwaves(): ShockwaveEvent[] {
    return this.analyzer ? this.analyzer.activeShockwaves : [];
  }

  public getRawFrequencyData(): Float32Array {
    return this.analyzer ? this.analyzer.getRawFrequencyData() : new Float32Array(2048);
  }

  public getTimeDomainData(): Float32Array {
    return this.analyzer ? this.analyzer.getTimeDomainData() : new Float32Array(4096);
  }

  public getFundamentalFrequency(): number {
    if (this.currentMode === 'frequency-lab') {
      return this.synthesizer && this.synthesizer.getIsPlaying() ? this.synthesizer.frequency : 0;
    }
    return this.analyzer ? this.analyzer.fundamentalFreq : 0;
  }

  public getAudioElement(): HTMLAudioElement {
    return this.activeStreamingTrack ? this.previewElement : this.fileElement;
  }
}
