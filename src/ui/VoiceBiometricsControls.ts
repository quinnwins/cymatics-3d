import { Mic, MicOff, Play, Square, X } from 'lucide';
import type { AudioEngine } from '../audio/AudioEngine';
import type { VisualizerEngine } from '../visualizer/VisualizerEngine';
import { VoiceBiometricsPhysics } from '../math/VoiceBiometricsPhysics';
import { icon } from './elements';

const notes = [
  { name: 'C3', hz: 130.81 },
  { name: 'G3', hz: 196 },
  { name: 'A3', hz: 220 },
  { name: 'C4', hz: 261.63 },
  { name: 'E4', hz: 329.63 },
];

// The profiles are synthetic examples of sound, not diagnoses.
const sampleNames: Record<string, string> = {
  'bel-canto': 'Soprano',
  'resonant-baritone': 'Baritone',
  'grounded-chest': 'Chest voice',
  'vocal-nodules': 'Breathy',
  'vocal-polyp': 'Rough',
  'cardiovascular-edema': 'Low register',
  'hyperfunctional-strain': 'Bright',
  puberphonia: 'Falsetto',
  'parkinsonian-tremor': 'Light vibrato',
  'essential-tremor': 'Fast vibrato',
  'adductor-spasmodic': 'Uneven',
  'unilateral-paralysis': 'Airy',
  presbylaryngis: 'Soft vibrato',
  'pulmonary-congestion': 'Slow vibrato',
};

const buttonStyle = 'glass-btn min-h-10 rounded-lg cursor-pointer font-medium text-xs';

export class VoiceBiometricsControls {
  public container = document.createElement('section');
  private unsubscribe: () => void;
  private listeners = new AbortController();
  private target = notes[2];

  constructor(
    private audioEngine: AudioEngine,
    private visualizer: VisualizerEngine
  ) {
    this.container.className = 'glass-panel w-full shrink-0 flex flex-col gap-4 p-4 text-[13px] text-slate-100';
    this.container.innerHTML = `
      <h2 class="text-base font-semibold tracking-tight">Voice studio</h2>
      <div class="flex flex-col gap-2">
        <button id="btn-voice-mic" class="${buttonStyle} flex items-center justify-center gap-2"></button>
        <p id="voice-source-status" role="status" class="text-xs text-slate-300 leading-relaxed"></p>
        <meter id="voice-level" min="0" max="1" class="w-full accent-cyan-300" aria-label="Microphone level" hidden></meter>
      </div>
      <div class="grid grid-cols-2 gap-1 border-t border-white/10 pt-4" role="group" aria-label="Voice controls">
        <button id="tab-vocal-health" aria-controls="voice-samples" class="${buttonStyle}">Samples</button>
        <button id="tab-pitch-match" aria-controls="voice-match" class="${buttonStyle}">Pitch match</button>
      </div>
      <div id="voice-samples" class="flex flex-col gap-3">
        <label for="voice-preset-select">Simulated voice</label>
        <select id="voice-preset-select" class="glass-select w-full min-h-10">
          <option value="" disabled>Choose a sample</option>
          ${Object.values(VoiceBiometricsPhysics.PROFILES).map(p =>
            `<option value="${p.id}">${sampleNames[p.id]} · ${p.f0Hz} Hz</option>`
          ).join('')}
        </select>
        <p id="voice-sample-help" class="text-xs text-slate-400 leading-relaxed"></p>
        <button id="btn-play-medicine" class="${buttonStyle} flex items-center justify-center gap-2"></button>
      </div>
      <div id="voice-match" class="flex flex-col gap-3" hidden>
        <span>Target note</span>
        <div class="grid grid-cols-5 gap-1" role="group" aria-label="Target note">
          ${notes.map((note, i) => `<button class="btn-target-note ${buttonStyle}" data-idx="${i}">${note.name}</button>`).join('')}
        </div>
        <div class="flex items-center justify-between text-xs">
          <span class="text-slate-400">Flat</span><span id="pitch-match-badge"></span><span class="text-slate-400">Sharp</span>
        </div>
        <div class="relative h-2 rounded-full bg-slate-800">
          <div class="absolute left-1/2 -translate-x-1/2 h-full w-[15%] bg-cyan-300/25"></div>
          <div id="pitch-match-pointer" class="absolute -translate-x-1/2 -top-1 h-4 w-1.5 rounded-full bg-cyan-300" hidden></div>
        </div>
        <p id="pitch-match-readout" class="text-xs text-slate-300 text-center tabular-nums"></p>
      </div>
    `;
    const { signal } = this.listeners;
    this.control('btn-voice-mic').addEventListener('click', () => {
      // The engine enters microphone mode before permission resolves.
      if (audioEngine.getMode() === 'microphone') audioEngine.stopVoiceBiometrics();
      else void audioEngine.startVoiceBiometrics();
    }, { signal });
    this.control('tab-vocal-health').addEventListener('click', () => this.showPitch(false), { signal });
    this.control('tab-pitch-match').addEventListener('click', () => this.showPitch(true), { signal });
    const samples = this.control<HTMLSelectElement>('voice-preset-select');
    samples.addEventListener('change', () => {
      const id = samples.value;
      audioEngine.stopAll();
      audioEngine.voiceBiometrics?.setProfile(id);
      this.render();
    }, { signal });
    this.control('btn-play-medicine').addEventListener('click', () => {
      if (audioEngine.isPersonalizedSoundMedicinePlaying()) {
        audioEngine.stopPersonalizedSoundMedicine();
      } else {
        const sample = audioEngine.voiceBiometrics?.update();
        if (sample) void audioEngine.playPersonalizedSoundMedicine(sample.soundMedicinePrescription);
      }
    }, { signal });
    this.container.querySelectorAll<HTMLButtonElement>('.btn-target-note').forEach((button, i) => {
      button.addEventListener('click', () => this.selectTarget(notes[i]), { signal });
    });
    this.unsubscribe = audioEngine.subscribe(() => this.render());
    this.showPitch(false);
    this.selectTarget(this.target);
    this.render();
  }

