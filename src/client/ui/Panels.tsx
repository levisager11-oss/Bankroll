// Decision panels (auction, debt, trades, game over) and the in-game dialogs
// (deed card, my fields, trade builder, menu, log).
import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { getBoard } from '../../engine/boards';
import { AUCTION_STEPS, boardOf, districtClear, fieldDef, liquidValue, ownedFields, playerById, standings, validateTrade, mortgageValue, rentFor, snowedIn, WHEEL } from '../../engine/rules';
import type { FieldDef, GameView, PlayerState, TradeOffer, TradeSide } from '../../engine/types';
import { go, openModal, profile, setProfile } from '../app';
import { useStore } from '../core/store';
import { setSession, type Session } from '../game/session';
import { districtName, fieldTitle, lang, money, t, deckName } from '../i18n/index';
import { Btn, Countdown, Note, PieceImg, Sheet } from './common';
import { Icon } from './icons';
import { GeneralSettings, HowToContent, lookName } from './Screens';
import { useSession } from './Game';

const nameOf = (v: GameView, id: string | null) => (id ? playerById(v, id)?.name ?? '?' : t('theBank'));

function districtColor(v: GameView, def: FieldDef): string {
  if (def.kind === 'property') return boardOf(v).districts.find((d) => d.id === def.district)?.color ?? '#999';
  if (def.kind === 'transit') return '#4a5563';
  if (def.kind === 'utility') return '#7c6f3c';
  return '#8a7a66';
}

function FieldTag(props: { v: GameView; field: number; onClick?: () => void }) {
  const def = fieldDef(props.v, props.field);
  const fs = props.v.fields[props.field];
  return (
    <button type="button" class="field-tag" style={{ '--dc': districtColor(props.v, def) }} onClick={props.onClick} disabled={!props.onClick}>
      <span class="field-tag-band" />
      <span class="field-tag-name">{fieldTitle(def)}</span>
      {fs.buildings > 0 && (
        <span class="field-tag-b">
          {fs.buildings === 5 ? (
            <Icon name="tower" size={16} />
          ) : (
            <>
              <Icon name="shop" size={16} />
              {fs.buildings}
            </>
          )}
        </span>
      )}
      {fs.mortgaged && <span class="field-tag-m">{t('mortgaged')}</span>}
    </button>
  );
}

// ---------- auction ----------

export function AuctionPanel(props: { s: Session; view: GameView }) {
  const { s, view } = props;
  const ph = view.phase;
  const [custom, setCustom] = useState('');
  if (ph.kind !== 'auction') return null;
  const me = s.seatId;
  const L = s.legal();
  const def = fieldDef(view, ph.field);
  const inIt = !!me && ph.bidders.includes(me);
  const leading = ph.leader === me;
  const timer = s.timer?.kind === 'auction' ? s.timer.endsAt : null;
  const min = L?.bid?.min ?? 0;
  const base = ph.leader ? ph.high : 0;
  const bid = (amount: number) => s.act({ type: 'bid', amount } as never);
  const customN = Math.floor(Number(custom));
  return (
    <div class="action paper auction" data-testid="auction-panel">
      <div class="action-head">
        <b>
          <Icon name="gavel" size={22} /> {t('auctionTitle')}
        </b>
        {timer && <Countdown endsAt={timer} />}
      </div>
      <FieldTag v={view} field={ph.field} onClick={() => openModal({ k: 'deed', field: ph.field })} />
      <div class="auction-state">
        <div class={`paddle ${ph.leader ? 'paddle-up' : ''}`} key={ph.leader ? `${ph.leader}:${ph.high}` : 'none'}>
          <small>{t('highBid')}</small>
          <div class="auction-high">{ph.leader ? <Note amount={ph.high} count /> : <span class="muted">{t('noBids')}</span>}</div>
        </div>
        <div class="auction-leader" data-testid="auction-leader">
          {leading ? (
            <b class="good lead-stamp">
              <Icon name="star" size={18} /> {t('youLead')}
            </b>
          ) : ph.leader ? (
            t('leads', { name: nameOf(view, ph.leader) })
          ) : (
            ''
          )}
          {!inIt && <b class="bad">{t('youOut')}</b>}
          <span class="price-hint">
            {t('price')}: {money(def.price ?? 0)}
          </span>
        </div>
      </div>
      {inIt && !leading && L?.bid && (
        <>
          <div class="action-row bid-row">
            {AUCTION_STEPS.map((st) => {
              const amount = Math.max(min, base + st);
              return (
                <Btn kind="primary" disabled={amount > L.bid!.max} onClick={() => bid(amount)} testid={`bid-${st}`}>
                  {ph.leader ? t('bidPlus', { amount: money(st) }) : money(amount)}
                </Btn>
              );
            })}
          </div>
          <div class="action-row bid-own">
            <input
              class="text-input bid-input"
              type="number"
              inputMode="numeric"
              min={min}
              max={L.bid.max}
              step={10}
              placeholder={t('minBid', { amount: money(min) })}
              value={custom}
              aria-label={t('yourBid')}
              data-testid="bid-custom"
              onInput={(e) => setCustom((e.currentTarget as HTMLInputElement).value)}
            />
            <Btn kind="primary" disabled={!(customN >= min && customN <= L.bid.max)} onClick={() => (bid(customN), setCustom(''))} testid="bid-custom-send">
              {customN >= min ? t('bid', { amount: money(customN) }) : t('bidPlain')}
            </Btn>
          </div>
        </>
      )}
      {inIt && !leading && (
        <div class="action-row">
          <Btn onClick={() => s.act({ type: 'passAuction' })} testid="btn-pass-auction">
            <Icon name="hand" /> {t('pass')}
          </Btn>
        </div>
      )}
    </div>
  );
}

