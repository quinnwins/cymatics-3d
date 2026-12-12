import { Box, ChevronDown, Droplet, Layers, Minus, Plus, Scan, Sparkles, Waves } from 'lucide';
import type { AudioEngine } from '../audio/AudioEngine';
import type { VisualizerEngine } from '../visualizer/VisualizerEngine';
import { WavePhysics, type NoteInfo } from '../math/WavePhysics';
import type { EngineMode } from './Header';
import type { FieldShapeType, SuperquadricParams } from '../visualizer/GpuAcousticParticles';
import { fillRange, icon } from './elements';

export type ChamberGeometry = 'cube' | 'cylinder' | 'sphere';
export type TrappingMode = 'nodes' | 'antinodes';

export interface ModalSweeperState {
  n: number;
  m: number;
  l: number;
  geometry: ChamberGeometry;
  trappingMode: TrappingMode;
  showEnclosure: boolean;
  fieldMode: boolean;
  fieldShape: FieldShapeType;
  superquadricParams: SuperquadricParams;
  contourVisible: boolean;
  customMeshName?: string;
  audioCoupled: boolean;
  calculatedEigenfrequency: number;
  noteInfo: NoteInfo;
}

const outlines = {
  sphere: '<circle cx="18" cy="18" r="15"/><ellipse cx="18" cy="18" rx="7" ry="15"/><ellipse cx="18" cy="18" rx="15" ry="6"/><path d="M18 3v30M3 18h30" opacity=".55"/>',
  cube: '<path d="M18 2 32 10v16l-14 8L4 26V10zM4 10l14 8 14-8M18 18v16"/><path d="M18 2v16L4 26m14-8 14 8" opacity=".55" stroke-dasharray="2 2"/>',
  cylinder: '<ellipse cx="18" cy="8" rx="12" ry="5"/><path d="M6 8v20a12 5 0 0 0 24 0V8"/><path d="M6 28a12 5 0 0 1 24 0" stroke-dasharray="2 2"/><ellipse cx="18" cy="18" rx="12" ry="5" opacity=".6"/>',
  square: '<path d="m18 7 16 11-16 11L2 18zM10 13l16 10m-16 0 16-10"/>',
  circle: '<ellipse cx="18" cy="18" rx="16" ry="11"/><ellipse cx="18" cy="18" rx="10" ry="6"/>',
};

const fieldNames: Record<FieldShapeType, string> = {
  'free-field': 'Open', superquadric: 'Morph', torus: 'Torus', octahedron: 'Diamond',
  tetrahedron: 'Pyramid', dodecahedron: 'Dodeca', helix: 'Helix', heart: 'Heart', custom: '3D mesh',
};
const morphSettings = [
  ['eps1', 'Height curve', 0.2, 3.5, 0.05],
  ['eps2', 'Width curve', 0.2, 3.5, 0.05],
  ['pinch', 'Pinch', -0.7, 0.7, 0.01],
  ['lobes', 'Petals', 0, 8, 1],
  ['lobeAmp', 'Petal depth', 0, 0.4, 0.01],
] as const;

function defaults(geometry: ChamberGeometry): ModalSweeperState {
  return {
    n: 1, m: 1, l: 1, geometry, trappingMode: 'nodes', showEnclosure: false,
    fieldMode: false, fieldShape: 'free-field',
    superquadricParams: { eps1: 1, eps2: 1, pinch: 0, lobes: 0, lobeAmp: 0 },
    contourVisible: true, audioCoupled: true,
    calculatedEigenfrequency: 297, noteInfo: WavePhysics.frequencyToNote(297),
  };
}

export class ModalSweeperControls {
  private element = document.createElement('section');
  private state = defaults('cube');
  private isOpen = true;
  private currentMode: EngineMode = 'frequency';

  public static readonly PRESETS = [
    { id: 'fundamental-crossing', n: 1, m: 1, l: 1, name: 'Crossing planes', geometry: 'cube' },
    { id: 'cubic-lattice', n: 2, m: 2, l: 1, name: 'Grid lattice', geometry: 'cube' },
    { id: 'honeycomb-membrane', n: 3, m: 2, l: 2, name: 'Honeycomb trap', geometry: 'cube' },
    { id: 'architectural-cage', n: 4, m: 3, l: 2, name: 'Harmonic cage', geometry: 'cube' },
    { id: 'crystal-543', n: 5, m: 4, l: 3, name: 'Crystal resonator', geometry: 'cube' },
    { id: 'cylinder-bessel', n: 2, m: 3, l: 1, name: 'Cylinder rings', geometry: 'cylinder' },
    { id: 'spherical-harmonics', n: 3, m: 2, l: 2, name: 'Spherical shells', geometry: 'sphere' },
  ] as const;