  public getElement(): HTMLElement { return this.container; }

  private control<T extends HTMLElement = HTMLElement>(id: string): T {
    return this.container.querySelector<T>(`#${id}`)!;
  }

  private showPitch(open: boolean): void {
    this.control('voice-samples').hidden = open;
    this.control('voice-match').hidden = !open;
    this.setSelected(this.control('tab-vocal-health'), !open);
    this.setSelected(this.control('tab-pitch-match'), open);
    if (open) this.updateMeter();
  }

  private setSelected(button: HTMLElement, selected: boolean): void {
    button.setAttribute('aria-pressed', String(selected));
    button.classList.toggle('glass-btn-active', selected);
  }

  private selectTarget(note: typeof notes[number]): void {
    this.target = note;
    this.container.querySelectorAll('.btn-target-note').forEach((button, i) =>
      this.setSelected(button as HTMLElement, notes[i] === note));
    this.updateMeter();
  }

  public render(): void {
    const voice = this.audioEngine.voiceBiometrics;
    const live = !!voice?.getIsLiveMic();
    const pending = this.audioEngine.getMode() === 'microphone' && !live;
    const active = live || pending;
    const error = this.audioEngine.getPlaybackError();
    const playing = this.audioEngine.isPersonalizedSoundMedicinePlaying();
    const mic = this.control<HTMLButtonElement>('btn-voice-mic');
    mic.disabled = !voice;
    mic.innerHTML = live ? `${icon(MicOff, 16)} Stop microphone`
      : pending ? `${icon(X, 16)} Cancel request` : `${icon(Mic, 16)} Start microphone`;
    mic.classList.toggle('glass-btn-active', active);
    const status = this.control('voice-source-status');
    status.textContent = error || (!voice ? 'Audio input is unavailable in this browser.'
      : live ? 'Listening on this device. No recording is saved.'
      : pending ? 'Waiting for microphone permission…' : 'Microphone off. Select a sample or use your voice.');
    status.classList.toggle('text-amber-300', !!error);
    this.control('voice-level').hidden = !live;
    const select = this.control<HTMLSelectElement>('voice-preset-select');
    select.value = active ? '' : voice?.getActiveProfile().id ?? 'bel-canto';
    select.disabled = !voice;
    this.control('voice-sample-help').textContent = active
      ? 'Choosing a sample turns the microphone off.'
      : 'Each sample shows a simulated voice. Play its accompanying tone to hear the harmonics.';
    const tone = this.control<HTMLButtonElement>('btn-play-medicine');
    tone.disabled = !voice || active;
    tone.innerHTML = playing ? `${icon(Square, 13, true)} Stop tone` : `${icon(Play, 13, true)} Play tone`;
    this.visualizer.vocalBiometricsLab.setTherapyActive(playing);

    this.updateMeter();
  }

  public updateMeter(): void {
    const voice = this.audioEngine.voiceBiometrics;
    const live = voice && voice.getIsLiveMic();
    this.control<HTMLMeterElement>('voice-level').value = live ? Math.min(1, voice.getVuLevels().vuRms * 4) : 0;
    if (this.control('voice-match').hidden) return;
    const report = live ? voice.update() : null;
    const pointer = this.control('pitch-match-pointer');
    const readout = this.control('pitch-match-readout');
    const badge = this.control('pitch-match-badge');
    if (!report || !voice?.getIsVoicing() || report.f0Hz <= 60 || report.pitchConfidence < 0.6) {
      pointer.hidden = true;
      badge.textContent = `${this.target.hz} Hz`;
      readout.textContent = live ? 'Sing a steady note.'
        : this.audioEngine.getMode() === 'microphone' ? 'Waiting for permission…'
        : 'Start the microphone to match a note.';
      return;
    }
    const cents = Math.round(1200 * Math.log2(report.f0Hz / this.target.hz));
    pointer.hidden = false;
    pointer.style.left = `${Math.max(2, Math.min(98, 50 + cents / 2))}%`;
    badge.textContent = Math.abs(cents) <= 15 ? 'In tune' : cents < 0 ? 'Too low' : 'Too high';
    readout.textContent = `${report.f0Hz} Hz · ${cents > 0 ? '+' : ''}${cents} cents`;
  }

  public dispose(): void {
    this.unsubscribe();
    this.listeners.abort();
    this.audioEngine.stopVoiceBiometrics();
  }
}
