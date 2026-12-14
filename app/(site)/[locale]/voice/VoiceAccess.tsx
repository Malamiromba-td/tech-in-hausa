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
  gate, open,
  close,
  notify,
}: {
  gate: boolean;
  open: () => void;
  close: () => void;
  notify: (s: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [email, setEmail] = useState("");
  const [seconds, setSeconds] = useState(0);
  const initialError = useRef("");
  useEffect(() => {
    const params = new URLSearchParams(location.hash.slice(1));
    const code = params.get("error_code") || new URLSearchParams(location.search).get("error_code");
    if (code) {
      initialError.current = code === "otp_expired"
        ? "Your login link expired or was already used. Request a new link below."
        : "This login link could not be verified. Request a fresh link below.";
      open();
    }
    const tick = () => setSeconds(Math.max(0, Math.ceil((Number(localStorage.getItem("vox-next-login")) - Date.now()) / 1000)) || 0);
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [open]);
  function showAccount(signIn: boolean) {
    setLogin(signIn);
    setRegistered(false);
    setHint("");
    open();
  }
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
      if (res.ok && (await res.json()).code === "received") {setEmail(String(fields.get("email") || "").trim());setRegistered(true);}
      else setHint(res.status === 429 ? "Too many attempts. Please wait ten minutes before trying again."
        : res.status === 422 ? "Check your name and email address." : "Registration failed. Please try again.");
    } catch { setHint("Check your connection and try again."); }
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
      setLogin(false);setHint("");
      return;
    }
    dialog.current?.showModal();
    if (initialError.current || new URLSearchParams(location.search).get("account")==="1") {
      setLogin(true);
      setHint(initialError.current);
      initialError.current="";
      history.replaceState(null,"",location.pathname);
    }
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
        notify("Payment confirmed. Your credits are ready.");
      } else
        notify(
          "Payment is pending. Refresh this page to check again.",
        );
    })().catch(() => notify("We could not verify this payment. Please check your history before paying again."));
  }, [signed, close, notify]);
  async function proceed() {
    setBusy(true);
    try {
      if (!signed && auth) {
        if (seconds > 0) return;
        const {data} = await auth.auth.getSession();
        if (data.session) {setSigned(true);return;}
        const { error } = await auth.auth.signInWithOtp({
          email: email.trim().toLowerCase(),
          options: { shouldCreateUser: false, emailRedirectTo: location.origin + "/voice" },
        });
        if (!error || error.status===429 || error.code==="over_email_send_rate_limit") {
          localStorage.setItem("vox-next-login",String(Date.now()+60000));
          setSeconds(60);
        }
        if (!error) {
          localStorage.setItem("vox-resume-account","1");
          setHint("Check your inbox and spam folder. Open the newest login link in this browser.");
        } else {
          const code=error.code || String(error.status || "unknown");
          setHint(error.status===429 || code==="over_email_send_rate_limit"
            ? "Too many email requests. Check your inbox for the last link. If the limit continues, try again later. ("+code+")"
            : code==="otp_disabled" || code==="signup_disabled"
            ? "Use your registered email address or select Register first. ("+code+")"
            : code==="email_address_invalid" || code==="validation_failed"
            ? "Check the email address and try again. ("+code+")"
            : error.status && error.status>=500
            ? "The email service couldn’t send a login link. Please try again later. ("+code+")"
            : "We couldn’t send the login link. Check your email address and connection. ("+code+")");
        }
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
      setHint("We could not connect. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (<>
    <nav className="vox-account" aria-label="VOX account">
      {signed ? <button type="button" onClick={()=>showAccount(false)}>My account</button> : <>
        {auth ? <button type="button" onClick={()=>showAccount(true)}>Log in</button> :
          <a href="https://tech-in-hausa.vercel.app/voice?account=1">Log in</a>}
        <button className="register" type="button" onClick={()=>showAccount(false)}>Register</button>
      </>}
    </nav>
    <dialog
      ref={dialog}
      className="vox-dialog"
      aria-labelledby="vox-gate-title"
      onCancel={close} lang="en"
    >
      <button
        type="button"
        className="dismiss"
        onClick={close}
        aria-label="Close"
      >
        ×
      </button>
      {!pack?.available ? <div className="vox-join">
        <strong style={{color:"#14736a",letterSpacing:2}}>VOX</strong>
        {signed && auth ? <>
          <h2 id="vox-gate-title">Your VOX account</h2>
          <p>You’re signed in. We’ll email you when more access is available.</p>
          <button type="button" onClick={() => void auth?.auth.signOut({scope:"local"})}>Log out</button>
        </> : login && auth ? <>
          <h2 id="vox-gate-title">Log in</h2>
          <form onSubmit={e=>{e.preventDefault();void proceed();}}>
            <label>Email address<input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} /></label>
            <button disabled={busy || seconds>0}>{busy?"Sending…":seconds>0?"Try again in "+seconds+"s":"Send login link"}</button>
          </form>
          <p role="status">{hint}</p>
          <button type="button" onClick={()=>{setLogin(false);setHint("");}}>Register</button>
        </> : <>
        <h2 id="vox-gate-title">{registered ? "Registration received" : "Register for VOX"}</h2>
        {registered ? <p role="status">Thank you. Log in with your email to verify your account. Registering again won’t reset your trial.</p> :
          <>
            <p>Join the waitlist and we’ll email you when more access is available.</p>
            <form onSubmit={e => { e.preventDefault(); void join(e.currentTarget); }}
              style={{display:"grid", gap:14,padding:0}}>
              <label>Full name<input name="name" autoComplete="name" required maxLength={80} /></label>
              <label>Email address<input type="email" name="email" autoComplete="email" required maxLength={254} /></label>
              <input hidden style={{display:"none"}} name="website" autoComplete="off" tabIndex={-1} />
              <label style={{display:"flex",gap:10,alignItems:"start",fontSize:14}}>
                <input style={{width:18,height:18,flexShrink:0}} type="checkbox" name="consent" required />
                I agree to create a VOX account and receive email updates about access.
              </label>
              <button type="submit" disabled={busy} style={{margin:0,minHeight:46}}>{busy ? "Submitting…" : "Create free account"}</button>
            </form>
            <p role="status">{hint}</p>
          </>}
        {auth ? <button style={{marginTop:14,textDecoration:"underline"}} type="button" onClick={()=>{setHint("");setLogin(true);}}>Log in</button> :
          <a style={{display:"block",marginTop:14,textDecoration:"underline"}} href="https://tech-in-hausa.vercel.app/voice?account=1">Log in to VOX</a>}
        </>}
      </div> : <>
      <h2 id="vox-gate-title">
        {signed ? "Buy credits" : "You’ve reached the free limit"}
      </h2>
      {!signed && (
        <p>
          Log in to buy more voice credits.
        </p>
      )}
      {signed && pack?.available && (
        <p>
          {pack.credits.toLocaleString()} characters for ₦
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
              Email address
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
              />
            </label>
          )}
          <button disabled={busy || !pack?.available || !auth || (!signed && seconds>0)}>
            {signed ? "Pay with Paystack" : "Send login link"}
          </button>
        </form>
      <p role="status">{hint}</p>
      </>}
    </dialog>
  </>);
}
