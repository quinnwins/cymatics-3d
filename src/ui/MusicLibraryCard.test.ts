import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioEngine } from '../audio/AudioEngine';
import { MusicLibraryCard } from './MusicLibraryCard';

describe('Music sources', () => {
  let audio: AudioEngine;
  let card: MusicLibraryCard;
  let player: HTMLElement;
  const song = {
    trackId: 1674217008, trackName: 'Midnight City', artistName: 'M83',
    previewUrl: 'https://audio-ssl.itunes.apple.com/preview.m4a',
    trackViewUrl: 'https://music.apple.com/us/song/1674217008',
  };

  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ results: [song] }) }));
    audio = new AudioEngine();
    player = document.createElement('div');
    card = new MusicLibraryCard(audio, undefined, undefined, player);
  });

  afterEach(() => {
    card.destroy();
    vi.unstubAllGlobals();
  });

  it('starts locally and only contacts the catalog after selection', async () => {
    const el = card.getElement();
    expect(el.querySelectorAll('.btn-track-card').length).toBe(15);
    expect(fetch).not.toHaveBeenCalled();
    el.querySelector<HTMLButtonElement>('#tab-source-apple')!.click();
    await vi.waitFor(() => expect(el.querySelector('.btn-apple-track-card')).not.toBeNull());
    expect(fetch).toHaveBeenCalledTimes(1);
    const play = vi.spyOn(audio, 'loadStreamTrack').mockResolvedValue(undefined);
    el.querySelector<HTMLButtonElement>('.btn-apple-track-card')!.click();
    expect(play.mock.calls[0][0]).toMatchObject({ source: 'apple-music', appleMusicId: '1674217008' });
  });

  it('opens Spotify in its own player and removes the player on source change', () => {
    const el = card.getElement();
    card.setActiveSource('spotify');
    expect(player.querySelector('iframe')).toBeNull();
    const play = vi.spyOn(audio, 'loadStreamTrack');
    el.querySelector<HTMLButtonElement>('.btn-spotify-track-card')!.click();
    expect(player.querySelector('iframe')?.src).toMatch(/^https:\/\/open\.spotify\.com\/embed\/track\//);
    expect(play).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    card.setActiveSource('upload');
    expect(player.querySelector('iframe')).toBeNull();
  });

  it('filters procedural tracks without changing selection', () => {
    const el = card.getElement();
    const query = el.querySelector<HTMLInputElement>('#lib-search-input')!;
    query.value = 'Quantum';
    query.dispatchEvent(new Event('input'));
    const visible = el.querySelectorAll('.btn-track-card:not([hidden])');
    expect(visible).toHaveLength(1);
    expect(visible[0].textContent).toContain('Quantum');
    expect(audio.getActiveTrackId()).toBe('cosmic-odyssey');
  });

  it('shows the local file name safely and uses the shared playback controls', () => {
    const name = '<img src=x>.mp3';
    vi.spyOn(audio, 'getLoadedFileName').mockReturnValue(name);
    card.setActiveSource('upload');
    const dropzone = card.getElement().querySelector('#upload-dropzone')!;
    expect(dropzone.textContent).toContain(name);
    expect(dropzone.querySelector('img')).toBeNull();
  });

  it('stops audio when changing sources and waits for a separate gesture to use the microphone', () => {
    const stop = vi.spyOn(audio, 'stopAll');
    const listen = vi.spyOn(audio, 'startMicrophone');
    for (const source of ['apple-music','spotify','upload','mic','crate'] as const) {
      card.setActiveSource(source);
      expect(card.getActiveSource()).toBe(source);
    }
    expect(stop).toHaveBeenCalledTimes(5);
    expect(listen).not.toHaveBeenCalled();
  });
});
