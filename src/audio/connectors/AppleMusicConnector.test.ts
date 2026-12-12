import { describe, it, expect, vi, afterEach } from 'vitest';
import { AppleMusicConnector } from './AppleMusicConnector';

const song = {
  trackId: 1674217008,
  trackName: 'Midnight City',
  artistName: 'M83',
  collectionName: 'Hurry Up, We’re Dreaming',
  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/100x100bb.jpg',
  trackTimeMillis: 243280,
  trackViewUrl: 'https://music.apple.com/us/album/midnight-city/1674216738?i=1674217008',
  previewUrl: 'https://audio-ssl.itunes.apple.com/preview.m4a',
};

describe('Apple Music catalog', () => {
  const connector = new AppleMusicConnector();
  afterEach(() => vi.unstubAllGlobals());

  it('returns matching track details and preview for an encoded search', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ results: [song] })));
    const [track] = await connector.searchTracks('M83 & Friends', 10);
    const request = new URL(vi.mocked(fetch).mock.calls[0][0] as string);
    expect(request.searchParams.get('term')).toBe('M83 & Friends');
    expect(request.searchParams.get('limit')).toBe('10');
    expect(track).toMatchObject({
      id: 'apple-1674217008', source: 'apple-music', title: song.trackName,
      artist: song.artistName, artworkUrl: song.artworkUrl100, previewUrl: song.previewUrl,
    });
    expect(new URL(track.storeUrl).searchParams.get('i')).toBe(track.appleMusicId);
  });

  it('loads the current preview for a quick pick by Apple ID', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ results: [song] })));
    const [track] = await connector.searchTracks('');
    const url = new URL(vi.mocked(fetch).mock.calls[0][0] as string);
    expect(url.searchParams.get('id')?.split(',')).toContain(track.appleMusicId);
    expect(track.previewUrl).toBe(song.previewUrl);
  });

  it('distinguishes a failed catalog request from a search with no results', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(Response.json({ results: [] })));
    await expect(connector.searchTracks('M83')).rejects.toThrow('offline');
    expect(await connector.searchTracks('No match')).toEqual([]);
  });

  it('requests private library access only on demand and never saves a token', async () => {
    const music = {
      authorize: vi.fn().mockResolvedValue('example'),
      api: { music: vi.fn().mockResolvedValue({
        data: { data: [{ attributes: { playParams: { catalogId: String(song.trackId) } } }] },
      }) },
    };
    vi.stubGlobal('MusicKit', { getInstance: () => music });
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() => Promise.resolve(Response.json({ results: [song] }))));
    const storage = vi.spyOn(Storage.prototype, 'setItem');
    try {
      await connector.searchTracks('');
      expect(music.authorize).not.toHaveBeenCalled();
      const [track] = await connector.librarySongs(new AbortController().signal);
      expect(music.authorize).toHaveBeenCalledOnce();
      expect(track.appleMusicId).toBe(String(song.trackId));
      expect(storage).not.toHaveBeenCalled();
    } finally {
      storage.mockRestore();
    }
  });
});
