/**
 * Ricarica a partita iniziata: alza le fiches iniziali e dà la differenza a
 * tutti i giocatori, uguale per tutti. Il profitto in classifica resta giusto
 * perché si calcola rispetto alle fiches iniziali. Si può solo aumentare.
 */
import { GameError, GameState, PlayerId } from "./engine";

export interface RaiseStartingBalance {
  type: "raiseStartingBalance";
  at: number;
  by: PlayerId;
  /** Nuove fiches iniziali (es. 3000) */
  amount: number;
}

export function raiseStartingBalance(prev: GameState, a: RaiseStartingBalance): GameState {
  const who = prev.players.find((p) => p.id === a.by);
  if (!who) throw new GameError("Giocatore sconosciuto");
  const amount = Number(a.amount);
  if (!Number.isInteger(amount) || amount > 1_000_000) throw new GameError("Numero di fiches non valido");
  const diff = amount - prev.config.startingBalance;
  if (diff <= 0) throw new GameError(`Si può solo aumentare: ora sono ${prev.config.startingBalance}`);

  const s: GameState = structuredClone(prev);
  s.config.startingBalance = amount;
  for (const p of s.players) p.balance += diff;
  s.log.push({ at: a.at, text: `${who.name} porta le fiches iniziali a ${amount}: +${diff} a tutti` });
  s.version += 1;
  return s;
}
