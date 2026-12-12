import './styles/main.css';
import { AudioEngine } from './audio/AudioEngine';
import { VisualizerEngine } from './visualizer/VisualizerEngine';
import { Header, type EngineMode } from './ui/Header';
import { AudioControlsBar } from './ui/AudioControlsBar';
import { MusicLibraryCard, type MusicSourceTab } from './ui/MusicLibraryCard';
import { ModalSweeperControls, type ModalSweeperState } from './ui/ModalSweeperControls';
import { FrequencyLabControls } from './ui/FrequencyLabControls';
import { BioAcousticControls } from './ui/BioAcousticControls';
import { TherapyLabControls } from './ui/TherapyLabControls';
import { VoiceBiometricsControls } from './ui/VoiceBiometricsControls';
import { VoiceTelemetryHUD } from './ui/VoiceTelemetryHUD';
import { NobelDiscoveryControls } from './ui/NobelDiscoveryControls';
import { NobelTelemetryHUD } from './ui/NobelTelemetryHUD';
import { MicrofluidicTelemetryHUD } from './ui/MicrofluidicTelemetryHUD';
import { PresentationTourHUD } from './ui/PresentationTourHUD';
import { PresentationTourEngine } from './visualizer/PresentationTourEngine';
import { saveData, summary, voiceCSV, voiceSnapshot, type ExportFormat } from './ui/AcousticDataExporter';
import { SpectrumHUD } from './ui/SpectrumHUD';
import { PhysicsDrawer } from './ui/PhysicsDrawer';

class App {
  private leftSidebarRoot = document.getElementById('left-sidebar-root')!;
  private rightSidebarRoot = document.getElementById('right-sidebar-root')!;
  private bottomTransportRoot = document.getElementById('bottom-transport-root')!;
  private spotifyPlayer = document.createElement('div');
  private narrow = window.matchMedia('(max-width: 1023px)');
  private fieldTrial = new URLSearchParams(location.search).get('view') === 'field-average';
  private currentMode: EngineMode = 'music';
  private isImmersive = false;
  private audioEngine = new AudioEngine();
  private visualizer = new VisualizerEngine(document.getElementById('canvas-container')!, this.audioEngine);
  private header: Header;
  private audioControlsBar: AudioControlsBar;
  private musicLibraryCard: MusicLibraryCard;
  private modalSweeperControls: ModalSweeperControls;
  private frequencyLabControls: FrequencyLabControls;
  private bioAcousticControls?: BioAcousticControls;
  private therapyLabControls?: TherapyLabControls;
  private voiceBiometricsControls?: VoiceBiometricsControls;
  private voiceTelemetryHUD?: VoiceTelemetryHUD;
  private nobelDiscoveryControls?: NobelDiscoveryControls;
  private nobelTelemetryHUD?: NobelTelemetryHUD;
  private microfluidicTelemetryHUD?: MicrofluidicTelemetryHUD;
  private presentationTourEngine: PresentationTourEngine;
  private spectrumHUD: SpectrumHUD;
  private physicsDrawer: PhysicsDrawer;

