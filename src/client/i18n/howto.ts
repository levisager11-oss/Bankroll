// "How to play": the real rules of Bankroll, short. Each section: icon, title, lines.
import type { Lang } from '../core/profile';

export interface HowtoSection {
  icon: string;
  kind?: 'corner' | 'field' | 'money';
  title: string;
  lines: string[];
}

const EN: HowtoSection[] = [
  { icon: '🎯', title: 'The goal', lines: ['Buy streets, collect rent and build. Players who cannot pay go bankrupt.', 'Quick game: after 12 rounds the richest player wins, and everyone starts with more money. Classic: the last one standing wins, or the richest after 12, 20 or 30 rounds.'] },
  { icon: '🎲', title: 'Your turn', lines: ['Roll two dice and drive that many fields around the board.', 'Doubles: roll again. A third double in one turn sends you to the Impound Lot.'] },
  { icon: '🏛️', kind: 'corner', title: 'City Hall', lines: ['Every time you pass or land here you collect your salary ($200 on the big board, $175 on the three theme boards, $150 on the small one).'] },
  { icon: '🚧', kind: 'corner', title: 'Impound Lot', lines: ['Just visiting costs nothing.', 'Towed here? Roll doubles to leave, pay the $50 fine, or use a release pass. After 3 failed tries you pay and drive on.'] },
  { icon: '🌳', kind: 'corner', title: 'City Park', lines: ['A free rest. With the park jackpot rule, taxes and fines collect here and whoever lands on the park wins them.'] },
  { icon: '🚨', kind: 'corner', title: 'Tow-away Zone', lines: ['Land here and your vehicle is towed straight to the Impound Lot. No salary on the way.'] },
  { icon: '🏘️', kind: 'field', title: 'Districts', lines: ['Streets of one color form a district, from the Back Alleys to the Skyline.', 'Land on a free field: buy it, or it goes to auction. Others pay you rent when they land on it.', 'Own a whole district and its rent doubles.'] },
  { icon: '🏪', kind: 'field', title: 'Shops and towers', lines: ['With a whole district you can build up to 4 shops per street, then a tower. Build evenly: one street never gets 2 more than another.', 'Every building makes the rent much higher. Sell a building back for half its cost.'] },
  { icon: '🚋', kind: 'field', title: 'Transit and utilities', lines: ['Transit lines: the more lines you own, the higher the rent.', 'Solar Farm and Data Center: rent is the dice roll × 4, or × 10 when you own both.'] },
  { icon: '🃏', title: 'Cards', lines: ['Land on City News or Lucky Break and draw a card: money, a trip, a bill… or a release pass to keep.'] },
  { icon: '🔨', title: 'Auctions', lines: ['Everyone can bid, the one who landed too. Raise with the quick buttons or type your bid.', 'The auction ends a few seconds after the last bid. Pass to drop out.'] },
  { icon: '🤝', title: 'Trading', lines: ['On your turn, offer fields, money and release passes to another player, up to 3 offers per turn.', 'Fields of a district with buildings cannot be traded: sell the buildings first.'] },
  { icon: '🏦', kind: 'money', title: 'Mortgages', lines: ['Short on cash? Mortgage a field for half its price. It earns no rent while mortgaged.', 'Lift the mortgage later for that amount + 10 %.'] },
  { icon: '📉', kind: 'money', title: 'Debts and bankruptcy', lines: ['If you cannot pay, sell buildings and mortgage fields until you can.', 'If even that is not enough you go bankrupt: everything goes to the player you owe, or back to the bank and up for auction.'] },
  { icon: '🏆', title: 'Winning', lines: ['Fortune = cash + field prices (half if mortgaged) + buildings at cost.', 'Later seats start with a little more money to make up for moving later.'] },
  { icon: '☀️', kind: 'field', title: 'Sunny Bay', lines: ['Seasons change every 3 rounds, starting with summer. Summer streets (sun) earn 1.5× rent in summer and half in winter; winter streets (snowflake) the other way round.', 'The Lucky Wheel on the pier pays up to $150 or costs up to $100.'] },
  { icon: '❄️', kind: 'field', title: 'Snowpeak', lines: ['The Weather Station and the Snowstorm card snow in a district until the end of the next round: no rent and no building there.', 'The Snow plow card clears every street. Three lifts run up the mountain.'] },
  { icon: '📈', kind: 'field', title: 'Byte City', lines: ['The Stock Exchange and some cards move the market until the end of the next round: in a boom start-up rents (rocket) double, in a bust they are halved.'] },
];

