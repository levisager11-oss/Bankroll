// The game's name on the title screen, drawn like it is printed on the lid of the box.
import { useEffect, useRef } from 'preact/hooks';
import { drawLogo } from '../three/logoArt';

const W = 1160;
const H = 250;

export function Logo() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let gone = false;
    const draw = () => {
      const ctx = ref.current?.getContext('2d');
      if (gone || !ctx) return;
      ctx.clearRect(0, 0, W, H);
      drawLogo(ctx, W / 2, H / 2 - 6, W - 60);
    };
    // the letters are drawn once their font is there
    void Promise.resolve(document.fonts?.load('400 100px "Alfa Slab One"', 'BANKROLL')).then(draw, draw);
    return () => {
      gone = true;
    };
  }, []);
  return <canvas ref={ref} width={W} height={H} class="logo-pic" aria-hidden="true" />;
}