// ---------- debt ----------

export function DebtPanel(props: { s: Session; view: GameView }) {
  const { s, view } = props;
  const ph = view.phase;
  if (ph.kind !== 'debt') return null;
  const me = playerById(view, s.seatId!)!;
  const L = s.legal()!;
  const missing = Math.max(0, ph.amount - me.cash);
  const canEver = liquidValue(view, me.id) >= ph.amount;
  const creditor = ph.creditor ? nameOf(view, ph.creditor) : t('theBank');
  return (
    <div class="action paper debt" data-testid="debt-panel">
      <div class="action-head">
        <b class="bad">
          <Icon name="warn" /> {t('debtTitle', { amount: money(ph.amount) })}
        </b>
        <span>{ph.creditor ? t('debtToPlayer', { name: creditor }) : t('debtToBank')}</span>
      </div>
      <div class="debt-figures">
        <div>
          <small>{t('debtCash')}</small>
          <Note amount={me.cash} />
        </div>
        <div>
          <small>{t('stillMissing')}</small>
          <b class={missing ? 'bad big-num' : 'good big-num'} data-testid="debt-missing">
            {missing ? money(missing) : <Icon name="check" />}
          </b>
        </div>
      </div>
      {missing > 0 && (
        <>
          <p class="hint">{canEver ? t('canRaise') : t('cantRaise')}</p>
          <div class="raise-list">
            {L.sell.map((x) => (
              <button type="button" class="raise-item" onClick={() => s.act({ type: 'sell', field: x.field } as never)} data-testid={`raise-sell-${x.field}`}>
                <FieldTag v={view} field={x.field} />
                <span class="good">+{money(x.refund)}</span>
              </button>
            ))}
            {L.mortgage.map((x) => (
              <button type="button" class="raise-item" onClick={() => s.act({ type: 'mortgage', field: x.field } as never)} data-testid={`raise-mortgage-${x.field}`}>
                <FieldTag v={view} field={x.field} />
                <span class="good">
                  {t('mortgage')} +{money(x.amount)}
                </span>
              </button>
            ))}
          </div>
        </>
      )}
      <div class="action-row">
        <Btn kind="primary" big disabled={!L.payDebt?.canPay} onClick={() => s.act({ type: 'payDebt' })} testid="btn-pay-debt">
          <Icon name="cash" /> {t('payDebt', { amount: money(ph.amount) })}
        </Btn>
        {L.trade && L.trade.left > 0 && (
          <Btn onClick={() => openModal({ k: 'trade' })} testid="btn-trade">
            <Icon name="trade" /> {t('trade')}
          </Btn>
        )}
      </div>
      <div class="action-row">
        <Btn
          kind="danger"
          small
          testid="btn-bankrupt"
          onClick={() => openModal({ k: 'confirm', text: t('bankruptConfirm', { name: creditor }), danger: true, yesLabel: t('declareBankrupt'), yes: () => s.act({ type: 'bankrupt' }) })}
        >
          {t('declareBankrupt')}
        </Btn>
      </div>
    </div>
  );
}

