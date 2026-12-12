import { ChevronDown, SlidersHorizontal } from 'lucide';
import { icon } from './elements';
import type { EnginePhysicsMode } from '../visualizer/VisualizerEngine';

export type ProvenanceType = 'ANALYTIC' | 'REDUCED_ORDER' | 'INTERPRETIVE' | 'BENCHMARKED';

const presets = [
  { type: 'REDUCED_ORDER', id: 'hybrid', title: 'Balanced', text: 'A mix of motion and detail.' },
  { type: 'ANALYTIC', id: 'physical', title: 'Damped', text: 'Less glow and tighter particle groups.' },
  { type: 'INTERPRETIVE', id: 'expressive', title: 'Expressive', text: 'Stronger movement and brighter colors.' },
] as const;

export interface ProvenanceBadgeOptions {
  onModeSelect?: (mode: EnginePhysicsMode) => void;
  onOpenPhysicsDrawer?: () => void;
}

export class ProvenanceBadge {
  public element = document.createElement('div');
  private currentType: ProvenanceType = 'ANALYTIC';
  private trigger: HTMLButtonElement;
  private popover: HTMLDivElement;
  private listeners = new AbortController();

  constructor(options: ProvenanceBadgeOptions = {}) {
    this.element.className = 'relative';
    this.element.innerHTML = `
      <button type="button" class="min-h-[44px] min-w-[44px]" aria-haspopup="dialog"
        aria-expanded="false" aria-controls="simulation-fidelity-popover">
        <span class="inline-flex gap-2 items-center text-xs"><span></span>${icon(ChevronDown, 14)}</span>
      </button>
      <div class="hidden" role="dialog" id="simulation-fidelity-popover" aria-label="Motion settings">
        <div role="radiogroup" aria-label="Motion preset">
          ${presets.map(p => `
            <button role="radio" data-mode="${p.id}"><strong>${p.title}</strong><small>${p.text}</small></button>`).join('')}
        </div>
        <p hidden>These illustrations use their own motion settings. They cannot diagnose or treat a health condition.</p>
        <button class="inline-action" id="btn-popover-open-physics">${icon(SlidersHorizontal, 15)} Scene settings</button>
      </div>`;
    this.trigger = this.element.querySelector('button')!;
    this.popover = this.element.querySelector('#simulation-fidelity-popover')!;
    this.trigger.addEventListener('click', () => this.togglePopover());
    const radios = [...this.popover.querySelectorAll<HTMLButtonElement>('[role=radio]')];
    radios.forEach((button, i) => {
      button.addEventListener('click', () => {
        options.onModeSelect?.(presets[i].id);
        this.setProvenance(presets[i].type);
      });
      button.addEventListener('keydown', e => {
        if (!['ArrowDown','ArrowRight','ArrowUp','ArrowLeft'].includes(e.key)) return;
        e.preventDefault();
        const delta = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
        const next = radios[(i + delta + radios.length) % radios.length];
        next.focus();
        next.click();
      });
    });
    this.popover.querySelector('#btn-popover-open-physics')!.addEventListener('click', () => {
      this.closePopover();
      options.onOpenPhysicsDrawer?.();
    });
    const { signal } = this.listeners;
    document.addEventListener('click', e => {
      if (!this.element.contains(e.target as Node)) this.closePopover();
    }, { signal });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && this.trigger.getAttribute('aria-expanded') === 'true') {
        e.preventDefault();
        this.closePopover();
        this.trigger.focus();
      }
    }, { signal });
    this.element.addEventListener('focusout', e => {
      if (e.relatedTarget && !this.element.contains(e.relatedTarget as Node)) this.closePopover();
    });
    this.update();
  }

  public setProvenance(type: ProvenanceType): void {
    if (type === this.currentType) return;
    this.currentType = type;
    this.update();
  }

  public getProvenance(): ProvenanceType { return this.currentType; }

  private update(): void {
    const active = presets.find(p => p.type === this.currentType);
    const title = active?.title ?? 'Illustration';
    this.trigger.querySelector('span span')!.textContent = title;
    this.trigger.setAttribute('aria-label', `Motion settings, ${title}`);
    this.popover.querySelector<HTMLElement>('[role=radiogroup]')!.hidden = !active;
    this.popover.querySelector('p')!.hidden = !!active;
    this.popover.querySelectorAll<HTMLButtonElement>('[role=radio]').forEach(button => {
      const selected = active?.id === button.dataset.mode;
      button.setAttribute('aria-checked', String(selected));
      button.tabIndex = selected ? 0 : -1;
    });
  }

  public togglePopover(): void {
    if (this.popover.classList.contains('hidden')) this.openPopover();
    else this.closePopover();
  }

  public openPopover(): void {
    this.popover.classList.remove('hidden');
    this.trigger.setAttribute('aria-expanded', 'true');
    this.popover.querySelector<HTMLElement>('[aria-checked=true], #btn-popover-open-physics')!.focus();
  }

  public closePopover(): void {
    if (this.popover.classList.contains('hidden')) return;
    this.popover.classList.add('hidden');
    this.trigger.setAttribute('aria-expanded', 'false');
  }

  public destroy(): void {
    this.listeners.abort();
    this.element.remove();
  }
}
