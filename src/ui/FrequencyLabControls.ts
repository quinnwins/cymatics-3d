import { ChevronDown, Play, Square } from 'lucide';
import type { AudioEngine } from '../audio/AudioEngine';
import type { WaveformType } from '../audio/FrequencySynthesizer';
import { WavePhysics } from '../math/WavePhysics';
import type { VisualizerEngine } from '../visualizer/VisualizerEngine';
import { fillRange, icon } from './elements';

const PITCHES = [108, 174, 256, 285, 396, 417, 432, 528, 639, 741, 852, 963];
const TIMBRES: Record<string, number[]> = {
  Pure: [1, 0, 0, 0, 0, 0, 0, 0],
  Warm: [1, 0.5, 0.33, 0.25, 0.2, 0.16, 0.14, 0.12],
  Hollow: [1, 0, 0.4, 0, 0.2, 0, 0.1, 0],
  Organ: [1, 0.8, 0, 0.6, 0, 0, 0, 0.4],
};

const minHz = 20;
const controlStyle = 'glass-btn min-h-9 rounded-lg text-xs font-medium cursor-pointer tabular-nums';

function sectionHeader(id: string, title: string, open = false): string {
  return `
    <h3 class="border-t border-white/10">
      <button type="button" id="btn-toggle-${id}" aria-controls="tone-${id}" aria-expanded="${open}"
        class="group w-full min-h-11 flex items-center justify-between cursor-pointer font-semibold text-[13px] text-slate-200 hover:text-white">
        ${title}
        <span class="text-slate-400 group-aria-expanded:rotate-180">${icon(ChevronDown, 16)}</span>
      </button>
    </h3>`;
}

export class FrequencyLabControls {
  private element = document.createElement('div');
  private currentFreq = 432;
  private binauralBeatHz = 7.83;
  private isBinauralActive = false;
  private unsubscribe: () => void;

  constructor(
    private audioEngine: AudioEngine,
    private visualizer?: VisualizerEngine
  ) {
    this.element.className = 'glass-panel w-full shrink-0 px-4 pt-4 pb-1 text-[13px] text-slate-100';
    window.addEventListener('frequency-changed', this.onFrequency);
    window.addEventListener('waveform-changed', this.onWaveform);
    this.unsubscribe = this.audioEngine.subscribe(() => {
      if (this.element.isConnected) this.updatePlayStateUI();
    });
  }

  private onFrequency = (event: Event) => {
    const { frequency, source } = (event as CustomEvent<{ frequency: number; source: string }>).detail;
    if (source !== 'freq-controls') this.setFrequency(frequency, false);
  };

  private onWaveform = (event: Event) => {
    const select = this.element.querySelector<HTMLSelectElement>('#waveform-select');
    if (select) select.value = (event as CustomEvent<{ waveform: WaveformType }>).detail.waveform;
  };

  public destroy(): void {
    this.unsubscribe();
    window.removeEventListener('frequency-changed', this.onFrequency);
    window.removeEventListener('waveform-changed', this.onWaveform);
  }

  public setVisualizer(visualizer: VisualizerEngine): void {
    this.visualizer = visualizer;
  }

  public getElement(): HTMLElement {
    this.render();
    return this.element;
  }

  private get maxHz(): number {
    return this.audioEngine.synthesizer?.maxFrequency ?? 20000;
  }

  public getFrequency(): number {
    return this.currentFreq;
  }

  public setFrequency(hz: number, dispatchEvent = true): void {
    if (!Number.isFinite(hz)) return;
    const next = Math.max(minHz, Math.min(this.maxHz, Math.round(hz * 10) / 10));
    if (next === this.currentFreq) return;

    this.currentFreq = next;
    this.audioEngine.synthesizer?.setFrequency(next);
    this.visualizer?.cymaticsMesh?.setFrequency(next);
    this.visualizer?.cymaticsPlateMesh?.setFrequency(next);
    if (this.isBinauralActive && next === this.maxHz) this.setStereoOffset(false);
    if (this.element.firstElementChild) this.updateFrequencyDisplay();
    if (dispatchEvent) {
      window.dispatchEvent(new CustomEvent('frequency-changed', {
        detail: { frequency: next, source: 'freq-controls' },
      }));
    }
  }