  constructor() {
    const audio = this.audioEngine;
    const view = this.visualizer;
    const tourHUD = new PresentationTourHUD(document.body, {
      onNext: () => this.presentationTourEngine.nextStep(),
      onPrev: () => this.presentationTourEngine.prevStep(),
      onTogglePause: () => this.presentationTourEngine.togglePause(),
      onExit: () => this.presentationTourEngine.stopTour(),
    });
    this.presentationTourEngine = new PresentationTourEngine(view, audio, tourHUD, mode => this.switchMode(mode, true));

    this.audioControlsBar = new AudioControlsBar(
      audio, () => this.captureScreenshot(), format => this.exportData(format), () => this.activateSource()
    );
    this.spotifyPlayer.id = 'spotify-player';
    this.spotifyPlayer.hidden = true;
    this.bottomTransportRoot.append(this.audioControlsBar.getElement(), this.spotifyPlayer);
    this.musicLibraryCard = new MusicLibraryCard(audio, view, source => this.updateSource(source), this.spotifyPlayer);
    this.frequencyLabControls = new FrequencyLabControls(audio, view);
    this.spectrumHUD = new SpectrumHUD(audio, view);
    this.physicsDrawer = new PhysicsDrawer(view);
    this.modalSweeperControls = new ModalSweeperControls(audio, view, state => this.syncScene(state));
    this.header = new Header(
      audio, view, mode => this.switchMode(mode),
      () => {
        this.restoreScene();
        this.presentationTourEngine.startTour();
      },
      undefined,
      () => this.setPanels(this.leftSidebarRoot.inert ? 'audio' : null),
      () => this.setPanels(this.rightSidebarRoot.inert ? 'scene' : null),
      () => this.restoreScene(),
      () => this.toggleImmersive()
    );

    this.configureScene();
    this.switchMode('music');
    this.setPanels(null);
    this.narrow.addEventListener('change', () => this.setPanels(null));
    this.bindInteractions();

    if (!view.renderer.capabilities.isWebGL2) {
      document.body.classList.add('no-webgl');
      document.getElementById('center-prompt-root')!.textContent =
        '3D view unavailable. Enable graphics acceleration in your browser and reload. You can still play audio.';
      this.bottomTransportRoot.querySelector<HTMLButtonElement>('#btn-screenshot')!.disabled = true;
    }
    window.setInterval(() => this.updateMeters(), 100);
    Object.assign(window, { __audioEngine: audio, __soundformApp: this });
  }

  private configureScene(): void {
    const view = this.visualizer;
    view.setEnergyWindowMs(this.fieldTrial ? 1000 : 0);
    view.setCymaticsLayers({ plate: !this.fieldTrial, droplet: !this.fieldTrial, trap: true });
    this.modalSweeperControls.reset(this.fieldTrial ? 'cube' : 'sphere');
    if (this.fieldTrial || matchMedia('(prefers-reduced-motion: reduce)').matches) view.setCameraMode('orbit');
  }

  private restoreScene(): void {
    if (this.presentationTourEngine.getIsRunning()) this.presentationTourEngine.stopTour();
    this.physicsDrawer.resetDefaults();
    if (this.currentMode === 'music' || this.currentMode === 'frequency') this.configureScene();
  }

  private syncScene(state: ModalSweeperState): void {
    const view = this.visualizer;
    const { plate, droplet, trap } = view.getCymaticsLayers();
    const style = plate && !droplet && !trap ? 'cymatics-2d' : 'cymatics';
    if (view.getStyle() !== style) view.setStyle(style);
    view.setChamberGeometry(state.geometry);
    view.chamberEnclosure.setVisible(state.fieldMode ? state.contourVisible : state.showEnclosure);
    view.cymaticsPlateMesh.setModes(state.n, state.m, state.l);
    view.cymaticsPlateMesh.setAutoModal(state.audioCoupled);
    view.volumetricChladni.setModes(state.n, state.m, state.l);
    view.cymaticsMesh.setModes(state.n, state.m, state.l);
    view.cymaticsMesh.setAutoModal(state.audioCoupled);
    view.gpuAcousticParticles.setModalNumbers(state.n, state.m, state.l);
    view.gpuAcousticParticles.setChladniMode(state.trappingMode === 'nodes' ? 'normal' : 'inverse');
  }

  private setPanels(panel: 'audio' | 'scene' | null): void {
    const left = !this.narrow.matches || panel === 'audio';
    const right = !this.narrow.matches || panel === 'scene';
    for (const [node, open] of [[this.leftSidebarRoot, left], [this.rightSidebarRoot, right]] as const) {
      node.classList.toggle('sidebar-collapsed', !open);
      node.inert = !open;
    }
    this.header.setSidebarStates(left, right);
    document.body.classList.toggle('audio-open', left);
    document.body.classList.toggle('panel-open', this.narrow.matches && panel !== null);
    this.visualizer.updateViewportOffset();
  }

  private updateSource(source: MusicSourceTab): void {
    this.audioControlsBar.setSource(source);
    this.spotifyPlayer.hidden = source !== 'spotify';
    document.body.classList.toggle('provider-player', source === 'spotify' || source === 'apple-music');
    this.spectrumHUD.getElement().hidden = source === 'spotify' || source === 'apple-music';
  }

