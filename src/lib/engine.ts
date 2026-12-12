/**
 * Fanta Serata — motore di gioco (logica pura, nessuna dipendenza).
 *
 * Modello: scommesse "a totalizzatore" (parimutuel). Tutte le puntate di un
 * mercato finiscono in un unico piatto; chi indovina si divide il piatto in
 * proporzione a quanto ha puntato. Nessuno deve fare da "banco" e decidere le
 * quote: le quote nascono da come scommettono i giocatori.
 *
 * Per evitare che con 3 giocatori il piatto sia sempre vuoto, il banco mette
 * un piccolo "seed" di fiches su ogni esito (houseSeedPerOutcome). Questo crea
 * quote di partenza e premia chi scommette controcorrente.
 *
 * Tutto lo stato è un singolo oggetto JSON serializzabile (GameState) e ogni
 * modifica passa da `applyAction(state, action)`, che restituisce un NUOVO
 * stato o lancia GameError. Così lo si può salvare tale e quale su Redis/DB.
 */

// ───────────────────────────── Tipi ─────────────────────────────

export type PlayerId = string;
export type MarketId = string;
export type OutcomeId = string;

export const VOID = "__VOID__" as const;
export type ResultId = OutcomeId | typeof VOID;

export interface GameConfig {
  /** Fiches iniziali di ogni giocatore */
  startingBalance: number;
  /** Massimo che un giocatore può puntare in totale su un singolo mercato */
  maxStakePerMarket: number;
  /** Fiches messe dal banco su ogni esito (0 = parimutuel puro) */
  houseSeedPerOutcome: number;
  /** Quanti giocatori diversi (proponente incluso) devono confermare un risultato */
  quorum: number;
  /** Puntate segrete finché il mercato non è deciso (le quote restano visibili) */
  hiddenBets: boolean;
}

export const DEFAULT_CONFIG: GameConfig = {
  startingBalance: 1000,
  maxStakePerMarket: 300,
  houseSeedPerOutcome: 50,
  quorum: 2,
  hiddenBets: true,
};

export interface Player {
  id: PlayerId;
  name: string;
  balance: number;
}

export interface Outcome {
  id: OutcomeId;
  label: string;
}

export type MarketKind = "yesno" | "choice" | "overunder";
export type MarketStatus = "open" | "locked" | "resolved" | "void";

export interface Proposal {
  result: ResultId;
  by: PlayerId;
  approvals: PlayerId[];
}

export interface Market {
  id: MarketId;
  title: string;
  kind: MarketKind;
  /** Etichetta libera per raggruppare (es. "Arrivo", "Dolce e saluti") */
  tag?: string;
  outcomes: Outcome[];
  /** Solo per over/under: la linea (es. 2.5) */
  line?: number;
  /** Solo per over/under: contatore aggiornato durante la cena */
  counter?: number;
  createdBy: PlayerId | "system";
  createdAt: number;
  /** Timestamp (ms) dopo cui non si accettano più puntate */
  closesAt?: number;
  status: MarketStatus;
  proposal?: Proposal;
  result?: ResultId;
  /** Vincite pagate a ciascun giocatore alla chiusura */
  payouts?: Record<PlayerId, number>;
}

export interface Bet {
  id: string;
  marketId: MarketId;
  playerId: PlayerId;
  outcomeId: OutcomeId;
  stake: number;
  at: number;
}

export interface LogEntry {
  at: number;
  text: string;
}

export interface GameState {
  code: string;
  config: GameConfig;
  players: Player[];
  markets: Market[];
  bets: Bet[];
  log: LogEntry[];
  /** Le persone a cena su cui si scommette (non giocano) */
  guests: string[];
  /** Incrementato a ogni azione: utile per il controllo di concorrenza sul server */
  version: number;
}

// ─────────────────────────── Azioni ───────────────────────────

