'use client';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';

import VoiceAccess, {voiceHeaders,type Wallet} from './VoiceAccess';

const examples = [
  ["Introduction", "Barkanmu da sake haɗuwa a TechInHausa. A yau za mu koyi yadda ake sarrafa sauti da waya."],
  ["Story", "Da sanyin safiya, Hauwa ta buɗe ƙofar gida. A bakin ƙofa ta hangi wata takarda da aka rubuta sunanta a kai."],
  ["Announcement", "Muna gayyatarku zuwa taronmu ranar Asabar. Za mu fara da ƙarfe huɗu na yamma. A zo lafiya!"],
];

export default function VoicePage() {
  const [text,setText] = useState('');
  const [wallet,setWallet]=useState<Wallet>();
  const [revision,setRevision]=useState(0);
  const cost=Math.ceil(Array.from(text.trim()).length/225);
  const spend=!!wallet && cost>wallet.trial;
  const [busy,setBusy] = useState(false);
  const [seconds,setSeconds] = useState(0);
  const player = useRef<HTMLDialogElement>(null);
  const recording = useRef<HTMLAudioElement>(null);
  const reopen = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!busy) return;
    const start = Date.now();
    const tick = window.setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => window.clearInterval(tick);
  }, [busy]);
  const [message,setMessage] = useState('');
  const [audio,setAudio] = useState<{url:string; extension:string; script:string}>();
  const [gate,setGate]=useState(false);
  const openGate=useCallback(()=>setGate(true),[]);
  const closeGate=useCallback(()=>{setGate(false);sessionStorage.removeItem('vox-checkout');localStorage.removeItem('vox-resume-account');},[]);
  useEffect(()=>{
    if(new URLSearchParams(location.search).get('account')==='1' || sessionStorage.getItem('vox-checkout') || localStorage.getItem('vox-resume-account')) {
      setGate(true);
      setText(sessionStorage.getItem('vox-script') || '');
    }
  },[]);
  const editor = useRef<HTMLTextAreaElement>(null);
  const [greeting, setGreeting] = useState("Welcome");
  useEffect(() => {
    const update = () => {
      const hour = new Date().getHours();
      setGreeting(hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening");
    };
    update();

    const timer = window.setInterval(update, 60000);
    return () => window.clearInterval(timer);
  }, []);
  const attempt = useRef<{text:string; requestId:string} | null>(null);
  useEffect(() => () => { if (audio) URL.revokeObjectURL(audio.url); }, [audio]);
  useEffect(() => { if (audio) player.current?.showModal(); }, [audio]);
  async function generate(event:FormEvent) {
    event.preventDefault();
    const script = text.trim();
    if (busy) return;
    if (!wallet) {setGate(true);return;}
    if (!script) return;
    if (spend && wallet.balance<cost) {setMessage("You need more credits. Shorten your script or top up.");setGate(true);return;}
    if (spend && !window.confirm("This will cost "+cost+" paid credit(s). Continue?")) return;
    setSeconds(0);
    setBusy(true);
    setAudio(undefined);
    setMessage('');
    if (attempt.current?.text !== script) attempt.current = {text:script,requestId:crypto.randomUUID()};
    try {
      const auth = await voiceHeaders();
      const siteGuest = window.location.origin === 'https://techinhausa.org' &&
        !new Headers(auth).has('authorization');
      const response = await fetch(
        siteGuest ? 'https://tech-in-hausa.vercel.app/api/voice' : '/api/voice',
        {
          method: 'POST',
          credentials: siteGuest ? 'include' : 'same-origin',
          redirect: 'error',
          headers: {'Content-Type': 'application/json', ...auth},
          body: JSON.stringify({...attempt.current,spend,cost,mode:wallet.mode}),
          signal: AbortSignal.timeout(90000),
        },
      );
      if (!response.ok) {
        const code = (await response.json().catch(()=>({}))).code;
        if (code==='trial_length') {
          attempt.current=null;
          setMessage('Shorten your free sample to 225 characters or fewer.');
          return;
        }
        if (code==='signup' || code==='payment' || code==='session') {
          attempt.current=null;
          sessionStorage.setItem('vox-checkout','1');
          sessionStorage.setItem('vox-script',script);
          setGate(true);setMessage('');return;
        }
        if (code==='duplicate' || code==='generation') attempt.current=null;
        setMessage(response.status === 503 ? 'Audio generation is unavailable. Error code: ' + (['disabled', 'database_config', 'cookie_config', 'network', 'database_key_format', 'database_dns', 'database_header', 'database_timeout', 'database_connection', 'database_access', 'database_schema', 'meter', 'setup'].includes(code) ? code : 'service') : response.status === 429 ? 'You’ve reached the limit. Please try again later.' : 'We could not generate your audio. Please try again.');
        return;
      }
      if(wallet.mode==="test"){attempt.current=null;setMessage("Credit test complete. Test mode does not generate audio.");return;}
      const blob = await response.blob();
      if (!blob.size || !['audio/wav','audio/mpeg'].includes(blob.type)) throw Error();
      setAudio({script,url:URL.createObjectURL(blob),extension:blob.type === 'audio/wav' ? 'wav':'mp3'});
      attempt.current = null;
      sessionStorage.removeItem('vox-script');
      setMessage('');
    } catch { setMessage('Check your connection and try again.'); }
    finally { setBusy(false);setRevision(v=>v+1); }
  }
  return <main className="vox" lang="en">
    <aside>
      <div className="identity"><a href="/" aria-label="TechInHausa"><img src="/TECHINHAUSA%20NEW%20LOGO%20PNG.png" alt="TechInHausa" width="40" height="36" /></a><b>VOX</b></div>
      <p className="studio-label">Text <span aria-hidden="true">≈</span> to Speech</p>
    </aside>
    <section className="desk"><div className="studio">
      <VoiceAccess gate={gate} open={openGate} close={closeGate} notify={setMessage} wallet={wallet} setWallet={setWallet} revision={revision} />
      <header><h1><span aria-hidden="true">✳</span> {greeting}!</h1>
        <p>What would you like to hear? Enter your Hausa script below.</p></header>
      <div className="compose">
        <div className="mascot" aria-hidden="true"><i/><i/><em/></div>
        <form onSubmit={generate}>
          <textarea aria-label="Your Hausa script" ref={editor} rows={4} required maxLength={1500} value={text}
            onChange={e=>setText(e.target.value)} placeholder="Type or paste your Hausa text here…" />
          {wallet && <p>{wallet.mode==="test"?"TEST MODE · ":""}Free {wallet.trial} · Credits {wallet.balance} · This script {cost} {spend?"paid":"free"}</p>}
          <div className="actions"><small>{text.length} / 1,500</small>
            <button type="submit" formNoValidate={!wallet} disabled={busy || (!!wallet && !text.trim())}>{wallet ? wallet.mode==="test"?"Test credits":"Generate voice":"Register or log in"} <span aria-hidden="true">↑</span></button></div>
        </form>
      </div>
      <section className="examples" aria-label="Sample scripts"><p>Try a Hausa sample</p>
        {examples.map(([label, sample]) => <button key={label} disabled={busy} onClick={() => {setText(sample);editor.current?.focus();}}>{label}</button>)}</section>

      <div role="status">{busy ? <div className="waiting"><i aria-hidden="true" />Generating audio…</div> : message}</div>
      {busy && <small className="elapsed" role="timer">Elapsed time · {seconds} s</small>}
      {audio && <>
        <button className="listen" ref={reopen} onClick={() => player.current?.showModal()}>▷ Play your audio</button>
        <dialog ref={player} className="player-sheet" aria-labelledby="vox-player-title"
          onClose={() => { recording.current?.pause(); reopen.current?.focus(); }}>
          <div className="sheet-head"><span className="disc" aria-hidden="true">♫</span>
            <h2 id="vox-player-title">Your audio</h2>
            <button type="button" autoFocus className="sheet-close" aria-label="Close" onClick={() => player.current?.close()}>×</button>
          </div>
          <p className="excerpt" dir="auto">{audio.script}</p>
          <audio controls preload="metadata" ref={recording} src={audio.url} aria-label="Play your audio"/>
          <a className="download" href={audio.url} download={'VOX.'+audio.extension}>↓ Download audio</a>
        </dialog>
      </>}
    </div></section>
    <style>{`
      .vox{min-height:100svh;display:grid;grid-template-columns:clamp(195px,19vw,276px) 1fr;color:#162d31;background:#fff;font-family:"Work Sans",system-ui,sans-serif}
      .vox aside{display:flex;flex-direction:column;padding:35px 20px;border-right:1px solid #e2e9e7;gap:40px}
      .vox .word{font-size:clamp(21px,2vw,30px);letter-spacing:-1.8px;font-weight:650;color:#154d53;text-decoration:none}.vox .word b{color:#c64a30;font-weight:850}
      .vox .studio-label{display:inline-flex;align-items:center;gap:.35em;color:#36565a;font-size:15px;font-weight:550;line-height:1.4;margin:0}.studio-label span{color:#14665f}.vox .back{margin-top:auto;color:#43645f;font-size:14px}
      .vox .desk{padding:clamp(65px,11vh,140px) clamp(18px,5vw,90px);background:radial-gradient(ellipse at 70% 28%,#edf9f830,transparent 53%),radial-gradient(ellipse at 12% 0%,#fff1eeb0,transparent 45%)}.vox .studio{max-width:900px;margin:auto}
      .vox .desk{padding-top:22px}
      .vox .vox-account{display:flex;justify-content:flex-end;align-items:center;gap:8px;margin-bottom:clamp(28px,6vh,72px)}
      .vox .vox-account button,.vox .vox-account a{display:inline-flex;justify-content:center;align-items:center;padding:0 19px;min-height:44px;border-radius:24px;font-size:15px;font-weight:600;color:#155c53;background:white;border:1px solid #c1d8d4;text-decoration:none}
      .vox .vox-account .register{color:white;background:#155c53;border-color:#155c53}
      .vox .vox-account :is(button,a):hover{box-shadow:0 2px 10px #154f4726}
      .vox header{text-align:center}.vox h1{font:730 clamp(32px,4.2vw,64px)/1.13 "Work Sans",system-ui,sans-serif;letter-spacing:-.055em;margin:0}.vox h1 span{color:#ed694d;font-size:.65em;vertical-align:middle}.vox header p{color:#5a6b6b;margin:12px 0}
      .vox .compose{position:relative;margin-top:90px}.vox form{position:relative;border:1px solid #d4e0de;border-radius:25px;background:#f8fafb;overflow:hidden;box-shadow:0 18px 54px #1b494912;padding:clamp(18px,3vw,32px)}
      .vox form:before{content:"";position:absolute;inset:0 0 auto;height:3px;background:linear-gradient(90deg,#279d9b,#9d7399,#fa785a,transparent)}
      .vox textarea{display:block;width:100%;min-height:100px;resize:vertical;background:transparent;border:0;color:#203536;font:inherit;font-size:clamp(17px,2vw,24px);line-height:1.5;padding:4px}.vox textarea::placeholder{color:#657777}
      .vox .actions{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:12px}.vox small,.vox footer,.vox .examples p{font-size:13px;color:#546b69}.vox button{cursor:pointer}.vox button:disabled{cursor:default}.vox .actions button{background:#bb442e;color:white;border:0;border-radius:14px;padding:12px 16px;font:600 14px/1.4 inherit;font-family:inherit;font-weight:600}.vox .actions button:disabled{background:#986054}.vox .actions button span{margin-left:5px}
      .vox .mascot{position:absolute;z-index:1;right:12%;top:-57px;width:75px;height:59px;transform:rotate(7deg);border-radius:50% 50% 18% 18%;background:linear-gradient(145deg,#41dcd0,#168e87);box-shadow:inset -6px -4px 9px #005d622b;pointer-events:none}.vox .mascot i{position:absolute;top:17px;left:16px;width:14px;height:20px;background:#fff;border-radius:50%}.vox .mascot i+i{left:43px}.vox .mascot i:after{content:"";position:absolute;width:7px;height:9px;background:#17383b;border-radius:50%;bottom:3px;left:1px}.vox .mascot em{position:absolute;top:39px;left:30px;width:15px;height:7px;background:#17464a;border-radius:0 0 12px 12px}
      .vox .examples{margin:22px 0}.vox .examples p{margin:0 0 9px}.vox .examples button{border:1px solid #cedbd9;border-radius:99px;padding:7px 15px;margin:0 7px 6px 0;background:#fff;color:#235650}.vox .examples button:hover{background:#e9f6f3}.vox .sound{display:flex;flex-wrap:wrap;align-items:center;gap:15px}.vox .sound audio{max-width:100%}.vox footer{margin-top:25px}.vox :focus-visible{outline:2px solid #14837b;outline-offset:2px}
      @media(max-width:700px){.vox{display:block}.vox aside{flex-direction:row;align-items:center;justify-content:space-between;border:0;border-bottom:1px solid #e2e9e7;padding:15px 20px}.vox .back{margin:0}.vox .desk{padding:16px 16px 52px;min-height:85svh}.vox .compose{margin-top:72px}.vox .actions button{font-size:13px}.vox .actions small{white-space:nowrap}}
      .vox,.vox *{box-sizing:border-box}.vox .desk,.vox .studio,.vox textarea{min-width:0}.vox .actions,.vox aside{flex-wrap:wrap}.vox button,.vox .back{min-height:44px}.vox .back{display:inline-flex;align-items:center}
      .vox-dialog{position:fixed;inset:0;margin:auto;width:min(420px,calc(100% - 32px));max-height:85svh;overflow:auto;padding:24px;border:1px solid #ccdcd8;border-radius:20px;background:white;color:#163834}.vox-dialog::backdrop{background:#102b2b80}.vox-dialog h2{font-size:22px;margin:10px 0}.vox-dialog p{margin:12px 0}.vox-dialog .dismiss{float:right;width:44px}.vox .vox-dialog form{padding:12px;box-shadow:none}.vox-dialog input{display:block;width:100%;padding:10px;border:1px solid #869e9b;font-size:16px}.vox-dialog form button{margin-top:12px;padding:8px 14px;background:#155c53;color:white;border-radius:10px}
      @media(max-width:420px){.vox aside{gap:8px}.vox .actions{flex-direction:column;align-items:stretch}.vox .actions button{width:100%}.vox .desk{padding:14px 12px 36px}.vox .sound audio{width:100%}.vox .examples button{margin-bottom:8px}}
      .vox .identity{display:flex;align-items:center;gap:14px}.vox .identity a{display:grid;place-items:center;min-height:44px}.vox .identity img{width:40px;height:auto}.vox .identity b{border-left:1px solid #d5dddd;padding-left:14px;font-size:32px;line-height:1;font-weight:830;letter-spacing:-.07em;color:#26395c}
      .vox .listen:hover{background:#dceeea}
      .vox .waiting,.vox .listen{display:inline-flex;align-items:center;gap:.65rem;color:#185b56;font-weight:600}.vox .waiting i{width:16px;height:16px;border:2px solid #c0deda;border-top-color:#12655c;border-radius:50%;animation:vox-spin .85s linear infinite}.vox .elapsed{display:block;margin:4px 0 0 26px;font-variant-numeric:tabular-nums}.vox .listen{background:#edf7f5;border:1px solid #cadeda;border-radius:24px;padding:9px 18px}
      .vox .player-sheet{position:fixed;inset:auto 0 max(24px,env(safe-area-inset-bottom));margin:0 auto;width:min(440px,calc(100% - 32px));max-height:82svh;overflow:auto;padding:24px;border:1px solid #d2e1dd;border-radius:24px;background:#fff;color:#193d3b;box-shadow:0 24px 80px #163b4130}.vox .player-sheet[open]{animation:vox-rise .24s ease-out}.player-sheet::backdrop{background:#102c3040}
      .sheet-head{display:flex;align-items:center;gap:12px}.sheet-head h2{font-size:23px;font-weight:700;letter-spacing:-.035em}.disc{display:grid;place-items:center;border-radius:14px;width:44px;height:44px;background:#e3f3ed;color:#14665f;font-size:24px}.sheet-close{margin-left:auto;width:44px;background:transparent;border:0;font-size:26px;color:#516461}.vox .excerpt{margin:16px 0;color:#556a68;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}.player-sheet audio{width:100%;display:block}.vox .download{display:block;text-align:center;background:#185b56;color:white;padding:12px 18px;border-radius:12px;font-weight:650;margin-top:16px;text-decoration:none}
      @keyframes vox-spin{to{transform:rotate(360deg)}}@keyframes vox-rise{from{transform:translateY(22px);opacity:0}to{transform:translateY(0);opacity:1}}
      @media(max-width:700px){.vox aside{gap:8px}.vox .studio-label{font-size:13px}.vox .player-sheet{inset:auto 0 0;width:100%;max-width:100%;border-radius:24px 24px 0 0;padding:20px 20px max(20px,env(safe-area-inset-bottom))}}
      @media(prefers-reduced-motion:reduce){.vox .player-sheet[open],.vox .waiting i{animation:none}}
    `}</style>
  </main>;
}
