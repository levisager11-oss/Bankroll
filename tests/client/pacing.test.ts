// Battery saver and frame pacing of the 3D table: drawing only, never the game.
import { describe, expect, it } from 'vitest';
import { frameGap, pace, qualityState, SAVER_PIXEL_RATIO, STEPS } from '../../src/client/three/quality';
import { defaultProfile, parseProfile } from '../../src/client/core/profile';

/** Drawn frames in one second of a screen refreshing `hz` times a second, kept to `gap` ms apart. */
function drawnPerSecond(hz: number, gap: number): number {
  let last = 0;
  let due = 0;
  let n = 0;
  for (let i = 1; i <= hz; i++) {
    const now = 1000 + (i * 1000) / hz;
    const p = pace(now, last, due, gap);
    due = p.due;
    if (p.draw) {
      last = now;
      n++;
    }
  }
  return n;
}

describe('frame pacing', () => {
  it('keeps the menus at 30, phones at 60 in play, and lets computers follow the screen', () => {
    expect(frameGap({ menu: true, saver: false, touch: false })).toBeCloseTo(1000 / 30);
    expect(frameGap({ menu: true, saver: false, touch: true })).toBeCloseTo(1000 / 30);
    expect(frameGap({ menu: false, saver: false, touch: true })).toBeCloseTo(1000 / 60);
    expect(frameGap({ menu: false, saver: false, touch: false })).toBe(0);
  });

  it('battery saver: at most 30 frames a second everywhere, fewer on the menus', () => {
    for (const touch of [false, true]) {
      expect(frameGap({ menu: false, saver: true, touch })).toBeCloseTo(1000 / 30);
      expect(frameGap({ menu: true, saver: true, touch })).toBeGreaterThan(1000 / 30);
    }
  });

  it('draws the wanted number of frames on 60, 90, 120 and 144 Hz screens', () => {
    for (const hz of [60, 90, 120, 144]) {
      expect(drawnPerSecond(hz, 0)).toBe(hz);
      const at60 = drawnPerSecond(hz, 1000 / 60);
      expect(at60).toBeGreaterThanOrEqual(58);
      expect(at60).toBeLessThanOrEqual(61);
      const at30 = drawnPerSecond(hz, 1000 / 30);
      expect(at30).toBeGreaterThanOrEqual(29);
      expect(at30).toBeLessThanOrEqual(31);
      expect(drawnPerSecond(hz, 1000 / 20)).toBeLessThanOrEqual(21);
    }
  });

  it('draws the first frame after a pause at once and does not catch up after a slow frame', () => {
    expect(pace(500, 0, 0, 1000 / 30).draw).toBe(true);
    // a frame 300 ms late: the next one comes a whole gap later, not right after
    const late = pace(1300, 1000, 1033, 1000 / 30);
    expect(late.draw).toBe(true);
    expect(pace(1316.7, 1300, late.due, 1000 / 30).draw).toBe(false);
    expect(pace(1333.4, 1300, late.due, 1000 / 30).draw).toBe(true);
  });
});

describe('quality levels', () => {
  const phone = { shadow: 2048, prStart: 2.5, prFloor: 2, finish: 2 as const };
  it('steps down the finish of the picture first, then shadows, and the resolution last', () => {
    expect(qualityState(phone, 0, false)).toEqual({ shadowMap: 2048, propShadows: true, shadows: true, pixelRatio: 2.5, finish: 2 });
    expect(qualityState(phone, 1, false)).toMatchObject({ shadowMap: 2048, shadows: true, finish: 1 });
    expect(qualityState(phone, 2, false)).toMatchObject({ shadowMap: 2048, shadows: true, finish: 0 });
    expect(qualityState(phone, 3, false)).toMatchObject({ shadowMap: 1024, shadows: true, pixelRatio: 2.5 });
    expect(qualityState(phone, 5, false)).toMatchObject({ propShadows: false, shadows: false, pixelRatio: 2.5 });
    expect(qualityState(phone, STEPS.length, false)).toMatchObject({ shadows: false, pixelRatio: 2, finish: 0 });
  });

  it('never draws a finish the device was not judged able to', () => {
    expect(qualityState({ ...phone, finish: 0 }, 0, false).finish).toBe(0);
    expect(qualityState({ ...phone, finish: 1 }, 0, false).finish).toBe(1);
    expect(qualityState({ ...phone, finish: 1 }, 1, false).finish).toBe(1);
  });

  it('battery saver is the lowest level with a pixel ratio of at most 1.5, and off again goes back', () => {
    for (const steps of [0, 2, STEPS.length]) {
      expect(qualityState(phone, steps, true)).toEqual({ shadowMap: 1024, propShadows: false, shadows: false, pixelRatio: SAVER_PIXEL_RATIO, finish: 0 });
    }
    // turned off: back to the level the automatic steps had reached on this device
    expect(qualityState(phone, 0, false)).toEqual({ shadowMap: 2048, propShadows: true, shadows: true, pixelRatio: 2.5, finish: 2 });
    expect(qualityState(phone, 4, false)).toEqual({ shadowMap: 1024, propShadows: false, shadows: true, pixelRatio: 2.5, finish: 0 });
    // a screen of pixel ratio 1 stays at 1
    expect(qualityState({ shadow: 2048, prStart: 1, prFloor: 1, finish: 2 }, 0, true).pixelRatio).toBe(1);
  });
});

describe('battery saver setting', () => {
  it('is off by default, saved with the profile, and odd values read as off', () => {
    expect(defaultProfile().batterySaver).toBe(false);
    expect(parseProfile(JSON.stringify({ ...defaultProfile(), batterySaver: true })).batterySaver).toBe(true);
    for (const v of [undefined, 'yes', 1, null]) expect(parseProfile(JSON.stringify({ v: 1, batterySaver: v })).batterySaver).toBe(false);
    // older profiles (before the setting) load with it off and keep everything else
    const old = parseProfile(JSON.stringify({ v: 1, name: 'Ann', sound: false }));
    expect(old).toMatchObject({ name: 'Ann', sound: false, batterySaver: false });
  });
});
