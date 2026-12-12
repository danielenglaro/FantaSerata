import { describe, it, expect } from "vitest";
import { GameState, applyAction, createGame, syncClock } from "./engine";
import { applyRemoteAction, sanitizeAction } from "./remote";
import { betsCloseAt } from "./deadline";

const T0 = 1_000_000;
const MIN = 60_000;

function setup(): GameState {
  let s = createGame("TEST", {}, ["Angela", "Emidio"]);
  for (const [pid, name] of [["a", "Daniele"], ["b", "Fra"], ["c", "Ele"]] as const)
    s = applyAction(s, { type: "join", at: T0, playerId: pid, name });
  s = applyAction(s, { type: "createMarket", at: T0, by: "b", marketId: "m1", title: "Brindisi?", kind: "yesno" });
  s = applyAction(s, { type: "createMarket", at: T0, by: "b", marketId: "m2", title: "Presto?", kind: "yesno", closesInMinutes: 5 });
  return s;
}

const remote = (s: GameState, raw: unknown, me: string, at: number) => applyRemoteAction(s, sanitizeAction(raw, me), me, at);
const bet = (s: GameState, me: string, at: number, marketId = "m1") =>
  remote(s, { type: "placeBet", marketId, outcomeId: "yes", stake: 10 }, me, at);
const m = (s: GameState, id: string) => s.markets.find((x) => x.id === id)!;