  constructor(
    private audioEngine: AudioEngine,
    private visualizer?: VisualizerEngine,
    private onStateChange?: (state: ModalSweeperState) => void
  ) {
    this.element.className = 'scene-section';
    this.element.addEventListener('click', e => this.onClick(e));
    this.audioEngine.subscribe(() => {
      if (this.currentMode === 'frequency') this.refreshReadout();
    });
    this.render();
  }

  public getElement(): HTMLElement { return this.element; }
  public getState(): Readonly<ModalSweeperState> { return this.state; }
  public getMode(): EngineMode { return this.currentMode; }
  public getIsOpen(): boolean { return this.isOpen; }
  public getFieldMode(): boolean { return this.state.fieldMode; }
  public getFieldShape(): FieldShapeType { return this.state.fieldShape; }
  public getContourVisible(): boolean { return this.state.contourVisible; }

  public setOpen(open: boolean): void {
    this.isOpen = open;
    this.render();
  }

  public setMode(mode: EngineMode): void {
    this.currentMode = mode === 'cymatics' ? 'music' : mode === 'modal' ? 'frequency' : mode;
    if (this.currentMode === 'music') this.state.audioCoupled = true;
    if (this.currentMode === 'music' || this.currentMode === 'frequency') this.render();
  }

  public reset(geometry: ChamberGeometry): void {
    this.state = defaults(geometry);
    this.visualizer?.setFieldMode(false, 'free-field');
    this.visualizer?.setFieldContourVisible(true);
    this.apply();
  }

  private get plateOnly(): boolean {
    const layers = this.visualizer?.getCymaticsLayers();
    return !!layers?.plate && !layers.droplet && !layers.trap;
  }

  private apply(retune = false, redraw = true): void {
    const s = this.state;
    // Reference pitch of a 1 m rectangular cavity, independent of the visual shape.
    const frequency = WavePhysics.SPEED_OF_SOUND_AIR / 2 * Math.hypot(s.n, s.m, this.plateOnly ? 0 : s.l);
    s.calculatedEigenfrequency = Math.round(frequency * 10) / 10;
    s.noteInfo = WavePhysics.frequencyToNote(s.calculatedEigenfrequency);
    this.onStateChange?.(s);
    if (retune) {
      if (this.audioEngine.synthesizer?.getIsPlaying()) this.audioEngine.synthesizer.setFrequency(s.calculatedEigenfrequency);
      this.sendPitch();
    }
    if (redraw) this.render();
    else this.refreshReadout();
  }

  private sendPitch(): void {
    window.dispatchEvent(new CustomEvent('frequency-changed', {
      detail: { frequency: this.state.calculatedEigenfrequency, source: 'modal-sweeper' },
    }));
  }

  public setFieldMode(enabled: boolean, shape = this.state.fieldShape, params?: Partial<SuperquadricParams>): void {
    this.state.fieldMode = enabled;
    this.state.fieldShape = shape;
    Object.assign(this.state.superquadricParams, params);
    if (enabled) this.visualizer?.setCymaticsLayers({ trap: true });
    this.visualizer?.setFieldMode(enabled, shape, this.state.superquadricParams);
    this.apply();
  }

  public setFieldShape(shape: FieldShapeType, params?: Partial<SuperquadricParams>): void {
    this.state.fieldShape = shape;
    Object.assign(this.state.superquadricParams, params);
    this.visualizer?.setFieldShape(shape, this.state.superquadricParams);
    this.apply();
  }

  public setContourVisible(visible: boolean): void {
    this.state.contourVisible = visible;
    this.visualizer?.setFieldContourVisible(visible);
    this.apply();
  }

  public applyPreset(id: string): void {
    const preset = ModalSweeperControls.PRESETS.find(p => p.id === id);
    if (!preset) return;
    const { n, m, l, geometry } = preset;
    Object.assign(this.state, { n, m, l, geometry, audioCoupled: false, fieldMode: false });
    this.visualizer?.setFieldMode(false);
    this.apply(true);
  }

