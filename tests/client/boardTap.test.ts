// A tap on the board opens a field's card on finger-up; the browser's click for the same tap must not
// reach the card that is now under the finger (it shut the card again or pressed one of its buttons).
import { describe, expect, it } from 'vitest';
import { CameraRig } from '../../src/client/three/cameraRig';

function board() {
  const el = new EventTarget() as EventTarget & { getBoundingClientRect(): { left: number; top: number }; setPointerCapture(id: number): void };
  el.getBoundingClientRect = () => ({ left: 0, top: 0 });
  el.setPointerCapture = () => {};
  const taps: [number, number][] = [];
  new CameraRig().attach(el as unknown as HTMLElement, (x, y) => taps.push([x, y]), () => {});
  const pointer = (type: string, pointerType: string, x = 100, y = 200) =>
    el.dispatchEvent(Object.assign(new Event(type), { pointerId: 1, pointerType, clientX: x, clientY: y, button: 0, ctrlKey: false, shiftKey: false }));
  const touchEnd = () => {
    const e = new Event('touchend', { cancelable: true });
    el.dispatchEvent(e);
    return e.defaultPrevented;
  };
  return { taps, pointer, touchEnd };
}

describe('tap on the board', () => {
  it('cancels the touch end of a finger tap, so no click follows it', () => {
    const b = board();
    b.pointer('pointerdown', 'touch');
    b.pointer('pointerup', 'touch');
    expect(b.taps).toEqual([[100, 200]]);
    expect(b.touchEnd()).toBe(true);
  });

  it('leaves a drag alone', () => {
    const b = board();
    b.pointer('pointerdown', 'touch');
    b.pointer('pointermove', 'touch', 140, 200);
    b.pointer('pointerup', 'touch', 140, 200);
    expect(b.taps).toEqual([]);
    expect(b.touchEnd()).toBe(false);
  });

  it('cancels only the touch that tapped, and never a mouse', () => {
    const b = board();
    b.pointer('pointerdown', 'touch');
    b.pointer('pointerup', 'touch');
    expect(b.touchEnd()).toBe(true);
    expect(b.touchEnd()).toBe(false);
    b.pointer('pointerdown', 'mouse');
    b.pointer('pointerup', 'mouse');
    expect(b.taps.length).toBe(2);
    expect(b.touchEnd()).toBe(false);
  });
});
