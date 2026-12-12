import type { VisualizerEngine } from './VisualizerEngine';
import type { AudioEngine } from '../audio/AudioEngine';
import type { PresentationTourHUD, TourStep } from '../ui/PresentationTourHUD';
import type { EngineMode } from '../ui/Header';

type Chapter = TourStep & { mode: EngineMode; pitch?: number };

export class PresentationTourEngine {
  private currentStepIndex = 0;
  private isRunning = false;
  private isPaused = false;
  private timer?: number;
  private deadline = 0;
  private remainingMs = 0;
  private resumeAudio?: () => void;

  public static readonly TOUR_STEPS: Chapter[] = [
    {
      id: 'music-space', chapterNumber: 1, mode: 'music', badge: 'Music Studio',
      title: 'Music in motion',
      subtitle: 'Listen for the bass in Cosmic Odyssey. Watch how the shape changes with each pulse.',
      durationMs: 14000,
    },
    {
      id: 'cymatics-lab', chapterNumber: 2, mode: 'frequency', badge: 'Frequencies', pitch: 118,
      title: 'A single tone',
      subtitle: 'With one steady pitch, the pattern settles. Look for places where the particles gather.',
      durationMs: 14000,
    },
    {
      id: 'bio-acoustics', chapterNumber: 3, mode: 'bio', badge: 'Bioacoustics', pitch: 240,
      title: 'A closer look',
      subtitle: 'Follow the outline of the model. Its motion is exaggerated to make small changes easier to see.',
      durationMs: 14000,
    },
    {
      id: 'cancer-therapy', chapterNumber: 4, mode: 'therapy', badge: 'Sound therapy', pitch: 118,
      title: 'Overlapping waves',
      subtitle: 'The bright and dark bands illustrate where waves reinforce or cancel each other.',
      durationMs: 16000,
    },
    {
      id: 'voice-biometrics', chapterNumber: 5, mode: 'voice', badge: 'Voice studio', pitch: 220,
      title: 'The shape of a voice',
      subtitle: 'The voice model uses a sample profile. Your microphone stays off during the tour.',
      durationMs: 14000,
    },
    {
      id: 'nobel-mechanogenomics', chapterNumber: 6, mode: 'nobel', badge: 'Research concepts', pitch: 432,
      title: 'Inside the model',
      subtitle: 'Follow the strands inside the sphere. The colors help distinguish overlapping layers.',
      durationMs: 16000,
    },
    {
      id: 'nobel-viral-senolytic', chapterNumber: 7, mode: 'nobel', badge: 'Research concepts', pitch: 185,
      title: 'A faceted surface',
      subtitle: 'Compare the flat faces of this shell with the fluid shape in Music Studio. Drag to see another angle.',
      durationMs: 16000,
    },
  ];

  constructor(
    private visualizer: VisualizerEngine,
    private audioEngine: AudioEngine,
    private hud: PresentationTourHUD,
    private onModeChangeCallback: (mode: EngineMode) => void
  ) {}

  public startTour(): void {
    if (this.isRunning) return;
    this.isRunning = true;
    this.isPaused = false;
    this.currentStepIndex = 0;
    this.hud.setVisible(true);
    window.addEventListener('keydown', this.handleKey);
    document.addEventListener('visibilitychange', this.pauseWhenHidden);
    this.executeCurrentStep();
  }

  public stopTour(): void {
    if (!this.isRunning) return;
    this.isRunning = false;
    this.resumeAudio = undefined;
    window.clearTimeout(this.timer);
    window.removeEventListener('keydown', this.handleKey);
    document.removeEventListener('visibilitychange', this.pauseWhenHidden);
    this.audioEngine.stopAll();
    this.hud.setVisible(false);
  }

  public getIsRunning(): boolean { return this.isRunning; }

  public nextStep(): void {
    if (!this.isRunning) return;
    if (++this.currentStepIndex === PresentationTourEngine.TOUR_STEPS.length) this.stopTour();
    else this.executeCurrentStep();
  }

  public prevStep(): void {
    if (!this.isRunning || !this.currentStepIndex) return;
    this.currentStepIndex--;
    this.executeCurrentStep();
  }

  public togglePause(): void {
    if (!this.isRunning) return;
    this.isPaused = !this.isPaused;
    this.hud.setPaused(this.isPaused);
    if (this.isPaused) {
      window.clearTimeout(this.timer);
      this.remainingMs = Math.max(0, this.deadline - performance.now());
      if (this.audioEngine.getIsPlaying()) {
        this.audioEngine.togglePlayPause();
        this.resumeAudio = () => this.audioEngine.togglePlayPause();
      }
    } else {
      if (!this.audioEngine.getIsPlaying()) this.resumeAudio?.();
      this.resumeAudio = undefined;
      this.scheduleNextStep();
    }
  }

  private pauseWhenHidden = (): void => {
    if (document.hidden && !this.isPaused) this.togglePause();
  };

  private handleKey = (e: KeyboardEvent): void => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
    const target = e.target instanceof Element ? e.target : null;
    if (target?.closest('dialog,[role="menu"]')) return;
    if (e.key === 'Escape') this.stopTour();
    else if (target?.closest('input,textarea,select,[contenteditable]')) return;
    else if (e.key === 'ArrowLeft') this.prevStep();
    else if (e.key === 'ArrowRight') this.nextStep();
    else if ((e.code === 'Space' || e.key === ' ') && !target?.closest('button,a,summary')) this.togglePause();
    else return;
    e.preventDefault();
  };

  private executeCurrentStep(): void {
    window.clearTimeout(this.timer);
    const steps = PresentationTourEngine.TOUR_STEPS;
    const step = steps[this.currentStepIndex];
    if (step.mode === 'nobel') {
      this.visualizer.nobelDiscoveryLab.setFrontier(step.id === 'nobel-mechanogenomics' ? 'mechanogenomics' : 'viral-shatter');
    }
    // The studio switch stops the outgoing source and mounts the correct scene.
    this.onModeChangeCallback(step.mode);
    if (step.mode === 'frequency') {
      window.dispatchEvent(new CustomEvent('frequency-changed', {
        detail: { frequency: step.pitch, source: 'tour' },
      }));
    }
    this.hud.renderStep(step, steps.length);
    this.remainingMs = step.durationMs;
    const play = () => {
      if (step.pitch) this.audioEngine.playFrequency(step.pitch);
      else this.audioEngine.playDemoTrack('cosmic-odyssey');
    };
    if (this.isPaused) {
      // Back and Next still change the visual, but don't restart a paused tour.
      this.resumeAudio = play;
    } else {
      play();
      this.scheduleNextStep();
    }
  }

  private scheduleNextStep(): void {
    this.deadline = performance.now() + this.remainingMs;
    this.timer = window.setTimeout(() => this.nextStep(), this.remainingMs);
  }
}