  private onClick(event: MouseEvent): void {
    const button = (event.target as Element).closest('button');
    if (!button) return;
    const { layer, geometry, shape, axis, dir, preset, mesh } = button.dataset;
    const s = this.state;
    const view = this.visualizer;
    if (layer && view) {
      const layers = view.getCymaticsLayers();
      const key = layer as keyof typeof layers;
      if (layers[key] && Object.values(layers).filter(Boolean).length === 1) return;
      view.setCymaticsLayers({ [key]: !layers[key] });
      if (layer === 'trap' && layers.trap && s.fieldMode) return this.setFieldMode(false);
    } else if (geometry) {
      s.geometry = geometry as ChamberGeometry;
      if (s.fieldMode) return this.setFieldMode(false);
    } else if (shape) {
      if (shape === 'custom' && !s.customMeshName) return this.loadMesh('bunny');
      return this.setFieldShape(shape as FieldShapeType);
    } else if (mesh) {
      return this.loadMesh(mesh as 'bunny' | 'teapot' | 'star');
    } else if (axis) {
      const key = axis as 'n' | 'm' | 'l';
      s[key] = Math.max(1, Math.min(8, s[key] + Number(dir)));
      s.audioCoupled = false;
      return this.apply(true, false);
    } else if (preset) {
      return this.applyPreset(preset);
    } else {
      switch (button.id) {
        case 'btn-toggle-modal-accordion': return this.setOpen(!this.isOpen);
        case 'btn-regime-field': return this.setFieldMode(true);
        case 'btn-regime-cavity': return this.setFieldMode(false);
        case 'btn-enclosure-glass': s.showEnclosure = !s.showEnclosure; break;
        case 'btn-contour': return this.setContourVisible(!s.contourVisible);
        case 'btn-trap-nodes': s.trappingMode = 'nodes'; break;
        case 'btn-trap-antinodes': s.trappingMode = 'antinodes'; break;
        case 'btn-toggle-coupling': s.audioCoupled = !s.audioCoupled; break;
        case 'btn-audition-eigenfrequency':
          if (this.audioEngine.synthesizer?.getIsPlaying() && this.audioEngine.synthesizer.frequency === s.calculatedEigenfrequency) {
            this.audioEngine.stopFrequency();
          } else {
            this.sendPitch();
            void this.audioEngine.playFrequency(s.calculatedEigenfrequency);
          }
          return;
        default: return;
      }
    }
    this.apply();
  }

  private loadMesh(preset: 'bunny' | 'teapot' | 'star'): void {
    if (!this.visualizer) return;
    this.state.fieldShape = 'custom';
    this.state.customMeshName = this.visualizer.loadCustomMeshPreset(preset).name;
    this.apply();
  }

  private renderFieldSettings(): string {
    const { fieldShape, superquadricParams } = this.state;
    const buttons = Object.entries(fieldNames).map(([shape, label]) => `
      <button class="btn-field-shape" data-shape="${shape}" aria-pressed="${fieldShape === shape}">${label}</button>`);
    let extra = '';
    if (fieldShape === 'superquadric') {
      extra = morphSettings.map(([id, label, min, max, step]) => `
        <label class="range-setting">${label}<output>${superquadricParams[id]}</output>
          <input type="range" id="slider-sq-${id}" data-param="${id}" aria-label="${label}"
            min="${min}" max="${max}" step="${step}" value="${superquadricParams[id]}">
        </label>`).join('');
    } else if (fieldShape === 'custom') {
      extra = `<div class="segmented-track">
        <button data-mesh="bunny">Bunny</button><button data-mesh="teapot">Teapot</button><button data-mesh="star">Star</button>
      </div>
      <label class="file-label">Import OBJ <input type="file" id="file-obj-upload" accept=".obj"></label>
      <span id="mesh-name" role="status"></span>`;
    }
    return `<div class="field-grid">${buttons.join('')}</div>${extra}`;
  }

