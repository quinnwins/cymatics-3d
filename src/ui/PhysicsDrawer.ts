import { ChevronDown, Paintbrush, RotateCcw } from 'lucide';
import type { VisualizerEngine, CameraMode, EnginePhysicsMode } from '../visualizer/VisualizerEngine';
import type { ParticleSimulationMode } from '../visualizer/GpuAcousticParticles';
import { ColorPalettes } from '../visualizer/ColorPalettes';
import type { EngineMode } from './Header';
import { fillRange, icon } from './elements';

const ranges = [
  { id: 'bloom', title: 'Glow', key: 'bloomStrength', min: 0, max: 1, step: 0.01 },
  { id: 'particle-density', title: 'Particles', key: 'particleDensity', min: 16384, max: 262144, step: 16384 },
  { id: 'particle-scale', title: 'Particle size', key: 'particleScale', min: 0.4, max: 2, step: 0.1 },
  { id: 'wave-speed', title: 'Wave speed', key: 'waveSpeed', min: 1, max: 12, step: 0.1 },
  { id: 'wave-damping', title: 'Damping', key: 'waveDamping', min: 0.02, max: 0.35, step: 0.01 },
] as const;

export class PhysicsDrawer {
  private element = document.createElement('section');
  private isOpen = true;
  private currentMode: EngineMode = 'music';

  constructor(private visualizer: VisualizerEngine) {
    this.element.className = 'scene-section appearance';
    this.render();
    for (const name of ['camera-mode-changed', 'palette-changed', 'optics-value-changed']) {
      window.addEventListener(name, () => this.syncState());
    }
  }

  public getElement(): HTMLElement { return this.element; }
  public getIsOpen(): boolean { return this.isOpen; }
  public getMode(): EngineMode { return this.currentMode; }

  public setMode(mode: EngineMode): void {
    this.currentMode = mode === 'cymatics' ? 'music' : mode === 'modal' ? 'frequency' : mode;
    this.render();
  }

  public setOpen(open: boolean): void {
    this.isOpen = open;
    this.control('btn-toggle-accordion-physics').setAttribute('aria-expanded', String(open));
    this.control('physics-body').classList.toggle('hidden', !open);
    this.control('physics-body').classList.toggle('flex', open);
  }

  public showSettings(): void {
    this.setOpen(true);
    this.control<HTMLDetailsElement>('motion-settings').open = true;
    const target = this.element.querySelector<HTMLElement>('#select-engine-mode') ?? this.control('select-camera-mode');
    target.focus();
    target.scrollIntoView({ block: 'center' });
  }

  private control<T extends HTMLElement = HTMLElement>(id: string): T {
    return this.element.querySelector<T>(`#${id}`)!;
  }

  public resetDefaults(): void {
    const view = this.visualizer;
    view.setEngineMode?.('hybrid');
    this.setRange('waveSpeed', 6);
    this.setRange('waveDamping', 0.12);
    this.setRange('bloomStrength', 0.22);
    this.setRange('particleScale', 1);
    this.setRange('particleDensity', 131072);
    this.changePalette('cosmic-nebula');
    this.changeCamera('autocam');
    view.setGroundGridVisible(false);
    this.syncState();
  }

  private changePalette(id: string): void {
    this.visualizer.setPalette(id);
    window.dispatchEvent(new CustomEvent('palette-changed', { detail: { paletteId: id } }));
  }

  private changeCamera(mode: CameraMode): void {
    this.visualizer.setCameraMode(mode);
    window.dispatchEvent(new CustomEvent('camera-mode-changed', { detail: { mode } }));
  }

  private setRange(key: typeof ranges[number]['key'], value: number): void {
    const view = this.visualizer;
    if (key === 'waveSpeed') {
      if (view.setWaveSpeed) view.setWaveSpeed(value);
      else view.waveSpeed = value;
    }
    if (key === 'waveDamping') {
      if (view.setWaveDamping) view.setWaveDamping(value);
      else view.waveDamping = value;
    }
    if (key === 'bloomStrength') view.setBloomStrength(value);
    if (key === 'particleScale') view.setParticleScale(value);
    if (key === 'particleDensity' && view.particleDensity !== value) view.setParticleDensity(value);
  }

