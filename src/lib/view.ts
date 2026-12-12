/**
 * Vista della partita per un singolo giocatore (multi-telefono).
 *
 * Il client non riceve mai le puntate segrete degli altri: solo quelle di
 * `visibleBets`. Ma quote, classifica e "mia area" dipendono da TUTTE le
 * puntate, quindi si calcolano qui, sul server, e si mandano già pronte.
 * Nessuna regola nuova: si usano solo le funzioni del motore.
 */
import {
  Bet,
  DEFAULT_CONFIG,
  GameConfig,
  GameState,
  LogEntry,
  Market,
  OddsRow,
  OutcomeId,
  Player,
  PlayerId,
  PrivateArea,
  Standing,
  leaderboard,
  oddsOf,
  previewPayout,
  privateArea,
  syncClock,
  visibleBets,
} from "./engine";
import { adminId, newMarketsClosed } from "./settings";
import { betsCloseAt } from "./deadline";

export interface MarketView extends Market {
  /** Quote attuali (calcolate con tutte le puntate) */
  odds: OddsRow[];
  /** Qualcun altro ha puntato su questo mercato (senza dire chi né cosa) */
  othersHaveBet: boolean;
}

export interface GameView {
  code: string;
  config: GameConfig;
  players: Player[];
  guests: string[];
  log: LogEntry[];
  version: number;
  markets: MarketView[];
  /** Solo le puntate che `me` può vedere */
  bets: Bet[];
  me: PlayerId;
  leaderboard: Standing[];
  area: PrivateArea;
  /** `me` è l'organizzatore (può cambiare le impostazioni) */
  isAdmin: boolean;
  /** L'organizzatore ha chiuso la creazione di nuovi mercati */
  newMarketsClosed: boolean;
  /** Orario (ms) di chiusura delle puntate per tutta la partita, se c'è */
  betsCloseAt?: number;
  /** Ora del server (ms), per i conti alla rovescia sul telefono */
  now: number;
}

export function viewFor(state: GameState, me: PlayerId, now: number): GameView {
  const s = syncClock(state, now);
  const area = privateArea(s, me); // lancia GameError se `me` non esiste
  return {
    code: s.code,
    config: s.config,
    players: s.players,
    guests: s.guests,
    log: s.log,
    version: s.version,
    markets: s.markets.map((m) => ({
      ...m,
      odds: oddsOf(s, m),
      othersHaveBet: s.bets.some((b) => b.marketId === m.id && b.playerId !== me),
    })),
    bets: s.markets.flatMap((m) => visibleBets(s, m.id, me)),
    me,
    leaderboard: leaderboard(s),
    area,
    isAdmin: adminId(s) === me,
    newMarketsClosed: newMarketsClosed(s),
    betsCloseAt: betsCloseAt(s),
    now,
  };
}

/**
 * `previewPayout` del motore, calcolato dalle quote della vista (il client non
 * ha tutte le puntate). Ricostruisce i piatti con uno stato fittizio senza seed
 * (il seed è già dentro `pool`) e chiama il motore.
 */
export function previewFromView(m: MarketView, outcomeId: OutcomeId, stake: number): number {
  const fake = {
    config: { ...DEFAULT_CONFIG, houseSeedPerOutcome: 0 },
    bets: m.odds.map((r, i) => ({
      id: `pool${i}`,
      marketId: m.id,
      playerId: "pool",
      outcomeId: r.outcome.id,
      stake: r.pool,
      at: 0,
    })),
  } as unknown as GameState;
  return previewPayout(fake, m, outcomeId, stake);
}
