// Pictures of the vehicles for the menus, without loading the 3D code up front: the renderer in
// three/thumbs.ts (with three.js) is loaded the first time a picture is asked for. Until then,
// and if it fails, the menus show the vehicle's first letter.
import type { ColorId, PieceId } from '../../engine/types';
import { Store } from './store';

/** Changes whenever new pictures are ready (components re-render and ask again). */
export const thumbsVersion = new Store(0);

let maker: { thumb: (piece: PieceId, color: ColorId) => string } | null = null;
let loading = false;

/** Image URL of a vehicle in a color; '' until it is ready (re-render on thumbsVersion). */
export function thumb(piece: PieceId, color: ColorId): string {
  if (maker) return maker.thumb(piece, color);
  if (!loading) {
    loading = true;
    import('../three/thumbs')
      .then((m) => {
        maker = m;
        thumbsVersion.set(thumbsVersion.value + 1);
      })
      .catch(() => {});
  }
  return '';
}