  private activateSource(): void {
    switch (this.musicLibraryCard.getActiveSource()) {
      case 'mic': this.musicLibraryCard.toggleMic(); break;
      case 'upload': this.musicLibraryCard.chooseFile(); break;
      case 'apple-music':
        this.setPanels('audio');
        document.getElementById('apple-search-input')?.focus();
        break;
    }
  }

  private bindInteractions(): void {
    const canvas = this.visualizer.renderer.domElement;
    this.leftSidebarRoot.addEventListener('click', () => {
      if (this.presentationTourEngine.getIsRunning()) this.presentationTourEngine.stopTour();
    }, true);
    this.leftSidebarRoot.addEventListener('click', event => {
      if (this.narrow.matches && (event.target as Element).closest('.btn-track-card') && this.audioEngine.getIsPlaying()) {
        this.setPanels(null);
      }
    });
    this.bottomTransportRoot.addEventListener('click', event => {
      if (this.presentationTourEngine.getIsRunning() && (event.target as Element).closest('#btn-play-pause, #btn-next, #btn-previous')) {
        if ((event.target as Element).closest('#btn-play-pause')) {
          event.stopPropagation();
          this.presentationTourEngine.togglePause();
        } else this.presentationTourEngine.stopTour();
      }
    }, true);
    const hideHint = () => document.getElementById('view-hint')!.hidden = true;
    canvas.addEventListener('pointerdown', () => {
      if (this.narrow.matches) this.setPanels(null);
      hideHint();
    });
    canvas.addEventListener('wheel', hideHint, { passive: true });
    document.getElementById('immersive-exit-hud')!.addEventListener('click', () => this.setImmersive(false));
    window.addEventListener('soundform-immersive-toggle', () => this.toggleImmersive());
    window.addEventListener('keydown', e => {
      if (e.defaultPrevented || e.repeat || e.altKey || e.metaKey || e.ctrlKey || this.presentationTourEngine.getIsRunning()) return;
      const target = e.target as HTMLElement;
      if (target.closest('dialog')) return;
      if (e.key === 'Escape') {
        if (this.isImmersive) this.setImmersive(false);
        else if (this.narrow.matches && document.body.classList.contains('panel-open')) {
          const back = this.leftSidebarRoot.inert ? 'btn-toggle-right-sidebar-mobile' : 'btn-toggle-left-sidebar';
          this.setPanels(null);
          document.getElementById(back)?.focus();
        }
        return;
      }
      if (target.closest('input,select,textarea,[contenteditable],[role="menu"]')) return;
      if (e.key.toLowerCase() === 'i') this.toggleImmersive();
      else if (e.code === 'Space' && !target.closest('button,a,summary')) {
        e.preventDefault();
        void this.audioControlsBar.togglePlayback();
      }
    });
    window.addEventListener('soundform-open-physics-settings', () => {
      this.setPanels('scene');
      this.physicsDrawer.showSettings();
    });
    // Dragging files onto the canvas would otherwise navigate away from the app.
    window.addEventListener('dragover', e => {
      if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
    });
    window.addEventListener('drop', e => {
      const file = e.dataTransfer?.files[0];
      if (!file) return;
      e.preventDefault();
      if (this.isImmersive) this.setImmersive(false);
      if (this.currentMode !== 'music' || this.presentationTourEngine.getIsRunning()) this.switchMode('music');
      this.setPanels('audio');
      this.musicLibraryCard.openFile(file);
    });
    window.addEventListener('pagehide', () => {
      this.presentationTourEngine.stopTour();
      this.musicLibraryCard.setActiveSource('crate');
      this.audioEngine.stopAll();
    });
    const stopMic = document.getElementById('stop-immersive-mic')!;
    stopMic.addEventListener('click', () => this.audioEngine.stopMicrophone());
    this.audioEngine.subscribe(() => {
      stopMic.hidden = this.audioEngine.getMode() !== 'microphone';
    });
  }

  public setImmersive(enabled: boolean): void {
    if (this.isImmersive === enabled) return;
    this.isImmersive = enabled;
    document.body.classList.toggle('soundform-immersive', enabled);
    this.header.setImmersive(enabled);
    this.visualizer.setImmersive(enabled);
    document.getElementById('header-root')!.inert = enabled;
    document.getElementById('workstation-workspace')!.inert = enabled;
    this.bottomTransportRoot.inert = enabled && !document.body.classList.contains('provider-player');
    if (enabled) (document.activeElement as HTMLElement)?.blur();
    else document.getElementById(this.narrow.matches ? 'btn-header-immersive-mobile' : 'btn-header-immersive')?.focus();
  }

