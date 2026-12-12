/**
 * Impostazioni a partita iniziata, riservate all'organizzatore.
 * Per ora l'organizzatore è il giocatore che si chiama "Daniele"
 * (maiuscole e accenti non contano); se non c'è, il primo giocatore.
 */
import { GameError, GameState, PlayerId, findPlayerByName } from "./engine";

export function adminId(s: GameState): PlayerId | undefined {
  return findPlayerByName(s, "Daniele")?.id ?? s.players[0]?.id;
}

export function assertAdmin(s: GameState, by: PlayerId): string {
  const who = s.players.find((p) => p.id === by);
  if (!who) throw new GameError("Giocatore sconosciuto");
  if (by !== adminId(s)) throw new GameError("Solo l'organizzatore può cambiare le impostazioni");
  return who.name;
}

export interface SetHiddenBets {
  type: "setHiddenBets";
  at: number;
  by: PlayerId;
  hidden: boolean;
}

/** Puntate segrete sì/no. Le quote restano sempre visibili. */
export function setHiddenBets(prev: GameState, a: SetHiddenBets): GameState {
  const name = assertAdmin(prev, a.by);
  const hidden = a.hidden === true;
  if (prev.config.hiddenBets === hidden) throw new GameError(hidden ? "Le puntate sono già segrete" : "Le puntate sono già visibili");
  const s: GameState = structuredClone(prev);
  s.config.hiddenBets = hidden;
  s.log.push({
    at: a.at,
    text: hidden
      ? `${name} rende segrete le puntate: si scoprono a mercato deciso`
      : `${name} rende visibili le puntate`,
  });
  s.version += 1;
  return s;
}

/** Impostazioni in più rispetto al motore, salvate dentro `config`. */
export interface ExtraConfig {
  /** Nessuno può scrivere nuovi mercati (i live restano apribili) */
  newMarketsClosed?: boolean;
  /** Orario (ms) dopo cui non si punta più (tranne i mercati live), vedi deadline.ts */
  betsCloseAt?: number;
}

export function newMarketsClosed(s: GameState): boolean {
  return (s.config as GameState["config"] & ExtraConfig).newMarketsClosed === true;
}

export interface SetNewMarketsClosed {
  type: "setNewMarketsClosed";
  at: number;
  by: PlayerId;
  closed: boolean;
}

export function setNewMarketsClosed(prev: GameState, a: SetNewMarketsClosed): GameState {
  const name = assertAdmin(prev, a.by);
  const closed = a.closed === true;
  if (newMarketsClosed(prev) === closed)
    throw new GameError(closed ? "La creazione di mercati è già chiusa" : "La creazione di mercati è già aperta");
  const s: GameState = structuredClone(prev);
  (s.config as GameState["config"] & ExtraConfig).newMarketsClosed = closed;
  s.log.push({ at: a.at, text: closed ? `${name} chiude la creazione di nuovi mercati` : `${name} riapre la creazione di nuovi mercati` });
  s.version += 1;
  return s;
}
