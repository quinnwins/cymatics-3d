import { AudioLines, ChevronDown, CirclePlay, FlaskConical, Maximize, Mic, Minimize, Music2, RotateCcw, SlidersHorizontal, Waves } from 'lucide';
import type { AudioEngine } from '../audio/AudioEngine';
import type { VisualizerEngine } from '../visualizer/VisualizerEngine';
import { icon } from './elements';

export type EngineMode = 'music' | 'frequency' | 'therapy' | 'nobel' | 'bio' | 'voice' | 'cymatics' | 'modal';

export const labNames = {
  voice: 'Voice studio',
  therapy: 'Sound therapy',
  bio: 'Bioacoustics',
  nobel: 'Research concepts',
};

export class Header {
  private element = document.getElementById('header-root')!;
  private currentMode: EngineMode = 'music';
  private isImmersive = false;
  private isLabsMenuOpen = false;
  private listeners = new AbortController();

  constructor(
    _audioEngine: AudioEngine,
    visualizer: VisualizerEngine,
    onModeChange: (mode: EngineMode) => void,
    onStartTour?: () => void,
    _onExportDossier?: () => void,
    onToggleLeftSidebar?: () => void,
    onToggleRightSidebar?: () => void,
    onResetScene?: () => void,
    onToggleImmersive?: () => void
  ) {
    this.element.innerHTML = `
      <div class="brand"><img src="./soundform.svg" width="34" height="34" alt=""/><h1>SoundForm <span>3D</span></h1></div>
      <nav aria-label="Studio" class="studio-nav">
        <button id="btn-mode-music" data-mode="music">${icon(Music2, 17)}Music Studio</button>
        <button id="btn-mode-freq" data-mode="frequency">${icon(AudioLines, 17)}Frequencies</button>
        <div id="labs-menu-wrapper">
          <button id="btn-mode-labs" aria-haspopup="menu" aria-expanded="false" aria-controls="labs-dropdown-menu">
            ${icon(FlaskConical, 17)}<span>Labs</span>${icon(ChevronDown, 14)}
          </button>
          <div id="labs-dropdown-menu" class="hidden popover" role="menu" aria-label="Experimental labs">
            ${Object.entries(labNames).map(([id, label]) => `
              <button role="menuitem" tabindex="-1" id="btn-mode-${id}" data-mode="${id}">${label}</button>`).join('')}
            <p>Illustrative simulations only. No diagnosis or treatment.</p>
          </div>
        </div>
      </nav>
      <div class="header-actions">
        <button id="btn-header-reset" class="icon-action" aria-label="Reset scene" title="Reset scene">${icon(RotateCcw)}</button>
        <button class="btn-executive-tour" aria-label="Start guided tour" title="Guided tour">${icon(CirclePlay)}<span>Tour</span></button>
        <div id="header-provenance-slot"></div>
        <button id="btn-header-immersive" class="immersive-btn"></button>
        <button id="btn-header-immersive-mobile" class="immersive-btn"></button>
      </div>
      <div class="mobile-scene-panels">
        <button id="btn-toggle-left-sidebar" aria-controls="left-sidebar-root">${icon(Music2, 16)}<span></span></button>
        <button id="btn-toggle-right-sidebar-mobile" aria-controls="right-sidebar-root">${icon(SlidersHorizontal, 16)}<span></span></button>
      </div>`;

    if (visualizer.provenanceBadge?.element) this.element.querySelector('#header-provenance-slot')!.append(visualizer.provenanceBadge.element);
    this.setSidebarStates(false, false);
    this.setImmersive(false);
    this.setMode('music');

    const { signal } = this.listeners;
    const trigger = this.element.querySelector<HTMLButtonElement>('#btn-mode-labs')!;
    const wrapper = trigger.parentElement!;
    this.element.querySelectorAll<HTMLButtonElement>('nav [data-mode]').forEach(button => {
      button.addEventListener('click', () => {
        const selected = button.dataset.mode as EngineMode;
        this.toggleLabsMenu(false);
        if (selected in labNames) trigger.focus();
        if (this.currentMode !== selected) {
          this.setMode(selected);
          onModeChange(selected);
        }
      });
    });
    trigger.addEventListener('click', () => this.toggleLabsMenu());
    wrapper.addEventListener('keydown', e => {
      if (e.key === 'Escape' && this.isLabsMenuOpen) {
        e.preventDefault();
        this.toggleLabsMenu(false);
        trigger.focus();
        return;
      }
      if (!['ArrowDown','ArrowUp','Home','End'].includes(e.key)) return;
      e.preventDefault();
      const entries = [...wrapper.querySelectorAll<HTMLElement>('[role="menuitem"]')];
      const i = entries.indexOf(document.activeElement as HTMLElement);
      if (!this.isLabsMenuOpen) this.toggleLabsMenu(true);
      const next = e.key === 'Home' ? 0 : e.key === 'End' ? entries.length - 1
        : e.key === 'ArrowDown' ? i + 1 : i < 0 ? -1 : i - 1;
      entries[(next + entries.length) % entries.length].focus();
    });
    wrapper.addEventListener('focusout', e => {
      if (e.relatedTarget && !wrapper.contains(e.relatedTarget as Node)) this.toggleLabsMenu(false);
    });
    document.addEventListener('click', e => {
      if (this.isLabsMenuOpen && !wrapper.contains(e.target as Node)) this.toggleLabsMenu(false);
    }, { signal });
    window.addEventListener('resize', () => this.toggleLabsMenu(false), { signal });
    this.element.querySelector('#btn-header-reset')!.addEventListener('click', () => onResetScene?.());
    this.element.querySelector('.btn-executive-tour')!.addEventListener('click', () => onStartTour?.());
    this.element.querySelector('#btn-toggle-left-sidebar')!.addEventListener('click', () => onToggleLeftSidebar?.());
    this.element.querySelector('#btn-toggle-right-sidebar-mobile')!.addEventListener('click', () => onToggleRightSidebar?.());
    this.element.querySelectorAll('.immersive-btn').forEach(button =>
      button.addEventListener('click', () => onToggleImmersive?.()));
  }