  public toggleImmersive(): void { this.setImmersive(!this.isImmersive); }

  private updateMeters(): void {
    if (document.hidden || this.isImmersive) return;
    this.spectrumHUD.update();
    if (this.currentMode === 'voice') {
      this.voiceBiometricsControls?.updateMeter();
      this.voiceTelemetryHUD?.update();
    } else if (this.currentMode === 'nobel') {
      const lab = this.visualizer.nobelDiscoveryLab;
      this.nobelTelemetryHUD?.update(lab.state.frontierId, lab.getTelemetry());
    } else if (this.currentMode === 'bio') {
      const lab = this.visualizer.bioAcousticResonator;
      const isSorter = lab.getViewMode() === 'microfluidic-sorter';
      this.microfluidicTelemetryHUD?.setVisible(isSorter);
      if (isSorter) this.microfluidicTelemetryHUD?.update(lab.getMicrofluidicTelemetry(0.1));
    } else if (this.audioEngine.isMicrophoneActive()) {
      const meter = document.querySelector<HTMLMeterElement>('#mic-vu-level');
      if (meter) meter.value = Math.min(1, this.audioEngine.getCurrentBands().rms * 5);
    }
  }

  private switchMode(mode: EngineMode, fromTour = false): void {
    if (!fromTour && this.presentationTourEngine.getIsRunning()) this.presentationTourEngine.stopTour();
    const next = mode === 'cymatics' ? 'music' : mode === 'modal' ? 'frequency' : mode;
    const audio = this.audioEngine;
    const view = this.visualizer;
    this.musicLibraryCard.setActiveSource('crate');
    audio.stopAll();
    if (this.currentMode === 'voice') {
      view.vocalBiometricsLab.setTherapyActive(false);
      this.voiceBiometricsControls?.dispose();
      this.voiceBiometricsControls = undefined;
    }
    this.currentMode = next;
    this.header.setMode(next);
    this.audioControlsBar.setMode(next);
    this.physicsDrawer.setMode(next);
    this.modalSweeperControls.setMode(next);
    if (next !== 'music') audio.ensureInitializedSync();
    this.spectrumHUD.getElement().hidden = next === 'voice';

    const left = this.leftSidebarRoot;
    const right = this.rightSidebarRoot;
    left.replaceChildren();
    right.replaceChildren();
    left.scrollTop = right.scrollTop = 0;
    const primary = next === 'music' || next === 'frequency';
    document.body.dataset.studio = next;
    if (primary) {
      this.syncScene(this.modalSweeperControls.getState());
      left.append(next === 'music' ? this.musicLibraryCard.getElement() : this.frequencyLabControls.getElement());
      right.append(this.modalSweeperControls.getElement(), this.physicsDrawer.getElement());
    } else {
      const note = document.createElement('p');
      note.className = 'simulation-note';
      note.textContent = 'Illustration only. No diagnosis or treatment.';
      left.append(note);
      const change = (selected: EngineMode) => this.switchMode(selected);
      if (next === 'voice') {
        view.setStyle('voice-biometrics');
        this.voiceBiometricsControls = new VoiceBiometricsControls(audio, view);
        this.voiceTelemetryHUD ??= new VoiceTelemetryHUD(audio, stage => {
          view.vocalBiometricsLab.setStageMode(stage);
          view.updateViewportOffset();
        });
        left.append(this.voiceBiometricsControls.getElement());
        right.append(this.voiceTelemetryHUD.getElement());
      } else if (next === 'bio') {
        view.setStyle('bio-acoustics');
        this.bioAcousticControls ??= new BioAcousticControls(audio, view, change);
        this.microfluidicTelemetryHUD ??= new MicrofluidicTelemetryHUD();
        left.append(this.bioAcousticControls.getElement());
        right.append(this.microfluidicTelemetryHUD.getElement());
      } else if (next === 'therapy') {
        view.setStyle('therapy-lab');
        this.therapyLabControls ??= new TherapyLabControls(audio, view, change);
        left.append(this.therapyLabControls.getElement());
      } else if (next === 'nobel') {
        view.setStyle('nobel-lab');
        const lab = view.nobelDiscoveryLab;
        this.nobelDiscoveryControls ??= new NobelDiscoveryControls(
          document.createElement('div'), lab.state,
          state => {
            lab.state = { ...state };
            lab.setFrontier(state.frontierId);
            if (state.frontierId === 'viral-shatter') lab.setVirus(state.selectedVirusId);
            const pitch = { 'mechanogenomics': 432, 'bbb-dilation': 220, 'senolytic-clearance': 145, 'viral-shatter': state.frequencyHz };
            void audio.playFrequency(pitch[state.frontierId]);
          },
          () => this.exportData('json'), change
        );
        if (fromTour) this.nobelDiscoveryControls.setState(lab.state);
        this.nobelTelemetryHUD ??= new NobelTelemetryHUD();
        left.append(this.nobelDiscoveryControls.getElement());
        right.append(this.nobelTelemetryHUD.getElement());
      }
      right.append(this.physicsDrawer.getElement());
    }
    left.append(this.spectrumHUD.getElement());
    this.updateMeters();
    this.setPanels(next === 'music' || fromTour ? null : 'audio');
  }

