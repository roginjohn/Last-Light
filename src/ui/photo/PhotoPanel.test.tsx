// @vitest-environment happy-dom
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EN_PHOTO } from '../strings/enPhoto';
import { PhotoPanel } from './PhotoPanel';
import type { PhotoActions, PhotoView } from './types';

let host: HTMLElement;
function mount(v: PhotoView, a: PhotoActions, touch = false): HTMLElement {
  host = document.createElement('div');
  document.body.appendChild(host);
  act(() => render(<PhotoPanel v={v} a={a} touch={touch} />, host));
  return host;
}
afterEach(() => {
  act(() => render(null, host));
  host.remove();
});

const view = (over: Partial<PhotoView> = {}): PhotoView => ({
  free: false,
  zoom: 0.5,
  tilt: 0.5,
  dof: 0,
  look: 'none',
  hour: 12,
  hide: false,
  pose: 'game',
  poses: [
    { id: 'game', name: 'As in game' },
    { id: 'swing', name: 'Swing' },
  ],
  frame: true,
  grid: false,
  paused: true,
  saved: '',
  failed: false,
  ...over,
});
const actions = (): PhotoActions => ({ open: vi.fn(), set: vi.fn(), capture: vi.fn(), close: vi.fn() });
const click = (el: Element | null | undefined) => act(() => (el as HTMLElement).click());

describe('PhotoPanel (B54, mockup 21)', () => {
  it('the shutter captures, ✕ closes, grid toggles', () => {
    const a = actions();
    const h = mount(view(), a);
    expect(h.querySelector('[role="region"]')?.getAttribute('aria-label')).toBe(EN_PHOTO.title);
    click(h.querySelector(`[aria-label="${EN_PHOTO.shutter}"]`));
    expect(a.capture).toHaveBeenCalledOnce();
    click(h.querySelector(`[aria-label="${EN_PHOTO.close}"]`));
    expect(a.close).toHaveBeenCalledOnce();
    click(h.querySelector('.ll-photo-grid-btn'));
    expect(a.set).toHaveBeenCalledWith({ grid: true });
    expect(h.querySelector('.ll-photo-grid')).toBeNull();
  });
  it('switches, looks and the pose menu change the view', () => {
    const a = actions();
    const h = mount(view(), a);
    click(h.querySelector(`[role="switch"][aria-label="${EN_PHOTO.free}"]`));
    expect(a.set).toHaveBeenCalledWith({ free: true });
    click(h.querySelector(`[role="switch"][aria-label="${EN_PHOTO.hide}"]`));
    expect(a.set).toHaveBeenCalledWith({ hide: true });
    const mono = [...h.querySelectorAll('[role="radio"]')].find((r) => r.textContent === EN_PHOTO.looks.mono);
    click(mono);
    expect(a.set).toHaveBeenCalledWith({ look: 'mono' });
    const select = h.querySelector('select') as HTMLSelectElement;
    act(() => {
      select.value = 'swing';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(a.set).toHaveBeenCalledWith({ pose: 'swing' });
  });
  it('the pose menu is off while characters are hidden; the grid and status show', () => {
    const h = mount(view({ hide: true, grid: true, saved: 'last-light-x.png' }), actions());
    expect((h.querySelector('select') as HTMLSelectElement).disabled).toBe(true);
    expect(h.querySelector('.ll-photo-grid')).not.toBeNull();
    expect(h.querySelector('.ll-photo-grid-btn')?.getAttribute('aria-pressed')).toBe('true');
    expect(h.querySelector('[role="status"]')?.textContent).toBe(EN_PHOTO.saved('last-light-x.png'));
  });
  it('says when the browser could not save, and drops key hints on touch', () => {
    const h = mount(view({ failed: true }), actions(), true);
    expect(h.querySelector('[role="status"]')?.textContent).toBe(EN_PHOTO.failed);
    expect(h.querySelector('kbd')).toBeNull();
    expect(h.querySelector('.ll-photo-hint')?.textContent).toBe(EN_PHOTO.hintTouch(false));
  });
  it('keeps a focused slider’s arrows from reaching the game, but not P or Enter', () => {
    const h = mount(view(), actions());
    const outside = vi.fn();
    document.addEventListener('keydown', outside);
    const range = h.querySelector('input[type="range"]') as HTMLInputElement;
    act(() => {
      range.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
      range.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', bubbles: true }));
      range.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    document.removeEventListener('keydown', outside);
    expect(outside.mock.calls.map((c) => (c[0] as KeyboardEvent).key)).toEqual(['p', 'Enter']);
  });
});
