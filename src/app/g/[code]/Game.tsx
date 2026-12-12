"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Market, ResultId, VOID, suggestedResult } from "@/lib/engine";
import { livePack, serataPack } from "@/lib/serata-pack";
import { GameView, MarketView, previewFromView } from "@/lib/view";
import { ApiError, LAST_KEY, api, toast } from "../../client";
import { Balance, CheckIcon, ChipStack, Odds, useFlip } from "../../ui";

type Summary = { me: null; summary: { code: string; players: number; markets: number } };
type Resp = GameView | Summary;
type Tab = "io" | "mercati" | "classifica" | "nuovo" | "diario" | "impostazioni";
type Filter = "todo" | "mine" | "decide" | "done" | "all";
const FILTERS: [Filter, string][] = [
  ["todo", "Da puntare"],
  ["mine", "Puntati"],
  ["decide", "Da decidere"],
  ["done", "Decisi"],
  ["all", "Tutti"],
];
// Dopo la chiusura delle puntate: si puntano solo i live, il resto si segna
const FILTERS_EVENING: [Filter, string][] = [
  ["todo", "Live"],
  ["decide", "Da segnare"],
  ["done", "Decisi"],
  ["all", "Tutti"],
];

/** In quale filtro sta un mercato, dal punto di vista di chi guarda. */
function inFilter(v: GameView, m: MarketView, f: Filter, evening: boolean): boolean {
  const final = m.status === "resolved" || m.status === "void";
  const iBet = v.bets.some((b) => b.marketId === m.id && b.playerId === v.me);
  if (f === "todo") return m.status === "open" && (evening || !iBet);
  if (f === "mine") return iBet && !final;
  // Da segnare: puntate chiuse e qualcuno ha puntato (senza puntate non c'è niente da pagare)
  if (f === "decide") return m.status === "locked" && (iBet || m.othersHaveBet);
  if (f === "done") return final;
  return true;
}
type NewKind = "yesno" | "who" | "choice" | "overunder";

const TABS: [Tab, string][] = [
  ["io", "La mia area"],
  ["mercati", "Mercati"],
  ["classifica", "Classifica"],
  ["nuovo", "Nuovo"],
  ["diario", "Diario"],
];
const KIND: Record<Market["kind"], string> = { yesno: "Sì / No", choice: "Scelta", overunder: "Over / Under" };
const STATUS: Record<Market["status"], string> = {
  open: "Scommesse aperte",
  locked: "Scommesse chiuse",
  resolved: "Deciso",
  void: "Annullato",
};