// ---------- trades ----------

function SideSummary(props: { v: GameView; side: TradeSide; title: ComponentChildren }) {
  const { v, side } = props;
  const empty = !side.fields.length && !side.cash && !side.passes;
  return (
    <div class="trade-side tray">
      <h4>{props.title}</h4>
      {empty && <p class="muted">{t('nothing')}</p>}
      {side.fields.map((f) => (
        <FieldTag v={v} field={f} onClick={() => openModal({ k: 'deed', field: f })} />
      ))}
      {side.cash > 0 && <Note amount={side.cash} />}
      {side.passes > 0 && (
        <span class="pass-tag">
          <Icon name="ticket" size={18} /> {side.passes} × {t('pass_short')}
        </span>
      )}
    </div>
  );
}

export function IncomingTrade(props: { s: Session; view: GameView }) {
  const { s, view } = props;
  const ph = view.phase;
  if (ph.kind !== 'trade') return null;
  const o = ph.offer;
  const timer = s.timer?.kind === 'trade' ? s.timer.endsAt : null;
  return (
    <div class="action paper trade-in" data-testid="incoming-trade">
      <div class="action-head">
        <b>
          <Icon name="trade" /> {t('incomingTitle', { name: nameOf(view, o.from) })}
        </b>
        {timer && <Countdown endsAt={timer} />}
      </div>
      <div class="trade-cols">
        <SideSummary
          v={view}
          side={o.give}
          title={
            <>
              <Icon name="down" size={16} /> {t('youGet')}
            </>
          }
        />
        <SideSummary
          v={view}
          side={o.take}
          title={
            <>
              <Icon name="up" size={16} /> {t('youGive')}
            </>
          }
        />
      </div>
      <div class="action-row">
        <Btn kind="primary" big onClick={() => s.act({ type: 'acceptTrade' })} testid="btn-accept-trade">
          <Icon name="check" /> {t('accept')}
        </Btn>
        <Btn big onClick={() => s.act({ type: 'declineTrade' })} testid="btn-decline-trade">
          <Icon name="close" size={20} /> {t('decline')}
        </Btn>
      </div>
    </div>
  );
}

const emptySide = (): TradeSide => ({ fields: [], cash: 0, passes: 0 });

function MoneyStepper(props: { value: number; max: number; onChange: (v: number) => void; testid: string }) {
  const set = (v: number) => props.onChange(Math.max(0, Math.min(props.max, Math.floor(v) || 0)));
  return (
    <div class="stepper">
      <button type="button" class="icon-btn" onClick={() => set(props.value - 50)} aria-label="-50">
        <Icon name="minus" size={18} />
      </button>
      <input class="text-input" type="number" inputMode="numeric" min={0} max={props.max} step={10} value={props.value || ''} placeholder="0" data-testid={props.testid} onInput={(e) => set(Number((e.currentTarget as HTMLInputElement).value))} />
      <button type="button" class="icon-btn" onClick={() => set(props.value + 50)} aria-label="+50">
        <Icon name="plus" size={18} />
      </button>
    </div>
  );
}

function TradeFieldList(props: { v: GameView; owner: PlayerState; picked: number[]; onToggle: (f: number) => void; testid: string }) {
  const { v, owner } = props;
  const fields = ownedFields(v, owner.id);
  if (!fields.length) return <p class="muted">{t('noFieldsSide')}</p>;
  return (
    <div class="trade-fields" data-testid={props.testid}>
      {fields.map((f) => {
        const ok = districtClear(v, f);
        const on = props.picked.includes(f);
        return (
          <button type="button" class={`trade-field ${on ? 'on' : ''}`} disabled={!ok} title={ok ? '' : t('notTradable')} onClick={() => props.onToggle(f)} data-testid={`tf-${f}`}>
            <span class="check" aria-hidden="true">
              {on && <Icon name="check" size={16} />}
            </span>
            <FieldTag v={v} field={f} />
            {!ok && <small class="muted">{t('notTradable')}</small>}
          </button>
        );
      })}
    </div>
  );
}

