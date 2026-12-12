import { describe, expect, it } from 'vitest';
import { spotifyPath } from './SpotifyConnector';

describe('Spotify share links', () => {
  it('keeps only the Spotify item and discards personal sharing parameters', () => {
    const id = '1eyzqe2QqGZUmfcPZtrIyt';
    expect(spotifyPath(`https://open.spotify.com/intl-fr/track/${id}?si=private`)).toBe(`track/${id}`);
    expect(spotifyPath(`spotify:album:${id}`)).toBe(`album/${id}`);
    expect(spotifyPath(`https://open.spotify.com/playlist/${id}?si=private&pt=private`)).toBe(`playlist/${id}`);
  });

  it('never turns Apple identifiers or links to other sites into a Spotify player', () => {
    expect(spotifyPath('spotify:track:1674217008')).toBeNull();
    expect(spotifyPath('https://open.spotify.com.example.org/track/1eyzqe2QqGZUmfcPZtrIyt')).toBeNull();
    expect(spotifyPath('https://music.apple.com/us/song/1674217008')).toBeNull();
  });
});
