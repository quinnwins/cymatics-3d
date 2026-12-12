import { AudioLines, CircleHelp, FileAudio2, FolderOpen, Library, ListFilter, Mic, MicOff, Pause, Play, Search, X } from 'lucide';
import type { AudioEngine } from '../audio/AudioEngine';
import { DemoAudioGenerator } from '../audio/DemoAudioGenerator';
import type { VisualizerEngine } from '../visualizer/VisualizerEngine';
import { AppleMusicPanel } from './AppleMusicPanel';
import { SpotifyPanel } from './SpotifyPanel';
import { cover, icon } from './elements';

export type MusicSourceTab = 'crate' | 'apple-music' | 'spotify' | 'upload' | 'mic';

export class MusicLibraryCard {
  private element = document.createElement('section');
  private content: HTMLElement;
  private activeSource: MusicSourceTab = 'crate';
  private provider?: AppleMusicPanel | SpotifyPanel;
  private unsubscribe: () => void;
  private trackButtons: HTMLButtonElement[] = [];
  private lastTrackId = '';

  constructor(
    private audio: AudioEngine,
    _visualizer?: VisualizerEngine,
    private onSourceChange?: (source: MusicSourceTab) => void,
    private spotifyPlayer: HTMLElement = document.createElement('div')
  ) {
    this.element.className = 'library';
    this.element.innerHTML = `
      <div class="library-heading">
        <h2>${icon(Library, 19)} Sound library</h2>
        <button class="about-button" aria-haspopup="dialog" aria-label="Help, privacy and terms" title="Help, privacy and terms">${icon(CircleHelp, 17)}</button>
      </div>
      <dialog id="about-soundform" aria-labelledby="about-title">
        <form method="dialog"><h2 id="about-title">Using SoundForm</h2>
          <button aria-label="Close help">${icon(X, 18)}</button>
        </form>
        <p>Press play or choose a track. Open a file, use the microphone or try Frequencies to see how a sound changes the pattern.</p>
        <p>Drag to rotate. Scroll or pinch to zoom. Press <kbd>Space</kbd> to play or pause and <kbd>I</kbd> for immersive view. <kbd>Esc</kbd> brings the controls back.</p>
        <h3>Privacy</h3>
        <p>SoundForm processes files and microphone audio in this browser. It doesn’t upload or record them. Downloads stay on your device. Voice downloads include the readings shown in the studio.</p>
        <p>Opening Apple Music requests suggestions from Apple. Apple receives your searches and preview requests. If you choose to connect a library, Apple handles sign-in.</p>
        <p>Spotify receives your selection when you load its player. Searching all of Spotify opens its site. Both services can receive your IP address and browser information and set cookies to track activity. Block or clear cookies in your browser settings. This may limit playback.</p>
        <p>Read the privacy policies for <a href="https://www.apple.com/legal/privacy/" target="_blank" rel="noopener noreferrer">Apple</a> and <a href="https://www.spotify.com/legal/privacy-policy/" target="_blank" rel="noopener noreferrer">Spotify</a>.</p>
        <h3>Terms of use</h3>
        <p>Use SoundForm for personal exploration with audio you’re allowed to use. The labs illustrate ideas and provide no medical advice. Provider playback is separate from the visualizer and subject to the terms of <a href="https://www.apple.com/legal/internet-services/itunes/" target="_blank" rel="noopener noreferrer">Apple</a> and <a href="https://www.spotify.com/legal/end-user-agreement/" target="_blank" rel="noopener noreferrer">Spotify</a>.</p>
        <p>Apple Music, iTunes and iTunes Store are trademarks of Apple Inc. Spotify is a trademark of Spotify AB.</p>
      </dialog>
      <div class="library-tabs" role="group" aria-label="Music collections">
        <button id="tab-source-crate" data-tab="crate">Tracks</button>
        <button id="tab-source-apple" data-tab="apple-music">Apple Music</button>
        <button id="tab-source-spotify" data-tab="spotify">Spotify</button>
      </div>
      <div id="source-content"></div>
      <p role="status" class="source-error" hidden></p>
      <div class="input-actions">
        <button id="tab-source-upload" data-tab="upload">${icon(FolderOpen, 16)} Open file</button>
        <button id="tab-source-mic" data-tab="mic">${icon(Mic, 16)} Microphone</button>
      </div>`;
    this.content = this.element.querySelector('#source-content')!;
    this.element.addEventListener('click', e => {
      if ((e.target as Element).closest('.about-button')) this.element.querySelector('dialog')!.showModal();
    });
    this.element.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach(button => {
      button.addEventListener('click', () => {
        this.setActiveSource(button.dataset.tab as MusicSourceTab);
        if (button.dataset.tab === 'upload') this.chooseFile();
      });
    });
    this.renderSource();
    this.unsubscribe = this.audio.subscribe(() => this.sync());
  }

