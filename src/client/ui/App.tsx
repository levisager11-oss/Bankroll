// Root component: the current screen plus dialogs and toasts.
import { useEffect } from 'preact/hooks';
import { openModal, profile, stage, stageReady, toast, ui } from '../app';
import { useStore } from '../core/store';
import { lang, t } from '../i18n/index';
import { Game } from './Game';
import { Lobby, Online } from './Online';
import { ConfirmSheet, Deed, LogSheet, MenuSheet, MyFields, TradeBuilder } from './Panels';
import { Collection, HowTo, Settings, Setup, Title } from './Screens';

/** Places the table in the part of the screen that the menu leaves free. */
function frameMenu(instant = false): void {
  const sc = stage.scene;
  if (!sc) return;
  const w = window.innerWidth;
  const h = window.innerHeight;
  const box = (name: string) => document.querySelector(`[data-cover="${name}"]`)?.getBoundingClientRect();
  const menu = box('menu');
  const free = { top: 0, right: 0, bottom: 0, left: 0 };
  if (menu && menu.width) {
    if (menu.right < w * 0.72) {
      free.left = menu.right;
      const b = box('bottom');
      if (b && b.left > menu.right - 40) free.bottom = h - b.top;
    } else if (menu.left > w * 0.3) free.right = w - menu.left;
    else if (menu.top > h * 0.35) {
      free.bottom = h - Math.min(menu.top, box('bottom')?.top ?? h);
      free.top = Math.max(0, box('top')?.bottom ?? 0);
      // (Toki's small box: the table lies behind the whole menu)
      if (h - free.bottom - free.top < 140) free.top = free.bottom = 0;
    }
  }
  sc.rig.setInsets(free);
  sc.focusMenu(instant);
}

export function App(props: { initialCode?: string }) {
  const u = useStore(ui);
  const l = useStore(lang);
  const tst = useStore(toast);
  // the 3D table is built after the menus are on screen: place it again when it arrives
  const ready3d = useStore(stageReady);
  useEffect(() => {
    const sc = stage.scene;
    if (!sc) return;
    sc.setLang(l);
  }, [l, ready3d]);
  useEffect(() => {
    const sc = stage.scene;
    if (!sc) return;
    const menu = u.screen !== 'game';
    sc.rig.idleSpin = menu && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (menu) {
      sc.setHighlight(null);
      if (sc.rig.mode !== 'follow') sc.rig.follow();
      frameMenu();
    }
    sc.invalidate();
  }, [u.screen, ready3d]);
  // the table behind the menus is the one the next game is played on
  const board = useStore(profile).setup.board;
  useEffect(() => {
    const sc = stage.scene;
    if (!sc || !['title', 'setup', 'collection'].includes(u.screen) || sc.boardId === board) return;
    sc.setBoard(board, lang.value, profile.value.setup.jackpot);
    frameMenu(true);
  }, [board, u.screen, ready3d]);
  useEffect(() => {
    const again = () => ui.value.screen !== 'game' && frameMenu(true);
    window.addEventListener('resize', again);
    return () => window.removeEventListener('resize', again);
  }, []);
  const close = () => openModal(null);
  const m = u.modal;
  return (
    <div class={`app screen-${u.screen}`}>
      {stage.failed && u.screen === 'title' && <div class="webgl-warn">{t('noWebgl')}</div>}
      {u.screen === 'title' && <Title />}
      {u.screen === 'setup' && <Setup />}
      {u.screen === 'online' && <Online initialCode={props.initialCode} />}
      {u.screen === 'lobby' && <Lobby />}
      {u.screen === 'game' && <Game />}
      {u.screen === 'howto' && <HowTo />}
      {u.screen === 'settings' && <Settings />}
      {u.screen === 'collection' && <Collection />}
      {m?.k === 'deed' && <Deed field={m.field} onClose={close} />}
      {m?.k === 'fields' && <MyFields onClose={close} />}
      {m?.k === 'trade' && <TradeBuilder to={m.to} onClose={close} />}
      {m?.k === 'menu' && <MenuSheet onClose={close} />}
      {m?.k === 'log' && <LogSheet onClose={close} />}
      {m?.k === 'confirm' && <ConfirmSheet text={m.text} note={m.note} yesLabel={m.yesLabel} danger={m.danger} onYes={m.yes} onClose={close} />}
      {tst && (
        <div class="toast" role="status" key={tst.id}>
          {tst.text}
        </div>
      )}
    </div>
  );
}
