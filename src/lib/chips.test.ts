import { describe, it, expect } from "vitest";
import { GameState, applyAction, createGame, leaderboard } from "./engine";
import { raiseStartingBalance } from "./chips";

const T0 = 1_000_000;

function setup(): GameState {
  let s = createGame("TEST");
  for (const [pid, name] of [["a", "Daniele"], ["b", "Fra"], ["c", "Ele"]] as const)
    s = applyAction(s, { type: "join", at: T0, playerId: pid, name });
  s = applyAction(s, { type: "createMarket", at: T0, by: "b", marketId: "m1", title: "Brindisi?", kind: "yesno" });
  s = applyAction(s, { type: "placeBet", at: T0, betId: "x", playerId: "a", marketId: "m1", outcomeId: "yes", stake: 200 });
  return s;
}

const raise = (s: GameState, amount: number, by = "a") =>
  raiseStartingBalance(s, { type: "raiseStartingBalance", at: T0 + 1, by, amount });

describe("ricarica fiches", () => {
  it("dà la differenza a tutti, tiene mercati e puntate, il profitto non cambia", () => {
    const s0 = setup();
    const before = leaderboard(s0).map((r) => [r.player.id, r.profit]);
    const s = raise(s0, 3000);
    expect(s.config.startingBalance).toBe(3000);
    expect(s.players.map((p) => p.balance)).toEqual([2800, 3000, 3000]);
    expect(s.markets).toEqual(s0.markets);
    expect(s.bets).toEqual(s0.bets);
    expect(leaderboard(s).map((r) => [r.player.id, r.profit])).toEqual(before);
    expect(s.log.at(-1)!.text).toBe("Daniele porta le fiches iniziali a 3000: +2000 a tutti");
    expect(s.version).toBe(s0.version + 1);
  });

  it("si può solo aumentare, con un numero intero", () => {
    expect(() => raise(setup(), 1000)).toThrow("Si può solo aumentare");
    expect(() => raise(setup(), 500)).toThrow("Si può solo aumentare");
    expect(() => raise(setup(), 1500.5)).toThrow("non valido");
    expect(() => raise(setup(), 2000, "zzz")).toThrow("Giocatore sconosciuto");
    expect(() => raise(setup(), 3000, "c")).toThrow("Solo l'organizzatore");
  });
});
