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

export type Wallet = {
  mode:"test"|"live"; balance:number; trial:number;
  packs:{name:string;id:string;credits:number;kobo:number}[];
  history:{ref:string;kind:string;units:number;kobo:number;state:string;created_at:string}[];
  people?:{id:string;display_name:string;email:string;verified:boolean;paid_kobo:number;balance:number;used:number;purchased:number}[];
};
export default function VoiceAccess({
  gate,
  close,
  notify, wallet, setWallet, revision,
}: {
  gate: boolean;
  close: () => void;
  notify: (s: string) => void;
  wallet?: Wallet; setWallet:(v:Wallet|undefined)=>void; revision:number;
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
  const [page,setPage]=useState(0);
  const [identity,setIdentity]=useState("");
  const [refresh,setRefresh]=useState(0);
  useEffect(()=>{
    const sub=auth?.auth.onAuthStateChange((_event,session)=>{
      setIdentity(session?.user.email||"");
      setSigned(Boolean(session));
      if(!session) setWallet(undefined);
    });
    return ()=>sub?.data.subscription.unsubscribe();
  },[setWallet]);
  useEffect(()=>{
    let current=true;
    if(!identity) return;
    (async()=>{
      const r=await fetch("/api/voice/checkout?start="+page*50,{headers:await voiceHeaders(),cache:"no-store"});
      const body=r.ok ? await r.json() : undefined;
      if(current) setWallet(body);
    })().catch(()=>{if(current)setWallet(undefined)});
    return ()=>{current=false};
  },[identity,page,refresh,revision,gate,setWallet]);
  useEffect(() => {
    if (!gate) {
      dialog.current?.close();
      return;
    }
    dialog.current?.showModal();
    setLogin(new URLSearchParams(location.search).get("account") === "1");
    setHint("");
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
        setRefresh(v=>v+1);
        close();
        notify("An tabbatar da biyan kuɗi. Za ka iya ci gaba.");
      } else
        notify(
          "Ana jiran tabbatar da biyan kuɗi. Sake buɗe wannan shafin don dubawa.",
        );
    })().catch(() => notify("An samu matsala wajen tabbatar da biyan kuɗi."));
  }, [signed, close, notify]);
  async function proceed(pack?:string) {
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
      if(!pack) return;
      const r = await fetch("/api/voice/checkout", {
        method: "POST",
        headers: {"Content-Type":"application/json",...await voiceHeaders()}, body: JSON.stringify({pack}),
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
      <div className="vox-join">
        <strong style={{color:"#14736a",letterSpacing:2}}>VOX</strong>
        {signed && auth ? <>
          <h2 id="vox-gate-title">Asusunka na VOX</h2>
          <p style={{overflowWrap:"anywhere"}}>{identity}</p>
          {wallet ? <>
            <div style={{background:"#113d38",color:"white",borderRadius:16,padding:18}}>
              {wallet.mode==="test" && <b>GWAJI KAWAI · Ba za a cire kuɗi ko samar da sauti ba.</b>}
              <p style={{fontSize:24,fontWeight:700}}>Kiredit {wallet.balance}</p>
              Kyauta · {wallet.trial} daga cikin 2
            </div>
            <p>Kiredit 1 ga kowane rukuni na haruffa 225. Mafi ƙarancin amfani kiredit 1 ne a kowane saƙo.</p>
            {wallet.packs.map(p=><button type="button" key={p.id} disabled={busy} onClick={()=>void proceed(p.id)}
              style={{display:"flex",justifyContent:"space-between",padding:12,width:"100%",border:"1px solid #c8ddd6",borderRadius:12,marginBottom:8}}>
              <span>{p.name} · {p.credits}</span><b>₦{(p.kobo/100).toLocaleString()}</b>
            </button>)}
            <p role="status">{hint}</p>
            <details><summary>Tarihin asusu</summary>
              {wallet.history.map(e=><p key={e.ref}>{new Date(e.created_at).toLocaleDateString()} · {e.kind} · {e.units} · {e.state}
                {e.kobo>0 && <small style={{display:"block",overflowWrap:"anywhere"}}>₦{e.kobo/100} · {e.ref}</small>}</p>)}
            </details>
            {wallet.people && <details style={{marginBlock:18}}><summary>Admin · VOX</summary>
              {wallet.people.map(p=><article key={p.id} style={{paddingBlock:12,borderBottom:"1px solid #ddd",overflowWrap:"anywhere"}}>
                <b>{p.display_name}</b><br/>{p.email} · {p.verified?"Verified":"Pending"}<br/>
                ₦{(p.paid_kobo/100).toLocaleString()} paid · {p.purchased} purchased · {p.used} used · {p.balance} left
              </article>)}
              <button disabled={!page} onClick={()=>setPage(page-1)}>Previous</button> · <button disabled={wallet.people.length<50} onClick={()=>setPage(page+1)}>Next</button>
            </details>}
          </> : <p>Ka shiga asusunka. Ba a samu bayanin kiredit a yanzu ba.</p>}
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
        <h2 id="vox-gate-title">{registered ? "Mun karɓi buƙatarka" : "Yi rajistar VOX"}</h2>
        {registered ? <p role="status">Mun gode! Idan an riga an yi rajista da wannan imel, ba za a buɗe wani asusu ba. Rajista ba ta ƙara damar gwaji nan take.</p> :
          <>
            <p>Cika fom ɗin nan don buɗe asusu da shiga jerin masu jira. Za a ba kowane asusu kiredit biyu na gwaji idan akwai dama. Idan kana da asusu, danna “Shiga asusunka”.</p>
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
      </div>
    </dialog>
  );
}