export type Action =
  | { type: "join"; at: number; playerId: PlayerId; name: string }
  | {
      type: "createMarket";
      at: number;
      by: PlayerId | "system";
      marketId: MarketId;
      title: string;
      kind: MarketKind;
      tag?: string;
      /** Per "choice": le opzioni (2–10) */
      options?: string[];
      /** Per "overunder": la linea, deve finire in .5 */
      line?: number;
      /** Chiusura automatica dopo N minuti (comodo per i mercati "live") */
      closesInMinutes?: number;
    }
  | {
      type: "placeBet";
      at: number;
      betId: string;
      playerId: PlayerId;
      marketId: MarketId;
      outcomeId: OutcomeId;
      stake: number;
    }
  | { type: "cancelBet"; at: number; betId: string; playerId: PlayerId }
  | { type: "deleteMarket"; at: number; marketId: MarketId; by: PlayerId }
  | { type: "lockMarket"; at: number; marketId: MarketId; by: PlayerId }
  | { type: "bumpCounter"; at: number; marketId: MarketId; by: PlayerId; delta: number }
  | { type: "proposeResult"; at: number; marketId: MarketId; by: PlayerId; result: ResultId }
  | { type: "approveResult"; at: number; marketId: MarketId; by: PlayerId }
  | { type: "rejectResult"; at: number; marketId: MarketId; by: PlayerId };

export class GameError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GameError";
  }
}

// ─────────────────────────── Helper ───────────────────────────

export function newId(prefix = ""): string {
  const rnd =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return prefix + rnd;
}

export function newGameCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 5; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

function fail(msg: string): never {
  throw new GameError(msg);
}

function findPlayer(s: GameState, id: PlayerId): Player {
  return s.players.find((p) => p.id === id) ?? fail("Giocatore sconosciuto");
}

function findMarket(s: GameState, id: MarketId): Market {
  return s.markets.find((m) => m.id === id) ?? fail("Mercato sconosciuto");
}

function playerName(s: GameState, id: PlayerId | "system"): string {
  if (id === "system") return "Il banco";
  return s.players.find((p) => p.id === id)?.name ?? "?";
}

function resultLabel(m: Market, r: ResultId): string {
  if (r === VOID) return "ANNULLATO";
  return m.outcomes.find((o) => o.id === r)?.label ?? r;
}

// ─────────────────────────── Stato ───────────────────────────

export function createGame(
  code = newGameCode(),
  config: Partial<GameConfig> = {},
  guests: string[] = [],
): GameState {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  if (cfg.quorum < 1) fail("Il quorum deve essere almeno 1");
  const cleanGuests = [...new Set(guests.map((g) => g.trim()).filter(Boolean))];
  return { code, config: cfg, players: [], markets: [], bets: [], log: [], guests: cleanGuests, version: 0 };
}

/**
 * Chiude automaticamente i mercati scaduti. Va chiamata prima di mostrare lo
 * stato (applyAction la chiama già da sola).
 */
export function syncClock(state: GameState, now: number): GameState {
  let changed = false;
  const markets = state.markets.map((m) => {
    if (m.status === "open" && m.closesAt !== undefined && now >= m.closesAt) {
      changed = true;
      return { ...m, status: "locked" as const };
    }
    return m;
  });
  return changed ? { ...state, markets } : state;
}