  private renderTuning(): string {
    const { n, m, l, geometry, audioCoupled } = this.state;
    const labels = geometry === 'cube' ? ['Width', 'Height', 'Depth']
      : geometry === 'sphere' ? ['Shells', 'Meridians', 'Polar'] : ['Rings', 'Petals', 'Axial'];
    return `
      <div class="settings-group tuning">
        <h3>Standing waves</h3>
        <button id="btn-toggle-coupling" class="switch-row" role="switch" aria-checked="${audioCoupled}">Follow audio<i></i></button>
        <div class="pitch-line">
          <div><strong id="modal-freq-val"></strong> <span id="modal-note-name"></span></div>
          <button id="btn-audition-eigenfrequency" class="glass-btn"></button>
        </div>
        <p class="help">Reference pitch for a one-metre box.</p>
        ${(['n','m','l'] as const).slice(0, this.plateOnly ? 2 : 3).map((axis, i) => `
          <div class="axis-setting">
            <label for="slider-mode-${axis}">${labels[i]} <output id="badge-mode-${axis}"></output></label>
            <div>
              <button class="btn-step" data-axis="${axis}" data-dir="-1" aria-label="Decrease ${labels[i]}">${icon(Minus, 14)}</button>
              <input type="range" class="slider-${['cyan','blue','purple'][i]}" id="slider-mode-${axis}" min="1" max="8" step="1" value="${this.state[axis]}" data-axis="${axis}">
              <button class="btn-step" data-axis="${axis}" data-dir="1" aria-label="Increase ${labels[i]}">${icon(Plus, 14)}</button>
            </div>
          </div>`).join('')}
        <details id="presets"><summary>Presets <span id="modal-total-cells"></span></summary>
          <div class="preset-list">
            ${ModalSweeperControls.PRESETS.map(p => `<button class="btn-preset-card" data-preset="${p.id}"
              aria-pressed="${!audioCoupled && n === p.n && m === p.m && l === p.l && geometry === p.geometry}">${p.name}<span>${p.n} · ${p.m} · ${p.l}</span></button>`).join('')}
          </div>
        </details>
      </div>`;
  }
public render(): void {
    const s = this.state;
    const layers = this.visualizer?.getCymaticsLayers() ?? { plate: false, droplet: true, trap: true };
    const layerCount = Object.values(layers).filter(Boolean).length;
    const average = this.visualizer?.getEnergyWindowMs?.() ?? 0;
    const showAverage = average > 0 || (s.geometry === 'cube' && layers.trap && !s.fieldMode && s.trappingMode === 'nodes');
    const isPlate = this.plateOnly;
    const shapes = isPlate ? ['square','circle'] as const : ['sphere','cube','cylinder'] as const;
    const focus = this.element.contains(document.activeElement) ? (document.activeElement as HTMLElement).id : '';
    const openDetails = [...this.element.querySelectorAll('details[open]')].map(d => d.id);

    this.element.innerHTML = `
      <button class="section-title" id="btn-toggle-modal-accordion" aria-expanded="${this.isOpen}" aria-controls="modal-accordion-body">
        ${icon(Layers, 18)}Scene
        <span id="modal-header-summary" class="summary" ${this.isOpen ? 'hidden' : ''}>${(s.fieldMode ? fieldNames[s.fieldShape] : s.geometry).toUpperCase()} • ${s.trappingMode.toUpperCase()}</span>
        ${icon(ChevronDown, 16)}
      </button>
      <div class="${this.isOpen ? 'flex' : 'hidden'} flex-col" id="modal-accordion-body">
        <div class="settings-group">
          <div class="setting-heading">
            <h3>${s.fieldMode ? 'Field shape' : isPlate ? 'Plate shape' : 'Chamber'}</h3>
            ${s.fieldMode
              ? `<button class="inline-action" id="btn-regime-cavity">${icon(Box, 14)} Chamber</button>`
              : `<button class="inline-action" id="btn-regime-field">${icon(Scan, 14)} Field shapes</button>`}
          </div>
          ${s.fieldMode ? this.renderFieldSettings() : `
            <div class="shape-options">
              ${shapes.map(shape => {
                const id = shape === 'square' ? 'cube' : shape === 'circle' ? 'cylinder' : shape;
                const selected = s.geometry === id || (shape === 'circle' && s.geometry === 'sphere');
                return `<button class="btn-geometry" id="shape-${id}" data-geometry="${id}" aria-pressed="${selected}">
                  <svg viewBox="0 0 36 36" width="33" height="33" stroke="currentColor" stroke-width="1.35" fill="none" stroke-linejoin="round" aria-hidden="true">${outlines[shape]}</svg>
                  ${shape[0].toUpperCase() + shape.slice(1)}</button>`;
              }).join('')}
            </div>`}
        </div>
        <div class="settings-group layer-group">
          <h3>Layers</h3>
          ${([['trap','Particles',Sparkles],['droplet','Fluid droplet',Droplet],['plate','Sand plate',Waves]] as const)
            .map(([layer, label, glyph]) => `
              <button id="layer-${layer}" data-layer="${layer}" class="switch-row btn-layer" role="switch"
                aria-checked="${layers[layer]}" ${layerCount === 1 && layers[layer] ? 'aria-disabled="true" title="Keep at least one layer visible"' : ''}>
                ${icon(glyph, 17)}${label}<i></i>
              </button>`).join('')}
          ${showAverage ? `<label class="range-setting">Trap average
            <output id="energy-window-value">${average ? average + ' ms' : 'Live'}</output>
            <input type="range" id="slider-energy-window" min="0" max="1000" step="50" value="${average}" aria-label="Trap average">
          </label>` : ''}
          <details id="boundaries">
            <summary>Boundary settings</summary>
            ${s.fieldMode ? `<button class="switch-row" id="btn-contour" role="switch" aria-checked="${s.contourVisible}">Show outline<i></i></button>` :
              `<button class="switch-row" id="btn-enclosure-glass" role="switch" aria-checked="${s.showEnclosure}">Show chamber<i></i></button>`}
            ${layers.trap ? `<div class="segmented-track" role="group" aria-label="Particle attraction">
              <button id="btn-trap-nodes" aria-pressed="${s.trappingMode === 'nodes'}">Nodes</button>
              <button id="btn-trap-antinodes" aria-pressed="${s.trappingMode === 'antinodes'}">Antinodes</button>
            </div>` : ''}
          </details>
        </div>
        ${this.currentMode === 'frequency' ? this.renderTuning() : ''}
      </div>`;

    const averageInput = this.element.querySelector<HTMLInputElement>('#slider-energy-window');
    if (averageInput) {
      averageInput.setAttribute('aria-valuetext', average ? `${average} milliseconds` : 'Live');
      averageInput.addEventListener('input', () => {
        const ms = averageInput.valueAsNumber;
        this.visualizer?.setEnergyWindowMs(ms);
        averageInput.setAttribute('aria-valuetext', ms ? `${ms} milliseconds` : 'Live');
        this.element.querySelector('#energy-window-value')!.textContent = ms ? `${ms} ms` : 'Live';
        fillRange(averageInput);
      });
    }
    this.element.querySelectorAll<HTMLInputElement>('input[type=range]').forEach(slider => {
      fillRange(slider);
      const axis = slider.dataset.axis as 'n' | 'm' | 'l';
      const param = slider.dataset.param as keyof SuperquadricParams;
      if (axis) slider.addEventListener('input', () => {
        s[axis] = slider.valueAsNumber;
        s.audioCoupled = false;
        this.apply(true, false);
      });
      if (param) slider.addEventListener('input', () => {
        s.superquadricParams[param] = slider.valueAsNumber;
        fillRange(slider);
        slider.previousElementSibling!.textContent = slider.value;
        this.visualizer?.setFieldShape('superquadric', s.superquadricParams);
      });
    });
    const meshInput = this.element.querySelector<HTMLInputElement>('#file-obj-upload');
    if (meshInput) {
      const name = this.element.querySelector('#mesh-name')!;
      name.textContent = s.customMeshName || '';
      meshInput.addEventListener('change', async () => {
        const file = meshInput.files?.[0];
        if (!file) return;
        try {
          const text = await file.text();
          if (!meshInput.isConnected || meshInput.files?.[0] !== file) return;
          const mesh = this.visualizer!.loadCustomMeshObj(text, file.name);
          s.customMeshName = mesh.name;
          this.apply();
        } catch {
          name.textContent = 'Couldn’t open this model. Choose a valid OBJ file.';
        }
      });
    }
    for (const details of this.element.querySelectorAll('details')) details.open = openDetails.includes(details.id);
    this.refreshReadout();
    if (focus) this.element.querySelector<HTMLElement>(`#${focus}`)?.focus({ preventScroll: true });
  }

