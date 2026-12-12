import type { StreamingTrack } from './types';

// Request current titles, store links and previews together, only when the tab opens.
const picks = [
  1440870375, 1674217008, 1499378607, 1533984393, 571977598,
  1465829317, 697061014, 1789601140, 617154366,
];

type StoreSong = {
  trackId: number;
  trackName: string;
  artistName: string;
  collectionName: string;
  trackTimeMillis: number;
  artworkUrl100?: string;
  previewUrl?: string;
  trackViewUrl: string;
  primaryGenreName?: string;
};

type MusicKitInstance = {
  authorize(): Promise<string>;
  api: {
    music(path: string): Promise<{
      data: { data: Array<{ attributes: { playParams?: { catalogId?: string } } }> };
    }>;
  };
};

export type AppleTrack = StreamingTrack & { appleMusicId: string; storeUrl: string };

export class AppleMusicConnector {
  public readonly serviceName = 'apple-music';

  public searchTracks(query: string, limit = 20, signal?: AbortSignal): Promise<AppleTrack[]> {
    const term = query.trim();
    return term
      ? this.catalog('search', { term, entity: 'song', limit: String(limit) }, signal)
      : this.catalog('lookup', { id: picks.join(',') }, signal);
  }

  // A text search can return a remix or a different artist's cover first.
  public async resolveFreshPreviewUrl(track: StreamingTrack): Promise<string | undefined> {
    if (!track.appleMusicId) return;
    const songs = await this.catalog('lookup', { id: track.appleMusicId });
    return songs.find(song => song.appleMusicId === track.appleMusicId)?.previewUrl;
  }

  private async catalog(endpoint: string, params: Record<string, string>, signal?: AbortSignal): Promise<AppleTrack[]> {
    const query = new URLSearchParams({ ...params, country: 'us' });
    const response = await fetch(`https://itunes.apple.com/${endpoint}?${query}`, { signal });
    if (!response.ok) throw new Error(`Apple Music returned ${response.status}`);
    const { results }: { results: StoreSong[] } = await response.json();
    return results.flatMap(item => {
      if (!item.previewUrl || !/^https:\/\/(music|itunes)\.apple\.com\//.test(item.trackViewUrl)) return [];
      const link = new URL(item.trackViewUrl);
      link.searchParams.set('app', 'itunes');
      return [{
        id: `apple-${item.trackId}`,
        appleMusicId: String(item.trackId),
        source: this.serviceName,
        artist: item.artistName,
        title: item.trackName,
        album: item.collectionName,
        genre: item.primaryGenreName,
        artworkUrl: item.artworkUrl100 ?? '',
        durationMs: item.trackTimeMillis,
        previewUrl: item.previewUrl,
        storeUrl: link.href,
        hasDirectAudio: true,
      }];
    });
  }

  // The host may configure MusicKit. The public catalog never needs credentials.
  public get musicKit(): MusicKitInstance | undefined {
    const kit = (window as Window & { MusicKit?: { getInstance(): MusicKitInstance } }).MusicKit;
    return kit?.getInstance();
  }

  public async librarySongs(signal: AbortSignal): Promise<AppleTrack[]> {
    const music = this.musicKit!;
    await music.authorize();
    signal.throwIfAborted();
    const { data } = await music.api.music('v1/me/library/songs?limit=25');
    const ids = data.data.map(song => song.attributes.playParams?.catalogId).filter(Boolean);
    return ids.length ? this.catalog('lookup', { id: ids.join(',') }, signal) : [];
  }
}
