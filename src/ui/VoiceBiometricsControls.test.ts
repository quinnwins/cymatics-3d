import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { VoiceBiometricsControls } from './VoiceBiometricsControls';
import { AudioEngine } from '../audio/AudioEngine';
import { VisualizerEngine } from '../visualizer/VisualizerEngine';

describe('VoiceBiometricsControls UI Component', () => {
  let audioEngine: AudioEngine;
  let visualizer: VisualizerEngine;
  let controls: VoiceBiometricsControls;

  beforeEach(() => {
    audioEngine = new AudioEngine();
    visualizer = {
      vocalBiometricsLab: {
        setTherapyActive: vi.fn(),
      },
    } as unknown as VisualizerEngine;

    controls = new VoiceBiometricsControls(audioEngine, visualizer);
  });

  afterEach(() => {
    controls.dispose();
  });

  it('cancels a pending microphone request when a simulated voice is selected', () => {
    const stopMicrophone = vi.fn();
    const setProfile = vi.fn();
    audioEngine.voiceBiometrics = {
      getIsLiveMic: () => false,
      getActiveProfile: () => ({ id: 'bel-canto' }),
      stopMicrophone, setProfile,
    } as unknown as typeof audioEngine.voiceBiometrics;
    audioEngine.setMode('microphone');
    stopMicrophone.mockClear();
    const preset = controls.getElement().querySelector<HTMLSelectElement>('#voice-preset-select')!;
    preset.value = 'grounded-chest';
    preset.dispatchEvent(new Event('change'));
    expect(stopMicrophone).toHaveBeenCalledOnce();
    expect(audioEngine.getMode()).not.toBe('microphone');
    expect(setProfile).toHaveBeenCalledWith('grounded-chest');
  });

  it('starts with sample controls visible and the microphone off', () => {
    const el = controls.getElement();
    expect(el.querySelector<HTMLElement>('#voice-samples')!.hidden).toBe(false);
    expect(el.querySelector<HTMLElement>('#voice-match')!.hidden).toBe(true);
    expect(audioEngine.isMicrophoneActive()).toBe(false);
  });

  it('switches to pitch matching without requesting microphone access', () => {
    const el = controls.getElement();
    const request = vi.spyOn(audioEngine, 'startVoiceBiometrics');
    el.querySelector<HTMLButtonElement>('#tab-pitch-match')!.click();
    expect(el.querySelector<HTMLElement>('#voice-match')!.hidden).toBe(false);
    expect(el.querySelector<HTMLElement>('#voice-samples')!.hidden).toBe(true);
    expect(request).not.toHaveBeenCalled();
  });

  it('selects different target notes in pitch match mode', () => {
    const el = controls.getElement();
    el.querySelector<HTMLButtonElement>('#tab-pitch-match')!.click();
    const notes = el.querySelectorAll<HTMLButtonElement>('.btn-target-note');
    notes[3].click();
    expect(notes[3].getAttribute('aria-pressed')).toBe('true');
    expect(notes[2].getAttribute('aria-pressed')).toBe('false');
  });

  it('turns off the microphone indicator when the main player stops', () => {
    let live = true;
    audioEngine.voiceBiometrics = {
      getIsLiveMic: () => live,
      getVuLevels: () => ({ vuRms: 0.5 }),
      getActiveProfile: () => ({ id: 'bel-canto' }),
      stopMicrophone: () => { live = false; },
    } as unknown as typeof audioEngine.voiceBiometrics;
    audioEngine.notifyChange();
    const meter = controls.getElement().querySelector<HTMLMeterElement>('#voice-level')!;
    expect(meter.hidden).toBe(false);
    audioEngine.stopAll();
    expect(meter.hidden).toBe(true);
    expect(meter.value).toBe(0);
  });
});