export function TradeBuilder(props: { to?: string; onClose: () => void }) {
  const s = useSession();
  const view = s?.view;
  const me = s?.seatId;
  const L = s?.legal();
  const targets = L?.trade?.targets ?? [];
  const [to, setTo] = useState<string | undefined>(props.to && targets.includes(props.to) ? props.to : targets[0]);
  const [give, setGive] = useState<TradeSide>(emptySide());
  const [take, setTake] = useState<TradeSide>(emptySide());
  useEffect(() => {
    setTake(emptySide());
  }, [to]);
  if (!s || !view || !me || !L?.trade) {
    return (
      <Sheet title={t('tradeTitle')} onClose={props.onClose}>
        <p>{t('manageNotNow')}</p>
      </Sheet>
    );
  }
  const mine = playerById(view, me)!;
  const other = to ? playerById(view, to) : undefined;
  const offer: TradeOffer | null = other ? { from: me, to: other.id, give, take } : null;
  const reason = offer ? validateTrade(view, offer) : 'bad players';
  const toggle = (side: 'give' | 'take', f: number) => {
    const set = side === 'give' ? setGive : setTake;
    set((x) => ({ ...x, fields: x.fields.includes(f) ? x.fields.filter((y) => y !== f) : [...x.fields, f] }));
  };
  return (
    <Sheet
      title={
        <>
          <Icon name="trade" /> {t('tradeTitle')}
        </>
      }
      onClose={props.onClose}
      testid="trade-builder"
      class="trade-sheet"
      wide
    >
      <div class="field-label">{t('tradeWith')}</div>
      <div class="target-row">
        {targets.map((id) => {
          const p = playerById(view, id)!;
          return (
            <button type="button" class={`target ${id === to ? 'on' : ''}`} onClick={() => setTo(id)} data-testid={`trade-target-${id}`}>
              <PieceImg piece={p.piece} color={p.color} size={30} />
              <span>{p.name}</span>
            </button>
          );
        })}
      </div>
      {other && (
        <div class="trade-cols">
          <div class="trade-side tray tray-mine">
            <h4>
              <Icon name="up" size={16} /> {t('youGive')}
            </h4>
            <TradeFieldList v={view} owner={mine} picked={give.fields} onToggle={(f) => toggle('give', f)} testid="give-fields" />
            <div class="field-label">
              {t('money')} <Note amount={mine.cash} small />
            </div>
            <MoneyStepper value={give.cash} max={mine.cash} onChange={(cash) => setGive((x) => ({ ...x, cash }))} testid="give-cash" />
            {mine.passes.length > 0 && (
              <label class="pass-pick">
                <input type="checkbox" checked={give.passes > 0} onChange={(e) => setGive((x) => ({ ...x, passes: (e.currentTarget as HTMLInputElement).checked ? 1 : 0 }))} /> <Icon name="ticket" size={18} /> {t('passes')}
              </label>
            )}
          </div>
          <div class="trade-side tray tray-theirs">
            <h4>
              <Icon name="down" size={16} /> {t('youGet')}
            </h4>
            <TradeFieldList v={view} owner={other} picked={take.fields} onToggle={(f) => toggle('take', f)} testid="take-fields" />
            <div class="field-label">
              {t('money')} <Note amount={other.cash} small />
            </div>
            <MoneyStepper value={take.cash} max={other.cash} onChange={(cash) => setTake((x) => ({ ...x, cash }))} testid="take-cash" />
            {other.passes.length > 0 && (
              <label class="pass-pick">
                <input type="checkbox" checked={take.passes > 0} onChange={(e) => setTake((x) => ({ ...x, passes: (e.currentTarget as HTMLInputElement).checked ? 1 : 0 }))} /> <Icon name="ticket" size={18} /> {t('passes')}
              </label>
            )}
          </div>
        </div>
      )}
      <div class="sheet-foot">
        <p class="hint">{reason === 'empty offer' ? t('emptyOffer') : reason === 'must cover debt' ? t('tradeCoverDebt') : t('offersLeft', { n: L.trade.left })}</p>
        <Btn
          kind="primary"
          big
          wide
          disabled={!!reason}
          onClick={() => {
            if (offer && !reason) {
              s.propose(offer);
              props.onClose();
            }
          }}
          testid="btn-send-offer"
        >
          <Icon name="mail" /> {t('sendOffer')}
        </Btn>
      </div>
    </Sheet>
  );
}

