import { ArrowUpRight, Library, Pause, Play, Search } from 'lucide';
import type { AudioEngine } from '../audio/AudioEngine';
import { AppleMusicConnector, type AppleTrack } from '../audio/connectors/AppleMusicConnector';
import { icon } from './elements';

export class AppleMusicPanel {
  private connector = new AppleMusicConnector();
  private search: HTMLInputElement;
  private library: HTMLButtonElement;
  private status: HTMLElement;
  private list: HTMLElement;
  private offer: HTMLAnchorElement;
  private request?: AbortController;
  private timer?: number;
  private unsubscribe: () => void;
  private tracks: AppleTrack[] = [];

  constructor(root: HTMLElement, private audio: AudioEngine) {
    root.innerHTML = `
      <div class="library-tools">
        <label class="library-search">${icon(Search, 16)}
          <input id="apple-search-input" type="search" placeholder="Search Apple Music" aria-label="Search Apple Music" autocomplete="off">
        </label>
        <button id="apple-library" aria-label="My Apple Music library" title="My Apple Music library"
          aria-pressed="false" class="glass-btn shrink-0 rounded-lg p-2">${icon(Library)}</button>
      </div>
      <p class="text-xs text-slate-400">Previews provided courtesy of iTunes. The animation runs separately.</p>
      <div role="status" class="text-xs text-slate-400"></div>
      <div class="library-list custom-scrollbar"></div>
      <a id="apple-store" target="_blank" rel="noopener noreferrer"
        class="flex shrink-0 items-center justify-between gap-2 border-t border-white/10 pt-2" hidden>
        <span class="track-copy"><strong></strong><small></small></span>
        <img src="./itunes.svg" width="106" height="31" class="shrink-0" alt="Get it on the iTunes Store">
      </a>`;
    this.search = root.querySelector('#apple-search-input')!;
    this.library = root.querySelector('#apple-library')!;
    this.status = root.querySelector('[role="status"]')!;
    this.list = root.querySelector('.library-list')!;
    this.offer = root.querySelector('#apple-store')!;
    this.library.hidden = !this.connector.musicKit;
    this.library.addEventListener('click', () => {
      this.search.value = '';
      this.load(this.library.getAttribute('aria-pressed') !== 'true');
    });
    this.search.addEventListener('input', () => this.load(false, 450));
    this.search.addEventListener('keydown', e => {
      if (e.key === 'Enter') this.load();
    });
    this.unsubscribe = audio.subscribe(() => this.syncPlayback());
    this.load();
  }

  private load(library = false, delay = 0): void {
    window.clearTimeout(this.timer);
    this.request?.abort();
    this.request = new AbortController();
    const { signal } = this.request;
    const query = this.search.value.trim();
    this.library.setAttribute('aria-pressed', String(library));
    this.library.classList.toggle('glass-btn-active', library);
    this.list.replaceChildren();
    this.tracks = [];
    this.syncPlayback();
    this.status.textContent = query ? 'Searching…' : 'Loading songs…';

    const fetchSongs = async () => {
      try {
        const tracks = library
          ? await this.connector.librarySongs(signal)
          : await this.connector.searchTracks(query, 20, signal);
        if (signal.aborted) return;
        this.tracks = tracks;
        this.status.textContent = tracks.length
          ? library ? 'My library' : query ? `${tracks.length} ${tracks.length === 1 ? 'result' : 'results'}` : 'Quick picks'
          : library ? 'No previews available in your library.' : 'No previews found. Try another song or artist.';
        this.list.replaceChildren(...tracks.map(track => this.row(track)));
        this.list.scrollTop = 0;
        this.syncPlayback();
      } catch {
        if (signal.aborted) return;
        this.status.textContent = library ? 'Couldn’t open your library. ' : 'Couldn’t reach Apple Music. ';
        const retry = document.createElement('button');
        retry.className = 'py-1 text-cyan-300 underline underline-offset-2';
        retry.textContent = 'Try again';
        retry.addEventListener('click', () => this.load(library));
        this.status.append(retry);
      }
    };

    if (delay && query) this.timer = window.setTimeout(fetchSongs, delay);
    else void fetchSongs();
  }

  private row(track: AppleTrack): HTMLElement {
    const row = document.createElement('div');
    row.className = 'flex items-center gap-1';
    row.innerHTML = `
      <button class="btn-apple-track-card track-row min-w-0 flex-1">
        <img class="cover" width="40" height="40" alt="" loading="lazy">
        <span class="track-copy"><strong></strong><small></small></span>
        <span class="preview-icon"></span>
      </button>
      <a class="grid w-8 h-10 shrink-0 place-items-center rounded-lg text-slate-400 hover:text-white"
        target="_blank" rel="noopener noreferrer">${icon(ArrowUpRight, 16)}</a>`;
    const button = row.querySelector('button')!;
    button.dataset.streamId = track.id;
    button.title = `${track.title} — ${track.artist}`;
    if (track.artworkUrl) button.querySelector('img')!.src = track.artworkUrl;
    button.querySelector('strong')!.textContent = track.title;
    button.querySelector('small')!.textContent = track.artist;
    button.addEventListener('click', () => {
      if (this.audio.getActiveStreamingTrack()?.id === track.id) this.audio.togglePlayPause();
      else void this.audio.loadStreamTrack(track, song => this.connector.resolveFreshPreviewUrl(song));
    });
    const link = row.querySelector('a')!;
    link.href = track.storeUrl;
    link.title = `Open ${track.title} by ${track.artist} in the iTunes Store`;
    link.setAttribute('aria-label', link.title);
    return row;
  }

  private syncPlayback(): void {
    const active = this.audio.getActiveStreamingTrack();
    const featured = active ?? this.tracks[0];
    this.offer.hidden = !featured?.storeUrl;
    if (featured?.storeUrl && this.offer.href !== featured.storeUrl) {
      this.offer.href = featured.storeUrl;
      this.offer.querySelector('strong')!.textContent = featured.title;
      this.offer.querySelector('small')!.textContent = featured.artist;
    }
    this.list.querySelectorAll<HTMLButtonElement>('.btn-apple-track-card').forEach(button => {
      const selected = button.dataset.streamId === active?.id;
      const playing = selected && this.audio.getIsPlaying();
      const label = `${playing ? 'Pause' : 'Preview'} ${button.title}`;
      button.setAttribute('aria-pressed', String(selected));
      if (button.getAttribute('aria-label') !== label) {
        button.setAttribute('aria-label', label);
        button.querySelector('.preview-icon')!.innerHTML = icon(playing ? Pause : Play, 15, true);
      }
    });
  }

  public destroy(): void {
    window.clearTimeout(this.timer);
    this.request?.abort();
    this.unsubscribe();
  }
}
