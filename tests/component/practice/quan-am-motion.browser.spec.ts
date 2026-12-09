// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import QuanAmArtwork from '$lib/components/practice/divination/QuanAmArtwork.svelte';
import { COIN_MOTION_MS, STICK_MOTION_MS } from '$lib/components/practice/divination/quan-am-artwork';
import { initializeUiMotion, setUiMotion } from '$lib/browser/ui-motion';

const artwork = vi.hoisted(() => ({ drawTube: vi.fn(), drawCoins: vi.fn(), dispose: vi.fn() }));
vi.mock('$lib/components/practice/divination/quan-am-artwork', async importOriginal => ({
  ...await importOriginal<typeof import('$lib/components/practice/divination/quan-am-artwork')>(),
  createQuanAmPainter: () => ({ drawTube: artwork.drawTube, drawCoins: artwork.drawCoins }),
  loadQuanAmArtAssets: () => artwork.dispose,
}));

let component: ReturnType<typeof QuanAmArtwork> | undefined;
let stopMotion: (() => void) | undefined;
let nextFrame = 0;
const frames = new Map<number, FrameRequestCallback>();
let media: EventTarget & { matches: boolean };

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  frames.clear(); nextFrame = 0;
  media = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal('matchMedia', () => media as unknown as MediaQueryList);
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frames.set(++nextFrame, callback);
    return nextFrame;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => { frames.delete(id); });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    setTransform() {}, clearRect() {},
  } as unknown as CanvasRenderingContext2D);
  stopMotion = initializeUiMotion(window);
});

afterEach(async () => {
  if (component) await unmount(component);
  component = undefined;
  stopMotion?.(); stopMotion = undefined;
  document.body.replaceChildren();
  vi.restoreAllMocks(); vi.unstubAllGlobals();
});

function advanceFrame(now: number): void {
  const pending = [...frames.values()];
  frames.clear();
  for (const callback of pending) callback(now);
}

it('finishes the existing stick once without scheduling animation when app motion is off', async () => {
  setUiMotion(false);
  const finish = vi.fn();
  component = mount(QuanAmArtwork, { target: document.body, props: {
    scene: { kind: 'tube', number: 37, shaking: true, landed: false }, onMotionEnd: finish,
  } });
  flushSync();
  await Promise.resolve(); flushSync();
  expect(frames.size).toBe(0);
  expect(finish).toHaveBeenCalledExactlyOnceWith(true);
  expect(artwork.drawTube).toHaveBeenLastCalledWith(STICK_MOTION_MS, 37);
  setUiMotion(true); setUiMotion(false); flushSync();
  await Promise.resolve();
  expect(finish).toHaveBeenCalledTimes(1);
});

it('cancels a pending coin frame on app motion off and keeps its preselected faces and single completion', () => {
  const finish = vi.fn();
  component = mount(QuanAmArtwork, { target: document.body, props: {
    scene: { kind: 'coins', faces: ['ngua', 'sap'], landing: ['sap', 'ngua'] }, onMotionEnd: finish,
  } });
  flushSync();
  advanceFrame(0);
  const queued = [...frames.values()][0];
  expect(queued).toBeTypeOf('function');
  expect(finish).not.toHaveBeenCalled();
  setUiMotion(false); flushSync();
  expect(frames.size).toBe(0);
  expect(finish).toHaveBeenCalledExactlyOnceWith(true);
  expect(artwork.drawCoins).toHaveBeenLastCalledWith(COIN_MOTION_MS, ['ngua', 'sap'], ['sap', 'ngua']);
  setUiMotion(true); flushSync();
  queued(100);
  expect(frames.size).toBe(0);
  expect(finish).toHaveBeenCalledTimes(1);
});

it('finishes once when the operating system reduces motion during the same cast', () => {
  const finish = vi.fn();
  component = mount(QuanAmArtwork, { target: document.body, props: {
    scene: { kind: 'tube', number: 26, shaking: true, landed: false }, onMotionEnd: finish,
  } });
  flushSync();
  media.matches = true;
  media.dispatchEvent(new Event('change'));
  flushSync();
  expect(finish).toHaveBeenCalledExactlyOnceWith(true);
  expect(frames.size).toBe(0);
});

it('preserves normal animation completion and does not complete the same scene again after a setting change', () => {
  const finish = vi.fn();
  component = mount(QuanAmArtwork, { target: document.body, props: {
    scene: { kind: 'tube', number: 100, shaking: true, landed: false }, onMotionEnd: finish,
  } });
  flushSync(); advanceFrame(0);
  expect(finish).not.toHaveBeenCalled();
  advanceFrame(STICK_MOTION_MS + 1);
  expect(finish).toHaveBeenCalledExactlyOnceWith(false);
  expect(artwork.drawTube).toHaveBeenLastCalledWith(STICK_MOTION_MS, 100);
  setUiMotion(false); flushSync();
  expect(finish).toHaveBeenCalledTimes(1);
});

it('unsubscribes and rejects a queued frame after the artwork is unmounted', async () => {
  const finish = vi.fn();
  component = mount(QuanAmArtwork, { target: document.body, props: {
    scene: { kind: 'tube', number: 9, shaking: true, landed: false }, onMotionEnd: finish,
  } });
  flushSync();
  const queued = [...frames.values()][0];
  await unmount(component); component = undefined;
  setUiMotion(false); queued(STICK_MOTION_MS + 1);
  expect(frames.size).toBe(0);
  expect(finish).not.toHaveBeenCalled();
  expect(artwork.dispose).toHaveBeenCalledOnce();
});
