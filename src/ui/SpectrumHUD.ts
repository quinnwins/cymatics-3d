import { ChartNoAxesColumn, ChevronDown } from 'lucide';
import type { AudioEngine } from '../audio/AudioEngine';
import type { VisualizerEngine } from '../visualizer/VisualizerEngine';
import { WavePhysics } from '../math/WavePhysics';
import { icon } from './elements';

export class SpectrumHUD {
  private element = document.createElement('section');
  private bars: HTMLElement[];
  private collapsed = false;

  constructor(private audio: AudioEngine, private view: VisualizerEngine) {
    this.element.className = 'spectrum';
    this.element.id = 'spectrum-hud';
    this.element.innerHTML = `
      <button id="btn-toggle-spectrum-hud" aria-expanded="true" aria-controls="spectrum-body">
        ${icon(ChartNoAxesColumn, 17)}Spectrum
        <span id="hud-pitch"></span>${icon(ChevronDown, 15)}
      </button>
      <div id="spectrum-body">
        <div class="spectrum-bars" aria-hidden="true">${'<i></i>'.repeat(52)}</div>
        <div class="meter-info"><span id="hud-wavelength"></span><span id="hud-fps"></span></div>
      </div>`;
    this.bars = [...this.element.querySelectorAll('i')];
    this.element.querySelector('button')!.addEventListener('click', () => this.setCollapsed(!this.collapsed));
  }

  public getElement(): HTMLElement { return this.element; }
  public getIsCollapsed(): boolean { return this.collapsed; }
  public setCollapsed(value: boolean): void {
    this.collapsed = value;
    this.element.querySelector('button')!.setAttribute('aria-expanded', String(!value));
    this.element.querySelector<HTMLElement>('#spectrum-body')!.hidden = value;
  }

  // Use the current analyser frame. Keep this small display off the render loop.
  public update(): void {
    if (this.element.hidden || this.element.closest('[inert]')) return;
    const hz = this.audio.getIsPlaying() ? this.audio.getFundamentalFrequency() : 0;
    const pitch = this.element.querySelector('#hud-pitch')!;
    pitch.textContent = hz > 15 ? `${WavePhysics.frequencyToNote(hz).name} · ${Math.round(hz)} Hz` : '';
    if (this.collapsed) return;
    this.element.querySelector('#hud-fps')!.textContent = `${this.view.fps} fps`;
    this.element.querySelector('#hud-wavelength')!.textContent = hz > 15 ? `λ ${(343 / hz).toFixed(2)} m` : 'Low to high';
    const spectrum = this.audio.getIsPlaying() && this.audio.analyzer?.getRawFrequencyData();
    let first = 1;
    for (let i = 0; i < this.bars.length; i++) {
      let peak = -90;
      if (spectrum) {
        // Log spacing above the first bins keeps bass detail visible.
        const end = Math.max(first + 1, Math.round(spectrum.length ** ((i + 1) / this.bars.length)));
        for (let bin = first; bin < end; bin++) peak = Math.max(peak, spectrum[bin]);
        first = end;
      }
      this.bars[i].style.transform = `scaleY(${Math.min(1, Math.max(0.055, (peak + 90) / 76))})`;
    }
  }
}