  private refreshReadout(): void {
    const s = this.state;
    const frequency = this.element.querySelector('#modal-freq-val');
    if (!frequency) return;
    frequency.textContent = `${s.calculatedEigenfrequency.toFixed(1)} Hz`;
    this.element.querySelector('#modal-note-name')!.textContent = s.noteInfo.name;
    this.element.querySelector('#modal-total-cells')!.textContent = `${s.n * s.m * (this.plateOnly ? 1 : s.l)} Cells`;
    this.element.querySelector('#btn-toggle-coupling')!.setAttribute('aria-checked', String(s.audioCoupled));
    const synth = this.audioEngine.synthesizer;
    this.element.querySelector('#btn-audition-eigenfrequency')!.textContent =
      synth?.getIsPlaying() && synth.frequency === s.calculatedEigenfrequency ? 'Stop tone' : 'Play tone';
    this.element.querySelectorAll<HTMLInputElement>('input[data-axis]').forEach(slider => {
      const axis = slider.dataset.axis as 'n' | 'm' | 'l';
      this.element.querySelector(`#badge-mode-${axis}`)!.textContent = String(s[axis]);
      slider.value = String(s[axis]);
      fillRange(slider);
    });
    this.element.querySelectorAll<HTMLButtonElement>('.btn-preset-card').forEach((button, i) => {
      const p = ModalSweeperControls.PRESETS[i];
      button.setAttribute('aria-pressed', String(!s.audioCoupled && s.n === p.n && s.m === p.m && s.l === p.l && s.geometry === p.geometry));
    });
  }
}
