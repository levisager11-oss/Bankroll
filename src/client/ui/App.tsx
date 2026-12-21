// Root component: the current screen plus dialogs and toasts.
import { useEffect } from 'preact/hooks';
import { openModal, stage, stageReady, toast, ui } from '../app';
import { useStore } from '../core/store';
import { lang, t } from '../i18n/index';
import { Game } from './Game';
import { Lobby, Online } from './Online';
import { ConfirmSheet, Deed, LogSheet, MenuSheet, MyFields, TradeBuilder } from './Panels';
import { Collection, HowTo, Settings, Setup, Title } from './Screens';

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
      sc.rig.setInsets({ top: 0, right: 0, bottom: 0, left: 0 });
      sc.setHighlight(null);
      if (sc.rig.mode !== 'follow') sc.rig.follow();
      sc.focusOverview(null);
    }
    sc.invalidate();
  }, [u.screen, ready3d]);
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