// ---------- deed card ----------

export function Deed(props: { field: number; onClose: () => void }) {
  const s = useSession();
  const l = useStore(lang);
  const view = s?.display ?? s?.view;
  if (!view) return null;
  const v = view;
  const def = fieldDef(v, props.field);
  const fs = v.fields[props.field];
  const board = getBoard(v.config.board);
  const owner = fs.owner ? playerById(v, fs.owner) : undefined;
  const L = s?.ready ? s.legal() : null;
  const color = districtColor(v, def);
  const has = <T extends { field: number }>(list: T[] | undefined) => list?.find((x) => x.field === props.field);
  const build = has(L?.build);
  const sell = has(L?.sell);
  const mort = has(L?.mortgage);
  const lift = has(L?.lift);
  const rentNow = fs.owner && !fs.mortgaged && def.kind !== 'utility' ? rentFor(v, props.field, 7) : null;
  let body;
  // the board's own rule for this street (seasons, start-ups, snow)
  const tag = def.district ? board.districts.find((d) => d.id === def.district)?.tag : undefined;
  const ruleLine = [
    board.rule === 'seasons' && tag === 'summer' ? t('deedSummer') : '',
    board.rule === 'seasons' && tag === 'winter' ? t('deedWinter') : '',
    board.rule === 'market' && tag === 'startup' ? t('deedStartup') : '',
    snowedIn(v, props.field) ? t('deedSnowed', { n: fs.snow ?? v.round }) : '',
  ]
    .filter(Boolean)
    .join(' ');
  if (def.kind === 'property') {
    const r = def.rent!;
    const rows: [string, number, boolean][] = [
      [t('rentBase'), r[0], fs.buildings === 0],
      [t('rentDistrict'), r[0] * 2, false],
      [t('rentShops1'), r[1], fs.buildings === 1],
      [t('rentShops2'), r[2], fs.buildings === 2],
      [t('rentShops3'), r[3], fs.buildings === 3],
      [t('rentShops4'), r[4], fs.buildings === 4],
      [t('rentTower'), r[5], fs.buildings === 5],
    ];
    body = (
      <>
        <table class="rent-table">
          <tbody>
            {rows.map(([label, amount, on]) => (
              <tr class={on && fs.owner ? 'on' : ''}>
                <td>{label}</td>
                <td>{money(amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {ruleLine && <p class="deed-rule">{ruleLine}</p>}
        <div class="deed-facts">
          <div>
            {t('buildCost')} <b>{money(def.buildCost!)}</b>
          </div>
          <div>
            {t('mortgageValue')} <b>{money(mortgageValue(def))}</b>
          </div>
        </div>
      </>
    );
  } else if (def.kind === 'transit') {
    body = (
      <table class="rent-table">
        <tbody>
          {board.transitRent.map((amount, i) => (
            <tr>
              <td>{i === 0 ? t('transitRent1') : t('transitRent', { n: i + 1 })}</td>
              <td>{money(amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  } else if (def.kind === 'utility') {
    body = (
      <>
        <p>{t('utilityRent1', { f: board.utilityFactor[0] })}</p>
        <p>{t('utilityRent2', { f: board.utilityFactor[1] })}</p>
      </>
    );
  } else {
    const txt: Record<string, string> = {
      start: t('startField', { amount: money(board.salary) }),
      impound: t('impoundField'),
      park: v.config.jackpot ? t('parkFieldPot', { amount: money(v.jackpot) }) : t('parkField'),
      towaway: t('towField'),
      card: def.deck ? t('cardField', { deck: deckName(def.deck, l) }) : '',
      tax: v.config.jackpot ? t('taxFieldPot', { amount: money(def.tax ?? 0) }) : t('taxField', { amount: money(def.tax ?? 0) }),
      special: def.special ? t(`special_${def.special}`, { win: money(Math.max(...WHEEL)), lose: money(-Math.min(...WHEEL)) }) : '',
    };
    body = <p class="deed-text">{txt[def.kind]}</p>;
  }
  const ownable = def.kind === 'property' || def.kind === 'transit' || def.kind === 'utility';
  return (
    <Sheet onClose={props.onClose} class="deed-sheet" testid="deed">
      <div class={`deed ${fs.mortgaged ? 'deed-mortgaged' : ''}`} style={{ '--dc': color }}>
        <div class="deed-band">
          <small>{def.district ? districtName(def.district, l) : t('titleDeed')}</small>
          <h2>{fieldTitle(def, l)}</h2>
        </div>
        {ownable && (
          <div class="deed-owner">
            {owner ? (
              <>
                <PieceImg piece={owner.piece} color={owner.color} size={26} />
                <span>
                  {t('owner')}: <b>{owner.name}</b>
                </span>
              </>
            ) : (
              <span>
                {t('forSale')} · {t('price')} <b>{money(def.price!)}</b>
              </span>
            )}
            {fs.mortgaged && <span class="stamp deed-stamp">{t('mortgaged')}</span>}
          </div>
        )}
        {owner && def.kind === 'property' && (
          <div class="deed-owner">
            {t('buildings')}: <b>{fs.buildings === 5 ? t('tower') : fs.buildings === 1 ? t('shop1') : fs.buildings ? t('shopsN', { n: fs.buildings }) : '—'}</b>
            {rentNow !== null && (
              <span>
                · {t('rent')} <b>{money(rentNow)}</b>
              </span>
            )}
          </div>
        )}
        <div class="deed-body">{body}</div>
        {(build || sell || mort || lift) && (
          <div class="deed-actions">
            {build && (
              <Btn kind="primary" onClick={() => s!.act({ type: 'build', field: props.field } as never)} testid="deed-build">
                <Icon name={fs.buildings === 4 ? 'tower' : 'shop'} /> {fs.buildings === 4 ? t('buildTower') : t('build')} ({money(build.cost)})
              </Btn>
            )}
            {sell && (
              <Btn onClick={() => s!.act({ type: 'sell', field: props.field } as never)} testid="deed-sell">
                {t('sell')} (+{money(sell.refund)})
              </Btn>
            )}
            {mort && (
              <Btn onClick={() => s!.act({ type: 'mortgage', field: props.field } as never)} testid="deed-mortgage">
                {t('mortgage')} (+{money(mort.amount)})
              </Btn>
            )}
            {lift && (
              <Btn kind="gold" onClick={() => s!.act({ type: 'lift', field: props.field } as never)} testid="deed-lift">
                {t('lift')} ({money(lift.cost)})
              </Btn>
            )}
          </div>
        )}
      </div>
    </Sheet>
  );
}

// ---------- my fields ----------

export function MyFields(props: { onClose: () => void }) {
  const s = useSession();
  useStore(lang);
  const view = s?.view;
  const me = s?.seatId;
  if (!s || !view || !me) return null;
  const L = s.ready ? s.legal() : null;
  const mine = ownedFields(view, me);
  const b = boardOf(view);
  const groups: { title: string; color: string; fields: number[] }[] = [];
  for (const d of b.districts) {
    const f = d.fields.filter((i) => mine.includes(i));
    if (f.length) groups.push({ title: `${districtName(d.id)} (${f.length}/${d.fields.length})`, color: d.color, fields: f });
  }
  const other = mine.filter((i) => fieldDef(view, i).kind !== 'property');
  if (other.length) groups.push({ title: '', color: '#4a5563', fields: other });
  const canManage = !!L && (L.build.length + L.sell.length + L.mortgage.length + L.lift.length > 0);
  const hint = !L ? t('manageNotNow') : L.build.length || L.lift.length || view.phase.kind === 'roll' || view.phase.kind === 'endTurn' ? t('manageHint') : canManage ? t('manageRaiseOnly') : t('manageNotNow');
  const has = <T extends { field: number }>(list: T[] | undefined, f: number) => list?.find((x) => x.field === f);
  const p = playerById(view, me)!;
  return (
    <Sheet
      title={
        <>
          <Icon name="houses" /> {t('myFields')}
        </>
      }
      onClose={props.onClose}
      testid="my-fields"
      wide
    >
      <div class="myfields-top">
        <Note amount={p.cash} />
        {p.passes.length > 0 && <span class="pass-tag"><Icon name="ticket" size={18} /> {t('passesHeld', { n: p.passes.length })}</span>}
      </div>
      <p class="hint">{mine.length ? hint : t('noFields')}</p>
      {groups.map((g) => (
        <div class="fgroup" style={{ '--dc': g.color }}>
          <h4>
            {g.title || (
              <>
                <Icon name="tram" size={18} /> <Icon name="bolt" size={18} />
              </>
            )}
          </h4>
          {g.fields.map((f) => {
            const build = has(L?.build, f);
            const sell = has(L?.sell, f);
            const mort = has(L?.mortgage, f);
            const lift = has(L?.lift, f);
            return (
              <div class="frow">
                <FieldTag v={view} field={f} onClick={() => openModal({ k: 'deed', field: f })} />
                <div class="frow-btns">
                  {build && (
                    <Btn small kind="primary" onClick={() => s.act({ type: 'build', field: f } as never)} title={money(build.cost)} testid={`mf-build-${f}`}>
                      <Icon name="shop" size={18} />+ {money(build.cost)}
                    </Btn>
                  )}
                  {sell && (
                    <Btn small onClick={() => s.act({ type: 'sell', field: f } as never)} title={money(sell.refund)} testid={`mf-sell-${f}`}>
                      <Icon name="shop" size={18} />− {money(sell.refund)}
                    </Btn>
                  )}
                  {mort && (
                    <Btn small onClick={() => s.act({ type: 'mortgage', field: f } as never)} testid={`mf-mortgage-${f}`}>
                      {t('mortgage')} +{money(mort.amount)}
                    </Btn>
                  )}
                  {lift && (
                    <Btn small kind="gold" onClick={() => s.act({ type: 'lift', field: f } as never)} testid={`mf-lift-${f}`}>
                      {t('lift')} {money(lift.cost)}
                    </Btn>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ))}
    </Sheet>
  );
}

// ---------- game over ----------

export function GameOverPanel(props: { s: Session; view: GameView }) {
  const { s, view } = props;
  useStore(lang);
  const me = s.seatId;
  const st = standings(view);
  const winner = view.winner ? playerById(view, view.winner) : undefined;
  const fun = useMemo(() => funStats(view), [view.seq]);
  const res = s.result;
  const isLocal = s.kind === 'local';
  const canRematch = isLocal || s.isHost;
  return (
    <div class="action paper gameover" data-testid="game-over">
      <h2 class="gameover-title">
        <Icon name={view.winner === me ? 'trophy' : 'flag'} size={28} />
        {view.winner === me ? t('youWon') : t('winnerIs', { name: winner?.name ?? '?' })}
      </h2>
      <p class="hint center">{view.endReason === 'rounds' ? t('endReason_rounds', { n: view.config.rounds }) : t(`endReason_${view.endReason ?? 'lastStanding'}` as never)}</p>
      <ol class="standings">
        {st.map((x) => {
          const p = playerById(view, x.playerId)!;
          return (
            <li class={x.playerId === me ? 'me' : ''}>
              <span class="rank">{x.rank}</span>
              <PieceImg piece={p.piece} color={p.color} size={28} />
              <span class="st-name">{p.name}</span>
              {x.bankrupt ? <span class="out-tag">{t('bankruptTag')}</span> : <Note amount={x.netWorth} small />}
            </li>
          );
        })}
      </ol>
      {fun.length > 0 && (
        <ul class="fun-stats">
          {fun.map((f) => (
            <li>
              <span>{f.label}</span>
              <b>
                {f.name} · {f.value}
              </b>
            </li>
          ))}
        </ul>
      )}
      {res && <p class="hint center">{res.counts ? t('scoreCounts') : view.players.some((p) => p.id !== me && p.bot !== 'easy') ? '' : t('scoreNoCount')}</p>}
      {res && res.unlocked.length > 0 && (
        <button type="button" class="unlock-note" onClick={() => {
          s.leave();
          setSession(null);
          go('collection');
        }} data-testid="unlock-note">
          <Icon name="palette" size={22} />
          <span>
            <b>{t('newBadge')}</b> {t('unlockedNew', { list: res.unlocked.map((l) => lookName(l)).join(', ') })}
          </span>
        </button>
      )}
      <div class="action-row">
        {canRematch ? (
          <Btn kind="primary" onClick={() => s.send({ type: 'rematch' })} testid="btn-rematch">
            <Icon name="again" /> {t('rematch')}
          </Btn>
        ) : (
          <span class="hint">{t('waitRematch')}</span>
        )}
        <Btn
          onClick={() => {
            const online = s.kind === 'online';
            s.leave();
            setSession(null);
            go(online ? 'online' : 'setup');
          }}
          testid="btn-new-game"
        >
          <Icon name="spark" /> {t('newGame')}
        </Btn>
        <Btn
          kind="ghost"
          onClick={() => {
            s.leave();
            setSession(null);
            go('title');
          }}
          testid="btn-to-title"
        >
          {t('toTitle')}
        </Btn>
      </div>
    </div>
  );
}

function funStats(view: GameView): { label: string; name: string; value: string }[] {
  const out: { label: string; name: string; value: string }[] = [];
  const best = (key: keyof PlayerState['stats'], label: string, fmt: (n: number) => string) => {
    const p = [...view.players].sort((a, b) => b.stats[key] - a.stats[key])[0];
    if (p && p.stats[key] > 0) out.push({ label, name: p.name, value: fmt(p.stats[key]) });
  };
  best('rentCollected', t('st_rent'), money);
  best('biggestRent', t('st_biggestRent'), money);
  best('buildingsBuilt', t('st_buildings'), String);
  best('auctionsWon', t('st_auctions'), String);
  best('tradesMade', t('st_trades'), String);
  best('timesImpounded', t('st_impound'), String);
  best('doublesRolled', t('st_doubles'), String);
  return out.slice(0, 5);
}

// ---------- menu, log, confirm ----------

export function MenuSheet(props: { onClose: () => void }) {
  const s = useSession();
  useStore(lang);
  useStore(profile);
  const [howto, setHowto] = useState(false);
  if (howto)
    return (
      <Sheet
        title={
          <>
            <Icon name="book" /> {t('howToPlay')}
          </>
        }
        onClose={() => setHowto(false)}
        class="booklet"
        wide
      >
        <HowToContent />
      </Sheet>
    );
  const leave = () => {
    const local = s?.kind === 'local';
    openModal({
      k: 'confirm',
      text: t('leaveConfirm'),
      note: local ? t('leaveLocalNote') : t('leaveOnlineNote'),
      yesLabel: t('leaveGame'),
      danger: true,
      yes: () => {
        s?.leave();
        setSession(null);
        go('title');
      },
    });
  };
  return (
    <Sheet title={t('menu')} onClose={props.onClose} testid="menu" class="notepad">
      <GeneralSettings onSpeed={(sp) => (s ? s.setSpeed(sp) : setProfile((x) => ({ ...x, speed: sp })))} />
      <div class="menu-col">
        <Btn wide onClick={() => setHowto(true)} testid="menu-howto">
          <Icon name="book" /> {t('howToPlay')}
        </Btn>
        <Btn wide kind="danger" onClick={leave} testid="menu-leave">
          <Icon name="door" /> {t('leaveGame')}
        </Btn>
      </div>
    </Sheet>
  );
}

export function LogSheet(props: { onClose: () => void }) {
  const s = useSession();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollTo(0, ref.current.scrollHeight);
  });
  return (
    <Sheet
      title={
        <>
          <Icon name="receipt" /> {t('log')}
        </>
      }
      onClose={props.onClose}
      testid="log"
      class="log-sheet"
    >
      <div class="log-list" ref={ref}>
        {(s?.log ?? []).map((l) => (
          <div key={l.id}>{l.text}</div>
        ))}
      </div>
    </Sheet>
  );
}

export function ConfirmSheet(props: { text: string; note?: string; yesLabel?: string; danger?: boolean; onYes: () => void; onClose: () => void }) {
  return (
    <Sheet onClose={props.onClose} testid="confirm" class="confirm">
      <p class="confirm-text">{props.text}</p>
      {props.note && <p class="hint">{props.note}</p>}
      <div class="action-row">
        <Btn
          kind={props.danger ? 'danger' : 'primary'}
          onClick={() => {
            props.onClose();
            props.onYes();
          }}
          testid="confirm-yes"
        >
          {props.yesLabel ?? t('yes')}
        </Btn>
        <Btn onClick={props.onClose} testid="confirm-no">
          {t('cancel')}
        </Btn>
      </div>
    </Sheet>
  );
}

