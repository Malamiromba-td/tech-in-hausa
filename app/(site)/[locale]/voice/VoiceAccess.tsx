"use client";
import { createClient } from "@supabase/supabase-js";
import { useEffect, useRef, useState } from "react";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const pub = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const auth = url && pub ? createClient(url, pub) : null;
export async function voiceHeaders(): Promise<Record<string, string>> {
  const token = (await auth?.auth.getSession())?.data.session?.access_token;
  return token ? { Authorization: "Bearer " + token } : {};
}

export default function VoiceAccess({
  gate,
  close,
  notify,
}: {
  gate: boolean;
  close: () => void;
  notify: (s: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [email, setEmail] = useState("");
  const [login, setLogin] = useState(false);
  const [registered, setRegistered] = useState(false);
  async function join(form: HTMLFormElement) {
    if (busy) return;
    setBusy(true);
    setHint("");
    const fields = new FormData(form);
    try {
      const res = await fetch("https://tech-in-hausa.vercel.app/api/voice", {
        method: "POST", redirect: "error", credentials: "omit",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "waitlist", name: fields.get("name"),
          email: fields.get("email"), website: fields.get("website"),
          consent: fields.has("consent") }),
        signal: AbortSignal.timeout(20000),
      });
      if (res.ok && (await res.json()).code === "received") setRegistered(true);
      else setHint(res.status === 429 ? "A dakata na ɗan lokaci, sannan a sake gwadawa."
        : res.status === 422 ? "A duba suna da adireshin imel." : "Ba a kammala rajista ba. A sake gwadawa.");
    } catch { setHint("Haɗin intanet ya katse. A sake gwadawa."); }
    finally { setBusy(false); }
  }
  const [signed, setSigned] = useState(false);
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState("");
  const [pack, setPack] = useState<{
    available: boolean;
    amount: number;
    credits: number;
  }>();
  useEffect(() => {
    const sub = auth?.auth.onAuthStateChange((_event, session) =>
      setSigned(Boolean(session)),
    );
    return () => sub?.data.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (!gate) {
      dialog.current?.close();
      return;
    }
    dialog.current?.showModal();
    setLogin(new URLSearchParams(location.search).get("account") === "1");
    setHint("");
    if (!auth) return;
    fetch("/api/voice/checkout")
      .then((r) => r.json())
      .then(setPack)
      .catch(() => setPack(undefined));
  }, [gate]);
  useEffect(() => {
    const ref = new URLSearchParams(location.search).get("reference");
    if (!ref || !signed) return;
    (async () => {
      const r = await fetch("/api/voice/settle", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(await voiceHeaders()),
        },
        body: JSON.stringify({ reference: ref }),
      });
      if (r.ok) {
        history.replaceState(null, "", location.pathname);
        close();
        notify("An tabbatar da biyan kuɗi. Za ka iya ci gaba.");
      } else
        notify(
          "Ana jiran tabbatar da biyan kuɗi. Sake buɗe wannan shafin don dubawa.",
        );
    })().catch(() => notify("An samu matsala wajen tabbatar da biyan kuɗi."));
  }, [signed, close, notify]);
  async function proceed() {
    setBusy(true);
    try {
      if (!signed && auth) {
        localStorage.setItem("vox-resume-account", "1");
        const { error } = await auth.auth.signInWithOtp({
          email,
          options: { shouldCreateUser: false, emailRedirectTo: location.origin + location.pathname },
        });
        setHint(
          error
            ? "Ba a aika imel ɗin ba. Sake gwadawa."
            : "Duba imel ɗinka ka buɗe hanyar tabbatarwa.",
        );
        return;
      }
      const r = await fetch("/api/voice/checkout", {
        method: "POST",
        headers: await voiceHeaders(),
      });
      const result = await r.json();
      if (!r.ok) throw Error();
      location.assign(result.url);
    } catch {
      setHint("Ba a samu damar ci gaba ba. Sake gwadawa.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className="vox-dialog"
      aria-labelledby="vox-gate-title"
      onCancel={close}
    >
      <button
        type="button"
        className="dismiss"
        onClick={close}
        aria-label="Rufe"
      >
        ×
      </button>
      {!pack?.available ? <div className="vox-join">
        <strong style={{color:"#14736a",letterSpacing:2}}>VOX</strong>
        {signed && auth ? <>
          <h2 id="vox-gate-title">Asusunka na VOX</h2>
          <p>Ka shiga asusunka. Za mu sanar da kai idan an buɗe ƙarin dama.</p>
          <button type="button" onClick={() => void auth?.auth.signOut({scope:"local"})}>Fita daga asusu</button>
        </> : login && auth ? <>
          <h2 id="vox-gate-title">Shiga asusunka</h2>
          <form onSubmit={e=>{e.preventDefault();void proceed();}}>
            <label>Imel ɗin da ka yi rajista da shi<input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} /></label>
            <button disabled={busy}>Aika hanyar shiga</button>
          </form>
          <p role="status">{hint}</p>
          <button type="button" onClick={()=>{setLogin(false);setHint("");}}>Yi rajista</button>
        </> : <>
        <h2 id="vox-gate-title">{registered ? "Mun karɓi buƙatarka" : "Shiga jerin masu jira"}</h2>
        {registered ? <p role="status">Mun gode! Idan an riga an yi rajista da wannan imel, ba za a buɗe wani asusu ba. Rajista ba ta ƙara damar gwaji nan take.</p> :
          <>
            <p>Idan damar gwaji ta ƙare, cika fom ɗin nan domin mu sanar da kai idan an buɗe ƙarin dama.</p>
            <form onSubmit={e => { e.preventDefault(); void join(e.currentTarget); }}
              style={{display:"grid", gap:14,padding:0}}>
              <label>Suna<input name="name" autoComplete="name" required maxLength={80} /></label>
              <label>Adireshin imel<input type="email" name="email" autoComplete="email" required maxLength={254} /></label>
              <input hidden style={{display:"none"}} name="website" autoComplete="off" tabIndex={-1} />
              <label style={{display:"flex",gap:10,alignItems:"start",fontSize:14}}>
                <input style={{width:18,height:18,flexShrink:0}} type="checkbox" name="consent" required />
                Na amince a buɗe mini asusun VOX kuma a sanar da ni ta imel idan an buɗe ƙarin dama.
              </label>
              <button type="submit" disabled={busy} style={{margin:0,minHeight:46}}>{busy ? "Ana aikawa…" : "Yi rajista kyauta"}</button>
            </form>
            <p role="status">{hint}</p>
          </>}
        {auth ? <button style={{marginTop:14,textDecoration:"underline"}} type="button" onClick={()=>{setHint("");setLogin(true);}}>Shiga asusunka</button> :
          <a style={{display:"block",marginTop:14,textDecoration:"underline"}} href="https://tech-in-hausa.vercel.app/voice?account=1">Shiga asusunka na VOX</a>}
        </>}
      </div> : <>
      <h2 id="vox-gate-title">
        {signed ? "Ƙara kuɗin amfani" : "An kai iyakar amfani kyauta"}
      </h2>
      {!signed && (
        <p>
          Ka buɗe asusu ko ka shiga da imel ɗinka domin sayen ƙarin damar samar
          da murya.
        </p>
      )}
      {signed && pack?.available && (
        <p>
          Haruffa {pack.credits.toLocaleString()} a kan ₦
          {(pack.amount / 100).toLocaleString()}.
        </p>
      )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void proceed();
          }}
        >
          {!signed && (
            <label>
              Imel ɗinka
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
              />
            </label>
          )}
          <button disabled={busy || !pack?.available || !auth}>
            {signed ? "Biya ta Paystack" : "Aika hanyar shiga"}
          </button>
        </form>
      <p role="status">{hint}</p>
      </>}
    </dialog>
  );
}