  public syncState(): void {
    const view = this.visualizer;
    this.control<HTMLSelectElement>('select-camera-mode').value = view.getCameraMode();
    const palette = view.getCurrentPaletteId();
    this.control<HTMLSelectElement>('select-color-palette').value = palette;
    this.element.querySelectorAll<HTMLButtonElement>('[data-palette]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.palette === palette));
    });
    const engine = this.control<HTMLSelectElement>('select-engine-mode');
    if (engine) engine.value = view.getEngineMode?.() || 'hybrid';
    const motion = this.control<HTMLSelectElement>('select-particle-motion');
    if (motion) motion.value = view.gpuAcousticParticles?.getSimulationMode?.() || 'equilibrium';
    const grid = this.control('btn-toggle-ground-grid');
    const visible = view.getGroundGridVisible();
    grid.setAttribute('aria-checked', String(visible));
    grid.textContent = visible ? '✓ On' : 'Off';
    for (const { id, key, step } of ranges) {
      const slider = this.control<HTMLInputElement>(`slider-${id}`);
      if (!slider) continue;
      const value = view[key];
      if (slider.valueAsNumber !== value) slider.value = String(value);
      fillRange(slider);
      this.control(`val-${id}`).textContent = key === 'particleDensity' ? value.toLocaleString('en-US')
        : key === 'particleScale' ? `${value.toFixed(1)}×` : value.toFixed(step === 0.01 ? 2 : 1);
    }
  }

  private render(): void {
    const primary = this.currentMode === 'music' || this.currentMode === 'frequency';
    const palettes = Object.values(ColorPalettes.PALETTES);
    const fields = ranges.map(({ id, title, min, max, step }) => `
      <label class="range-setting">${title}<output id="val-${id}"></output>
        <input type="range" id="slider-${id}" min="${min}" max="${max}" step="${step}" aria-label="${title}">
      </label>`);
    this.element.innerHTML = `
      <button class="section-title" id="btn-toggle-accordion-physics" aria-expanded="${this.isOpen}" aria-controls="physics-body">
        ${icon(Paintbrush, 18)} Appearance ${icon(ChevronDown, 16)}
      </button>
      <div id="physics-body" class="${this.isOpen ? 'flex' : 'hidden'} flex-col">
        <div class="settings-group">
          <label class="setting-heading">Palette
            <select id="select-color-palette" aria-label="Color palette">
              ${palettes.map(p => `<option value="${p.id}">${p.name}</option>`).join('')}
            </select>
          </label>
          <div class="swatches" role="group" aria-label="Palette samples">
            ${palettes.map(p => `<button data-palette="${p.id}" title="${p.name}" aria-label="${p.name}"
              style="--a:#${p.accent.getHexString()};--b:#${p.coreGlow.getHexString()}"></button>`).join('')}
          </div>
          <label class="setting-heading">Camera
            <select class="glass-select" id="select-camera-mode" aria-label="Camera">
              <option value="autocam">Cinematic</option>
              <option value="orbit">Manual orbit</option>
              <option value="top-down">Overhead</option>
              <option value="emitter-lock">Close-up</option>
            </select>
          </label>
          ${fields[0]}
          ${primary ? fields[1] : ''}
          <details id="motion-settings">
            <summary>More settings</summary>
            ${primary ? fields[2] : ''}
            ${this.currentMode === 'music' ? fields[3] + fields[4] : ''}
            ${primary ? `
              <label class="setting-heading">Physics
                <select id="select-engine-mode" class="glass-select">
                  <option value="hybrid">Balanced</option>
                  <option value="physical">Damped</option>
                  <option value="expressive">Expressive</option>
                </select>
              </label>
              <label class="setting-heading">Motion
                <select id="select-particle-motion" class="glass-select">
                  <option value="equilibrium">Instant</option>
                  <option value="dynamic">Gradual</option>
                </select>
              </label>` : ''}
            <div class="setting-heading">Floor grid<button id="btn-toggle-ground-grid" class="glass-btn" aria-label="Floor grid" role="switch"></button></div>
            <button id="btn-reset-physics-drawer" class="inline-action">${icon(RotateCcw, 14)} Reset appearance</button>
          </details>
        </div>
      </div>`;
    this.control('btn-toggle-accordion-physics').addEventListener('click', () => this.setOpen(!this.isOpen));
    this.control('btn-reset-physics-drawer').addEventListener('click', () => this.resetDefaults());
    this.control('btn-toggle-ground-grid').addEventListener('click', () => {
      this.visualizer.setGroundGridVisible(!this.visualizer.getGroundGridVisible());
      this.syncState();
    });
    this.control('select-camera-mode').addEventListener('change', e => this.changeCamera((e.target as HTMLSelectElement).value as CameraMode));
    this.control('select-color-palette').addEventListener('change', e => this.changePalette((e.target as HTMLSelectElement).value));
    this.element.querySelectorAll<HTMLButtonElement>('[data-palette]').forEach(button => {
      button.addEventListener('click', () => this.changePalette(button.dataset.palette!));
    });
    this.control('select-engine-mode')?.addEventListener('change', e => {
      this.visualizer.setEngineMode((e.target as HTMLSelectElement).value as EnginePhysicsMode);
    });
    this.control('select-particle-motion')?.addEventListener('change', e => {
      this.visualizer.gpuAcousticParticles.setSimulationMode((e.target as HTMLSelectElement).value as ParticleSimulationMode);
    });
    for (const { id, key } of ranges) {
      const slider = this.control<HTMLInputElement>(`slider-${id}`);
      slider?.addEventListener('input', () => {
        this.setRange(key, slider.valueAsNumber);
        this.syncState();
      });
    }
    this.syncState();
  }
}
