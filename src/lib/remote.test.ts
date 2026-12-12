import { describe, it, expect } from "vitest";
import { GameError, GameState, VOID, applyAction, createGame } from "./engine";
import { applyRemoteAction, sanitizeAction } from "./remote";

const T0 = 1_000_000;

function setup(): GameState {
  let s = createGame("TEST", {}, ["Angela", "Emidio", "Alessandro"]);
  for (const [pid, name] of [["a", "Daniele"], ["b", "Fra"], ["c", "Ele"]] as const)
    s = applyAction(s, { type: "join", at: T0, playerId: pid, name });
  return applyAction(s, { type: "createMarket", at: T0, by: "a", marketId: "m1", title: "Brindisi?", kind: "yesno" });
}

const remote = (s: GameState, raw: unknown, me: string, at = T0 + 10) => applyRemoteAction(s, sanitizeAction(raw, me), me, at);

describe("azioni dal telefono", () => {
  it("non si può puntare a nome di un altro", () => {
    const s = remote(setup(), { type: "placeBet", playerId: "a", marketId: "m1", outcomeId: "yes", stake: 100 }, "b");
    expect(s.bets).toHaveLength(1);
    expect(s.bets[0].playerId).toBe("b");
    expect(s.bets[0].id).toMatch(/^b_/);
    expect(s.players.find((p) => p.id === "a")!.balance).toBe(1000);
  });

  it("non si può confermare a nome di un altro né creare mercati del banco", () => {
    const locked = applyAction(setup(), { type: "lockMarket", at: T0, marketId: "m1", by: "a" });
    let s = remote(locked, { type: "proposeResult", marketId: "m1", by: "c", result: "yes" }, "a");
    expect(s.markets[0].proposal!.by).toBe("a");
    expect(() => remote(s, { type: "approveResult", marketId: "m1", by: "c" }, "a")).toThrow("Hai già confermato");
    s = remote(s, { type: "createMarket", by: "system", title: "Nuovo", kind: "yesno" }, "b");
    expect(s.markets[1].createdBy).toBe("b");
    expect(s.markets[1].id).toMatch(/^m_/);
  });

  it("il tempo lo decide il server", () => {
    const s = remote(setup(), { type: "placeBet", at: 1, marketId: "m1", outcomeId: "no", stake: 10 }, "c", T0 + 99);
    expect(s.bets[0].at).toBe(T0 + 99);
  });

  it("rifiuta join e azioni sconosciute", () => {
    expect(() => sanitizeAction({ type: "join", name: "X" }, "a")).toThrow(GameError);
    expect(() => sanitizeAction({ type: "boh" }, "a")).toThrow("Azione non permessa");
    expect(() => sanitizeAction(null, "a")).toThrow(GameError);
  });

  it("carica i mercati pronti una volta sola", () => {
    const s1 = remote(setup(), { type: "loadPack" }, "a");
    expect(s1.markets.length).toBeGreaterThan(30);
    expect(remote(s1, { type: "loadPack" }, "b").markets.length).toBe(s1.markets.length);
  });

  it("apre un mercato live che si chiude da solo", () => {
    const s = remote(setup(), { type: "openLive", index: 1 }, "c", T0);
    const live = s.markets[1];
    expect(live.createdBy).toBe("c");
    expect(live.closesAt).toBe(T0 + 2 * 60_000);
    expect(() => remote(s, { type: "openLive", index: 99 }, "c")).toThrow(GameError);
  });

  it("modifica un mercato a nome di chi è loggato", () => {
    const s = remote(setup(), { type: "editMarket", by: "b", marketId: "m1", title: "Ci sarà un brindisi?" }, "a");
    expect(s.markets[0].title).toBe("Ci sarà un brindisi?");
    expect(s.log.at(-1)!.text).toContain("Daniele modifica");
    // Ele non può modificare il mercato di Daniele, anche se si spaccia per lui
    expect(() => remote(setup(), { type: "editMarket", by: "a", marketId: "m1", title: "Altro?" }, "c")).toThrow("Solo chi ha scritto");
  });

  it("ricarica le fiches di tutti a nome di chi è loggato", () => {
    const s = remote(setup(), { type: "raiseStartingBalance", by: "b", amount: 3000 }, "a");
    expect(s.players.every((p) => p.balance === 3000)).toBe(true);
    expect(s.log.at(-1)!.text).toContain("Daniele porta");
    // Fra non può, anche se prova a farsi passare per Daniele
    expect(() => remote(setup(), { type: "raiseStartingBalance", by: "a", amount: 3000 }, "b")).toThrow("Solo l'organizzatore");
    expect(() => remote(setup(), { type: "setHiddenBets", by: "a", hidden: false }, "b")).toThrow("Solo l'organizzatore");
    expect(remote(setup(), { type: "setHiddenBets", hidden: false }, "a").config.hiddenBets).toBe(false);
  });

  it("con la creazione chiusa nessuno scrive mercati, ma i live si aprono", () => {
    expect(() => remote(setup(), { type: "setNewMarketsClosed", closed: true }, "b")).toThrow("Solo l'organizzatore");
    const s = remote(setup(), { type: "setNewMarketsClosed", closed: true }, "a");
    expect(s.log.at(-1)!.text).toBe("Daniele chiude la creazione di nuovi mercati");
    for (const me of ["a", "b"]) {
      expect(() => remote(s, { type: "createMarket", title: "Nuovo?", kind: "yesno" }, me)).toThrow("è chiusa");
      expect(() => remote(s, { type: "loadPack" }, me)).toThrow("è chiusa");
    }
    expect(remote(s, { type: "openLive", index: 0 }, "b").markets).toHaveLength(2);
    expect(remote(s, { type: "placeBet", marketId: "m1", outcomeId: "yes", stake: 10 }, "b").bets).toHaveLength(1);
    const open = remote(s, { type: "setNewMarketsClosed", closed: false }, "a");
    expect(remote(open, { type: "createMarket", title: "Nuovo?", kind: "yesno" }, "b").markets).toHaveLength(2);
  });

  it("esiti e conteggi solo a puntate chiuse", () => {
    let s = applyAction(setup(), { type: "createMarket", at: T0, by: "a", marketId: "ou", title: "Brindisi", kind: "overunder", line: 2.5 });
    expect(() => remote(s, { type: "proposeResult", marketId: "m1", result: "yes" }, "a")).toThrow("quando le puntate sono chiuse");
    expect(() => remote(s, { type: "proposeResult", marketId: "m1", result: VOID }, "a")).toThrow("quando le puntate sono chiuse");
    expect(() => remote(s, { type: "bumpCounter", marketId: "ou", delta: 1 }, "b")).toThrow("Si inizia a contare");
    // L'organizzatore chiude le puntate: ora si segna
    s = remote(s, { type: "setBetsDeadline", closeAt: T0 + 10 }, "a");
    s = remote(s, { type: "bumpCounter", marketId: "ou", delta: 1 }, "b", T0 + 20);
    expect(s.markets[1].counter).toBe(1);
    s = remote(s, { type: "proposeResult", marketId: "m1", result: "yes" }, "b", T0 + 20);
    expect(s.markets[0].proposal!.by).toBe("b");
  });

  it("un live si segna allo scadere del suo timer", () => {
    const s = remote(setup(), { type: "openLive", index: 1 }, "c", T0);
    const id = s.markets[1].id;
    const r = s.markets[1].outcomes[0].id;
    expect(() => remote(s, { type: "proposeResult", marketId: id, result: r }, "a", T0 + 1000)).toThrow("quando le puntate sono chiuse");
    expect(remote(s, { type: "proposeResult", marketId: id, result: r }, "a", T0 + 2 * 60_000).markets[1].proposal).toBeDefined();
  });
});
