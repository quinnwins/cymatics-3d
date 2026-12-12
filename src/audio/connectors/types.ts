/** A provider preview can be played directly, separately from the Web Audio graph. */
export interface StreamingTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  artworkUrl: string;
  durationMs: number;
  previewUrl?: string;
  appleMusicId?: string;
  storeUrl?: string;
  source: 'apple-music';
  genre?: string;
  hasDirectAudio: boolean;
}
