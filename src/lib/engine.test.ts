import { describe, it, expect } from "vitest";
import {
  Action,
  GameError,
  GameState,
  VOID,
  applyAction,
  createGame,
  leaderboard,
  findPlayerByName,
  privateArea,
  visibleBets,
  oddsOf,
  previewPayout,
  suggestedResult,
} from "./engine";

const T0 = 1_000_000;
let n = 0;
const id = () => `id${n++}`;

function setup(config = {}) {
  let s = createGame("TEST", config);
  for (const [pid, name] of [["a", "Luca"], ["b", "Giulia"], ["c", "Marco"]] as const)
    s = applyAction(s, { type: "join", at: T0, playerId: pid, name });
  return s;
}

function run(s: GameState, ...actions: Action[]) {
  return actions.reduce(applyAction, s);
}

function yesno(s: GameState, marketId = "m1", extra: Partial<Action> = {}) {
  return applyAction(s, {
    type: "createMarket", at: T0, by: "a", marketId, title: "Si parla di matrimonio?", kind: "yesno", ...extra,
  } as Action);
}

const bet = (playerId: string, outcomeId: string, stake: number, marketId = "m1"): Action => ({
  type: "placeBet", at: T0 + 1, betId: id(), playerId, marketId, outcomeId, stake,
});

const totalChips = (s: GameState) => s.players.reduce((t, p) => t + p.balance, 0);

describe("partita", () => {
  it("i giocatori partono con le fiches iniziali", () => {
    const s = setup();
    expect(s.players.map((p) => p.balance)).toEqual([1000, 1000, 1000]);
  });

  it("rifiuta nomi duplicati", () => {
    const s = setup();
    expect(() => applyAction(s, { type: "join", at: T0, playerId: "d", name: "luca" })).toThrow(GameError);
  });
});

describe("totalizzatore", () => {
  it("divide il piatto tra i vincitori in proporzione (senza seed)", () => {
    let s = yesno(setup({ houseSeedPerOutcome: 0 }));
    s = run(s, bet("a", "yes", 100), bet("b", "yes", 300), bet("c", "no", 200));
    s = run(s,
      { type: "proposeResult", at: T0 + 2, marketId: "m1", by: "c", result: "yes" },
      { type: "approveResult", at: T0 + 3, marketId: "m1", by: "a" },
    );
    // piatto 600, vincenti 400 → a: 100*600/400=150, b: 450
    expect(s.players.find((p) => p.id === "a")!.balance).toBe(900 + 150);
    expect(s.players.find((p) => p.id === "b")!.balance).toBe(700 + 450);
    expect(s.players.find((p) => p.id === "c")!.balance).toBe(800);
    expect(totalChips(s)).toBe(3000); // senza seed le fiches si conservano
    expect(s.markets[0].status).toBe("resolved");
  });

  it("con il seed, chi va controcorrente guadagna anche se è da solo", () => {
    let s = yesno(setup({ houseSeedPerOutcome: 50 }));
    s = run(s, bet("a", "no", 100));
    s = run(s,
      { type: "proposeResult", at: T0 + 2, marketId: "m1", by: "b", result: "no" },
      { type: "approveResult", at: T0 + 3, marketId: "m1", by: "c" },
    );
    // pool: yes 50, no 150 → totale 200; a prende 100*200/150 = 133
    expect(s.players.find((p) => p.id === "a")!.balance).toBe(900 + 133);
  });

  it("rimborsa se nessuno ha scelto l'esito vincente (senza seed)", () => {
    let s = yesno(setup({ houseSeedPerOutcome: 0 }));
    s = run(s, bet("a", "yes", 100), bet("b", "yes", 50));
    s = run(s,
      { type: "proposeResult", at: T0 + 2, marketId: "m1", by: "a", result: "no" },
      { type: "approveResult", at: T0 + 3, marketId: "m1", by: "b" },
    );
    expect(totalChips(s)).toBe(3000);
  });

  it("VOID rimborsa tutti", () => {
    let s = yesno(setup());
    s = run(s, bet("a", "yes", 100), bet("b", "no", 50));
    s = run(s,
      { type: "proposeResult", at: T0 + 2, marketId: "m1", by: "a", result: VOID },
      { type: "approveResult", at: T0 + 3, marketId: "m1", by: "b" },
    );
    expect(totalChips(s)).toBe(3000);
    expect(s.markets[0].status).toBe("void");
  });

  it("le quote riflettono il piatto", () => {
    let s = yesno(setup({ houseSeedPerOutcome: 0 }));
    s = run(s, bet("a", "yes", 300), bet("b", "no", 100));
    const odds = oddsOf(s, s.markets[0]);
    expect(odds.find((o) => o.outcome.id === "yes")!.odds).toBeCloseTo(1.33, 2);
    expect(odds.find((o) => o.outcome.id === "no")!.odds).toBe(4);
    expect(previewPayout(s, s.markets[0], "no", 100)).toBe(250); // 100*500/200
  });
});

