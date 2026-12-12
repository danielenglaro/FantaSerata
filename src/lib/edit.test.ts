import { describe, it, expect } from "vitest";
import { Action, GameState, applyAction, createGame } from "./engine";
import { editMarket } from "./edit";

const T0 = 1_000_000;

function setup(): GameState {
  let s = createGame("TEST", {}, ["Angela", "Emidio"]);
  for (const [pid, name] of [["a", "Daniele"], ["b", "Fra"], ["c", "Ele"]] as const)
    s = applyAction(s, { type: "join", at: T0, playerId: pid, name });
  const mk = (marketId: string, extra: Partial<Action>) =>
    (s = applyAction(s, { type: "createMarket", at: T0, by: "a", marketId, title: "Domanda", ...extra } as Action));
  mk("yn", { kind: "yesno", title: "Si parla di calcio?" });
  mk("ch", { kind: "choice", title: "Chi brinda?", options: ["Angela", "Emilio"] });
  mk("ou", { kind: "overunder", title: "Quanti brindisi?", line: 1.5 });
  return s;
}

const edit = (s: GameState, marketId: string, extra: Record<string, unknown>) =>
  editMarket(s, { type: "editMarket", at: T0 + 5, by: "b", marketId, title: "", ...extra } as never);

const bet = (s: GameState, marketId: string, outcomeId: string) =>
  applyAction(s, { type: "placeBet", at: T0 + 1, betId: "b1", playerId: "c", marketId, outcomeId, stake: 50 });

describe("modifica mercato", () => {
  it("corregge la domanda e lo scrive nel diario", () => {
    const s0 = setup();
    const s = edit(s0, "yn", { title: "Si parla di calcio a tavola?" });
    expect(s.markets[0].title).toBe("Si parla di calcio a tavola?");
    expect(s.version).toBe(s0.version + 1);
    expect(s.log.at(-1)!.text).toContain("Fra modifica");
    expect(s0.markets[0].title).toBe("Si parla di calcio?"); // lo stato precedente non cambia
  });

  it("cambia le opzioni se nessuno ha puntato (validate dal motore)", () => {
    const s = edit(setup(), "ch", { title: "Chi brinda?", options: ["Angela", "Emidio", "Nessuno"] });
    expect(s.markets[1].outcomes.map((o) => o.label)).toEqual(["Angela", "Emidio", "Nessuno"]);
    expect(() => edit(setup(), "ch", { title: "Chi brinda?", options: ["Angela"] })).toThrow("Servono da 2 a 10 opzioni");
  });

  it("cambia la linea se nessuno ha puntato", () => {
    const s = edit(setup(), "ou", { title: "Quanti brindisi?", line: 2.5 });
    expect(s.markets[2].line).toBe(2.5);
    expect(s.markets[2].outcomes[0].label).toBe("Più di 2.5");
    expect(() => edit(setup(), "ou", { title: "Quanti brindisi?", line: 2 })).toThrow(/\.5/);
  });

  it("con puntate si può cambiare solo la domanda", () => {
    const s = bet(setup(), "ch", "o0");
    expect(() => edit(s, "ch", { title: "Chi brinda?", options: ["Angela", "Emidio"] })).toThrow("Ci sono già puntate");
    const ok = edit(s, "ch", { title: "Chi brinda per primo?", options: ["Angela", "Emilio"] });
    expect(ok.markets[1].title).toBe("Chi brinda per primo?");
    expect(ok.bets).toHaveLength(1);
  });

  it("non modifica mercati decisi, domande vuote o senza cambiamenti", () => {
    let s = setup();
    expect(() => edit(s, "yn", { title: "  " })).toThrow("Serve una domanda");
    expect(() => edit(s, "yn", { title: "Si parla di calcio?" })).toThrow("Niente da modificare");
    s = applyAction(s, { type: "proposeResult", at: T0 + 2, marketId: "yn", by: "a", result: "yes" });
    s = applyAction(s, { type: "approveResult", at: T0 + 3, marketId: "yn", by: "b" });
    expect(() => edit(s, "yn", { title: "Altro" })).toThrow("Mercato già chiuso");
  });
});