const hhmm = (ms: number) => new Date(ms).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
function countdown(ms: number) {
  const t = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  const p = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${p(m)}:${p(s)}` : `${m}:${p(s)}`;
}

/** Sta scrivendo in un campo? Allora non ridisegno con i dati del polling. */
function typing() {
  const el = document.activeElement as HTMLInputElement | null;
  if (!el) return false;
  if (el.tagName === "TEXTAREA" || el.tagName === "SELECT") return true;
  return el.tagName === "INPUT" && !["checkbox", "radio", "button", "submit"].includes(el.type);
}

export default function Game({ code }: { code: string }) {
  const [data, setData] = useState<Resp | null>(null);
  const [notFound, setNotFound] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("io");
  const [filter, setFilter] = useState<Filter>("todo");
  const filterInit = useRef(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  // Mercati su cui ho appena puntato: restano qui, aperti, finché non cambio filtro o scheda
  const [stay, setStay] = useState<Record<string, boolean>>({});
  useEffect(() => setStay({}), [filter, tab]);
  // Mercati già mostrati in questa lista: restano al loro posto anche se cambiano stato
  // (esito segnato, deciso da un altro…), così la pagina non salta. Si azzera cambiando filtro o scheda.
  const shown = useRef<{ key: string; pos: Map<string, number> }>({ key: "", pos: new Map() });
  const [sel, setSel] = useState<Record<string, { o: string; s: string }>>({});
  const [newKind, setNewKind] = useState<NewKind>("yesno");
  const [draft, setDraft] = useState({ title: "", options: "", line: "1.5", close: "" });
  const [whoKey, setWhoKey] = useState(0);
  const [raiseVal, setRaiseVal] = useState("");
  const [raiseAsk, setRaiseAsk] = useState(false);
  const [deadlineVal, setDeadlineVal] = useState("");
  const [closeAsk, setCloseAsk] = useState(false);
  const [editing, setEditing] = useState<{ id: string; title: string; options: string; line: string } | null>(null);
  const [, tick] = useState(0);

  const seq = useRef(0); // ordine delle richieste
  const applied = useRef(0); // ultima risposta applicata
  const busy = useRef(false);
  const offset = useRef(0); // orologio server − orologio telefono
  const scrollTo = useRef<string | null>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const lbRef = useRef<HTMLDivElement>(null);
  useFlip(lbRef);

  const apply = useCallback((d: Resp, n: number) => {
    if (n < applied.current) return; // risposta vecchia arrivata tardi
    applied.current = n;
    if (d.me) offset.current = d.now - Date.now();
    setData(d);
  }, []);

  const refresh = useCallback(
    async (force = false) => {
      if (!force && typing()) return;
      const n = ++seq.current;
      try {
        apply(await api<Resp>(`/api/game/${code}`), n);
        setNotFound(null);
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) setNotFound(e.message);
      }
    },
    [code, apply],
  );

  useEffect(() => {
    try {
      localStorage.setItem(LAST_KEY, code);
    } catch {}
    refresh(true);
    const id = setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, 2000);
    const onVis = () => document.visibilityState === "visible" && refresh(true);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [code, refresh]);

  // Serata: le puntate sono chiuse (orario dell'organizzatore passato). Si segna cosa succede.
  const gv = data && data.me !== null ? (data as GameView) : null;
  const evening = !!gv && gv.betsCloseAt !== undefined && gv.betsCloseAt <= Date.now() + offset.current;
  const wasEvening = useRef<boolean | null>(null);
  const hasView = !!gv;
  useEffect(() => {
    if (!hasView) return;
    if (wasEvening.current === false && evening) {
      setFilter("decide");
      setExpanded({});
      toast("Puntate chiuse: ora si segna cosa succede");
    }
    if (wasEvening.current === true && !evening) {
      setFilter("todo");
      toast("Puntate riaperte: chi non ha puntato può farlo ora");
    }
    wasEvening.current = evening;
  }, [evening, hasView]);

  // Filtro iniziale: da puntare, oppure (dopo la chiusura) da segnare
  useEffect(() => {
    if (filterInit.current || !gv) return;
    filterInit.current = true;
    const order: Filter[] = evening ? ["decide", "todo"] : ["todo", "decide"];
    const first = order.find((f) => gv.markets.some((m) => inFilter(gv, m, f, evening)));
    setFilter(first ?? "all");
  }, [gv, evening]);

  // Conto alla rovescia dei mercati a tempo anche se il polling è fermo
  useEffect(() => {
    const id = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!scrollTo.current) return;
    const el = document.querySelector(`[data-card="${scrollTo.current}"]`);
    scrollTo.current = null;
    if (el) el.scrollIntoView({ block: "start" });
  });

  async function act(action: Record<string, unknown>, okMsg?: string): Promise<boolean> {
    if (busy.current) return false; // niente doppio tocco
    busy.current = true;
    const n = ++seq.current;
    try {
      apply(await api<GameView>(`/api/game/${code}/action`, { action }), n);
      if (okMsg) toast(okMsg);
      return true;
    } catch (e) {
      toast((e as Error).message);
      if (e instanceof ApiError && e.status === 401) refresh(true);
      return false;
    } finally {
      busy.current = false;
    }
  }

  async function share() {
    const url = `${location.origin}/g/${code}`;
    const text = "Fanta Serata: entra col tuo nome";
    try {
      if (navigator.share) {
        await navigator.share({ title: "Fanta Serata", text, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast("Link copiato");
    } catch (e) {
      if ((e as Error).name !== "AbortError") toast(url);
    }
  }

  // ───────── Stati senza partita ─────────
  if (notFound)
    return (
      <section className="hero">
        <div className="wrap">
          <h1>Fanta Serata</h1>
          <p>{notFound}: controlla il codice {code}.</p>
          <a className="back" href="/">Crea una nuova partita →</a>
        </div>
      </section>
    );
  if (!data)
    return (
      <header className="top">
        <div className="wrap"><h1>Fanta Serata</h1><p className="turn">Carico la partita…</p></div>
      </header>
    );
  if (data.me === null) return <Login code={code} summary={data.summary} onIn={() => { setTab("io"); setSel({}); refresh(true); }} onShare={share} />;

  // ───────── Partita ─────────
  const v = data;
  const me = v.me;
  const now = Date.now() + offset.current;
  const pname = (id: string) => (id === "system" ? "Il banco" : v.players.find((p) => p.id === id)?.name ?? "?");
  const olabel = (m: Market, r?: ResultId) => (r === VOID ? "Annullato" : m.outcomes.find((o) => o.id === r)?.label ?? r ?? "");
  const cur = v.players.find((p) => p.id === me)!;
  const myAtStake = v.leaderboard.find((r) => r.player.id === me)?.atStake ?? 0;
  const pendingForMe = v.markets.filter((m) => m.proposal && !m.proposal.approvals.includes(me)).length;

  const goTab = (t: Tab) => {
    setTab(t);
    window.scrollTo(0, 0);
  };

  async function logout() {
    try {
      await api("/api/logout", {});
    } catch {}
    setSel({});
    window.scrollTo(0, 0);
    refresh(true);
  }

  // ───────── Mercati pronti ─────────
  function packBox() {
    if (v.newMarketsClosed || v.markets.some((m) => m.createdBy === "system")) return null;
    const missing = serataPack(v.guests, v.players.map((p) => p.name)).filter(
      (it) => !v.markets.some((m) => m.title.toLowerCase() === it.title.toLowerCase()),
    ).length;
    if (!missing) return null;
    return (
      <div className="packbox">
        <div>
          <b>{missing} mercati pronti da caricare</b>
          <span className="note">Divisi per momento della serata. Quelli che non vi piacciono li cancellate.</span>
        </div>
        <button
          className="go"
          style={{ width: "auto" }}
          onClick={async () => {
            const ok = await act({ type: "loadPack" });
            if (ok) {
              setTab("mercati");
              setFilter("todo");
              window.scrollTo(0, 0);
              toast(`Caricati ${missing} mercati`);
            }
          }}
        >
          Carica
        </button>
      </div>
    );
  }

  // ───────── Scheda mercato ─────────
  function marketCard(m: MarketView) {
    const open = m.status === "open";
    const locked = m.status === "locked";
    const final = m.status === "resolved" || m.status === "void";
    const s = sel[m.id];
    const myBets = v.bets.filter((b) => b.marketId === m.id && b.playerId === me);
    const mineByO: Record<string, number> = {};
    myBets.forEach((b) => (mineByO[b.outcomeId] = (mineByO[b.outcomeId] || 0) + b.stake));
    let status = STATUS[m.status];
    if (open && m.closesAt && m.closesAt !== v.betsCloseAt) {
      const left = m.closesAt - now;
      status += left < 60_000 ? ` · chiude tra ${Math.max(0, Math.ceil(left / 1000))} s` : ` · chiude tra ${Math.ceil(left / 60000)} min`;
    }
    const others = v.bets.filter((b) => b.marketId === m.id && b.playerId !== me);
    const noBets = myBets.length === 0 && !m.othersHaveBet;
    // Modifica e cancellazione: solo a puntate aperte e senza puntate, e solo chi l'ha scritto (quelli pronti dell'app: chiunque)
    const canEdit = open && !evening && noBets && (m.createdBy === "system" || m.createdBy === me);
    const canDel = canEdit;
    const othersMarket = open && !evening && noBets && m.createdBy !== "system" && m.createdBy !== me;
    const ed = editing?.id === m.id ? editing : null;
    const startEdit = () =>
      setEditing({ id: m.id, title: m.title, options: m.outcomes.map((o) => o.label).join("\n"), line: String(m.line ?? "") });
    async function saveEdit(ev: React.FormEvent) {
      ev.preventDefault();
      if (!ed) return;
      const ok = await act(
        {
          type: "editMarket",
          marketId: m.id,
          title: ed.title,
          options: m.kind === "choice" && noBets ? ed.options.split("\n") : undefined,
          line: m.kind === "overunder" && noBets ? +ed.line.replace(",", ".") : undefined,
        },
        "Mercato modificato",
      );
      if (ok) setEditing(null);
    }

    const stakeN = s ? Math.floor(+s.s) : 0;
    // Fiche puntabili: 25…300, non oltre quello che resta su questo mercato né le fiches disponibili
    const myStake = myBets.reduce((t, b) => t + b.stake, 0);
    const room = Math.max(0, Math.min(v.config.maxStakePerMarket - myStake, cur.balance));
    const chips = [25, 50, 100, 200, 300].filter((c) => c <= v.config.maxStakePerMarket);
    if (room > 0 && room < 25) chips.unshift(room);
    const defaultStake = room >= 50 ? 50 : chips.filter((c) => c <= room).pop() ?? 0;
    const pick = (o: string) =>
      setSel((x) => {
        const y = { ...x };
        if (y[m.id]?.o === o) delete y[m.id];
        else y[m.id] = { o, s: y[m.id]?.s || String(defaultStake) };
        return y;
      });
    const setStake = (val: string) => setSel((x) => ({ ...x, [m.id]: { ...x[m.id], s: val } }));
    const pot = v.area.openBets.filter((b) => b.market.id === m.id).reduce((t, b) => t + b.potential, 0);
    const mineTxt = Object.entries(mineByO).map(([o, st]) => `${st} su “${olabel(m, o)}”`).join(" · ");

    // Scheda compatta: mercati già puntati (aperti), già decisi o chiusi senza puntate (tocca per aprire)
    const needsMe = !!m.proposal && !m.proposal.approvals.includes(me);
    const compact = !expanded[m.id] && !stay[m.id] && !needsMe && !ed && (final || (open && myBets.length > 0) || (locked && noBets));
    const toggle = () => setExpanded((x) => ({ ...x, [m.id]: !x[m.id] }));
    if (compact) {
      const net = (m.payouts?.[me] ?? 0) - myStake;
      return (
        <article className="card mini" data-card={m.id} key={m.id}>
          <button className="mini-btn" onClick={toggle} aria-expanded="false">
            <span className="mini-main">
              <b>{m.title}</b>
              <span className="note">
                {final ? (
                  <>Esito: {olabel(m, m.result)}{myStake > 0 && <> · <span className={net >= 0 ? "ok" : "no"}>{net >= 0 ? "+" : "−"}{Math.abs(net)}</span></>}</>
                ) : noBets ? (
                  "Nessuno ha puntato: niente da segnare"
                ) : (
                  <>Tu: {mineTxt}</>
                )}
              </span>
            </span>
            {!final && myStake > 0 && <span className="pot"><span className="note">se vince</span> {pot}</span>}
            <svg className="chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
          </button>
        </article>
      );
    }
    return (
      <article className={`card ${locked ? "tosign" : ""}`} data-card={m.id} key={m.id}>
        {expanded[m.id] && (
          <button className="collapse" onClick={toggle} aria-expanded="true" aria-label="Riduci">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 15l-6-6-6 6" /></svg>
          </button>
        )}
        <div className="meta">
          <span>
            {m.tag === "Live" && <><b className="live">Live</b> · </>}
            {KIND[m.kind]}
            {m.createdBy !== "system" && ` · di ${pname(m.createdBy)}`}
          </span>
          <span>{locked ? (m.proposal ? "Da confermare" : "Da segnare") : status}</span>
        </div>
        {ed ? (
          <form onSubmit={saveEdit} noValidate style={{ marginBottom: 12 }}>
            <label>
              Domanda
              <textarea rows={2} value={ed.title} onChange={(e) => setEditing({ ...ed, title: e.target.value })} />
            </label>
            {m.kind === "choice" && noBets && (
              <label>
                Opzioni, una per riga (2–10)
                <textarea rows={Math.min(10, m.outcomes.length + 1)} value={ed.options} onChange={(e) => setEditing({ ...ed, options: e.target.value })} />
              </label>
            )}
            {m.kind === "overunder" && noBets && (
              <label>
                Linea (deve finire in ,5)
                <input type="text" inputMode="decimal" value={ed.line} onChange={(e) => setEditing({ ...ed, line: e.target.value })} />
              </label>
            )}
            <div className="btns">
              <button className="go" style={{ width: "auto" }}>Salva</button>
              <button type="button" onClick={() => setEditing(null)}>Annulla</button>
            </div>
          </form>
        ) : (
          <h3>{m.title}</h3>
        )}
        {locked ? (
          signBox(m, mineByO, mineTxt, pot)
        ) : (
          <>
            {open && m.kind === "overunder" && (
              <p className="note line">Linea {m.line}: a cena contate con + e −, quando le puntate sono chiuse.</p>
            )}
            <div className="odds">
              {m.odds.map((r) => (
                <button
                  key={r.outcome.id}
                  className={`row ${s?.o === r.outcome.id ? "sel" : ""} ${m.result === r.outcome.id ? "win" : ""}`}
                  disabled={!open}
                  onClick={() => pick(r.outcome.id)}
                >
                  <span className="bar" style={{ transform: `scaleX(${r.share.toFixed(4)})` }} />
                  <span className="lab">{r.outcome.label}</span>
                  {mineByO[r.outcome.id] ? <em>tu {mineByO[r.outcome.id]}</em> : null}
                  <Odds value={r.odds} />
                </button>
              ))}
            </div>
          </>
        )}
        {open && s && (
          <div className="bet">
            {room > 0 ? (
              <div className="stakes" role="group" aria-label="Quante fiches">
                {chips.map((val) => (
                  <button type="button" key={val} disabled={val > room} className={s.s === String(val) ? "on" : ""} aria-pressed={s.s === String(val)} onClick={() => setStake(String(val))}>{val}</button>
                ))}
              </div>
            ) : (
              <p className="note">{cur.balance <= 0 ? "Non hai più fiches." : `Hai già puntato il massimo (${v.config.maxStakePerMarket}) su questo mercato.`}</p>
            )}
            <button
              className="go"
              disabled={!stakeN || stakeN > room}
              onClick={async () => {
                const ok = await act({ type: "placeBet", marketId: m.id, outcomeId: s.o, stake: stakeN }, "Puntata fatta");
                if (ok) setStay((x) => ({ ...x, [m.id]: true }));
                if (ok) setSel((x) => { const y = { ...x }; delete y[m.id]; return y; });
              }}
            >
              Punta su “{olabel(m, s.o)}”
            </button>
            <div className="prev">
              {!stakeN || stakeN < 1 ? (
                "Scegli quante fiches."
              ) : (
                <>Se vince, incassi circa <b>{previewFromView(m, s.o, stakeN)}</b> (+{previewFromView(m, s.o, stakeN) - stakeN}). Ti restano <b>{cur.balance - stakeN}</b> fiches. La quota si muove finché il mercato è aperto.</>
              )}
            </div>
          </div>
        )}
        {open && myBets.length > 0 && (
          <div className="mine">
            Le tue puntate:{" "}
            {myBets.map((b) => (
              <button key={b.id} onClick={() => act({ type: "cancelBet", betId: b.id })}>{b.stake} su {olabel(m, b.outcomeId)} · ritira</button>
            ))}
          </div>
        )}
        {others.length > 0 ? (
          <div className="mine note">
            {final ? "Chi ha puntato" : "Puntate degli altri"}: {others.map((b) => `${pname(b.playerId)} ${b.stake} su ${olabel(m, b.outcomeId)}`).join(" · ")}
          </div>
        ) : v.config.hiddenBets && !final && m.othersHaveBet ? (
          <div className="mine note">Altri hanno puntato: si scopre chi e cosa a mercato deciso.</div>
        ) : null}
        {final && resultBox(m)}
        {othersMarket && (
          <p className="note" style={{ marginTop: 8 }}>Mercato di {pname(m.createdBy)}: solo {pname(m.createdBy)} può modificarlo o cancellarlo.</p>
        )}
        {!ed && (canEdit || canDel) && (
          <div className="btns" style={{ marginTop: 8 }}>
            {canEdit && <button style={{ minHeight: 36, fontSize: 14 }} onClick={startEdit}>Modifica</button>}
            {canDel && (
              <button className="danger" style={{ minHeight: 36, fontSize: 14 }} onClick={() => act({ type: "deleteMarket", marketId: m.id }, "Mercato cancellato")}>
                Cancella mercato
              </button>
            )}
          </div>
        )}
      </article>
    );
  }

  /** Puntate chiuse: si segna solo cosa è successo (contatore, esito, conferma). */
  function signBox(m: MarketView, mineByO: Record<string, number>, mineTxt: string, pot: number) {
    const sug = suggestedResult(m);
    const p = m.proposal;
    const need = Math.min(v.config.quorum, v.players.length);
    return (
      <>
        <p className="note sign-mine">{mineTxt ? <>Tu: {mineTxt} · se vince <b>{pot}</b></> : "Non hai puntato su questo mercato."}</p>
        {m.kind === "overunder" && (
          <div className="counter">
            <button aria-label="meno uno" onClick={() => act({ type: "bumpCounter", marketId: m.id, delta: -1 })}>−</button>
            <strong>{m.counter ?? 0}</strong>
            <button aria-label="più uno" onClick={() => act({ type: "bumpCounter", marketId: m.id, delta: 1 })}>+</button>
            <span className="note">linea {m.line}</span>
          </div>
        )}
        {p ? (
          <div className="res prop">
            <div>
              <b>{pname(p.by)}</b> dice: <b className="said">{olabel(m, p.result)}</b>{" "}
              <span className="note">({p.approvals.length}/{need} conferme)</span>
            </div>
            <div className="btns">
              {p.approvals.includes(me) ? (
                <span className="note">Aspetta la conferma di un altro giocatore.</span>
              ) : (
                <button className="go" style={{ width: "auto", flex: 1 }} onClick={() => act({ type: "approveResult", marketId: m.id }, "Confermato")}>Confermo</button>
              )}
              <button onClick={() => act({ type: "rejectResult", marketId: m.id })}>{p.by === me ? "Ritira" : "Contesta"}</button>
            </div>
          </div>
        ) : (
          <>
            <p className="sign-ask">{m.kind === "overunder" ? "Finito di contare? Segna l'esito" : "Com'è andata?"}</p>
            <div className="odds sign">
              {m.outcomes.map((o) => (
                <button
                  key={o.id}
                  className={`row ${sug === o.id ? "sug" : ""}`}
                  onClick={() => act({ type: "proposeResult", marketId: m.id, result: o.id }, "Esito segnato: serve una conferma")}
                >
                  <span className="lab">{o.label}</span>
                  {mineByO[o.id] ? <em>tu {mineByO[o.id]}</em> : null}
                  {sug === o.id && <CheckIcon />}
                </button>
              ))}
            </div>
            <button className="voidbtn" onClick={() => act({ type: "proposeResult", marketId: m.id, result: VOID }, "Proposto di annullare")}>
              Non si capisce? Annulla e rimborsa
            </button>
          </>
        )}
      </>
    );
  }

  function resultBox(m: MarketView) {
    const pays = Object.entries(m.payouts || {}).filter(([, val]) => val > 0);
    return (
      <div className="res">
        <div><span className="ok">Esito: {olabel(m, m.result)}</span></div>
        <div>
          {m.status === "void"
            ? "Puntate rimborsate."
            : pays.length
              ? pays.map(([p, val]) => `${pname(p)} +${val}`).join(" · ")
              : "Nessun vincitore: vince il banco."}
        </div>
      </div>
    );
  }

  // ───────── Mercati ─────────
  function marketsView() {
    const base = v.markets;
    const filters = evening ? FILTERS_EVENING : FILTERS;
    const count = (f: Filter) => base.filter((m) => inFilter(v, m, f, evening)).length;
    const key = `${tab}:${filter}:${evening}`;
    if (shown.current.key !== key) shown.current = { key, pos: new Map() };
    const pos = shown.current.pos;
    const list = base.filter((m) => inFilter(v, m, filter, evening) || pos.has(m.id) || (stay[m.id] && m.status === "open"));
    // Ordine alla prima comparsa: aperti (prima quelli che chiudono prima), poi chiusi, poi decisi (i più recenti in cima).
    // Poi ogni scheda resta dov'è: segnare un esito o una conferma non la sposta e la pagina non salta.
    const rank = (m: MarketView) => (m.status === "open" ? 0 : m.status === "locked" ? 1 : 2);
    const idx = new Map(base.map((m, i) => [m.id, i]));
    list
      .filter((m) => !pos.has(m.id))
      .sort((a, b) =>
        filter === "done"
          ? idx.get(b.id)! - idx.get(a.id)!
          : rank(a) - rank(b) || (a.status === "open" ? (a.closesAt || Infinity) - (b.closesAt || Infinity) : 0),
      )
      .forEach((m) => pos.set(m.id, pos.size));
    list.sort((a, b) => pos.get(a.id)! - pos.get(b.id)!);
    const empty: Record<Filter, string> = {
      todo: evening
        ? "Nessun live aperto: li apri dalla scheda Live quando a tavola parte la situazione giusta."
        : v.markets.some((m) => m.status === "open") ? "Hai puntato su tutti i mercati aperti." : "Le puntate sono chiuse.",
      mine: "Non hai ancora puntato su nessun mercato.",
      decide: evening ? "Niente da segnare: è tutto deciso." : "Gli esiti si segnano quando le puntate sono chiuse.",
      done: "Nessun mercato è ancora stato deciso.",
      all: "Nessun mercato ancora. Scrivete voi cosa potrebbe succedere.",
    };
    const toSign = base.filter((m) => inFilter(v, m, "decide", evening)).length;
    return (
      <>
        {evening ? (
          <div className="evening">
            <b>Puntate chiuse: ora si gioca.</b>
            <span>
              {toSign
                ? `Quando una cosa succede (o non succede più), tocca com'è andata: basta che un altro confermi. ${toSign} da segnare.`
                : "Tutti i mercati sono decisi. Guardate la classifica!"}
            </span>
          </div>
        ) : (
          packBox()
        )}
        <div className="seg">
          {filters.filter(([k]) => k === "all" || k === filter || count(k) > 0).map(([k, l]) => (
            <button key={k} className={filter === k ? "on" : ""} aria-pressed={filter === k} onClick={() => setFilter(k)}>
              {l} <span className="cnt">{count(k)}</span>
            </button>
          ))}
        </div>
        {list.length ? (
          list.map(marketCard)
        ) : (
          <div className="empty">
            <p>{empty[filter]}</p>
            {filter === "all" && !evening ? (
              <button className="go" style={{ width: "auto" }} onClick={() => goTab("nuovo")}>Scrivi il primo mercato</button>
            ) : filter === "decide" && evening ? (
              <button onClick={() => goTab("classifica")}>Vai alla classifica</button>
            ) : filter !== "mine" && !evening && count("mine") > 0 ? (
              <button onClick={() => setFilter("mine")}>Vedi i mercati su cui hai puntato</button>
            ) : null}
          </div>
        )}
      </>
    );
  }


  // ───────── Classifica ─────────
  function boardView() {
    const lb = v.leaderboard;
    const max = Math.max(1, ...lb.map((r) => r.balance + r.atStake));
    return (
      <>
        <div className="lb" ref={lbRef}>
          {lb.map((r, i) => (
            <div className={`lbr ${r.player.id === me ? "me" : ""}`} key={r.player.id} data-flip={r.player.id}>
              <span className="pos">{i + 1}</span>
              <div>
                <b>{r.player.name}</b>
                <div className="track"><div className="fill" style={{ transform: `scaleX(${((r.balance + r.atStake) / max).toFixed(4)})` }} /></div>
                <span className="note">{r.balance} disponibili · {r.atStake} in gioco</span>
              </div>
              <div className="tot">
                {r.balance + r.atStake}
                <small className={r.profit >= 0 ? "ok" : "no"}>{r.profit >= 0 ? "+" : ""}{r.profit}</small>
              </div>
            </div>
          ))}
        </div>
        <section className="rules">
          <h2>Come funziona</h2>
          <ul>
            <li><b>Totalizzatore.</b> Tutte le puntate di un mercato vanno in un piatto. Chi indovina se lo divide in proporzione a quanto ha puntato.</li>
            <li><b>Quote.</b> ×2.50 vuol dire che ogni fiche puntata ne rende 2,5 se vinci. Più gente punta su un esito, più la sua quota scende.</li>
            <li><b>Banco.</b> Mette {v.config.houseSeedPerOutcome} fiches su ogni esito, così anche chi va controcorrente da solo vince qualcosa.</li>
            <li><b>Limiti.</b> Massimo {v.config.maxStakePerMarket} fiches per mercato a testa: nessuno si gioca tutto in un colpo.</li>
            <li><b>Prima si punta, poi si gioca.</b> Le puntate si chiudono tutte insieme all'orario deciso dall'organizzatore (i live hanno il loro timer). Da lì in poi si segna solo cosa succede: esiti e conteggi.</li>
            <li><b>Arbitri.</b> Un esito vale solo se lo confermano {v.config.quorum} giocatori diversi. In caso di dubbio: annulla e rimborsa.</li>
            {v.config.hiddenBets && <li><b>Puntate segrete.</b> Ognuno vede solo le sue finché il mercato non è deciso, poi si scopre tutto.</li>}
          </ul>
        </section>
      </>
    );
  }

  // ───────── Orario di chiusura delle puntate ─────────
  function deadlineBox() {
    const d = v.betsCloseAt;
    const passed = d !== undefined && d <= now;
    const val = deadlineVal || (d !== undefined && !passed ? hhmm(d) : "");
    function toMs(hm: string): number | null {
      const [h, mi] = hm.split(":").map(Number);
      if (!Number.isFinite(h) || !Number.isFinite(mi)) return null;
      const t = new Date();
      t.setHours(h, mi, 0, 0);
      let ms = t.getTime() + offset.current; // orologio del server
      if (ms < now - 60_000) ms += 24 * 3600_000; // orario già passato oggi → domani
      return ms;
    }
    return (
      <>
        <h3 style={{ margin: "16px 0 6px" }}>Chiusura delle puntate</h3>
        {passed ? (
          <>
            <p className="note">
              Puntate chiuse dalle <b>{hhmm(d!)}</b>. Qualcuno si è scordato di puntare? Riaprile per un po&apos;: si riaprono solo
              i mercati dove non è ancora successo niente (nessun esito proposto, contatore a zero). Poi le richiudi da qui.
            </p>
            <div className="btns" style={{ marginBottom: 8 }}>
              {[10, 20, 30].map((min) => (
                <button key={min} onClick={() => act({ type: "setBetsDeadline", closeAt: now + min * 60_000 }, `Puntate riaperte per ${min} minuti`)}>
                  Riapri {min} min
                </button>
              ))}
            </div>
            <div className="codein">
              <input type="time" value={deadlineVal} onChange={(e) => setDeadlineVal(e.target.value)} aria-label="Riapri fino alle" />
              <button
                className="go"
                style={{ width: "auto" }}
                disabled={!deadlineVal}
                onClick={async () => {
                  const ms = toMs(deadlineVal);
                  if (ms === null) return toast("Scegli un orario");
                  if (await act({ type: "setBetsDeadline", closeAt: ms }, `Puntate riaperte fino alle ${hhmm(ms)}`)) setDeadlineVal("");
                }}
              >
                Riapri fino a
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="note">
              {d !== undefined ? <>Aperte fino alle <b>{hhmm(d)}</b>. </> : "Nessun orario: le puntate restano aperte. "}
              All&apos;orario si chiudono tutti i mercati (tranne i live) e nessuno può più puntare. Tutti vedono il conto alla rovescia in alto.
            </p>
            <div className="codein">
              <input type="time" value={val} onChange={(e) => setDeadlineVal(e.target.value)} aria-label="Orario di chiusura" />
              <button
                className="go"
                style={{ width: "auto" }}
                onClick={async () => {
                  const ms = toMs(val);
                  if (ms === null) return toast("Scegli un orario");
                  if (await act({ type: "setBetsDeadline", closeAt: ms }, `Puntate aperte fino alle ${hhmm(ms)}`)) setDeadlineVal("");
                }}
              >
                Salva
              </button>
            </div>
            <div className="btns" style={{ marginTop: 8 }}>
              {closeAsk ? (
                <>
                  <button className="go gold" onClick={async () => { setCloseAsk(false); await act({ type: "setBetsDeadline", closeAt: now }, "Puntate chiuse"); }}>Sì, chiudi tutto adesso</button>
                  <button onClick={() => setCloseAsk(false)}>No</button>
                </>
              ) : (
                <button className="danger" onClick={() => setCloseAsk(true)}>Chiudi adesso tutte le puntate</button>
              )}
              {d !== undefined && !closeAsk && (
                <button onClick={() => act({ type: "setBetsDeadline", closeAt: null }, "Orario tolto")}>Togli l&apos;orario</button>
              )}
            </div>
          </>
        )}
      </>
    );
  }

  // ───────── Ricarica fiches ─────────
  function raiseBox() {
    if (!v.isAdmin) return null;
    const cur = v.config.startingBalance;
    const live = v.markets.filter((m) => m.status !== "void").length;
    const tip = Math.max(cur + 500, Math.ceil((live * 75) / 500) * 500);
    const val = raiseVal || String(tip);
    const n = Math.floor(+val);
    const diff = n - cur;
    return (
      <section className="rules">
        <h2>Impostazioni</h2>
        <p className="note">Le vedi solo tu, come organizzatore. Ogni modifica finisce nel Diario.</p>
        <label className="tog">
          <input
            type="checkbox"
            checked={v.config.hiddenBets}
            onChange={(e) => act({ type: "setHiddenBets", hidden: e.target.checked }, e.target.checked ? "Puntate segrete" : "Puntate visibili")}
          />
          <span>
            <b>Puntate segrete</b>
            <br />
            <span className="note">Ognuno vede solo le sue finché il mercato non è deciso. Le quote restano visibili.</span>
          </span>
        </label>
        <label className="tog">
          <input
            type="checkbox"
            checked={v.newMarketsClosed}
            onChange={(e) => act({ type: "setNewMarketsClosed", closed: e.target.checked }, e.target.checked ? "Creazione mercati chiusa" : "Creazione mercati riaperta")}
          />
          <span>
            <b>Chiudi la creazione di nuovi mercati</b>
            <br />
            <span className="note">Nessuno può scriverne di nuovi (neanche tu, finché non la riapri). I mercati live restano apribili.</span>
          </span>
        </label>
        {deadlineBox()}
        <h3 style={{ margin: "16px 0 6px" }}>Fiches</h3>
        <p className="note">
          Fiches iniziali: <b>{cur}</b> a testa · {live} mercati. Consiglio: circa 75 fiches per mercato → {tip}.
          Alzandole, tutti ricevono la differenza: mercati e puntate restano come sono.
        </p>
        <div className="codein">
          <input type="number" inputMode="numeric" value={val} onChange={(e) => { setRaiseVal(e.target.value); setRaiseAsk(false); }} aria-label="Nuove fiches iniziali" />
          {raiseAsk ? (
            <button
              className="go gold"
              onClick={async () => {
                if (await act({ type: "raiseStartingBalance", amount: n }, `Fiches portate a ${n}`)) setRaiseVal("");
                setRaiseAsk(false);
              }}
            >
              Sì, +{diff} a tutti
            </button>
          ) : (
            <button className="go" style={{ width: "auto" }} onClick={() => setRaiseAsk(true)} disabled={!(diff > 0)}>
              Porta a {n > 0 ? n : "…"}
            </button>
          )}
        </div>
      </section>
    );
  }

  // ───────── Mercati live (si puntano anche a serata iniziata) ─────────
  function liveBox() {
    return (
      <section className="rules">
        <h2>Live, da aprire al momento</h2>
        <p className="note">
          Si puntano per 2–3 minuti, poi si chiudono da soli e si segna com&apos;è andata. Toccane uno quando a tavola parte la situazione giusta.
        </p>
        {livePack(v.guests).map((l, i) => (
          <button
            key={i}
            className="link"
            onClick={async () => {
              if (await act({ type: "openLive", index: i }, "Mercato live aperto")) {
                setTab("mercati");
                setFilter("todo");
                window.scrollTo(0, 0);
              }
            }}
          >
            {l.title} <span className="note">· {l.minutes} min</span>
          </button>
        ))}
      </section>
    );
  }

  // ───────── Nuovo mercato ─────────
  function newView() {
    const n = v.markets.filter((m) => m.status === "open").length;
    const all = [...v.guests, ...v.players.map((p) => p.name)];
    const setD = (k: keyof typeof draft) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setDraft((d) => ({ ...d, [k]: e.target.value }));

    async function submit(ev: React.FormEvent<HTMLFormElement>) {
      ev.preventDefault();
      const f = new FormData(ev.currentTarget);
      const kind = newKind === "who" ? "choice" : newKind;
      const ok = await act(
        {
          type: "createMarket",
          title: draft.title,
          kind,
          options: newKind === "who" ? f.getAll("who").map(String) : newKind === "choice" ? draft.options.split("\n") : undefined,
          line: newKind === "overunder" ? +draft.line.replace(",", ".") : undefined,
          closesInMinutes: draft.close ? +draft.close : undefined,
        },
        "Mercato aggiunto",
      );
      if (ok) {
        setDraft((d) => ({ ...d, title: "", options: "" }));
        setWhoKey((k) => k + 1);
        titleRef.current?.focus();
      }
    }

    if (evening) return liveBox();
    return (
      <>
        {packBox()}
        {v.newMarketsClosed ? (
          <div className="packbox">
            <div>
              <b>Creazione di nuovi mercati chiusa</b>
              <span className="note">
                {v.isAdmin ? "L'hai chiusa tu: la riapri da Classifica → Impostazioni." : "L'ha chiusa l'organizzatore."} I mercati live qui sotto si possono ancora aprire.
              </span>
            </div>
          </div>
        ) : (
        <form onSubmit={submit} noValidate>
          <label>
            Cosa potrebbe succedere?
            <input ref={titleRef} name="title" value={draft.title} onChange={setD("title")} placeholder="Scrivi la domanda" autoComplete="off" />
          </label>
          <div className="seg" role="group" aria-label="Tipo">
            {([["yesno", "Sì / No"], ["who", "Chi…?"], ["choice", "Scelta libera"], ["overunder", "Quante volte"]] as [NewKind, string][]).map(([k, l]) => (
              <button type="button" key={k} className={newKind === k ? "on" : ""} onClick={() => setNewKind(k)}>{l}</button>
            ))}
          </div>
          {newKind === "who" && (
            <fieldset className="pick" key={whoKey}>
              <legend>Tra chi? (2–10)</legend>
              {all.map((g) => (
                <label key={g}>
                  <input type="checkbox" name="who" value={g} defaultChecked={v.guests.includes(g) && v.guests.length <= 6} /> {g}
                </label>
              ))}
              <label><input type="checkbox" name="who" value="Nessuno" /> Nessuno</label>
            </fieldset>
          )}
          {newKind === "choice" && (
            <label>
              Opzioni, una per riga (2–10)
              <textarea name="options" rows={4} value={draft.options} onChange={setD("options")} />
            </label>
          )}
          {newKind === "overunder" && (
            <>
              <label>
                Linea: “più o meno di…” (deve finire in ,5)
                <input name="line" type="text" inputMode="decimal" value={draft.line} onChange={setD("line")} />
              </label>
              <p className="note">Quando le puntate sono chiuse, a cena contate con + e −.</p>
            </>
          )}
          <label>
            Chiusura automatica
            <select name="close" value={draft.close} onChange={setD("close")}>
              {[["", "Nessuna, la chiudiamo noi"], ["3", "Tra 3 minuti"], ["5", "Tra 5 minuti"], ["10", "Tra 10 minuti"], ["30", "Tra 30 minuti"]].map(([val, l]) => (
                <option key={val} value={val}>{l}</option>
              ))}
            </select>
          </label>
          <button className="go">Aggiungi mercato</button>
          <p className="note">{n} mercat{n === 1 ? "o aperto" : "i aperti"}. Dopo aver aggiunto resti qui, così ne scrivete tanti di fila.</p>
        </form>
        )}
        {liveBox()}
        <section className="rules">
          <h2>Come scrivere un buon mercato</h2>
          <ul>
            <li><b>Verificabile.</b> Deve essere chiaro a tutti e tre se è successo o no. “Emidio parla di lavoro per più di 5 minuti” meglio di “Emidio è nervoso”.</li>
            <li><b>Incerto.</b> I migliori sono quelli su cui non siete d&apos;accordo: se tutti puntate uguale, nessuno guadagna.</li>
            <li><b>Definite i dettagli prima.</b> Conta anche se lo dice per scherzo? Vale anche dopo cena? Scrivetelo nella domanda.</li>
            <li><b>Cose ripetute → “Quante volte”.</b> Brindisi, bicchieri, una frase tormentone: scegliete una linea che vi sembra a metà strada.</li>
            <li><b>Chi scrive non decide.</b> Gli esiti li conferma sempre un secondo giocatore.</li>
          </ul>
        </section>
      </>
    );
  }

  // ───────── Diario ─────────
  function logView() {
    const t = (ms: number) => new Date(ms).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
    return (
      <>
        <ul className="log">
          {v.log.length ? (
            v.log.slice().reverse().map((l, i) => (
              <li key={v.log.length - i}><time>{t(l.at)}</time>{l.text}</li>
            ))
          ) : (
            <li>Ancora niente.</li>
          )}
        </ul>
        <div className="res" style={{ marginTop: 24 }}>
          <div className="btns">
            <button onClick={share}>Condividi il link della partita</button>
            <a href="/"><button className="danger">Nuova partita</button></a>
          </div>
        </div>
      </>
    );
  }

  // ───────── La mia area ─────────
  function ioView() {
    const a = v.area;
    const net = a.settled.reduce((t, x) => t + x.net, 0);
    const atStake = a.openBets.reduce((t, x) => t + x.stake, 0);
    const toSignN = v.markets.filter((m) => inFilter(v, m, "decide", true) && !m.proposal).length;
    return (
      <>
        {packBox()}
        <section className="standing">
          <p>
            Sei <strong>{a.rank}°</strong> su {a.of}
            {a.settled.length > 0 && (
              <> · sui mercati decisi sei a <strong className={net >= 0 ? "ok" : "no"}>{net >= 0 ? "+" : "−"}{Math.abs(net)}</strong></>
            )}
          </p>
          <p className="note">{atStake > 0 ? `${atStake} fiches puntate su ${a.openBets.length} esit${a.openBets.length === 1 ? "o" : "i"} ancora da decidere.` : "Nessuna puntata in corso."}</p>
        </section>
        {evening && toSignN > 0 && (
          <button className="go signgo" onClick={() => { setTab("mercati"); setFilter("decide"); window.scrollTo(0, 0); }}>
            Segna cosa succede · {toSignN} mercat{toSignN === 1 ? "o" : "i"}
          </button>
        )}
        {a.toConfirm.length > 0 && (
          <>
            <h2 className="sec">Da confermare</h2>
            {a.toConfirm.map((m) => (
              <div className="item" key={m.id}>
                <div>
                  <b>{m.title}</b>
                  <span className="note">{pname(m.proposal!.by)} dice: {olabel(m, m.proposal!.result)}</span>
                </div>
                <div className="btns">
                  <button className="go" style={{ width: "auto" }} onClick={() => act({ type: "approveResult", marketId: m.id }, "Confermato")}>Confermo</button>
                  <button onClick={() => act({ type: "rejectResult", marketId: m.id })}>Contesta</button>
                </div>
              </div>
            ))}
          </>
        )}
        <h2 className="sec">Le mie puntate aperte</h2>
        {a.openBets.length ? (
          a.openBets.map((b) => (
            <div className="item" key={b.market.id + b.outcome.id}>
              <div>
                <b>{b.market.title}</b>
                <span className="note">{b.stake} su “{b.outcome.label}” · {b.market.status === "open" ? "aperto" : "chiuso, in attesa"}</span>
              </div>
              <div className="pot"><span className="note">se vince</span> {b.potential}</div>
            </div>
          ))
        ) : (
          <p className="note">Nessuna puntata in corso.</p>
        )}
        {a.notBetYet.length > 0 && (
          <>
            <h2 className="sec">Non hai ancora puntato su</h2>
            {a.notBetYet.map((m) => (
              <button
                key={m.id}
                className="link"
                onClick={() => {
                  setTab("mercati");
                  setFilter("todo");
                  scrollTo.current = m.id;
                }}
              >
                {m.title}
              </button>
            ))}
          </>
        )}
        {a.settled.length > 0 && (
          <>
            <h2 className="sec">Risultati</h2>
            {a.settled.slice().reverse().map((x) => (
              <div className="item" key={x.market.id}>
                <div>
                  <b>{x.market.title}</b>
                  <span className="note">Esito: {olabel(x.market, x.market.result)} · puntate {x.staked}</span>
                </div>
                <div className={`pot ${x.net >= 0 ? "ok" : "no"}`}>{x.net >= 0 ? "+" : ""}{x.net}</div>
              </div>
            ))}
          </>
        )}
      </>
    );
  }

  return (
    <>
      <header className="top">
        <div className="wrap">
          <div className="brand">
            <h1>Ciao {cur.name}</h1>
            <button className="chip" onClick={logout}>Esci</button>
          </div>
        </div>
      </header>
      <nav className="tabs">
        <div className="bal">
          <div className="wrap">
            <span><Balance value={cur.balance} /> fiches disponibili</span>
            <span>
              {myAtStake} in gioco
              {pendingForMe > 0 && (
                <button className="pend" onClick={() => goTab("io")}>{pendingForMe} da confermare</button>
              )}
            </span>
          </div>
          {v.betsCloseAt !== undefined && (
            <div className={`wrap clock ${v.betsCloseAt > now && v.betsCloseAt - now < 10 * 60_000 ? "soon" : ""}`}>
              {v.betsCloseAt > now ? (
                <>Puntate aperte ancora <b>{countdown(v.betsCloseAt - now)}</b> · fino alle {hhmm(v.betsCloseAt)}{v.betsCloseAt - now < 10 * 60_000 ? " · ultimi minuti!" : ""}</>
              ) : (
                <>Puntate chiuse dalle {hhmm(v.betsCloseAt)} · ora si segna cosa succede</>
              )}
            </div>
          )}
        </div>
        <div className="wrap">
          {TABS.map(([k, l]) => (
            <button key={k} className={tab === k ? "on" : ""} onClick={() => goTab(k)}>
              {evening && k === "mercati" ? "Serata" : evening && k === "nuovo" ? "Live" : l}
            </button>
          ))}
        </div>
      </nav>
      <main>
        <div className="wrap view" key={tab}>
          {tab === "io" ? ioView() : tab === "mercati" ? marketsView() : tab === "classifica" ? boardView() : tab === "nuovo" ? newView() : tab === "impostazioni" ? (
            <>
              {raiseBox()}
              <div className="btns" style={{ marginTop: 24 }}>
                <button onClick={() => goTab("io")}>← Torna alla partita</button>
              </div>
            </>
          ) : logView()}
        </div>
      </main>
      <div className="bottombar">
        <div className="wrap">
          <span className="note codebar">
            Partita {v.code}
            {v.isAdmin && (
              <button className={`gear ${tab === "impostazioni" ? "on" : ""}`} aria-label="Impostazioni" title="Impostazioni" onClick={() => goTab(tab === "impostazioni" ? "io" : "impostazioni")}>
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                </svg>
              </button>
            )}
          </span>
          <button className="share" onClick={share}>Condividi link</button>
        </div>
      </div>
    </>
  );
}

function Login({ code, summary, onIn, onShare }: { code: string; summary: Summary["summary"]; onIn: () => void; onShare: () => void }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await api("/api/login", { code, name });
      window.scrollTo(0, 0);
      onIn();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <section className="hero">
        <div className="wrap">
          <div className="hero-head"><h1>Fanta Serata</h1><ChipStack /></div>
          <p>Scrivi il tuo nome per entrare nella tua area. Le tue puntate le vedi solo tu.</p>
          <form className="loginf" onSubmit={submit} noValidate>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Il tuo nome" autoComplete="off" autoCapitalize="words" aria-label="Il tuo nome" />
            <button className="go gold" disabled={busy}>Entra</button>
          </form>
        </div>
      </section>
      <main>
        <div className="wrap">
          <p className="note">Partita {summary.code} · {summary.players} giocatori · {summary.markets} mercati</p>
          <p className="note">Mandate questo link agli altri giocatori: ognuno entra col suo nome dal suo telefono.</p>
          <button onClick={onShare}>Condividi il link della partita</button>
        </div>
      </main>
    </>
  );
}
