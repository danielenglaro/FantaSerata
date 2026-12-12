import { describe, it, expect } from "vitest";
import { GameState, applyAction, createGame, visibleBets } from "./engine";
import { adminId, setHiddenBets } from "./settings";

const T0 = 1_000_000;

function setup(names = ["Fra", "Daniele", "Ele"], hiddenBets = false): GameState {
  let s = createGame("TEST", { hiddenBets });
  names.forEach((name, i) => (s = applyAction(s, { type: "join", at: T0, playerId: `p${i + 1}`, name })));
  s = applyAction(s, { type: "createMarket", at: T0, by: "p1", marketId: "m1", title: "Brindisi?", kind: "yesno" });
  s = applyAction(s, { type: "placeBet", at: T0, betId: "x", playerId: "p1", marketId: "m1", outcomeId: "yes", stake: 100 });
  return s;
}

const hide = (s: GameState, by: string, hidden: boolean) => setHiddenBets(s, { type: "setHiddenBets", at: T0 + 1, by, hidden });

describe("impostazioni dell'organizzatore", () => {
  it("l'organizzatore è Daniele, altrimenti il primo giocatore", () => {
    expect(adminId(setup())).toBe("p2");
    expect(adminId(setup(["Fra", "Ele"]))).toBe("p1");
  });

  it("Daniele nasconde le puntate a partita iniziata: gli altri non le vedono più", () => {
    const s0 = setup();
    expect(visibleBets(s0, "m1", "p3")).toHaveLength(1);
    const s = hide(s0, "p2", true);
    expect(s.config.hiddenBets).toBe(true);
    expect(visibleBets(s, "m1", "p3")).toHaveLength(0);
    expect(visibleBets(s, "m1", "p1")).toHaveLength(1);
    expect(s.log.at(-1)!.text).toContain("Daniele rende segrete");
    expect(hide(s, "p2", false).config.hiddenBets).toBe(false);
  });

  it("gli altri giocatori non possono cambiarle", () => {
    expect(() => hide(setup(), "p1", true)).toThrow("Solo l'organizzatore");
    expect(() => hide(setup(), "zz", true)).toThrow("Giocatore sconosciuto");
    expect(() => hide(setup(), "p2", false)).toThrow("già visibili");
  });
});