  public setSidebarStates(leftOpen: boolean, rightOpen: boolean): void {
    const left = this.element.querySelector('#btn-toggle-left-sidebar')!;
    const right = this.element.querySelector('#btn-toggle-right-sidebar-mobile')!;
    left.setAttribute('aria-expanded', String(leftOpen));
    right.setAttribute('aria-expanded', String(rightOpen));
    left.querySelector('span')!.textContent = leftOpen ? 'Close audio' : 'Audio controls';
    right.querySelector('span')!.textContent = rightOpen ? 'Close scene' : 'Scene controls';
  }

  public setImmersive(active: boolean): void {
    this.isImmersive = active;
    this.element.querySelectorAll<HTMLButtonElement>('.immersive-btn').forEach(button => {
      button.classList.toggle('glass-btn-active', active);
      button.title = active ? 'Exit immersive view (I)' : 'Enter immersive view (I)';
      button.setAttribute('aria-label', button.title);
      button.innerHTML = `${icon(active ? Minimize : Maximize, 16)}<span>${active ? 'Exit' : 'Immersive'}</span>`;
    });
  }

  public getIsImmersive(): boolean { return this.isImmersive; }

  public toggleLabsMenu(open = !this.isLabsMenuOpen): void {
    if (open === this.isLabsMenuOpen) return;
    this.isLabsMenuOpen = open;
    this.element.querySelector('#btn-mode-labs')!.setAttribute('aria-expanded', String(open));
    const menu = this.element.querySelector('#labs-dropdown-menu')!;
    menu.classList.toggle('hidden', !open);
    menu.classList.toggle('flex', open);
    if (open) menu.querySelector<HTMLElement>('[aria-current="page"], [role="menuitem"]')?.focus();
  }

  public setMode(mode: EngineMode): void {
    this.currentMode = mode === 'cymatics' ? 'music' : mode === 'modal' ? 'frequency' : mode;
    this.toggleLabsMenu(false);
    this.element.querySelectorAll<HTMLButtonElement>('nav [data-mode], #btn-mode-labs').forEach(button => {
      const active = button.dataset.mode ? button.dataset.mode === this.currentMode : this.currentMode in labNames;
      button.classList.toggle('is-active', active);
      button.classList.toggle('glass-btn-active', active);
      if (active) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
    const label = this.currentMode in labNames ? labNames[this.currentMode as keyof typeof labNames] : 'Labs';
    this.element.querySelector('#btn-mode-labs span')!.textContent = label;
    this.element.querySelector('#btn-toggle-left-sidebar svg')!.outerHTML = icon(this.currentMode === 'voice' ? Mic : this.currentMode === 'music' ? Music2 : Waves, 16);
  }

  public destroy(): void { this.listeners.abort(); }
}
