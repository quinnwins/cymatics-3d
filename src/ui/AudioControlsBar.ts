import { AudioLines, Camera, Check, Download, FileAudio, FolderOpen, Gauge, Mic, MicOff, Music2, Pause, Play, SkipBack, SkipForward, Square, Volume2, VolumeX } from 'lucide';
import type { AudioEngine } from '../audio/AudioEngine';
import { DemoAudioGenerator } from '../audio/DemoAudioGenerator';
import type { WaveformType } from '../audio/FrequencySynthesizer';
import { WavePhysics } from '../math/WavePhysics';
import { labNames, type EngineMode } from './Header';
import type { ExportFormat } from './AcousticDataExporter';
import type { MusicSourceTab } from './MusicLibraryCard';
import { cover, fillRange, formatTime, icon } from './elements';

export class AudioControlsBar {
  public static readonly SPEED_PRESETS = [0.1, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 2];

  private element = document.createElement('div');
  private currentEngineMode: EngineMode = 'music';
  private source: MusicSourceTab = 'crate';
  private currentFreq = 432;
  private currentWaveform: WaveformType = 'sine';
  private unsubscribe: () => void;
  private listeners = new AbortController();
  private observer?: ResizeObserver;
  private artKey = '';
  private scrubbing = false;

  constructor(
    private audio: AudioEngine,
    onScreenshot?: () => void,
    onExport?: (format: ExportFormat) => void,
    private onSourceAction?: () => void
  ) {
    this.element.className = 'transport';
    this.element.innerHTML = `
      <div class="track-info">
        <div class="track-art"></div>
        <div class="track-copy">
          <div data-marquee><strong class="marquee-content"></strong></div>
          <small class="track-info-detail"></small>
        </div>
      </div>
      <div class="transport-center">
        <div class="transport-buttons">
          <button id="btn-previous" aria-label="Previous track" data-tooltip="Previous track">${icon(SkipBack, 19, true)}</button>
          <button id="btn-play-pause" aria-keyshortcuts="Space"></button>
          <button id="btn-next" aria-label="Next track" data-tooltip="Next track">${icon(SkipForward, 19, true)}</button>
        </div>
        <div id="dock-timeline-container" hidden>
          <span id="dock-label-current-time"></span>
          <input id="dock-timeline-scrubber" type="range" min="0" max="100" step="0.1" aria-label="Seek" data-tooltip="Seek">
          <span id="dock-label-duration"></span>
        </div>
      </div>
      <div class="transport-end">
        <a id="dock-store" target="_blank" rel="noopener noreferrer" hidden><img src="./itunes.svg" width="105" alt="Get it on the iTunes Store"></a>
        <div id="dock-speed-wrapper">
          <button id="btn-speed" aria-controls="dock-speed-menu" aria-expanded="false"></button>
        </div>
        <div class="volume">
          <button id="btn-volume-mute"></button>
          <input type="range" id="volume-slider" aria-label="Volume" min="0" max="1" step="0.01">
        </div>
        <div class="player-tools">
          <button id="btn-screenshot" data-tooltip="Save image" aria-label="Save image">${icon(Camera, 19)}</button>
          <div id="download-options">
            <button id="btn-export-dossier" data-tooltip="Download data" aria-label="Download data" aria-expanded="false" aria-controls="export-menu">${icon(Download, 18)}</button>
            <div class="popover" id="export-menu" hidden>
              <button data-format="json">Data (.json)</button>
              <button data-format="md">Summary (.md)</button>
              <button data-format="csv">Voice readings (.csv)</button>
            </div>
          </div>
        </div>
      </div>`;

    this.el('#btn-play-pause').addEventListener('click', () => void this.togglePlayback());
    this.el('#btn-previous').addEventListener('click', () => this.stepTrack(-1));
    this.el('#btn-next').addEventListener('click', () => this.stepTrack(1));
    this.el('#btn-screenshot').addEventListener('click', () => onScreenshot?.());
    const download = this.el('#btn-export-dossier');
    const menu = this.el('#export-menu');
    download.addEventListener('click', () => {
      menu.hidden = !menu.hidden;
      download.setAttribute('aria-expanded', String(!menu.hidden));
      if (!menu.hidden) menu.querySelector('button')!.focus();
    });
    menu.querySelectorAll('button').forEach(button => button.addEventListener('click', () => {
      this.closeExportMenu();
      download.focus();
      onExport?.(button.dataset.format as ExportFormat);
    }));
    this.el('#btn-speed').addEventListener('click', () => this.toggleSpeedMenu());
    this.el('#btn-volume-mute').addEventListener('click', () => this.audio.toggleMute());
    const volume = this.el<HTMLInputElement>('#volume-slider');
    volume.addEventListener('input', () => {
      this.audio.setMasterVolume(volume.valueAsNumber);
      if (this.audio.getIsMuted() && volume.valueAsNumber > 0) this.audio.toggleMute();
      this.syncVolume();
    });
    const scrubber = this.el<HTMLInputElement>('#dock-timeline-scrubber');
    scrubber.addEventListener('input', () => {
      this.scrubbing = true;
      this.audio.seek(scrubber.valueAsNumber);
      this.paintTimeline(scrubber.valueAsNumber);
    });
    for (const event of ['change', 'pointercancel', 'blur']) {
      scrubber.addEventListener(event, () => { this.scrubbing = false; });
    }
    const { signal } = this.listeners;
    window.addEventListener('pointerdown', event => {
      if (!this.el('#dock-speed-wrapper').contains(event.target as Node)) this.closeSpeedMenu();
      if (!this.el('#download-options').contains(event.target as Node)) this.closeExportMenu();
    }, { signal });
    window.addEventListener('keydown', event => {
      if (event.key === 'Escape' && this.element.querySelector('#dock-speed-menu')) {
        event.preventDefault();
        this.closeSpeedMenu();
        this.el('#btn-speed').focus();
      } else if (event.key === 'Escape' && !menu.hidden) {
        event.preventDefault();
        this.closeExportMenu();
        download.focus();
      }
    }, { signal });
    window.addEventListener('frequency-changed', event => {
      this.setFrequency((event as CustomEvent).detail.frequency);
    }, { signal });
    window.addEventListener('waveform-changed', event => {
      this.currentWaveform = (event as CustomEvent).detail.waveform;
    }, { signal });
    this.unsubscribe = this.audio.subscribe(() => this.render());
    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(() => this.updateMarquees());
      this.observer.observe(this.el('[data-marquee]'));
    }
    this.render();
  }

  private el<T extends HTMLElement = HTMLElement>(selector: string): T {
    return this.element.querySelector<T>(selector)!;
  }

  public getElement(): HTMLElement { return this.element; }
  public getEngineMode(): EngineMode { return this.currentEngineMode; }
  public getFrequency(): number { return this.currentFreq; }
  public getWaveform(): WaveformType { return this.currentWaveform; }

  public setMode(mode: EngineMode): void {
    this.currentEngineMode = mode === 'cymatics' ? 'music' : mode === 'modal' ? 'frequency' : mode;
    this.closeSpeedMenu();
    this.closeExportMenu();
    this.render();
  }

  public setSource(source: MusicSourceTab): void {
    this.source = source;
    this.closeExportMenu();
    if (source === 'upload' && this.audio.getPlaybackSpeed() < 0.25) this.audio.setPlaybackSpeed(0.25);
    this.closeSpeedMenu();
    this.render();
  }

  public setFrequency(freq: number): void {
    this.currentFreq = Math.max(20, Math.min(20000, freq));
    if (this.currentEngineMode === 'frequency') this.render();
  }

  public setWaveform(wf: WaveformType): void {
    this.currentWaveform = wf;
    this.audio.synthesizer?.setWaveform(wf);
  }

  private stepTrack(direction: number): void {
    const tracks = DemoAudioGenerator.TRACKS;
    const current = tracks.findIndex(track => track.id === this.audio.getActiveTrackId());
    const next = tracks[(current + direction + tracks.length) % tracks.length];
    if (this.audio.getIsPlaying()) this.audio.playDemoTrack(next.id);
    else this.audio.selectDemoTrack(next.id);
  }

  public async togglePlayback(): Promise<void> {
    if (this.currentEngineMode === 'music') {
      if (this.source === 'spotify') return;
      if (this.source === 'mic' || (this.source === 'upload' && !this.audio.getLoadedFileName()) ||
          (this.source === 'apple-music' && !this.audio.getActiveStreamingTrack())) {
        this.onSourceAction?.();
        return;
      }
    }
    if (this.el<HTMLButtonElement>('#btn-play-pause').disabled) return;
    await this.audio.initialize();
    if (this.currentEngineMode === 'frequency') {
      if (this.audio.synthesizer?.getIsPlaying()) this.audio.stopFrequency();
      else await this.audio.playFrequency(this.currentFreq);
    } else {
      this.audio.togglePlayPause();
    }
  }

  private closeSpeedMenu(): void {
    const menu = this.element.querySelector('#dock-speed-menu');
    if (!menu) return;
    menu.remove();
    this.el('#btn-speed').setAttribute('aria-expanded', 'false');
  }

  private closeExportMenu(): void {
    this.el('#export-menu').hidden = true;
    this.el('#btn-export-dossier').setAttribute('aria-expanded', 'false');
  }

  private toggleSpeedMenu(): void {
    if (this.element.querySelector('#dock-speed-menu')) return this.closeSpeedMenu();
    const menu = document.createElement('div');
    menu.className = 'popover';
    menu.id = 'dock-speed-menu';
    const speed = this.audio.getPlaybackSpeed();
    menu.innerHTML = AudioControlsBar.SPEED_PRESETS.filter(rate => rate >= 0.25 || this.source !== 'upload')
      .map(rate => `<button class="speed-option-btn" data-speed="${rate}" aria-pressed="${rate === speed}">${rate}×${rate === speed ? icon(Check, 15) : ''}</button>`).join('');
    menu.addEventListener('click', e => {
      const option = (e.target as Element).closest<HTMLButtonElement>('[data-speed]');
      if (!option) return;
      this.audio.setPlaybackSpeed(Number(option.dataset.speed));
      this.closeSpeedMenu();
      this.el('#btn-speed').focus();
    });
    this.el('#dock-speed-wrapper').append(menu);
    this.el('#btn-speed').setAttribute('aria-expanded', 'true');
    menu.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
  }

  private paintTimeline(current: number): void {
    const duration = this.audio.getDuration();
    const scrubber = this.el<HTMLInputElement>('#dock-timeline-scrubber');
    scrubber.max = String(duration || 100);
    scrubber.value = String(current);
    scrubber.setAttribute('aria-valuetext', formatTime(current));
    fillRange(scrubber);
    this.el('#dock-label-current-time').textContent = formatTime(current);
    this.el('#dock-label-duration').textContent = formatTime(duration);
  }

  private syncVolume(): void {
    const muted = this.audio.getIsMuted();
    const volume = this.el<HTMLInputElement>('#volume-slider');
    volume.value = String(muted ? 0 : this.audio.getMasterVolume());
    const value = muted ? 'Muted' : `${Math.round(volume.valueAsNumber * 100)}%`;
    volume.dataset.tooltip = `Volume: ${value}`;
    volume.setAttribute('aria-valuetext', value);
    fillRange(volume);
    const button = this.el('#btn-volume-mute');
    const label = muted ? 'Unmute' : 'Mute';
    if (button.dataset.tooltip !== label) {
      button.dataset.tooltip = label;
      button.setAttribute('aria-label', label);
      button.innerHTML = icon(muted ? VolumeX : Volume2, 19);
    }
  }

  public render(): void {
    const mode = this.currentEngineMode;
    const music = mode === 'music';
    const playing = this.audio.getIsPlaying();
    const file = this.audio.getLoadedFileName();
    const clip = this.audio.getActiveStreamingTrack();
    const mic = this.audio.isMicrophoneActive();
    const micTab = music && this.source === 'mic';
    const pending = this.audio.getMode() === 'microphone' && !mic;
    const demo = music && this.source === 'crate' && !file && !clip && !mic;
    const demoTrack = DemoAudioGenerator.TRACKS.find(t => t.id === this.audio.getActiveTrackId()) || DemoAudioGenerator.TRACKS[0];
    const title = this.el('.marquee-content');
    const detail = this.el('.track-info-detail');

    let name: string;
    let caption: string;
    if (mode === 'frequency') {
      const note = WavePhysics.frequencyToNote(this.currentFreq);
      const wavelength = 343 / this.currentFreq;
      name = `${this.currentFreq} Hz`;
      caption = `λ: ${wavelength >= 1 ? wavelength.toFixed(2) + 'm' : (wavelength * 100).toFixed(1) + 'cm'}`;
      title.innerHTML = `<span id="dock-freq-val">${name}</span> <span id="dock-freq-note">${note.name}</span>`;
      detail.id = 'dock-freq-lambda';
    } else {
      if (!music) {
        name = labNames[mode as keyof typeof labNames];
        caption = mic ? 'Microphone on' : playing ? 'Playing' : 'Simulation';
      } else if (clip) {
        name = `${clip.title} — ${clip.artist}`;
        caption = 'Preview provided courtesy of iTunes';
      } else if (micTab || mic) {
        name = 'Microphone';
        caption = mic ? 'Listening' : pending ? 'Waiting for permission' : 'Off';
      } else if (file || this.source === 'upload') {
        name = file || 'Open an audio file';
        caption = file ? `Local • ${file.split('.').pop()?.toUpperCase()} File` : 'From this device';
      } else if (this.source === 'apple-music') {
        name = 'Apple Music';
        caption = 'Choose a preview';
      } else {
        name = demoTrack.name;
        caption = `${demoTrack.genre} · ${demoTrack.bpm} BPM`;
      }
      detail.removeAttribute('id');
      if (title.textContent !== name) title.textContent = name;
    }
    if (detail.textContent !== caption) detail.textContent = caption;
    const info = this.el('.track-info');
    if (info.title !== name) {
      info.title = name;
      this.updateMarquees();
    }

    const artKey = demo ? demoTrack.id : music ? this.source : mode;
    if (this.artKey !== artKey) {
      this.artKey = artKey;
      this.el('.track-art').innerHTML = demo ? cover(demoTrack, 'player')
        : icon(micTab ? Mic : file || this.source === 'upload' ? FileAudio : music ? Music2 : AudioLines, 22);
    }

    const play = this.el<HTMLButtonElement>('#btn-play-pause');
    const label = mic ? 'Stop microphone' : pending ? 'Cancel microphone request'
      : micTab ? 'Start microphone' : music && this.source === 'upload' && !file ? 'Open an audio file'
      : music && this.source === 'apple-music' && !clip ? 'Choose an Apple Music preview'
      : playing ? 'Pause' : 'Play';
    play.disabled = !music && mode !== 'frequency' && this.audio.getMode() === 'demo-track';
    if (play.dataset.tooltip !== label || play.disabled) {
      play.dataset.tooltip = play.disabled ? 'Use the lab controls' : label;
      play.setAttribute('aria-label', play.dataset.tooltip);
      play.innerHTML = icon(mic || pending ? (micTab ? MicOff : Square) : micTab ? Mic
        : this.source === 'upload' && music && !file ? FolderOpen : playing ? Pause : Play, 21, !micTab && !mic && label !== 'Open an audio file');
    }
    this.el('#btn-previous').hidden = !demo;
    this.el('#btn-next').hidden = !demo;
    this.el('#dock-speed-wrapper').hidden = !(demo || (music && !!file));
    const timeline = this.el('#dock-timeline-container');
    timeline.hidden = !music || (!file && !clip);
    if (!this.scrubbing && !timeline.hidden) this.paintTimeline(this.audio.getCurrentTime());
    const speed = this.audio.getPlaybackSpeed();
    const button = this.el('#btn-speed');
    if (button.textContent !== `${speed}×`) {
      button.innerHTML = `${icon(Gauge, 16)}<span>${speed}×</span>`;
      button.dataset.tooltip = `Audio speed: ${speed}×`;
      button.setAttribute('aria-label', `Playback speed ${speed}×`);
      button.classList.toggle('text-cyan-300', speed !== 1);
    }
    this.el('.volume').hidden = mic || micTab;
    this.el('[data-format="csv"]').hidden = mode !== 'voice';
    const store = this.el<HTMLAnchorElement>('#dock-store');
    store.hidden = !clip?.storeUrl;
    if (clip?.storeUrl) store.href = clip.storeUrl;
    this.syncVolume();
    this.element.hidden = music && this.source === 'spotify';
  }

  public updateMarquees(): void {
    const container = this.el('[data-marquee]');
    const content = this.el('.marquee-content');
    const distance = content.scrollWidth - container.clientWidth;
    content.classList.toggle('is-scrolling', distance > 4);
    container.classList.toggle('has-overflow', distance > 4);
    if (distance > 4) {
      content.style.setProperty('--marquee-distance', `${distance}px`);
      content.style.setProperty('--marquee-duration', `${Math.max(6, distance / 22)}s`);
    } else {
      content.style.removeProperty('--marquee-distance');
      content.style.removeProperty('--marquee-duration');
    }
  }

  public destroy(): void {
    this.unsubscribe();
    this.listeners.abort();
    this.observer?.disconnect();
  }
}
