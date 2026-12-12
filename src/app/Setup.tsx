"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, LAST_KEY, toast } from "./client";
import { ChipStack } from "./ui";

const GUESTS = "Angela\nEmidio\nAlessandro\nDaniela\nAntonella";

export default function Setup() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<string | null>(null);
  const [code, setCode] = useState("");

  useEffect(() => {
    try {
      setLast(localStorage.getItem(LAST_KEY));
    } catch {}
  }, []);

  async function create(ev: React.FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (busy) return;
    const f = new FormData(ev.currentTarget);
    setBusy(true);
    try {
      const { code } = await api<{ code: string }>("/api/game", {
        players: ["p1", "p2", "p3"].map((k) => String(f.get(k) || "").trim()).filter(Boolean),
        guests: String(f.get("guests") || "").split("\n"),
        loadPack: !!f.get("pack"),
        config: {
          startingBalance: +String(f.get("start") || 3000),
          maxStakePerMarket: +String(f.get("max") || 300),
          houseSeedPerOutcome: Math.max(0, +String(f.get("seed") || 0)),
          hiddenBets: !!f.get("hidden"),
        },
      });
      toast("Partita creata: ora entrate col vostro nome");
      router.push(`/g/${code}`);
    } catch (e) {
      toast((e as Error).message);
      setBusy(false);
    }
  }

  function goCode(ev: React.FormEvent) {
    ev.preventDefault();
    const c = code.trim().toUpperCase();
    if (c) router.push(`/g/${c}`);
  }

  return (
    <>
      <section className="hero">
        <div className="wrap">
          <div className="hero-head"><h1>Fanta Serata</h1><ChipStack /></div>
          <p>
            Fiches finte, scommesse vostre: scrivete cosa pensate che succederà a cena e puntateci sopra. Chi ha più
            fiches a fine serata vince.
          </p>
          <div className="steps">
            <div><b>1</b>Scrivete i mercati prima di cena.</div>
            <div><b>2</b>Puntate prima che succeda.</div>
            <div><b>3</b>Quando succede, uno propone l&apos;esito e un altro conferma.</div>
          </div>
          {last && (
            <a className="back" href={`/g/${last}`}>
              Torna alla partita {last} →
            </a>
          )}
        </div>
      </section>
      <main>
        <div className="wrap">
          <form onSubmit={create} noValidate>
            <h2>Chi gioca</h2>
            <div className="two">
              <label>Giocatore 1<input name="p1" defaultValue="Daniele" autoComplete="off" /></label>
              <label>Giocatore 2<input name="p2" defaultValue="Fra" autoComplete="off" /></label>
              <label>Giocatore 3<input name="p3" defaultValue="Ele" autoComplete="off" /></label>
            </div>
            <h2>Chi c&apos;è a cena</h2>
            <label>
              Ospiti su cui scommettere, uno per riga
              <textarea name="guests" rows={5} defaultValue={GUESTS} />
            </label>
            <p className="note">Servono per creare al volo i mercati “Chi…?”. Potete aggiungere o togliere nomi.</p>
            <label className="tog">
              <input type="checkbox" name="pack" defaultChecked />
              <span>
                <b>Carica i mercati pronti</b>
                <br />
                <span className="note">Una quarantina, divisi per momento della serata. Quelli che non vi piacciono li cancellate.</span>
              </span>
            </label>
            <label className="tog">
              <input type="checkbox" name="hidden" defaultChecked />
              <span>
                <b>Puntate segrete</b>
                <br />
                <span className="note">Ognuno vede solo le sue finché il mercato non è deciso, poi si scopre tutto. Le quote restano visibili.</span>
              </span>
            </label>
            <details>
              <summary>Regole avanzate</summary>
              <div className="two">
                <label>Fiches iniziali<input name="start" type="number" inputMode="numeric" defaultValue={3000} min={100} /></label>
                <label>Massimo per mercato<input name="max" type="number" inputMode="numeric" defaultValue={300} min={10} /></label>
                <label>Fiches del banco per esito<input name="seed" type="number" inputMode="numeric" defaultValue={50} min={0} /></label>
              </div>
              <p className="note">
                Il banco mette qualche fiche su ogni esito: così le quote partono sensate e chi scommette controcorrente
                può vincere anche se è da solo.
              </p>
            </details>
            <button className="go" disabled={busy}>{busy ? "Creo…" : "Crea la partita"}</button>
          </form>

          <section className="rules">
            <h2>Hai già un codice?</h2>
            <form className="codein" onSubmit={goCode} noValidate>
              <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Codice partita" autoComplete="off" aria-label="Codice partita" />
              <button className="go gold">Entra</button>
            </form>
          </section>
        </div>
      </main>
    </>
  );
}
