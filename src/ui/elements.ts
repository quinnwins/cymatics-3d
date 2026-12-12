import { createElement, type IconNode } from 'lucide';
import { DemoAudioGenerator, type DemoTrack } from '../audio/DemoAudioGenerator';

export function icon(shape: IconNode, size = 18, filled = false): string {
  return createElement(shape, {
    width: size, height: size, fill: filled ? 'currentColor' : 'none',
    'stroke-width': 1.8, 'aria-hidden': 'true', focusable: 'false',
  }).outerHTML;
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}

export function fillRange(slider: HTMLInputElement): void {
  const position = (slider.valueAsNumber - Number(slider.min)) / (Number(slider.max || 100) - Number(slider.min));
  slider.style.setProperty('--fill', `${position * 100}%`);
}

// A different family of standing-wave curves for each of the built-in tracks.
// Keep the artwork identical in the library and the player, without fetching covers.
const colors = [
  ['#222764', '#6676ff', '#72fff6'], ['#2d1531', '#ff6e4a', '#ffdb9f'],
  ['#23174a', '#b062ee', '#ffbbf1'], ['#112751', '#137fd9', '#53ffda'],
  ['#451433', '#f84482', '#ffb079'], ['#123148', '#20b791', '#c8ff91'],
  ['#321e29', '#dc8743', '#fff395'], ['#142650', '#5879c9', '#ffecc6'],
  ['#381736', '#bb475e', '#ffc4a5'], ['#09294d', '#146cbb', '#9ef7ff'],
  ['#103430', '#269776', '#e2ff9e'], ['#472b2a', '#d9834a', '#ffc7ae'],
  ['#2a1b58', '#8864bf', '#f3d5ff'], ['#32204c', '#ba6297', '#ffe6d8'],
  ['#103142', '#349cad', '#fff9bb'],
];

export function cover(track: DemoTrack, location: 'library' | 'player' = 'library'): string {
  const i = DemoAudioGenerator.TRACKS.indexOf(track);
  const id = `cover-${location}-${i}`;
  const [ground, middle, light] = colors[i % colors.length];
  const petals = 3 + i % 6;
  const curve = Array.from({ length: 97 }, (_, n) => {
    const a = Math.PI * n / 48;
    const radius = 16 + Math.cos(petals * a) * (4 + i % 3);
    return `${(radius * Math.cos(a)).toFixed(1)},${(radius * Math.sin(a)).toFixed(1)}`;
  }).join(' ');
  return `<svg class="cover" viewBox="-24 -24 48 48" aria-hidden="true" style="--ground:${ground};--tone:${middle};--light:${light}">
    <defs><polygon id="${id}" points="${curve}"/></defs>
    <g fill="none" stroke="currentColor" stroke-width=".68">
      ${Array.from({ length: 11 }, (_, j) => `<use href="#${id}" transform="rotate(${j * (4 + i % 4) + i * 17}) scale(${1 - j * .046})" opacity="${.46 + j * .048}"/>`).join('')}
    </g></svg>`;
}
