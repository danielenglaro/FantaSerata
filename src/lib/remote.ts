/**
 * Azioni che arrivano da un telefono. Il server non si fida del client:
 * imposta `at`, forza chi agisce al giocatore del cookie e genera gli id.
 * Oltre alle azioni del motore gestisce `loadPack` e `openLive`.
 */
import { Action, GameError, GameState, applyAction, newId } from "./engine";
import { addSerataPack, openLive } from "./serata-pack";
import { EditMarket, assertCanManage, editMarket } from "./edit";
import { SetBetsDeadline, applyDeadline, setBetsDeadline } from "./deadline";
import { RaiseStartingBalance, raiseStartingBalance } from "./chips";
import { SetHiddenBets, SetNewMarketsClosed, newMarketsClosed, setHiddenBets, setNewMarketsClosed } from "./settings";

export type RemoteAction =
  | Action
  | { type: "loadPack" }
  | { type: "openLive"; index: number }
  | EditMarket
  | RaiseStartingBalance
  | SetHiddenBets
  | SetNewMarketsClosed
  | SetBetsDeadline;

const BY_PLAYER_ID = new Set(["placeBet", "cancelBet"]);
const BY = new Set([
  "createMarket",
  "editMarket",
  "raiseStartingBalance",
  "setHiddenBets",
  "setNewMarketsClosed",
  "setBetsDeadline",
  "deleteMarket",
  "bumpCounter",
  "proposeResult",
  "approveResult",
  "rejectResult",
]);

/** Rende l'azione sicura. Chiamala una volta sola (fuori dai tentativi) così gli id restano stabili. */
export function sanitizeAction(raw: unknown, me: string): RemoteAction {
  if (!raw || typeof raw !== "object") throw new GameError("Azione non valida");
  const a = raw as Record<string, unknown>;
  const type = String(a.type);
  if (type === "loadPack") return { type };
  if (type === "openLive") return { type, index: Math.floor(Number(a.index)) };
  if (BY_PLAYER_ID.has(type)) {
    const out = { ...a, playerId: me, at: 0 } as Record<string, unknown>;
    if (type === "placeBet" && !out.betId) out.betId = newId("b_");
    return out as unknown as Action;
  }
  if (BY.has(type)) {
    const out = { ...a, by: me, at: 0 } as Record<string, unknown>;
    if (type === "createMarket") {
      if (!out.marketId) out.marketId = newId("m_");
      delete out.tag; // il tag "Live" lo mettono solo i mercati live dell'app
    }
    return out as unknown as Action;
  }
  throw new GameError("Azione non permessa");
}

export function applyRemoteAction(state: GameState, action: RemoteAction, me: string, at: number): GameState {
  return applyDeadline(applyRaw(state, action, me, at));
}

function applyRaw(state: GameState, action: RemoteAction, me: string, at: number): GameState {
  if ((action.type === "createMarket" || action.type === "loadPack") && newMarketsClosed(state))
    throw new GameError("La creazione di nuovi mercati è chiusa");
  if (action.type === "setBetsDeadline") return setBetsDeadline(state, { ...action, at, by: me });
  if (action.type === "deleteMarket") assertCanManage(state, action.marketId, me, "cancellare");
  if (action.type === "setNewMarketsClosed") return setNewMarketsClosed(state, { ...action, at, by: me });
  if (action.type === "loadPack") return addSerataPack(state, at);
  if (action.type === "openLive") {
    try {
      return openLive(state, action.index, me, at);
    } catch (e) {
      throw e instanceof GameError ? e : new GameError((e as Error).message);
    }
  }
  if (action.type === "setHiddenBets") return setHiddenBets(state, { ...action, at, by: me });
  if (action.type === "raiseStartingBalance") return raiseStartingBalance(state, { ...action, at, by: me });
  if (action.type === "editMarket") return editMarket(state, { ...action, at, by: me });
  return applyAction(state, { ...action, at });
}
