// Sounds made in the browser with WebAudio (no audio files). The audio context starts on
// the first tap, as browsers require.
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;
let noiseBuf: AudioBuffer | null = null;

export function setMuted(m: boolean): void {
  muted = m;
  if (master && ctx) master.gain.setTargetAtTime(m ? 0 : 0.7, ctx.currentTime, 0.02);
  idle();
}

/**
 * The audio context only runs while sounds can play: muted or in a hidden tab it is suspended
 * (a running context keeps the phone's audio hardware busy even in silence).
 */
function idle(): void {
  if (!ctx) return;
  try {
    if (muted || document.hidden) {
      if (ctx.state === 'running') void ctx.suspend().catch(() => {});
    } else if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
  } catch {
    // ignore
  }
}
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', idle);

/** Call from a user gesture (first tap). */
export function unlockAudio(): void {
  try {
    if (!ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.7;
      const comp = ctx.createDynamicsCompressor();
      master.connect(comp);
      comp.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended' && !muted) void ctx.resume();
    else if (muted) idle();
  } catch {
    ctx = null;
  }
}

function ready(): AudioContext | null {
  if (!ctx || muted || ctx.state !== 'running' || document.hidden) return null;
  return ctx;
}

function tone(freq: number, at: number, dur: number, type: OscillatorType = 'sine', vol = 0.3, slideTo?: number): void {
  const c = ctx!;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, at);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, at + dur);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g);
  g.connect(master!);
  o.start(at);
  o.stop(at + dur + 0.02);
}

function noise(at: number, dur: number, freq: number, q = 1, vol = 0.3, type: BiquadFilterType = 'bandpass'): void {
  const c = ctx!;
  const s = c.createBufferSource();
  s.buffer = noiseBuf;
  const f = c.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = c.createGain();
  g.gain.setValueAtTime(vol, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  s.connect(f);
  f.connect(g);
  g.connect(master!);
  s.start(at, Math.random() * 0.5);
  s.stop(at + dur + 0.02);
}

/** Wood knock: short filtered noise + a low tone. */
function knock(at: number, pitch = 1, vol = 0.35): void {
  noise(at, 0.06, 1800 * pitch, 3, vol);
  tone(220 * pitch, at, 0.08, 'triangle', vol * 0.6, 140 * pitch);
}

export type Sound =
  | 'dice'
  | 'hop'
  | 'cash'
  | 'pay'
  | 'buy'
  | 'build'
  | 'card'
  | 'gavel'
  | 'bid'
  | 'tow'
  | 'free'
  | 'trade'
  | 'decline'
  | 'alert'
  | 'bankrupt'
  | 'jackpot'
  | 'win'
  | 'lose'
  | 'turn'
  | 'click';

export function play(s: Sound): void {
  const c = ready();
  if (!c) return;
  const t = c.currentTime + 0.005;
  switch (s) {
    case 'dice':
      for (let i = 0; i < 7; i++) knock(t + i * 0.055 + Math.random() * 0.03, 0.9 + Math.random() * 0.5, 0.25 - i * 0.025);
      break;
    case 'hop':
      knock(t, 1.3 + Math.random() * 0.2, 0.18);
      break;
    case 'cash':
      tone(1318, t, 0.12, 'triangle', 0.18);
      tone(1760, t + 0.07, 0.22, 'triangle', 0.16);
      noise(t, 0.12, 6000, 2, 0.08);
      break;
    case 'pay':
      tone(660, t, 0.1, 'triangle', 0.18);
      tone(494, t + 0.08, 0.18, 'triangle', 0.16);
      noise(t, 0.1, 5000, 2, 0.06);
      break;
    case 'buy':
      // register: ding + drawer
      tone(1568, t, 0.25, 'sine', 0.2);
      tone(2093, t + 0.06, 0.35, 'sine', 0.14);
      noise(t + 0.12, 0.18, 900, 0.8, 0.1, 'lowpass');
      break;
    case 'build':
      knock(t, 0.8, 0.3);
      knock(t + 0.11, 1.0, 0.25);
      tone(523, t + 0.2, 0.18, 'triangle', 0.12);
      tone(784, t + 0.28, 0.25, 'triangle', 0.12);
      break;
    case 'card':
      noise(t, 0.16, 3000, 0.7, 0.18, 'highpass');
      tone(880, t + 0.1, 0.12, 'sine', 0.06);
      break;
    case 'gavel':
      knock(t, 0.6, 0.45);
      knock(t + 0.18, 0.6, 0.4);
      break;
    case 'bid':
      tone(988, t, 0.08, 'square', 0.06);
      knock(t, 1.1, 0.15);
      break;
    case 'tow':
      for (let i = 0; i < 3; i++) {
        tone(740, t + i * 0.32, 0.16, 'sawtooth', 0.06);
        tone(587, t + i * 0.32 + 0.16, 0.16, 'sawtooth', 0.06);
      }
      break;
    case 'free':
      tone(523, t, 0.1, 'triangle', 0.15);
      tone(784, t + 0.08, 0.2, 'triangle', 0.15);
      break;
    case 'trade':
      tone(659, t, 0.12, 'triangle', 0.15);
      tone(880, t + 0.1, 0.12, 'triangle', 0.15);
      tone(1047, t + 0.2, 0.25, 'triangle', 0.15);
      break;
    case 'decline':
      tone(392, t, 0.14, 'triangle', 0.14);
      tone(330, t + 0.12, 0.22, 'triangle', 0.14);
      break;
    case 'alert':
      tone(880, t, 0.12, 'square', 0.07);
      tone(880, t + 0.18, 0.12, 'square', 0.07);
      break;
    case 'bankrupt':
      [392, 370, 349, 262].forEach((f, i) => tone(f, t + i * 0.2, 0.3, 'triangle', 0.16));
      break;
    case 'jackpot':
      [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, t + i * 0.08, 0.3, 'triangle', 0.14));
      noise(t + 0.3, 0.4, 7000, 1, 0.06);
      break;
    case 'win':
      [523, 659, 784, 659, 784, 1047].forEach((f, i) => tone(f, t + i * 0.13, i === 5 ? 0.6 : 0.2, 'triangle', 0.16));
      break;
    case 'lose':
      [523, 494, 466, 440].forEach((f, i) => tone(f, t + i * 0.22, 0.32, 'triangle', 0.14));
      break;
    case 'turn':
      tone(784, t, 0.12, 'sine', 0.12);
      tone(1175, t + 0.09, 0.2, 'sine', 0.1);
      break;
    case 'click':
      knock(t, 1.6, 0.12);
      break;
  }
}
