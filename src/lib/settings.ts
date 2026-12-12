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
