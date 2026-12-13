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
    fetch("/api/voice/checkout")
      .then((r) => r.json())
      .then(setPack)
      .catch(() => setHint("An samu matsala wajen duba farashi."));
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
          options: { emailRedirectTo: location.origin + location.pathname },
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
      {pack && !pack.available ? (
        <p>Za a buɗe damar saye nan gaba.</p>
      ) : (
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
      )}
      <p role="status">{hint}</p>
    </dialog>
  );
}