export function applyAction(prev: GameState, action: Action): GameState {
  // Copia profonda: lo stato è piccolo e così le funzioni restano pure.
  const s: GameState = structuredClone(syncClock(prev, action.at));
  const log = (text: string) => s.log.push({ at: action.at, text });

  switch (action.type) {
    case "join": {
      const name = action.name.trim();
      if (!name) fail("Serve un nome");
      if (s.players.some((p) => p.id === action.playerId)) break; // idempotente
      if (s.players.some((p) => p.name.toLowerCase() === name.toLowerCase()))
        fail("Nome già usato");
      s.players.push({ id: action.playerId, name, balance: s.config.startingBalance });
      log(`${name} è al tavolo`);
      break;
    }

    case "createMarket": {
      if (action.by !== "system") findPlayer(s, action.by);
      if (s.markets.some((m) => m.id === action.marketId)) fail("Mercato già esistente");
      const title = action.title.trim();
      if (!title) fail("Serve una domanda");

      let outcomes: Outcome[];
      let line: number | undefined;
      let counter: number | undefined;

      if (action.kind === "yesno") {
        outcomes = [
          { id: "yes", label: "Sì" },
          { id: "no", label: "No" },
        ];
      } else if (action.kind === "choice") {
        const opts = (action.options ?? []).map((o) => o.trim()).filter(Boolean);
        if (opts.length < 2 || opts.length > 10) fail("Servono da 2 a 10 opzioni");
        if (new Set(opts.map((o) => o.toLowerCase())).size !== opts.length)
          fail("Opzioni duplicate");
        outcomes = opts.map((label, i) => ({ id: `o${i}`, label }));
      } else {
        line = action.line;
        if (line === undefined || line < 0 || Math.abs((line % 1) - 0.5) > 1e-9)
          fail("La linea deve finire in .5 (es. 2.5), così non c'è pareggio");
        outcomes = [
          { id: "over", label: `Più di ${line}` },
          { id: "under", label: `Meno di ${line}` },
        ];
        counter = 0;
      }

      s.markets.push({
        id: action.marketId,
        title,
        kind: action.kind,
        tag: action.tag?.trim() || undefined,
        outcomes,
        line,
        counter,
        createdBy: action.by,
        createdAt: action.at,
        closesAt:
          action.closesInMinutes !== undefined
            ? action.at + action.closesInMinutes * 60_000
            : undefined,
        status: "open",
      });
      log(`${playerName(s, action.by)} ha aperto: “${title}”`);
      break;
    }

    case "placeBet": {
      const p = findPlayer(s, action.playerId);
      const m = findMarket(s, action.marketId);
      if (m.status !== "open") fail("Scommesse chiuse su questo mercato");
      if (!m.outcomes.some((o) => o.id === action.outcomeId)) fail("Esito non valido");
      if (!Number.isInteger(action.stake) || action.stake <= 0)
        fail("La puntata deve essere un numero intero positivo");
      if (action.stake > p.balance) fail("Fiches insufficienti");
      const already = stakeOf(s, m.id, p.id);
      if (already + action.stake > s.config.maxStakePerMarket)
        fail(`Massimo ${s.config.maxStakePerMarket} fiches per mercato (ne hai già ${already})`);
      if (s.bets.some((b) => b.id === action.betId)) fail("Puntata duplicata");

      p.balance -= action.stake;
      s.bets.push({
        id: action.betId,
        marketId: m.id,
        playerId: p.id,
        outcomeId: action.outcomeId,
        stake: action.stake,
        at: action.at,
      });
      log(
        s.config.hiddenBets
          ? `${p.name} ha puntato — ${m.title}` // segrete: né quanto né su cosa
          : `${p.name} punta ${action.stake} su “${resultLabel(m, action.outcomeId)}” — ${m.title}`,
      );
      break;
    }

    case "cancelBet": {
      const idx = s.bets.findIndex((b) => b.id === action.betId);
      if (idx < 0) fail("Puntata non trovata");
      const bet = s.bets[idx];
      if (bet.playerId !== action.playerId) fail("Non è una tua puntata");
      const m = findMarket(s, bet.marketId);
      if (m.status !== "open") fail("Il mercato è chiuso, non puoi ritirare");
      findPlayer(s, bet.playerId).balance += bet.stake;
      s.bets.splice(idx, 1);
      log(
        s.config.hiddenBets
          ? `${playerName(s, bet.playerId)} ritira una puntata — ${m.title}`
          : `${playerName(s, bet.playerId)} ritira ${bet.stake} fiches — ${m.title}`,
      );
      break;
    }

    case "deleteMarket": {
      findPlayer(s, action.by);
      const m = findMarket(s, action.marketId);
      if (m.status !== "open") fail("Si può cancellare solo un mercato aperto");
      if (s.bets.some((b) => b.marketId === m.id))
        fail("Ci sono già puntate: ritiratele prima o annulla il mercato");
      s.markets = s.markets.filter((x) => x.id !== m.id);
      log(`${playerName(s, action.by)} cancella: “${m.title}”`);
      break;
    }

    case "lockMarket": {
      findPlayer(s, action.by);
      const m = findMarket(s, action.marketId);
      if (m.status !== "open") fail("Il mercato non è aperto");
      m.status = "locked";
      log(`${playerName(s, action.by)} chiude le scommesse — ${m.title}`);
      break;
    }

    case "bumpCounter": {
      findPlayer(s, action.by);
      const m = findMarket(s, action.marketId);
      if (m.kind !== "overunder") fail("Solo i mercati over/under hanno un contatore");
      if (m.status === "resolved" || m.status === "void") fail("Mercato già chiuso");
      if (!Number.isInteger(action.delta) || action.delta === 0) fail("Incremento non valido");
      // Regola anti-furbata: appena si inizia a contare, niente più puntate.
      if (m.status === "open") m.status = "locked";
      m.counter = Math.max(0, (m.counter ?? 0) + action.delta);
      m.proposal = undefined; // il conteggio è cambiato: si rivota
      log(`${playerName(s, action.by)}: ${m.title} → ${m.counter}`);
      break;
    }

    case "proposeResult": {
      findPlayer(s, action.by);
      const m = findMarket(s, action.marketId);
      if (m.status === "resolved" || m.status === "void") fail("Mercato già chiuso");
      if (action.result !== VOID && !m.outcomes.some((o) => o.id === action.result))
        fail("Esito non valido");
      m.status = "locked"; // se è successo qualcosa, le puntate si chiudono
      m.proposal = { result: action.result, by: action.by, approvals: [action.by] };
      log(`${playerName(s, action.by)} propone “${resultLabel(m, action.result)}” — ${m.title}`);
      maybeSettle(s, m, action.at);
      break;
    }

    case "approveResult": {
      findPlayer(s, action.by);
      const m = findMarket(s, action.marketId);
      if (!m.proposal) fail("Nessun risultato da confermare");
      if (m.proposal.approvals.includes(action.by)) fail("Hai già confermato");
      m.proposal.approvals.push(action.by);
      log(`${playerName(s, action.by)} conferma — ${m.title}`);
      maybeSettle(s, m, action.at);
      break;
    }

    case "rejectResult": {
      findPlayer(s, action.by);
      const m = findMarket(s, action.marketId);
      if (!m.proposal) fail("Nessun risultato da contestare");
      m.proposal = undefined;
      log(`${playerName(s, action.by)} contesta il risultato — ${m.title}`);
      break;
    }

    default: {
      const _exhaustive: never = action;
      fail(`Azione sconosciuta: ${JSON.stringify(_exhaustive)}`);
    }
  }

  s.version += 1;
  return s;
}

