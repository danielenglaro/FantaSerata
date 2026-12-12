import { describe, it, expect } from "vitest";
import { Action, GameState, applyAction, createGame, leaderboard, oddsOf, previewPayout } from "./engine";
import { previewFromView, viewFor } from "./view";

const T0 = 1_000_000;

function setup(config = {}) {
  let s = createGame("TEST", config, ["Angela", "Emidio"]);
  for (const [pid, name] of [["a", "Daniele"], ["b", "Fra"], ["c", "Ele"]] as const)
    s = applyAction(s, { type: "join", at: T0, playerId: pid, name });
  s = applyAction(s, { type: "createMarket", at: T0, by: "a", marketId: "m1", title: "Brindisi?", kind: "yesno" });
  return s;
}

const run = (s: GameState, ...a: Action[]) => a.reduce(applyAction, s);
const bet = (betId: string, playerId: string, outcomeId: string, stake: number): Action => ({
  type: "placeBet", at: T0 + 1, betId, playerId, marketId: "m1", outcomeId, stake,
});

describe("viewFor", () => {
  it("con puntate segrete manda solo le proprie, ma le quote contano tutte", () => {
    const s = run(setup(), bet("b1", "a", "yes", 100), bet("b2", "b", "no", 200));
    const v = viewFor(s, "b", T0 + 2);
    expect(v.bets.map((b) => b.id)).toEqual(["b2"]);
    expect(JSON.stringify(v)).not.toContain('"b1"');
    expect(v.markets[0].odds).toEqual(oddsOf(s, s.markets[0]));
    expect(v.markets[0].othersHaveBet).toBe(true);
    expect(v.leaderboard).toEqual(leaderboard(s));
    expect(v.me).toBe("b");
    expect(v.area.player.id).toBe("b");
  });

  it("a mercato deciso mostra tutte le puntate", () => {
    let s = run(setup(), bet("b1", "a", "yes", 100), bet("b2", "b", "no", 200));
    s = run(s,
      { type: "proposeResult", at: T0 + 2, marketId: "m1", by: "a", result: "yes" },
      { type: "approveResult", at: T0 + 3, marketId: "m1", by: "c" },
    );
    expect(viewFor(s, "c", T0 + 4).bets.map((b) => b.id).sort()).toEqual(["b1", "b2"]);
  });

  it("senza puntate segrete mostra tutto subito", () => {
    const s = run(setup({ hiddenBets: false }), bet("b1", "a", "yes", 100));
    expect(viewFor(s, "b", T0 + 2).bets.map((b) => b.id)).toEqual(["b1"]);
  });

  it("chiude i mercati scaduti (syncClock)", () => {
    const s = applyAction(setup(), {
      type: "createMarket", at: T0, by: "a", marketId: "live", title: "Live", kind: "yesno", closesInMinutes: 2,
    });
    expect(viewFor(s, "a", T0 + 60_000).markets.find((m) => m.id === "live")!.status).toBe("open");
    expect(viewFor(s, "a", T0 + 120_000).markets.find((m) => m.id === "live")!.status).toBe("locked");
  });

  it("rifiuta un giocatore sconosciuto", () => {
    expect(() => viewFor(setup(), "zzz", T0)).toThrow("Giocatore sconosciuto");
  });
});

describe("previewFromView", () => {
  it("dà lo stesso risultato di previewPayout del motore", () => {
    const s = run(setup(), bet("b1", "a", "yes", 100), bet("b2", "b", "no", 230), bet("b3", "c", "yes", 17));
    const mv = viewFor(s, "c", T0 + 2).markets[0];
    for (const o of ["yes", "no"])
      for (const stake of [1, 25, 50, 133, 300])
        expect(previewFromView(mv, o, stake)).toBe(previewPayout(s, s.markets[0], o, stake));
  });
});