  private control<T extends HTMLElement = HTMLElement>(id: string): T {
    return this.element.querySelector<T>(`#${id}`)!;
  }

  public render(): void {
    if (!this.element.firstElementChild) {
      this.element.innerHTML = `
        <div class="flex items-center justify-between mb-4">
          <h2 class="text-base font-semibold tracking-tight">Tone generator</h2>
          <button id="btn-freq-sound-toggle" class="${controlStyle} flex items-center justify-center gap-2 px-3"></button>
        </div>

        <div class="flex items-center justify-between gap-2 mb-3">
          <label class="flex items-baseline gap-1.5 text-slate-300">
            <input id="freq-number-input" type="number" inputmode="decimal" min="${minHz}" max="${this.maxHz}"
              step="0.1" aria-label="Frequency in hertz"
              class="w-30 rounded-lg px-2 py-1 bg-white/5 border border-white/15 text-right text-xl text-cyan-300 font-semibold tabular-nums" />
            Hz
          </label>
          <div class="text-right tabular-nums">
            <div id="label-note-name" class="font-semibold"></div>
            <div id="label-note-cents" class="text-[11px] text-slate-400"></div>
          </div>
        </div>

        <input id="freq-master-slider" type="range" min="0" max="1000" aria-label="Frequency"
          class="block w-full cursor-pointer slider-cyan" />
        <div class="flex justify-between mt-1 text-[11px] text-slate-400">
          <span>20 Hz</span><span>${this.maxHz / 1000} kHz</span>
        </div>
        <div class="grid grid-cols-6 gap-1 mt-2 mb-4">
          <button data-multiplier="0.5" aria-label="Down one octave" class="${controlStyle}">÷2</button>
          ${[-10, -1, 1, 10].map(delta => `
            <button data-delta-hz="${delta}" aria-label="${delta < 0 ? 'Decrease' : 'Increase'} by ${Math.abs(delta)} hertz"
              class="${controlStyle}">${delta < 0 ? '−' : '+'}${Math.abs(delta)}</button>
          `).join('')}
          <button data-multiplier="2" aria-label="Up one octave" class="${controlStyle}">×2</button>
        </div>

        <label class="flex items-center justify-between gap-3 mb-4">
          Waveform
          <select id="waveform-select" class="glass-select max-w-[58%] min-h-9 cursor-pointer">
            <option value="sine">Sine</option>
            <option value="triangle">Triangle</option>
            <option value="sawtooth">Sawtooth</option>
            <option value="square">Square</option>
          </select>
        </label>

        ${sectionHeader('solfeggio', 'Pitch presets', true)}
        <div id="tone-solfeggio" class="grid grid-cols-4 gap-1.5 pb-4">
          ${PITCHES.map(hz => `
            <button data-hz="${hz}" class="${controlStyle}">${hz} Hz</button>
          `).join('')}
        </div>

        ${sectionHeader('harmonics', 'Harmonics')}
        <div id="tone-harmonics" hidden class="pb-4">
          <div class="grid grid-cols-4 gap-1 mb-4">
            ${Object.keys(TIMBRES).map(name => `<button data-timbre="${name}" class="${controlStyle}">${name}</button>`).join('')}
          </div>
          <div class="grid grid-cols-2 gap-x-4 gap-y-3">
            ${[1, 2, 3, 4, 5, 6, 7, 8].map(h => `
              <label class="min-w-0">
                <span class="flex items-center justify-between text-[11px] tabular-nums mb-1">
                  <span class="text-slate-400">${h}× <span id="harmonic-frequency-${h}"></span></span>
                  <span id="harmonic-level-${h}" class="text-cyan-300"></span>
                </span>
                <input type="range" min="0" max="1" step="0.01" data-harmonic="${h}"
                  class="harmonic-slider block cursor-pointer w-full slider-cyan disabled:opacity-40 disabled:cursor-default" />
              </label>
            `).join('')}
          </div>
        </div>

        ${sectionHeader('binaural', 'Binaural beats')}
        <div id="tone-binaural" hidden class="pb-4">
          <div class="flex items-center justify-between mb-2">
            <label for="slider-binaural-beat">Offset <span id="beat-hz" class="text-cyan-300 tabular-nums"></span></label>
            <button id="btn-toggle-binaural-active" aria-label="Stereo offset" class="${controlStyle} px-3"></button>
          </div>
          <input type="range" id="slider-binaural-beat" min="0.5" max="45" step="0.01"
            class="block w-full cursor-pointer slider-cyan" />
          <div class="grid grid-cols-5 gap-1 my-3">
            ${[2.5, 6, 10, 20, 40].map(beat => `
              <button data-beat="${beat}" class="${controlStyle}" aria-label="${beat} hertz offset">${beat}</button>
            `).join('')}
          </div>
          <p id="label-binaural-offset" class="tabular-nums text-xs"></p>
          <p class="mt-1 text-xs text-slate-400">Use headphones to hear separate tones.</p>
        </div>
      `;
      this.attachEvents();
    }
    this.control<HTMLSelectElement>('waveform-select').value = this.audioEngine.synthesizer?.waveform ?? 'sine';
    this.updateFrequencyDisplay();
    this.updatePlayStateUI();
  }