// ───────────────────── Totalizzatore (parimutuel) ─────────────────────

export function stakeOf(s: GameState, marketId: MarketId, playerId: PlayerId): number {
  return s.bets
    .filter((b) => b.marketId === marketId && b.playerId === playerId)
    .reduce((t, b) => t + b.stake, 0);
}

/** Fiches nel piatto per ogni esito (seed del banco incluso). */
export function poolsOf(s: GameState, m: Market): Record<OutcomeId, number> {
  const pools: Record<OutcomeId, number> = {};
  for (const o of m.outcomes) pools[o.id] = s.config.houseSeedPerOutcome;
  for (const b of s.bets) if (b.marketId === m.id) pools[b.outcomeId] += b.stake;
  return pools;
}

export interface OddsRow {
  outcome: Outcome;
  pool: number;
  /** Quota decimale attuale (es. 2.4 = ogni fiche puntata ne rende 2.4). null se il piatto è vuoto */
  odds: number | null;
  /** Probabilità implicita secondo il "mercato" (0–1) */
  share: number;
}

/** Quote attuali. Cambiano a ogni puntata finché il mercato non si chiude. */
export function oddsOf(s: GameState, m: Market): OddsRow[] {
  const pools = poolsOf(s, m);
  const total = Object.values(pools).reduce((a, b) => a + b, 0);
  return m.outcomes.map((o) => ({
    outcome: o,
    pool: pools[o.id],
    odds: pools[o.id] > 0 ? round2(total / pools[o.id]) : null,
    share: total > 0 ? pools[o.id] / total : 0,
  }));
}