describe("orario di chiusura delle puntate", () => {
  it("solo Daniele lo imposta; dopo l'orario nessuno punta più", () => {
    expect(() => remote(setup(), { type: "setBetsDeadline", closeAt: T0 + 60 * MIN }, "b", T0)).toThrow("Solo l'organizzatore");
    let s = remote(setup(), { type: "setBetsDeadline", closeAt: T0 + 60 * MIN }, "a", T0);
    expect(betsCloseAt(s)).toBe(T0 + 60 * MIN);
    expect(m(s, "m1").closesAt).toBe(T0 + 60 * MIN);
    expect(m(s, "m2").closesAt).toBe(T0 + 5 * MIN); // il suo timer è prima: resta
    expect(s.log.at(-1)!.text).toMatch(/^Daniele: puntate aperte fino alle \d\d:\d\d$/);
    s = bet(s, "c", T0 + 59 * MIN);
    expect(s.bets).toHaveLength(1);
    expect(() => bet(s, "c", T0 + 60 * MIN)).toThrow("Scommesse chiuse");
    expect(syncClock(s, T0 + 60 * MIN).markets.every((x) => x.status === "locked")).toBe(true);
  });

  it("vale anche per i mercati scritti e caricati dopo, ma non per i live", () => {
    let s = remote(setup(), { type: "setBetsDeadline", closeAt: T0 + 30 * MIN }, "a", T0);
    s = remote(s, { type: "createMarket", title: "Nuovo?", kind: "yesno", tag: "Live" }, "c", T0 + MIN);
    const nuovo = s.markets.at(-1)!;
    expect(nuovo.tag).toBeUndefined(); // il tag Live non si può falsificare
    expect(nuovo.closesAt).toBe(T0 + 30 * MIN);
    s = remote(s, { type: "loadPack" }, "c", T0 + MIN);
    expect(s.markets.filter((x) => x.createdBy === "system").every((x) => x.closesAt === T0 + 30 * MIN)).toBe(true);
    // A cena (dopo l'orario) un mercato live si apre e si punta
    s = remote(s, { type: "openLive", index: 1 }, "b", T0 + 40 * MIN);
    const live = s.markets.at(-1)!;
    expect(live.tag).toBe("Live");
    expect(live.closesAt).toBe(T0 + 42 * MIN);
    expect(bet(s, "c", T0 + 41 * MIN, live.id).bets.some((b) => b.marketId === live.id)).toBe(true);
  });

  it("chiudi adesso, sposta o togli l'orario finché non è passato", () => {
    let s = remote(setup(), { type: "setBetsDeadline", closeAt: T0 + 30 * MIN }, "a", T0);
    s = remote(s, { type: "setBetsDeadline", closeAt: T0 + 90 * MIN }, "a", T0 + MIN);
    expect(m(s, "m1").closesAt).toBe(T0 + 90 * MIN);
    s = remote(s, { type: "setBetsDeadline", closeAt: null }, "a", T0 + 2 * MIN);
    expect(m(s, "m1").closesAt).toBeUndefined();
    expect(() => remote(s, { type: "setBetsDeadline", closeAt: T0 }, "a", T0 + 10 * MIN)).toThrow("già passato");
    s = remote(s, { type: "setBetsDeadline", closeAt: T0 + 3 * MIN + 2000 }, "a", T0 + 3 * MIN); // telefono 2 s avanti
    expect(s.log.at(-1)!.text).toBe("Daniele chiude tutte le puntate");
    expect(() => bet(s, "c", T0 + 3 * MIN)).toThrow("Scommesse chiuse");
    expect(() => remote(s, { type: "setBetsDeadline", closeAt: T0 + 4 * MIN }, "a", T0 + 4 * MIN)).toThrow("già chiuse");
  });

  it("Daniele riapre le puntate per chi si è scordato, poi le richiude", () => {
    let s = remote(setup(), { type: "createMarket", title: "Quanti brindisi", kind: "overunder", line: 2.5 }, "b", T0);
    const ou = s.markets.at(-1)!.id;
    s = bet(s, "a", T0 + MIN);
    s = remote(s, { type: "setBetsDeadline", closeAt: T0 + 10 * MIN }, "a", T0);
    // A serata iniziata: un esito proposto su m1, un conteggio sull'over/under
    s = remote(s, { type: "proposeResult", marketId: "m1", result: "yes" }, "c", T0 + 11 * MIN);
    s = remote(s, { type: "bumpCounter", marketId: ou, delta: 1 }, "c", T0 + 11 * MIN);
    s = remote(s, { type: "openLive", index: 1 }, "c", T0 + 11 * MIN);
    const live = s.markets.at(-1)!.id;
    expect(() => bet(s, "b", T0 + 12 * MIN, "m2")).toThrow("Scommesse chiuse");
    expect(() => remote(s, { type: "setBetsDeadline", closeAt: T0 + 30 * MIN }, "b", T0 + 12 * MIN)).toThrow("Solo l'organizzatore");

    s = remote(s, { type: "setBetsDeadline", closeAt: T0 + 30 * MIN }, "a", T0 + 12 * MIN);
    expect(betsCloseAt(s)).toBe(T0 + 30 * MIN);
    expect(s.log.at(-1)!.text).toMatch(/^Daniele riapre le puntate \(1 mercato\) fino alle \d\d:\d\d$/);
    expect(m(s, "m2").status).toBe("open"); // quello dove non è successo niente
    expect(m(s, "m1").status).toBe("locked"); // esito già proposto
    expect(m(s, ou).status).toBe("locked"); // si sta già contando
    expect(m(s, live).closesAt).toBe(T0 + 13 * MIN); // il live tiene il suo timer
    s = bet(s, "b", T0 + 13 * MIN, "m2");
    expect(s.bets.some((b) => b.playerId === "b")).toBe(true);

    // Richiude adesso: Fra ha puntato, ora si torna a segnare
    s = remote(s, { type: "setBetsDeadline", closeAt: T0 + 14 * MIN }, "a", T0 + 14 * MIN);
    expect(() => bet(s, "c", T0 + 14 * MIN, "m2")).toThrow("Scommesse chiuse");
    expect(remote(s, { type: "proposeResult", marketId: "m2", result: "no" }, "c", T0 + 15 * MIN).markets.find((x) => x.id === "m2")!.proposal).toBeDefined();
  });

  it("niente più chiusura manuale del singolo mercato", () => {
    expect(() => sanitizeAction({ type: "lockMarket", marketId: "m1" }, "a")).toThrow("Azione non permessa");
  });
});

describe("cancellazione come la modifica", () => {
  it("solo chi l'ha scritto, solo senza puntate; quelli pronti chiunque", () => {
    expect(() => remote(setup(), { type: "deleteMarket", marketId: "m1" }, "c", T0)).toThrow("Solo chi ha scritto il mercato può cancellarlo");
    expect(remote(setup(), { type: "deleteMarket", marketId: "m1" }, "b", T0).markets).toHaveLength(1);
    expect(() => remote(bet(setup(), "c", T0), { type: "deleteMarket", marketId: "m1" }, "b", T0)).toThrow("non si può più cancellare");
    const p = remote(setup(), { type: "loadPack" }, "a", T0);
    const sys = p.markets.find((x) => x.createdBy === "system")!;
    expect(remote(p, { type: "deleteMarket", marketId: sys.id }, "c", T0).markets).toHaveLength(p.markets.length - 1);
  });
});
