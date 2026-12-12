/**
 * Orario di chiusura delle puntate per tutta la partita, deciso
 * dall'organizzatore ("puntiamo prima di cena, poi si guarda").
 *
 * Non cambia il motore: usa il `closesAt` dei mercati, che il motore già
 * rispetta (syncClock li chiude da solo). Esclusi i mercati live (tag "Live"),
 * che si aprono durante la cena e hanno il loro timer.
 */
import { GameError, GameState, Market, PlayerId } from "./engine";
import { ExtraConfig, assertAdmin } from "./settings";

const cfg = (s: GameState) => s.config as GameState["config"] & ExtraConfig;

export function betsCloseAt(s: GameState): number | undefined {
  return cfg(s).betsCloseAt;
}

const follows = (m: Market) => m.status === "open" && m.tag !== "Live";

/** Dopo ogni azione: i mercati aperti (non live) chiudono al più tardi all'orario della partita. */
export function applyDeadline(s: GameState): GameState {
  const d = betsCloseAt(s);
  if (d === undefined) return s;
  if (!s.markets.some((m) => follows(m) && (m.closesAt === undefined || m.closesAt > d))) return s;
  return {
    ...s,
    markets: s.markets.map((m) => (follows(m) && (m.closesAt === undefined || m.closesAt > d) ? { ...m, closesAt: d } : m)),
  };
}

export interface SetBetsDeadline {
  type: "setBetsDeadline";
  at: number;
  by: PlayerId;
  /** Orario (ms) di chiusura; `null` toglie l'orario; uguale ad `at` = chiudi adesso */
  closeAt: number | null;
}

export function setBetsDeadline(prev: GameState, a: SetBetsDeadline): GameState {
  const name = assertAdmin(prev, a.by);
  const old = betsCloseAt(prev);
  if (old !== undefined && old <= a.at) throw new GameError("Le puntate sono già chiuse");
  const next = a.closeAt === null ? undefined : Math.floor(Number(a.closeAt));
  if (next !== undefined && (!Number.isFinite(next) || next < a.at - 60_000))
    throw new GameError("Scegli un orario che non sia già passato");
  // entro 5 secondi da adesso = "chiudi adesso" (orologi dei telefoni un po' sfasati)
  const when = next === undefined ? undefined : next <= a.at + 5_000 ? a.at : next;

  const s: GameState = structuredClone(prev);
  cfg(s).betsCloseAt = when;
  for (const m of s.markets) {
    if (!follows(m)) continue;
    if (m.closesAt === undefined || m.closesAt === old) m.closesAt = when; // orario della partita
    else if (when !== undefined) m.closesAt = Math.min(m.closesAt, when); // timer proprio, se prima
  }
  const hhmm = (ms: number) => new Date(ms).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" });
  s.log.push({
    at: a.at,
    text:
      when === undefined
        ? `${name} toglie l'orario di chiusura delle puntate`
        : when <= a.at
          ? `${name} chiude tutte le puntate`
          : `${name}: puntate aperte fino alle ${hhmm(when)}`,
  });
  s.version += 1;
  return s;
}