/** Quanto incasserei se puntassi `stake` adesso e l'esito vincesse (stima: le quote possono muoversi). */
export function previewPayout(s: GameState, m: Market, outcomeId: OutcomeId, stake: number): number {
  const pools = poolsOf(s, m);
  const total = Object.values(pools).reduce((a, b) => a + b, 0) + stake;
  const winPool = pools[outcomeId] + stake;
  return winPool > 0 ? Math.floor((stake * total) / winPool) : 0;
}

/**
 * Calcola le vincite. Regole:
 *  - VOID → tutti riprendono la puntata.
 *  - Il piatto (puntate + seed) va diviso tra chi ha scelto l'esito vincente,
 *    in proporzione alla puntata. Il seed del banco sull'esito vincente conta
 *    come un "giocatore fantasma": la sua quota non viene pagata a nessuno.
 *  - Se nessuno (né giocatori né seed) è sull'esito vincente → rimborso.
 *  - Arrotondamento per difetto (le briciole restano al banco, come nei
 *    totalizzatori veri).
 */
export function computePayouts(s: GameState, m: Market, result: ResultId): Record<PlayerId, number> {
  const bets = s.bets.filter((b) => b.marketId === m.id);
  const out: Record<PlayerId, number> = {};
  const add = (p: PlayerId, v: number) => (out[p] = (out[p] ?? 0) + v);

  const pools = poolsOf(s, m);
  const total = Object.values(pools).reduce((a, b) => a + b, 0);
  const winPool = result === VOID ? 0 : pools[result] ?? 0;

  if (result === VOID || winPool === 0) {
    for (const b of bets) add(b.playerId, b.stake);
    return out;
  }
  // Somma per giocatore prima di arrotondare (meno briciole perse)
  const byPlayer: Record<PlayerId, number> = {};
  for (const b of bets) if (b.outcomeId === result) byPlayer[b.playerId] = (byPlayer[b.playerId] ?? 0) + b.stake;
  for (const [pid, stake] of Object.entries(byPlayer)) add(pid, Math.floor((stake * total) / winPool));
  return out;
}

function maybeSettle(s: GameState, m: Market, at: number) {
  const p = m.proposal;
  if (!p) return;
  const needed = Math.min(s.config.quorum, s.players.length);
  if (p.approvals.length < needed) return;

  const payouts = computePayouts(s, m, p.result);
  for (const [pid, amount] of Object.entries(payouts)) findPlayer(s, pid).balance += amount;
  m.payouts = payouts;
  m.result = p.result;
  m.status = p.result === VOID ? "void" : "resolved";
  m.proposal = undefined;

  const winners = Object.entries(payouts)
    .filter(([, v]) => v > 0)
    .map(([pid, v]) => `${playerName(s, pid)} +${v}`)
    .join(", ");
  s.log.push({
    at,
    text:
      p.result === VOID
        ? `Annullato, puntate rimborsate — ${m.title}`
        : `✅ ${m.title}: “${resultLabel(m, p.result)}”. ${winners || "Nessun vincitore, vince il banco"}`,
  });
}

/** Per gli over/under: l'esito che il contatore suggerisce. */
export function suggestedResult(m: Market): OutcomeId | undefined {
  if (m.kind !== "overunder" || m.line === undefined) return undefined;
  return (m.counter ?? 0) > m.line ? "over" : "under";
}

// ─────────────────────────── Classifica ───────────────────────────

export interface Standing {
  player: Player;
  /** Fiches disponibili */
  balance: number;
  /** Fiches puntate su mercati non ancora chiusi */
  atStake: number;
  /** Profitto realizzato rispetto alle fiches iniziali (escluse le puntate aperte) */
  profit: number;
}

