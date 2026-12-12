import { ArrowUpRight, Check, ChevronRight, Headphones, Search } from 'lucide';
import { spotifyPath, spotifyPicks } from '../audio/connectors/SpotifyConnector';
import { icon } from './elements';

export class SpotifyPanel {
  constructor(private root: HTMLElement, private player: HTMLElement) {
    root.innerHTML = `
      <form class="flex flex-col gap-1" role="search" aria-label="Spotify">
        <div class="library-tools">
          <label class="library-search">${icon(Search, 16)}
            <input type="search" id="spotify-search-input" placeholder="Filter picks or paste link"
              aria-label="Filter picks or paste a Spotify link" autocomplete="off" autocapitalize="off" spellcheck="false" />
          </label>
        </div>
        <button hidden type="submit" class="glass-btn rounded-lg min-h-10 text-[13px] font-semibold"></button>
        <p role="status" class="text-xs leading-relaxed text-slate-300 empty:hidden"></p>
        <a target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 min-h-8 text-xs text-cyan-300">
          Search all of Spotify ${icon(ArrowUpRight, 14)}
        </a>
      </form>
      <p class="text-xs leading-relaxed text-slate-400">
        Spotify plays separately from the visuals. Its player can set
        <a href="https://www.spotify.com/legal/cookies-policy/" target="_blank" rel="noopener noreferrer" class="underline">cookies</a>.
        <button class="about-button underline" aria-haspopup="dialog">Privacy and terms</button>
      </p>
      <div class="library-list custom-scrollbar" id="spotify-track-list">
        ${spotifyPicks.map((track, i) => `
          <button type="button" class="btn-spotify-track-card track-row" data-track="${track.id}"
            aria-label="Load ${track.title} by ${track.artist} in the Spotify player" aria-pressed="false">
            <span class="text-slate-400 tabular-nums text-xs">${String(i + 1).padStart(2, '0')}</span>
            <span class="track-copy"><strong>${track.title}</strong><small>${track.artist}</small></span>
            <span>${icon(ChevronRight, 16)}</span>
          </button>`).join('')}
      </div>`;

    player.innerHTML = `
      <p class="h-20 flex items-center justify-center gap-2 text-[13px] text-slate-300">
        ${icon(Headphones)} Choose a song to load Spotify
      </p>`;

    const form = root.querySelector('form')!;
    const input = form.querySelector('input')!;
    const submit = form.querySelector('button')!;
    const status = form.querySelector('p')!;
    const search = form.querySelector('a')!;
    const rows = [...root.querySelectorAll<HTMLButtonElement>('.btn-spotify-track-card')];

    const load = (path: string) => {
      const frame = document.createElement('iframe');
      frame.title = 'Spotify player';
      frame.src = `https://open.spotify.com/embed/${path}`;
      frame.width = '100%';
      frame.height = '80';
      frame.className = 'block rounded-xl border-0';
      frame.allow = 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture';
      frame.allowFullscreen = true;
      player.replaceChildren(frame);
      rows.forEach(row => {
        const selected = path === `track/${row.dataset.track}`;
        row.setAttribute('aria-pressed', String(selected));
        row.lastElementChild!.innerHTML = icon(selected ? Check : ChevronRight, 16);
      });
      const link = document.createElement('a');
      link.href = `https://open.spotify.com/${path}`;
      link.textContent = 'open in Spotify';
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.className = 'underline underline-offset-2';
      status.replaceChildren('Play below or ', link, '.');
    };

    const filter = () => {
      const q = input.value.trim();
      const path = spotifyPath(q);
      const isLink = Boolean(path) || /^(?:https?:|spotify:|open\.spotify\.com|spotify\.link)/i.test(q);
      submit.hidden = !path;
      if (path) submit.textContent = `Load ${path.split('/')[0]} in player`;
      search.hidden = isLink;
      search.href = `https://open.spotify.com/search/${isLink ? '' : encodeURIComponent(q)}`;
      rows.forEach((row, i) => {
        const track = spotifyPicks[i];
        row.hidden = isLink || !`${track.title} ${track.artist}`.toLowerCase().includes(q.toLowerCase());
      });
      status.textContent = isLink && !path ? 'Use an open.spotify.com link for a track, album or playlist.'
        : !isLink && rows.every(row => row.hidden) ? 'No matching picks. Find a song on Spotify and paste its link here.' : '';
    };

    rows.forEach(row => row.addEventListener('click', () => load(`track/${row.dataset.track}`)));
    input.addEventListener('input', filter);
    form.addEventListener('submit', event => {
      event.preventDefault();
      const path = spotifyPath(input.value);
      if (path) {
        input.value = '';
        filter();
        load(path);
        input.blur();
      } else if (input.value.trim()) rows.find(row => !row.hidden)?.click();
    });
    filter();
  }

  public destroy(): void {
    this.player.replaceChildren();
    this.root.replaceChildren();
  }
}