  private attachEvents(): void {
    this.control('btn-freq-sound-toggle').addEventListener('click', async () => {
      await this.audioEngine.initialize();
      if (this.audioEngine.synthesizer?.getIsPlaying()) this.audioEngine.stopFrequency();
      else this.audioEngine.playFrequency(this.currentFreq);
    });

    const numeric = this.control<HTMLInputElement>('freq-number-input');
    numeric.addEventListener('change', () => {
      this.setFrequency(numeric.valueAsNumber);
      numeric.value = String(this.currentFreq);
    });

    const pitch = this.control<HTMLInputElement>('freq-master-slider');
    pitch.addEventListener('input', () => {
      // Logarithmic spacing gives each octave the same travel.
      this.setFrequency(minHz * Math.pow(this.maxHz / minHz, pitch.valueAsNumber / 1000));
    });
    this.element.querySelectorAll<HTMLButtonElement>('[data-multiplier], [data-delta-hz], [data-hz]').forEach(button => {
      button.addEventListener('click', () => {
        const { multiplier, deltaHz, hz } = button.dataset;
        if (multiplier) this.setFrequency(this.currentFreq * Number(multiplier));
        else if (deltaHz) this.setFrequency(this.currentFreq + Number(deltaHz));
        else this.setFrequency(Number(hz));
      });
    });

    const waveform = this.control<HTMLSelectElement>('waveform-select');
    waveform.addEventListener('change', () => this.setWaveform(waveform.value as WaveformType));

    const sections = this.element.querySelectorAll<HTMLButtonElement>('button[aria-controls]');
    sections.forEach(button => {
      button.addEventListener('click', () => {
        const opening = button.getAttribute('aria-expanded') !== 'true';
        sections.forEach(section => {
          const expanded = section === button && opening;
          section.setAttribute('aria-expanded', String(expanded));
          this.control(section.getAttribute('aria-controls')!).hidden = !expanded;
        });
      });
    });

    this.element.querySelectorAll<HTMLButtonElement>('[data-timbre]').forEach(button => {
      button.addEventListener('click', () => {
        const preset = button.dataset.timbre!;
        if (preset === 'Pure' || preset === 'Organ') this.setWaveform('sine');
        TIMBRES[preset].forEach((weight, i) => this.audioEngine.synthesizer?.setHarmonicWeight(i + 1, weight));
        this.updateHarmonics();
      });
    });
    this.element.querySelectorAll<HTMLInputElement>('[data-harmonic]').forEach(slider => {
      slider.addEventListener('input', () => {
        this.audioEngine.synthesizer?.setHarmonicWeight(Number(slider.dataset.harmonic), slider.valueAsNumber);
        this.updateHarmonics();
      });
    });

    this.control('btn-toggle-binaural-active').addEventListener('click', () => this.setStereoOffset(!this.isBinauralActive));
    const offset = this.control<HTMLInputElement>('slider-binaural-beat');
    offset.addEventListener('input', () => this.setStereoOffset(true, offset.valueAsNumber));
    this.element.querySelectorAll<HTMLButtonElement>('[data-beat]').forEach(button => {
      button.addEventListener('click', () => this.setStereoOffset(true, Number(button.dataset.beat)));
    });
  }