export function leaderboard(s: GameState): Standing[] {
  const pending = new Set(
    s.markets.filter((m) => m.status === "open" || m.status === "locked").map((m) => m.id),
  );
  return s.players
    .map((p) => {
      const atStake = s.bets
        .filter((b) => b.playerId === p.id && pending.has(b.marketId))
        .reduce((t, b) => t + b.stake, 0);
      return {
        player: p,
        balance: p.balance,
        atStake,
        profit: p.balance + atStake - s.config.startingBalance,
      };
    })
    .sort((a, b) => b.balance + b.atStake - (a.balance + a.atStake));
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

// ─────────────────────────── Accesso e area privata ───────────────────────────

const norm = (x: string) => x.trim().toLocaleLowerCase("it").normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Accesso senza password: trova il giocatore dal nome (maiuscole e accenti non contano). */
export function findPlayerByName(s: GameState, name: string): Player | undefined {
  const n = norm(name);
  if (!n) return undefined;
  return s.players.find((p) => norm(p.name) === n);
}

export interface OpenBetView {
  market: Market;
  outcome: Outcome;
  stake: number;
  /** Incasso se vince, con le quote di adesso */
  potential: number;
}

export interface SettledView {
  market: Market;
  staked: number;
  payout: number;
  net: number;
}

export interface PrivateArea {
  player: Player;
  rank: number;
  of: number;
  openBets: OpenBetView[];
  settled: SettledView[];
  /** Mercati con un esito proposto da altri che aspettano la mia conferma */
  toConfirm: Market[];
  /** Mercati aperti su cui non ho ancora puntato */
  notBetYet: Market[];
}

/** Tutto quello che serve alla "mia area". Mostra solo le puntate di questo giocatore. */
export function privateArea(s: GameState, playerId: PlayerId): PrivateArea {
  const player = findPlayer(s, playerId);
  const lb = leaderboard(s);
  const mine = s.bets.filter((b) => b.playerId === playerId);
  const byMarket = new Map<MarketId, Market>(s.markets.map((m) => [m.id, m]));

  const openBets: OpenBetView[] = [];
  // Raggruppa per mercato+esito
  const grouped = new Map<string, number>();
  for (const b of mine) {
    const m = byMarket.get(b.marketId);
    if (!m || (m.status !== "open" && m.status !== "locked")) continue;
    const k = `${b.marketId}|${b.outcomeId}`;
    grouped.set(k, (grouped.get(k) ?? 0) + b.stake);
  }
  for (const [k, stake] of grouped) {
    const [mid, oid] = k.split("|");
    const m = byMarket.get(mid)!;
    const pools = poolsOf(s, m);
    const total = Object.values(pools).reduce((a, b) => a + b, 0);
    openBets.push({
      market: m,
      outcome: m.outcomes.find((o) => o.id === oid)!,
      stake,
      potential: pools[oid] > 0 ? Math.floor((stake * total) / pools[oid]) : 0,
    });
  }

  const settled: SettledView[] = s.markets
    .filter((m) => (m.status === "resolved" || m.status === "void") && mine.some((b) => b.marketId === m.id))
    .map((m) => {
      const staked = mine.filter((b) => b.marketId === m.id).reduce((t, b) => t + b.stake, 0);
      const payout = m.payouts?.[playerId] ?? 0;
      return { market: m, staked, payout, net: payout - staked };
    });

  return {
    player,
    rank: lb.findIndex((r) => r.player.id === playerId) + 1,
    of: lb.length,
    openBets,
    settled,
    toConfirm: s.markets.filter((m) => m.proposal && !m.proposal.approvals.includes(playerId)),
    notBetYet: s.markets.filter((m) => m.status === "open" && !mine.some((b) => b.marketId === m.id)),
  };
}

/**
 * Le puntate di un mercato che `viewerId` può vedere.
 * Con hiddenBets: solo le proprie finché il mercato non è deciso, poi tutte (la "rivelazione").
 */
export function visibleBets(s: GameState, marketId: MarketId, viewerId: PlayerId): Bet[] {
  const m = findMarket(s, marketId);
  const bets = s.bets.filter((b) => b.marketId === marketId);
  const revealed = !s.config.hiddenBets || m.status === "resolved" || m.status === "void";
  return revealed ? bets : bets.filter((b) => b.playerId === viewerId);
}
