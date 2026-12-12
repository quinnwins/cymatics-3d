import type { AudioEngine } from '../audio/AudioEngine';
import { WavePhysics } from '../math/WavePhysics';

export type HUDViewMode = 'patient' | 'clinician';
export type StageFocusMode = 'airway' | 'vowels' | 'dual';

const controlStyle = 'glass-btn rounded-lg min-h-10 font-medium text-xs cursor-pointer';

export class VoiceTelemetryHUD {
  private element = document.createElement('section');

  constructor(
    private audioEngine: AudioEngine,
    private onStageModeChange?: (mode: StageFocusMode) => void
  ) {
    this.element.className = 'glass-panel p-4 w-full shrink-0 flex flex-col gap-4 text-[13px] text-slate-100';
    this.element.innerHTML = `
      <h2 class="text-base font-semibold tracking-tight">Voice view</h2>
      <div class="grid grid-cols-3 gap-1" role="group" aria-label="Show in the scene">
        <button id="btn-stage-airway" data-stage="airway" class="${controlStyle}">Airway</button>
        <button id="btn-stage-vowels" data-stage="vowels" class="${controlStyle}">Vowels</button>
        <button id="btn-stage-dual" data-stage="dual" class="${controlStyle}">Both</button>
      </div>
      <div class="flex flex-col gap-1 border-t border-white/10 pt-4">
        <p id="hud-voice-banner" class="font-medium"></p>
        <p id="hud-voice-desc" class="text-xs text-slate-400"></p>
      </div>
      <div class="grid grid-cols-2 gap-1" role="group" aria-label="Voice readings">
        <button id="btn-mode-patient" data-view="patient" class="${controlStyle}">Overview</button>
        <button id="btn-mode-clinician" data-view="clinician" class="${controlStyle}">Details</button>
      </div>
      <dl id="hud-patient-panel" class="flex-col gap-3">
        ${this.reading('Pitch', 'patient-pitch')}
        ${this.reading('Nearest note', 'patient-note')}
      </dl>
      <dl id="hud-clinician-panel" class="flex-col gap-3">
        ${this.reading('Pitch', 'vocal-f0')}
        ${this.reading('Pitch jitter', 'vocal-steadiness')}
        ${this.reading('Level shimmer', 'vocal-consistency')}
        ${this.reading('Harmonics to noise', 'vocal-clarity')}
        ${this.reading('Cepstral peak', 'vocal-cpp')}
        <dt class="border-t border-white/10 pt-3 font-medium">Vowel resonances</dt>
        ${[1, 2, 3].map(i => this.reading(`Formant ${i}`, `formant-${i}`)).join('')}
      </dl>`;
    this.element.querySelectorAll<HTMLButtonElement>('[data-stage]').forEach(button =>
      button.addEventListener('click', () => this.setStageMode(button.dataset.stage as StageFocusMode)));
    this.element.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(button =>
      button.addEventListener('click', () => this.setMode(button.dataset.view as HUDViewMode)));
    this.highlight('stage', 'dual');
    this.setMode('patient');
    this.update();
  }

  private reading(label: string, id: string): string {
    return `<div class="flex justify-between items-baseline gap-2">
      <dt class="text-slate-300">${label}</dt>
      <dd class="tabular-nums font-medium text-cyan-300" id="hud-${id}">—</dd>
    </div>`;
  }

  public getElement(): HTMLElement { return this.element; }

  public setVisible(visible: boolean): void {
    this.element.hidden = !visible;
    if (visible) this.update();
  }

  private highlight(group: 'stage' | 'view', selected: string): void {
    this.element.querySelectorAll<HTMLButtonElement>(`[data-${group}]`).forEach(button => {
      const active = button.dataset[group] === selected;
      button.setAttribute('aria-pressed', String(active));
      button.classList.toggle('glass-btn-active', active);
    });
  }

  public setStageMode(stage: StageFocusMode): void {
    this.highlight('stage', stage);
    this.onStageModeChange?.(stage);
  }

  public setMode(mode: HUDViewMode): void {
    this.highlight('view', mode);
    this.element.querySelector<HTMLElement>('#hud-patient-panel')!.style.display = mode === 'patient' ? 'flex' : 'none';
    this.element.querySelector<HTMLElement>('#hud-clinician-panel')!.style.display = mode === 'clinician' ? 'flex' : 'none';
  }

  private show(id: string, value: string): void {
    const field = this.element.querySelector(`#hud-${id}`)!;
    if (field.textContent !== value) field.textContent = value;
  }

  public update(): void {
    if (this.element.hidden) return;
    const voice = this.audioEngine.voiceBiometrics;
    const live = voice?.getIsLiveMic();
    const pending = this.audioEngine.getMode() === 'microphone' && !live;
    const report = voice?.update();
    // The analyzer retains its previous result through silence. A pending grant
    // or an unvoiced frame must never display a sample as a microphone reading.
    const waiting = live && (!voice?.getIsVoicing() || !report || report.f0Hz <= 60 || report.pitchConfidence < 0.6);
    this.show('voice-banner', pending ? 'Waiting for permission' : live ? 'Live microphone'
      : voice ? 'Simulated voice' : 'Audio unavailable');
    this.show('voice-desc', pending ? 'Allow microphone access or cancel the request.'
      : waiting ? 'Speak or sing a steady note.'
      : live ? 'Estimates from your microphone.'
      : voice ? 'Values from the selected sample.' : 'No voice data.');
    if (!report || pending || waiting) {
      this.element.querySelectorAll('dd').forEach(field => {
        if (field.textContent !== '—') field.textContent = '—';
      });
      return;
    }
    const pitch = `${report.f0Hz.toFixed(1)} Hz`;
    this.show('patient-pitch', pitch);
    this.show('patient-note', WavePhysics.frequencyToNote(report.f0Hz).name);
    this.show('vocal-f0', pitch);
    this.show('vocal-steadiness', `${report.jitterPercent.toFixed(2)}%`);
    this.show('vocal-consistency', `${report.shimmerPercent.toFixed(2)}%`);
    this.show('vocal-clarity', `${report.hnrDb.toFixed(1)} dB`);
    this.show('vocal-cpp', `${report.cppDb.toFixed(1)} dB`);
    for (let i = 0; i < 3; i++) {
      const hz = report.formantsHz[i];
      this.show(`formant-${i + 1}`, hz > 0 ? `${Math.round(hz)} Hz` : '—');
    }
  }

  public destroy(): void { this.element.remove(); }
}