  private setWaveform(waveform: WaveformType): void {
    this.audioEngine.synthesizer?.setWaveform(waveform);
    window.dispatchEvent(new CustomEvent('waveform-changed', { detail: { waveform } }));
  }

  private setStereoOffset(active: boolean, hz = this.binauralBeatHz): void {
    this.isBinauralActive = active;
    this.binauralBeatHz = hz;
    this.audioEngine.synthesizer?.setBinauralBeat(hz, active);
    this.updateStereo();
  }

  private updatePlayStateUI(): void {
    const playing = this.audioEngine.synthesizer?.getIsPlaying() ?? false;
    const button = this.control('btn-freq-sound-toggle');
    const label = playing ? 'Stop' : 'Play';
    if (button.getAttribute('aria-label') === `${label} tone`) return;
    button.setAttribute('aria-label', `${label} tone`);
    button.innerHTML = `${icon(playing ? Square : Play, 13, true)}${label}`;
    button.classList.toggle('glass-btn-active', playing);
  }

  private updateFrequencyDisplay(): void {
    this.control<HTMLInputElement>('freq-number-input').value = String(this.currentFreq);
    const pitch = this.control<HTMLInputElement>('freq-master-slider');
    pitch.value = String(Math.round(1000 * Math.log(this.currentFreq / minHz) / Math.log(this.maxHz / minHz)));
    fillRange(pitch);
    pitch.setAttribute('aria-valuetext', `${this.currentFreq} Hz`);

    const note = WavePhysics.frequencyToNote(this.currentFreq);
    this.control('label-note-name').textContent = note.name;
    this.control('label-note-cents').textContent = `${note.cents > 0 ? '+' : ''}${note.cents} cents`;

    this.element.querySelectorAll<HTMLButtonElement>('[data-hz]').forEach(button => {
      const selected = this.currentFreq === Number(button.dataset.hz);
      button.classList.toggle('glass-btn-active', selected);
      button.setAttribute('aria-pressed', String(selected));
    });
    this.updateHarmonics();
    this.updateStereo();
  }

  private updateHarmonics(): void {
    const synth = this.audioEngine.synthesizer;
    const weights = synth ? Object.values(synth.harmonics) : TIMBRES.Pure;
    this.element.querySelectorAll<HTMLInputElement>('[data-harmonic]').forEach((slider, i) => {
      const h = i + 1;
      const hz = Math.round(this.currentFreq * h * 10) / 10;
      const level = `${Math.round(weights[i] * 100)}%`;
      slider.disabled = hz > this.maxHz;
      slider.value = String(weights[i]);
      slider.setAttribute('aria-label', `Harmonic ${h} at ${hz} Hz`);
      slider.setAttribute('aria-valuetext', level);
      fillRange(slider);
      this.control(`harmonic-frequency-${h}`).textContent = slider.disabled ? 'Out of range' : `${Math.round(hz)} Hz`;
      this.control(`harmonic-level-${h}`).textContent = slider.disabled ? '' : level;
    });
  }

  private updateStereo(): void {
    const toggle = this.control<HTMLButtonElement>('btn-toggle-binaural-active');
    const offset = this.control<HTMLInputElement>('slider-binaural-beat');
    const active = this.isBinauralActive;
    const atLimit = this.currentFreq === this.maxHz;
    toggle.disabled = offset.disabled = atLimit;
    toggle.textContent = active ? 'On' : 'Off';
    toggle.setAttribute('aria-pressed', String(active));
    toggle.classList.toggle('glass-btn-active', active);

    const beat = this.binauralBeatHz;
    this.control('beat-hz').textContent = `${beat} Hz`;
    offset.value = String(beat);
    offset.setAttribute('aria-valuetext', `${beat} Hz`);
    fillRange(offset);
    this.element.querySelectorAll<HTMLButtonElement>('[data-beat]').forEach(button => {
      button.disabled = atLimit;
      const selected = active && beat === Number(button.dataset.beat);
      button.classList.toggle('glass-btn-active', selected);
      button.setAttribute('aria-pressed', String(selected));
    });
    const right = Math.min(this.maxHz, Math.round((this.currentFreq + beat) * 100) / 100);
    this.control('label-binaural-offset').textContent = active
      ? `Left ${this.currentFreq} Hz · Right ${right} Hz`
      : `Both ears ${this.currentFreq} Hz`;
  }
}