describe("regole", () => {
  it("non si può puntare oltre il saldo o il massimo per mercato", () => {
    const s = yesno(setup({ maxStakePerMarket: 300 }));
    expect(() => applyAction(s, bet("a", "yes", 301))).toThrow(/Massimo/);
    const s2 = applyAction(s, bet("a", "yes", 200));
    expect(() => applyAction(s2, bet("a", "no", 101))).toThrow(/Massimo/);
  });

  it("il mercato si chiude da solo alla scadenza", () => {
    const s = yesno(setup(), "m1", { closesInMinutes: 5 } as Partial<Action>);
    expect(() =>
      applyAction(s, { ...bet("a", "yes", 10), at: T0 + 5 * 60_000 } as Action),
    ).toThrow(/chiuse/);
  });

  it("serve la conferma di un secondo giocatore", () => {
    let s = yesno(setup());
    s = applyAction(s, { type: "proposeResult", at: T0, marketId: "m1", by: "a", result: "yes" });
    expect(s.markets[0].status).toBe("locked");
    expect(() => applyAction(s, { type: "approveResult", at: T0, marketId: "m1", by: "a" })).toThrow();
    const rejected = applyAction(s, { type: "rejectResult", at: T0, marketId: "m1", by: "b" });
    expect(rejected.markets[0].proposal).toBeUndefined();
  });

  it("si può ritirare la puntata solo a mercato aperto", () => {
    let s = yesno(setup());
    s = applyAction(s, { type: "placeBet", at: T0, betId: "x", playerId: "a", marketId: "m1", outcomeId: "yes", stake: 100 });
    const back = applyAction(s, { type: "cancelBet", at: T0, betId: "x", playerId: "a" });
    expect(back.players[0].balance).toBe(1000);
    const locked = applyAction(s, { type: "lockMarket", at: T0, marketId: "m1", by: "b" });
    expect(() => applyAction(locked, { type: "cancelBet", at: T0, betId: "x", playerId: "a" })).toThrow();
  });

  it("over/under: il primo conteggio chiude le puntate e suggerisce l'esito", () => {
    let s = applyAction(setup(), {
      type: "createMarket", at: T0, by: "a", marketId: "w", title: "Bottiglie", kind: "overunder", line: 2.5,
    });
    s = applyAction(s, bet("a", "over", 100, "w"));
    s = run(s,
      { type: "bumpCounter", at: T0, marketId: "w", by: "b", delta: 1 },
      { type: "bumpCounter", at: T0, marketId: "w", by: "b", delta: 2 },
    );
    expect(s.markets[0].status).toBe("locked");
    expect(suggestedResult(s.markets[0])).toBe("over");
    expect(() => applyAction(s, bet("c", "under", 10, "w"))).toThrow();
  });

  it("rifiuta linee intere (pareggio impossibile)", () => {
    expect(() =>
      applyAction(setup(), { type: "createMarket", at: T0, by: "a", marketId: "w", title: "x", kind: "overunder", line: 2 }),
    ).toThrow(/\.5/);
  });

  it("lo stato precedente non viene modificato", () => {
    const s = yesno(setup());
    const before = JSON.stringify(s);
    applyAction(s, bet("a", "yes", 100));
    expect(JSON.stringify(s)).toBe(before);
  });
});

describe("ospiti, cancellazione e classifica", () => {
  it("salva gli ospiti senza doppioni né spazi", () => {
    const s = createGame("X", {}, [" Angela", "Emidio", "Angela", ""]);
    expect(s.guests).toEqual(["Angela", "Emidio"]);
  });

  it("si cancella un mercato solo se nessuno ha puntato", () => {
    let s = yesno(setup());
    const del: Action = { type: "deleteMarket", at: T0, marketId: "m1", by: "b" };
    expect(applyAction(s, del).markets).toHaveLength(0);
    s = applyAction(s, bet("a", "yes", 10));
    expect(() => applyAction(s, del)).toThrow(/puntate/);
  });

  it("la classifica conta le fiches in gioco", () => {
    let s = yesno(setup());
    s = applyAction(s, bet("a", "yes", 200));
    const luca = leaderboard(s).find((r) => r.player.id === "a")!;
    expect(luca.balance).toBe(800);
    expect(luca.atStake).toBe(200);
  });
});

