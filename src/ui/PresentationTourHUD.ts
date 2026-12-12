import { ChevronLeft, ChevronRight, Pause, Play, X } from 'lucide';
import { icon } from './elements';

export interface TourStep {
  id: string;
  chapterNumber: number;
  title: string;
  badge: string;
  subtitle: string;
  durationMs: number;
}

export class PresentationTourHUD {
  public readonly container = document.createElement('section');
  private readonly pause: HTMLButtonElement;
  private readonly back: HTMLButtonElement;
  private readonly next: HTMLButtonElement;
  private returnFocus: HTMLElement | null = null;

  constructor(parent: HTMLElement, callbacks: {
    onNext: () => void;
    onPrev: () => void;
    onTogglePause: () => void;
    onExit: () => void;
  }) {
    const button = 'flex items-center justify-center gap-1 min-h-10 px-2 rounded-lg hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-cyan-300 disabled:opacity-40';
    this.container.id = 'presentation-tour-hud';
    this.container.hidden = true;
    this.container.setAttribute('aria-label', 'Guided tour');
    this.container.className = [
      'fixed z-40 left-1/2 -translate-x-1/2 bottom-[calc(var(--dock-height,88px)+12px)]',
      'w-[min(29rem,100%-24px)] lg:max-w-[calc(100%-2*var(--rail-width,300px)-32px)]',
      'max-h-[calc(100dvh-var(--dock-height,88px)-90px)] overflow-y-auto custom-scrollbar',
      'rounded-2xl border border-white/10 bg-[#101621] px-3 pb-2 shadow-lg text-[13px] text-slate-100',
    ].join(' ');
    this.container.innerHTML = `
      <div aria-live="polite" aria-atomic="true" class="px-1">
        <h2 class="flex min-h-11 items-center gap-3 pr-8 text-base font-semibold">
          <span id="tour-position" class="text-xs text-cyan-300 whitespace-nowrap tabular-nums"></span>
          <span id="tour-title"></span>
        </h2>
        <p class="text-slate-300 leading-snug mb-2"></p>
      </div>
      <div class="grid grid-cols-3 gap-1 items-center font-medium">
        <button type="button" class="${button}" id="btn-tour-prev" aria-keyshortcuts="ArrowLeft">${icon(ChevronLeft, 16)}Back</button>
        <button type="button" class="${button}" id="btn-tour-pause" aria-keyshortcuts="Space"></button>
        <button type="button" class="${button} text-cyan-300" id="btn-tour-next" aria-keyshortcuts="ArrowRight"></button>
      </div>
      <button type="button" class="${button} absolute right-1 top-0.5 w-10 text-slate-300"
        id="btn-tour-exit" title="Exit tour (Esc)" aria-label="Exit tour" aria-keyshortcuts="Escape">${icon(X)}</button>`;
    parent.append(this.container);

    this.pause = this.container.querySelector('#btn-tour-pause')!;
    this.back = this.container.querySelector('#btn-tour-prev')!;
    this.next = this.container.querySelector('#btn-tour-next')!;
    this.pause.addEventListener('click', callbacks.onTogglePause);
    this.back.addEventListener('click', callbacks.onPrev);
    this.next.addEventListener('click', callbacks.onNext);
    this.container.querySelector('#btn-tour-exit')!.addEventListener('click', callbacks.onExit);
  }

  public setVisible(visible: boolean): void {
    const hadFocus = this.container.contains(document.activeElement);
    this.container.hidden = !visible;
    document.body.classList.toggle('tour-open', visible);
    if (visible) {
      this.returnFocus = document.activeElement as HTMLElement;
      this.setPaused(false);
      this.pause.focus({ preventScroll: true });
    } else if (hadFocus) {
      this.returnFocus?.focus({ preventScroll: true });
    }
  }

  public setPaused(paused: boolean): void {
    const action = paused ? 'Resume' : 'Pause';
    this.pause.innerHTML = `${icon(paused ? Play : Pause, 14, true)}${action}`;
    this.pause.setAttribute('aria-label', `${action} tour`);
  }

  public renderStep(step: TourStep, total: number): void {
    const position = this.container.querySelector('#tour-position')!;
    position.textContent = `${step.chapterNumber} / ${total}`;
    position.setAttribute('aria-label', `${step.badge}, ${step.chapterNumber} of ${total}`);
    this.container.querySelector('#tour-title')!.textContent = step.title;
    this.container.querySelector('p')!.textContent = step.subtitle;
    if (step.chapterNumber === 1 && document.activeElement === this.back) this.pause.focus();
    this.back.disabled = step.chapterNumber === 1;
    this.next.innerHTML = step.chapterNumber === total ? 'Finish' : `Next${icon(ChevronRight, 16)}`;
  }
}