  public getElement(): HTMLElement { return this.element; }
  public getActiveSource(): MusicSourceTab { return this.activeSource; }

  public setActiveSource(source: MusicSourceTab): void {
    if (source === this.activeSource) return;
    this.provider?.destroy();
    this.provider = undefined;
    this.audio.stopAll();
    this.activeSource = source;
    this.onSourceChange?.(source);
    this.renderSource();
  }

  public openFile(file: File): void {
    this.setActiveSource('upload');
    void this.audio.loadAudioFile(file);
  }

  public toggleMic(): void {
    if (this.audio.getMode() === 'microphone') this.audio.stopMicrophone();
    else void this.audio.startMicrophone();
  }

  public chooseFile(): void {
    this.content.querySelector<HTMLInputElement>('#lib-file-input')?.click();
  }

  private renderSource(): void {
    this.element.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.tab === this.activeSource));
    });
    this.trackButtons = [];
    this.lastTrackId = '';
    this.content.replaceChildren();
    switch (this.activeSource) {
      case 'crate':
        this.renderTracks();
        break;
      case 'apple-music':
        this.provider = new AppleMusicPanel(this.content, this.audio);
        break;
      case 'spotify':
        this.provider = new SpotifyPanel(this.content, this.spotifyPlayer);
        break;
      case 'upload':
        this.content.innerHTML = `
          <input type="file" id="lib-file-input" accept="audio/*,.flac,.m4a,.ogg,.wav" hidden>
          <button id="upload-dropzone" class="source-action">
            ${icon(FileAudio2, 28)}<strong>Choose an audio file</strong><span>or drop it anywhere in the studio</span>
          </button>
          <p class="source-help">Your file plays on this device.</p>`;
        this.content.querySelector('#upload-dropzone')!.addEventListener('click', () => this.chooseFile());
        this.content.querySelector<HTMLInputElement>('#lib-file-input')!.addEventListener('change', e => {
          const input = e.currentTarget as HTMLInputElement;
          if (input.files?.length) this.openFile(input.files[0]);
          input.value = '';
        });
        break;
      case 'mic':
        this.content.innerHTML = `
          <button id="lib-btn-mic" class="source-action"></button>
          <meter id="mic-vu-level" min="0" max="1" value="0" aria-label="Microphone level"></meter>
          <p class="source-help">Sound stays on this device. Changing sources turns the microphone off.</p>`;
        this.content.querySelector('#lib-btn-mic')!.addEventListener('click', () => this.toggleMic());
        break;
    }
    this.sync();
  }

  private renderTracks(): void {
    const tracks = DemoAudioGenerator.TRACKS;
    const categories = [...new Set(tracks.map(track => track.category))];
    this.content.innerHTML = `
      <div class="library-tools">
        <label class="library-search">${icon(Search, 16)}
          <input type="search" id="lib-search-input" aria-label="Search by track, genre or tempo" placeholder="Search ${tracks.length} tracks" autocomplete="off">
        </label>
        <label class="track-filter" title="Filter by genre">${icon(ListFilter)}
          <select aria-label="Filter by genre">
            <option value="">All genres</option>
            ${categories.map(c => `<option value="${c}">${c[0].toUpperCase() + c.slice(1)}</option>`).join('')}
          </select>
        </label>
      </div>
      <div class="library-list custom-scrollbar">
        ${tracks.map(track => `
          <button class="btn-track-card track-row" data-track="${track.id}">
            ${cover(track)}
            <span class="track-copy"><strong>${track.name}</strong><small>${track.genre}</small></span>
            <span class="track-tempo">${track.bpm}<small>BPM</small></span>
            <span class="track-play">${icon(Play, 16, true)}</span>
            <span class="track-pause">${icon(Pause, 16, true)}</span>
            <span class="track-active">${icon(AudioLines, 18)}</span>
          </button>`).join('')}
        <div id="no-tracks" role="status" hidden>No tracks found.<button>${icon(X, 14)} Clear filters</button></div>
      </div>`;

    this.trackButtons = [...this.content.querySelectorAll<HTMLButtonElement>('.btn-track-card')];
    this.trackButtons.forEach(button => button.addEventListener('click', () => {
      const id = button.dataset.track!;
      if (id === this.audio.getActiveTrackId()) this.audio.togglePlayPause();
      else this.audio.playDemoTrack(id);
    }));

    const search = this.content.querySelector<HTMLInputElement>('#lib-search-input')!;
    const filter = this.content.querySelector('select')!;
    const empty = this.content.querySelector<HTMLElement>('#no-tracks')!;
    const applyFilter = () => {
      const query = search.value.trim().toLowerCase();
      let count = 0;
      this.trackButtons.forEach((button, index) => {
        const track = tracks[index];
        const matches = [track.name, track.genre, track.category, track.description, `${track.bpm} bpm`]
          .some(value => value.toLowerCase().includes(query));
        button.hidden = !matches || (!!filter.value && track.category !== filter.value);
        if (!button.hidden) count++;
      });
      filter.parentElement!.classList.toggle('filtered', !!filter.value);
      filter.parentElement!.title = filter.selectedOptions[0].text;
      empty.hidden = count > 0;
    };
    search.addEventListener('input', applyFilter);
    filter.addEventListener('change', applyFilter);
    empty.querySelector('button')!.addEventListener('click', () => {
      search.value = filter.value = '';
      applyFilter();
      search.focus();
    });
  }

  private sync(): void {
    const error = this.audio.getPlaybackError();
    const notice = this.element.querySelector<HTMLElement>('.source-error')!;
    notice.hidden = !error;
    notice.textContent = error || '';
    if (this.activeSource === 'mic') {
      const live = this.audio.isMicrophoneActive();
      const pending = this.audio.getMode() === 'microphone' && !live;
      const action = this.content.querySelector<HTMLButtonElement>('#lib-btn-mic')!;
      action.setAttribute('aria-pressed', String(live));
      action.innerHTML = `${icon(live || pending ? MicOff : Mic, 28)}
        <strong>${live ? 'Stop microphone' : pending ? 'Cancel request' : 'Start microphone'}</strong>
        <span>${live ? 'Listening' : pending ? 'Waiting for permission' : 'Sing, speak or play an instrument'}</span>`;
      this.content.querySelector<HTMLMeterElement>('meter')!.hidden = !live;
    } else if (this.activeSource === 'upload') {
      const name = this.audio.getLoadedFileName();
      this.content.querySelector('strong')!.textContent = name || 'Choose an audio file';
      this.content.querySelector('span')!.textContent = name ? 'Choose another file' : 'or drop it anywhere in the studio';
    } else if (this.activeSource === 'crate') {
      const id = this.audio.getActiveTrackId();
      this.trackButtons.forEach((button, i) => {
        const selected = button.dataset.track === id;
        const playing = selected && this.audio.getIsPlaying();
        button.setAttribute('aria-pressed', String(selected));
        button.setAttribute('aria-label', `${playing ? 'Pause' : 'Play'} ${DemoAudioGenerator.TRACKS[i].name}`);
        button.classList.toggle('playing', playing);
        if (selected && id !== this.lastTrackId && !button.hidden && button.isConnected) {
          button.scrollIntoView({ block: 'nearest' });
        }
      });
      this.lastTrackId = id;
    }
  }

  public destroy(): void {
    this.provider?.destroy();
    this.unsubscribe();
  }
}
