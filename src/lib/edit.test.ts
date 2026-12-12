import { describe, it, expect } from "vitest";
import { Action, GameState, applyAction, createGame } from "./engine";
import { deleteMarket, editMarket } from "./edit";

const T0 = 1_000_000;

// Mercati: "yn" e "ou" scritti da Daniele (a), "ch" scritto da Fra (b), "sys" pronto dell'app.
function setup(): GameState {
  let s = createGame("TEST", {}, ["Angela", "Emidio"]);
  for (const [pid, name] of [["a", "Daniele"], ["b", "Fra"], ["c", "Ele"]] as const)
    s = applyAction(s, { type: "join", at: T0, playerId: pid, name });
  const mk = (marketId: string, by: string, extra: Partial<Action>) =>
    (s = applyAction(s, { type: "createMarket", at: T0, by, marketId, title: "Domanda", ...extra } as Action));
  mk("yn", "a", { kind: "yesno", title: "Si parla di calcio?" });
  mk("ch", "b", { kind: "choice", title: "Chi brinda?", options: ["Angela", "Emilio"] });
  mk("ou", "a", { kind: "overunder", title: "Quanti brindisi?", line: 1.5 });
  mk("sys", "system", { kind: "yesno", title: "Si canta?" });
  return s;
}

const edit = (s: GameState, by: string, marketId: string, extra: Record<string, unknown>) =>
  editMarket(s, { type: "editMarket", at: T0 + 5, by, marketId, title: "", ...extra } as never);

const bet = (s: GameState, marketId: string, outcomeId: string) =>
  applyAction(s, { type: "placeBet", at: T0 + 1, betId: "b1", playerId: "c", marketId, outcomeId, stake: 50 });

const find = (s: GameState, id: string) => s.markets.find((m) => m.id === id)!;

describe("modifica mercato", () => {
  it("chi l'ha scritto corregge la domanda e lo scrive nel diario", () => {
    const s0 = setup();
    const s = edit(s0, "a", "yn", { title: "Si parla di calcio a tavola?" });
    expect(find(s, "yn").title).toBe("Si parla di calcio a tavola?");
    expect(s.version).toBe(s0.version + 1);
    expect(s.log.at(-1)!.text).toContain("Daniele modifica");
    expect(find(s0, "yn").title).toBe("Si parla di calcio?"); // lo stato precedente non cambia
  });

  it("solo chi l'ha scritto può modificare un mercato dei giocatori", () => {
    expect(() => edit(setup(), "a", "ch", { title: "Chi brinda per primo?" })).toThrow("Solo chi ha scritto");
    expect(() => edit(setup(), "c", "yn", { title: "Altro?" })).toThrow("Solo chi ha scritto");
    expect(find(edit(setup(), "b", "ch", { title: "Chi brinda per primo?" }), "ch").title).toBe("Chi brinda per primo?");
  });

  it("i mercati pronti dell'app li modifica chiunque", () => {
    for (const by of ["a", "b", "c"]) expect(find(edit(setup(), by, "sys", { title: "Si canta a fine cena?" }), "sys").title).toBe("Si canta a fine cena?");
  });

  it("cambia le opzioni (validate dal motore)", () => {
    const s = edit(setup(), "b", "ch", { title: "Chi brinda?", options: ["Angela", "Emidio", "Nessuno"] });
    expect(find(s, "ch").outcomes.map((o) => o.label)).toEqual(["Angela", "Emidio", "Nessuno"]);
    expect(() => edit(setup(), "b", "ch", { title: "Chi brinda?", options: ["Angela"] })).toThrow("Servono da 2 a 10 opzioni");
  });

  it("cambia la linea", () => {
    const s = edit(setup(), "a", "ou", { title: "Quanti brindisi?", line: 2.5 });
    expect(find(s, "ou").line).toBe(2.5);
    expect(find(s, "ou").outcomes[0].label).toBe("Più di 2.5");
    expect(() => edit(setup(), "a", "ou", { title: "Quanti brindisi?", line: 2 })).toThrow(/\.5/);
  });

  it("con anche una sola puntata non si modifica più niente, neanche la domanda", () => {
    expect(() => edit(bet(setup(), "ch", "o0"), "b", "ch", { title: "Chi brinda per primo?" })).toThrow("Ci sono già puntate");
    expect(() => edit(bet(setup(), "sys", "yes"), "a", "sys", { title: "Si canta?!" })).toThrow("Ci sono già puntate");
  });

  it("non modifica mercati decisi, domande vuote o senza cambiamenti", () => {
    let s = setup();
    expect(() => edit(s, "a", "yn", { title: "  " })).toThrow("Serve una domanda");
    expect(() => edit(s, "a", "yn", { title: "Si parla di calcio?" })).toThrow("Niente da modificare");
    s = applyAction(s, { type: "proposeResult", at: T0 + 2, marketId: "yn", by: "a", result: "yes" });
    s = applyAction(s, { type: "approveResult", at: T0 + 3, marketId: "yn", by: "b" });
    expect(() => edit(s, "a", "yn", { title: "Altro" })).toThrow("Mercato già chiuso");
  });
});

describe("cancellazione", () => {
  const del = (s: GameState, by: string, marketId: string, at = T0 + 5) =>
    deleteMarket(s, { type: "deleteMarket", at, by, marketId });

  it("si cancella anche a puntate chiuse se nessuno ha puntato (es. dopo il primo +)", () => {
    let s = applyAction(setup(), { type: "bumpCounter", at: T0 + 1, marketId: "ou", by: "b", delta: 1 });
    expect(find(s, "ou").status).toBe("locked");
    expect(() => applyAction(s, { type: "deleteMarket", at: T0 + 2, marketId: "ou", by: "a" })).toThrow(); // il motore no
    s = del(s, "a", "ou");
    expect(s.markets.some((m) => m.id === "ou")).toBe(false);
    expect(s.log.at(-1)!.text).toBe("Daniele cancella: “Quanti brindisi?”");
  });

  it("anche dopo un orario di chiusura (closesAt passato)", () => {
    const s = applyAction(setup(), { type: "createMarket", at: T0, by: "c", marketId: "t", title: "Presto?", kind: "yesno", closesInMinutes: 1 });
    expect(del(s, "c", "t", T0 + 120_000).markets.some((m) => m.id === "t")).toBe(false);
  });

  it("stesse regole della modifica", () => {
    expect(() => del(setup(), "c", "yn")).toThrow("Solo chi ha scritto il mercato può cancellarlo");
    expect(() => del(bet(setup(), "sys", "yes"), "a", "sys")).toThrow("non si può più cancellare");
    expect(del(setup(), "c", "sys").markets.some((m) => m.id === "sys")).toBe(false);
  });
});