const DE: HowtoSection[] = [
  { icon: '🎯', title: 'Das Ziel', lines: ['Kaufe Strassen, kassiere Miete und baue. Wer nicht zahlen kann, geht bankrott.', 'Schnelles Spiel: Nach 12 Runden gewinnt, wer am reichsten ist, und alle starten mit mehr Geld. Klassisch: Wer übrig bleibt, gewinnt – oder wer nach 12, 20 oder 30 Runden am reichsten ist.'] },
  { icon: '🎲', title: 'Dein Zug', lines: ['Würfle mit zwei Würfeln und fahre so viele Felder weiter.', 'Pasch: nochmals würfeln. Der dritte Pasch in einem Zug bringt dich auf den Abschlepphof.'] },
  { icon: '🏛️', kind: 'corner', title: 'Rathaus', lines: ['Jedes Mal, wenn du vorbeifährst oder hier landest, bekommst du deinen Lohn (200 $ auf dem grossen Brett, 175 $ auf den drei Themenbrettern, 150 $ auf dem kleinen).'] },
  { icon: '🚧', kind: 'corner', title: 'Abschlepphof', lines: ['Nur zu Besuch kostet nichts.', 'Abgeschleppt? Würfle einen Pasch, zahle 50 $ Busse oder nutze eine Freikarte. Nach 3 Fehlversuchen zahlst du und fährst weiter.'] },
  { icon: '🌳', kind: 'corner', title: 'Stadtpark', lines: ['Eine Pause. Mit der Jackpot-Regel sammeln sich hier Steuern und Bussen, und wer im Park landet, gewinnt sie.'] },
  { icon: '🚨', kind: 'corner', title: 'Abschleppzone', lines: ['Landest du hier, wird dein Fahrzeug direkt auf den Abschlepphof gebracht. Ohne Lohn.'] },
  { icon: '🏘️', kind: 'field', title: 'Viertel', lines: ['Strassen in einer Farbe bilden ein Viertel, von den Hinterhöfen bis zur Skyline.', 'Landest du auf einem freien Feld, kaufst du es – sonst wird es versteigert. Wer auf deinem Feld landet, zahlt dir Miete.', 'Gehört dir ein ganzes Viertel, verdoppelt sich die Miete.'] },
  { icon: '🏪', kind: 'field', title: 'Läden und Türme', lines: ['Mit einem ganzen Viertel baust du bis zu 4 Läden pro Strasse, dann einen Turm. Baue gleichmässig: Keine Strasse hat 2 Gebäude mehr als eine andere.', 'Jedes Gebäude macht die Miete viel höher. Verkaufen bringt die Hälfte der Kosten zurück.'] },
  { icon: '🚋', kind: 'field', title: 'Verkehr und Werke', lines: ['Verkehrslinien: Je mehr Linien dir gehören, desto höher die Miete.', 'Solarpark und Rechenzentrum: Miete ist der Wurf × 4, oder × 10, wenn dir beide gehören.'] },
  { icon: '🃏', title: 'Karten', lines: ['Auf „Stadtnachrichten“ oder „Glücksfall“ ziehst du eine Karte: Geld, eine Fahrt, eine Rechnung … oder eine Freikarte zum Behalten.'] },
  { icon: '🔨', title: 'Versteigerungen', lines: ['Alle dürfen bieten, auch wer auf dem Feld gelandet ist. Erhöhe mit den Knöpfen oder tippe dein Gebot ein.', 'Die Versteigerung endet ein paar Sekunden nach dem letzten Gebot. Mit „Aussteigen“ bist du raus.'] },
  { icon: '🤝', title: 'Tauschen', lines: ['In deinem Zug kannst du Felder, Geld und Freikarten tauschen, bis zu 3 Angebote pro Zug.', 'Felder eines Viertels mit Gebäuden sind nicht tauschbar: Verkaufe zuerst die Gebäude.'] },
  { icon: '🏦', kind: 'money', title: 'Belehnen', lines: ['Knapp bei Kasse? Belehne ein Feld für den halben Preis. Belehnt bringt es keine Miete.', 'Lösen kostet später diesen Betrag + 10 %.'] },
  { icon: '📉', kind: 'money', title: 'Schulden und Bankrott', lines: ['Kannst du nicht zahlen, verkaufe Gebäude und belehne Felder, bis es reicht.', 'Reicht auch das nicht, bist du bankrott: Alles geht an den, dem du schuldest – oder zurück an die Bank und wird versteigert.'] },
  { icon: '🏆', title: 'Gewinnen', lines: ['Vermögen = Geld + Feldpreise (belehnt die Hälfte) + Gebäude zum Baupreis.', 'Spätere Plätze starten mit etwas mehr Geld, weil sie später fahren.'] },
  { icon: '☀️', kind: 'field', title: 'Sunny Bay', lines: ['Die Jahreszeiten wechseln alle 3 Runden, zuerst kommt der Sommer. Sommerstrassen (Sonne) bringen im Sommer 1,5-mal so viel Miete und im Winter die Hälfte, Winterstrassen (Schneeflocke) umgekehrt.', 'Das Glücksrad am Pier zahlt bis zu 150 $ oder kostet bis zu 100 $.'] },
  { icon: '❄️', kind: 'field', title: 'Snowpeak', lines: ['Die Wetterstation und die Karte „Schneesturm“ schneien ein Viertel bis Ende der nächsten Runde ein: keine Miete und kein Bauen dort.', 'Die Karte „Schneepflug“ räumt alle Strassen frei. Drei Bahnen fahren auf den Berg.'] },
  { icon: '📈', kind: 'field', title: 'Byte City', lines: ['Die Börse und manche Karten bewegen den Markt bis Ende der nächsten Runde: Im Boom verdoppeln sich die Mieten der Start-ups (Rakete), in der Krise halbieren sie sich.'] },
];

export function howto(l: Lang): HowtoSection[] {
  return l === 'de' ? DE : EN;
}