describe("accesso e area privata", () => {
  it("trova il giocatore dal nome ignorando maiuscole, spazi e accenti", () => {
    let s = createGame("X");
    s = applyAction(s, { type: "join", at: T0, playerId: "e", name: "Elè" });
    expect(findPlayerByName(s, "  ele ")?.id).toBe("e");
    expect(findPlayerByName(s, "fra")).toBeUndefined();
  });

  it("il diario non rivela le puntate", () => {
    const s = applyAction(yesno(setup()), bet("a", "yes", 120));
    const last = s.log[s.log.length - 1].text;
    expect(last).not.toMatch(/120|Sì/);
  });

  it("l'area privata mostra solo le mie puntate e cosa devo confermare", () => {
    let s = yesno(setup({ houseSeedPerOutcome: 0 }));
    s = yesno(s, "m2");
    s = run(s, bet("a", "yes", 100), bet("a", "yes", 50), bet("b", "no", 150));
    let area = privateArea(s, "a");
    expect(area.openBets).toHaveLength(1);
    expect(area.openBets[0].stake).toBe(150);
    expect(area.openBets[0].potential).toBe(300);
    expect(area.notBetYet.map((m) => m.id)).toEqual(["m2"]);

    s = applyAction(s, { type: "proposeResult", at: T0, marketId: "m1", by: "b", result: "yes" });
    expect(privateArea(s, "a").toConfirm.map((m) => m.id)).toEqual(["m1"]);
    expect(privateArea(s, "b").toConfirm).toHaveLength(0);

    s = applyAction(s, { type: "approveResult", at: T0, marketId: "m1", by: "a" });
    area = privateArea(s, "a");
    expect(area.settled[0]).toMatchObject({ staked: 150, payout: 300, net: 150 });
    expect(area.rank).toBe(1);
  });
});

describe("puntate segrete o visibili", () => {
  it("segrete: vedo solo le mie finché il mercato non è deciso, poi tutte", () => {
    let s = run(yesno(setup()), bet("a", "yes", 100), bet("b", "no", 50));
    expect(visibleBets(s, "m1", "a").map((b) => b.playerId)).toEqual(["a"]);
    s = run(s,
      { type: "proposeResult", at: T0, marketId: "m1", by: "a", result: "yes" },
      { type: "approveResult", at: T0, marketId: "m1", by: "b" },
    );
    expect(visibleBets(s, "m1", "a")).toHaveLength(2);
  });

  it("visibili: tutti vedono tutto, anche nel diario", () => {
    const s = applyAction(yesno(setup({ hiddenBets: false })), bet("a", "yes", 120));
    expect(visibleBets(s, "m1", "b")).toHaveLength(1);
    expect(s.log[s.log.length - 1].text).toMatch(/120/);
  });
});

import { addSerataPack, openLive, livePack } from "./serata-pack";

describe("mercati pronti", () => {
  const guests = ["Angela", "Emidio", "Alessandro", "Daniela", "Antonella"];
  const base = () => {
    let s = createGame("X", {}, guests);
    for (const [pid, name] of [["d", "Daniele"], ["f", "Fra"], ["e", "Ele"]])
      s = applyAction(s, { type: "join", at: T0, playerId: pid, name });
    return s;
  };

  it("crea tutti i mercati senza errori, con tag e Daniela tra le opzioni", () => {
    const s = addSerataPack(base(), T0);
    expect(s.markets.length).toBe(38); // l'elenco scelto per stasera
    expect(s.markets.every((m) => m.tag)).toBe(true);
    const chi = s.markets.find((m) => m.title.startsWith("Chi fa i complimenti"))!;
    expect(chi.outcomes.map((o) => o.label)).toContain("Daniela");
  });

  it("i mercati del banco si possono cancellare se nessuno ha puntato", () => {
    const s = addSerataPack(base(), T0);
    const after = applyAction(s, { type: "deleteMarket", at: T0, marketId: s.markets[0].id, by: "f" });
    expect(after.markets.length).toBe(s.markets.length - 1);
  });

  it("si possono aggiungere a partita iniziata senza doppioni", () => {
    const once = addSerataPack(base(), T0);
    const twice = addSerataPack(once, T0);
    expect(twice.markets.length).toBe(once.markets.length);
  });

  it("i mercati live si chiudono da soli", () => {
    const s = openLive(base(), 0, "d", T0);
    expect(s.markets[0].closesAt).toBe(T0 + livePack(guests)[0].minutes * 60_000);
  });
});