  private captureScreenshot(): void {
    const link = document.createElement('a');
    link.download = `soundform-3d-${Date.now()}.png`;
    link.href = this.visualizer.captureScreenshot();
    link.click();
  }

  private exportData(format: ExportFormat): void {
    const view = this.visualizer;
    if (this.currentMode === 'voice') {
      const analyzer = this.audioEngine.voiceBiometrics;
      if (!analyzer) return;
      const reading = analyzer.update();
      const live = analyzer.getIsLiveMic();
      if (this.audioEngine.getMode() === 'microphone' && (!live || !analyzer.getIsVoicing() || reading.pitchConfidence < 0.6 || reading.f0Hz <= 60)) {
        const message = document.getElementById('center-prompt-root')!;
        message.textContent = 'Speak into the microphone before saving voice readings.';
        window.setTimeout(() => { message.textContent = ''; }, 3500);
        return;
      }
      const record = voiceSnapshot(reading, live);
      const content = format === 'csv' ? voiceCSV(record) : format === 'md' ? summary(record) : JSON.stringify(record, null, 2);
      saveData('voice', format, content);
      return;
    }

    // Include only this studio's settings. Audio and provider metadata stay out of exports.
    const modal = this.modalSweeperControls.getState();
    const layers = view.getCymaticsLayers();
    const modes = (layers.droplet || layers.trap ? view.cymaticsMesh : view.cymaticsPlateMesh).getModes();
    const primary = this.currentMode === 'music' || this.currentMode === 'frequency';
    const record = {
      studio: this.currentMode,
      timestampUtc: new Date().toISOString(),
      camera: view.getCameraMode(),
      palette: view.getCurrentPaletteId(),
      glow: view.bloomStrength,
      ...(primary ? {
        chamber: modal.fieldMode ? modal.fieldShape : modal.geometry,
        layers,
        modalIndices: { n: modes.x, m: modes.y, l: modes.z },
        trappingMode: modal.trappingMode,
        particleCount: view.gpuAcousticParticles.isVisible() ? view.gpuAcousticParticles.getParticleCount() : 0,
        fieldAverageMs: view.spatialPressureVolume.group.visible ? Math.round(view.spatialPressureVolume.average.coverageSeconds * 1000) : 0,
        frequencyHz: this.currentMode === 'frequency' ? this.frequencyLabControls.getFrequency() : undefined,
      } : {}),
      simulation: this.currentMode === 'nobel' ? view.nobelDiscoveryLab.getTelemetry()
        : this.currentMode === 'therapy' ? view.acousticTherapyLab.getState()
        : this.currentMode === 'bio' ? { view: view.bioAcousticResonator.getViewMode() } : undefined,
    };
    saveData('scene', format, format === 'md' ? summary(record) : JSON.stringify(record, null, 2));
  }
}

window.addEventListener('DOMContentLoaded', () => Object.assign(window, { app: new App() }));
