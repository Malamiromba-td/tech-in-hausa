'use client';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';

import VoiceAccess, {voiceHeaders} from './VoiceAccess';

const examples = [
  ["Gabatarwa", "Barkanmu da sake haɗuwa a TechInHausa. A yau za mu koyi yadda ake sarrafa sauti da waya."],
  ["Labari", "Da sanyin safiya, Hauwa ta buɗe ƙofar gida. A bakin ƙofa ta hangi wata takarda da aka rubuta sunanta a kai."],
  ["Sanarwa", "Muna gayyatarku zuwa taronmu ranar Asabar. Za mu fara da ƙarfe huɗu na yamma. A zo lafiya!"],
];

export default function VoicePage() {
  const [text,setText] = useState('');
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  const [audio,setAudio] = useState<{url:string; extension:string}>();
  const [gate,setGate]=useState(false);
  const closeGate=useCallback(()=>{setGate(false);sessionStorage.removeItem('vox-checkout');localStorage.removeItem('vox-resume-account');},[]);
  useEffect(()=>{
    if(sessionStorage.getItem('vox-checkout') || localStorage.getItem('vox-resume-account')) {
      setGate(true);
      setText(sessionStorage.getItem('vox-script') || '');
    }
  },[]);
  const editor = useRef<HTMLTextAreaElement>(null);
  const [greeting, setGreeting] = useState("Barka da zuwa");
  useEffect(() => {
    const update = () => {
      const hour = new Date().getHours();
      setGreeting(hour < 12 ? "Barka da safiya" : hour < 17 ? "Barka da rana" : "Barka da yamma");
    };
    update();
    document.title = "techinhausaVOX · Rubutu zuwa murya";
    const timer = window.setInterval(update, 60000);
    return () => window.clearInterval(timer);
  }, []);
  const attempt = useRef<{text:string; requestId:string} | null>(null);
  useEffect(() => () => { if (audio) URL.revokeObjectURL(audio.url); }, [audio]);
  async function generate(event:FormEvent) {
    event.preventDefault();
    const script = text.trim();
    if (busy || !script) return;
    setBusy(true);
    setAudio(undefined);
    setMessage('Ana shirya sauti…');
    if (attempt.current?.text !== script) attempt.current = {text:script,requestId:crypto.randomUUID()};
    try {
      const response = await fetch('/api/voice',{method:'POST',headers:{'Content-Type':'application/json',...await voiceHeaders()},body:JSON.stringify(attempt.current),signal:AbortSignal.timeout(90000)});
      if (!response.ok) {
        const code = (await response.json().catch(()=>({}))).code;
        if (code==='signup' || code==='payment' || code==='session') {
          attempt.current=null;
          sessionStorage.setItem('vox-checkout','1');
          sessionStorage.setItem('vox-script',script);
          setGate(true);setMessage('');return;
        }
        if (code==='duplicate' || code==='generation') attempt.current=null;
        setMessage(response.status === 503 ? 'Ba a iya fara samar da sauti a yanzu. Lambar matsala: ' + (['disabled', 'database_config', 'cookie_config', 'network', 'database_key_format', 'database_dns', 'database_header', 'database_timeout', 'database_connection', 'database_access', 'database_schema', 'meter', 'setup'].includes(code) ? code : 'service') : response.status === 429 ? 'An kai iyakar amfani. A sake gwadawa daga baya.' : 'An samu matsala wajen samar da sauti. A sake gwadawa.');
        return;
      }
      const blob = await response.blob();
      if (!blob.size || !['audio/wav','audio/mpeg'].includes(blob.type)) throw Error();
      setAudio({url:URL.createObjectURL(blob),extension:blob.type === 'audio/wav' ? 'wav':'mp3'});
      attempt.current = null;
      sessionStorage.removeItem('vox-script');
      setMessage('An gama. Saurari sautinka.');
    } catch { setMessage('Haɗin ya katse. A sake gwadawa.'); }
    finally { setBusy(false); }
  }
  return <main className="vox" lang="ha">
    <VoiceAccess gate={gate} close={closeGate} notify={setMessage} />
    <aside><a className="word" href="/voice">techinhausa<b>VOX</b></a>
      <div className="tool"><span aria-hidden="true">≋</span> Rubutu zuwa murya</div>
      <a className="back" href="/">← TechInHausa</a>
    </aside>
    <section className="desk"><div className="studio">
      <header><h1><span aria-hidden="true">✳</span> {greeting}!</h1>
        <p>Me kake son ji a yau? Rubuta saƙonka da Hausa.</p></header>
      <div className="compose">
        <div className="mascot" aria-hidden="true"><i/><i/><em/></div>
        <form onSubmit={generate}>
          <textarea aria-label="Rubutunka" ref={editor} rows={4} required maxLength={1500} value={text}
            onChange={e=>setText(e.target.value)} placeholder="Rubuta ko manna rubutunka a nan…" />
          <div className="actions"><small>{text.length} / 1,500</small>
            <button type="submit" disabled={busy || !text.trim()}>Maida rubutu zuwa murya <span aria-hidden="true">↑</span></button></div>
        </form>
      </div>
      <section className="examples" aria-label="Misalan rubutu"><p>Gwada ɗaya daga cikin waɗannan</p>
        {examples.map(([label, sample]) => <button key={label} disabled={busy} onClick={() => {setText(sample);editor.current?.focus();}}>{label}</button>)}</section>
      <p role="status">{message}</p>
      {audio && <div className="sound"><audio controls src={audio.url}/><a href={audio.url} download={'techinhausaVOX.'+audio.extension}>Sauke sauti ↓</a></div>}
      <footer>Awarri na sarrafa rubutunka don samar da murya.</footer>
    </div></section>
    <style>{`
      .vox{min-height:100svh;display:grid;grid-template-columns:clamp(195px,19vw,276px) 1fr;color:#162d31;background:#fff;font-family:"Work Sans",system-ui,sans-serif}
      .vox aside{display:flex;flex-direction:column;padding:35px 20px;border-right:1px solid #e2e9e7;gap:40px}
      .vox .word{font-size:clamp(21px,2vw,30px);letter-spacing:-1.8px;font-weight:650;color:#154d53;text-decoration:none}.vox .word b{color:#c64a30;font-weight:850}
      .vox .tool{background:#edf7f5;color:#14665f;border-radius:14px;padding:12px;font-weight:600}.tool span{margin-right:6px}.vox .back{margin-top:auto;color:#43645f;font-size:14px}
      .vox .desk{padding:clamp(65px,11vh,140px) clamp(18px,5vw,90px);background:radial-gradient(ellipse at 70% 28%,#edf9f830,transparent 53%),radial-gradient(ellipse at 12% 0%,#fff1eeb0,transparent 45%)}.vox .studio{max-width:900px;margin:auto}
      .vox header{text-align:center}.vox h1{font:730 clamp(32px,4.2vw,64px)/1.13 "Work Sans",system-ui,sans-serif;letter-spacing:-.055em;margin:0}.vox h1 span{color:#ed694d;font-size:.65em;vertical-align:middle}.vox header p{color:#5a6b6b;margin:12px 0}
      .vox .compose{position:relative;margin-top:90px}.vox form{position:relative;border:1px solid #d4e0de;border-radius:25px;background:#f8fafb;overflow:hidden;box-shadow:0 18px 54px #1b494912;padding:clamp(18px,3vw,32px)}
      .vox form:before{content:"";position:absolute;inset:0 0 auto;height:3px;background:linear-gradient(90deg,#279d9b,#9d7399,#fa785a,transparent)}
      .vox textarea{display:block;width:100%;min-height:100px;resize:vertical;background:transparent;border:0;color:#203536;font:inherit;font-size:clamp(17px,2vw,24px);line-height:1.5;padding:4px}.vox textarea::placeholder{color:#657777}
      .vox .actions{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:12px}.vox small,.vox footer,.vox .examples p{font-size:13px;color:#546b69}.vox button{cursor:pointer}.vox button:disabled{cursor:default}.vox .actions button{background:#bb442e;color:white;border:0;border-radius:14px;padding:12px 16px;font:600 14px/1.4 inherit;font-family:inherit;font-weight:600}.vox .actions button:disabled{background:#986054}.vox .actions button span{margin-left:5px}
      .vox .mascot{position:absolute;z-index:1;right:12%;top:-57px;width:75px;height:59px;transform:rotate(7deg);border-radius:50% 50% 18% 18%;background:linear-gradient(145deg,#41dcd0,#168e87);box-shadow:inset -6px -4px 9px #005d622b;pointer-events:none}.vox .mascot i{position:absolute;top:17px;left:16px;width:14px;height:20px;background:#fff;border-radius:50%}.vox .mascot i+i{left:43px}.vox .mascot i:after{content:"";position:absolute;width:7px;height:9px;background:#17383b;border-radius:50%;bottom:3px;left:1px}.vox .mascot em{position:absolute;top:39px;left:30px;width:15px;height:7px;background:#17464a;border-radius:0 0 12px 12px}
      .vox .examples{margin:22px 0}.vox .examples p{margin:0 0 9px}.vox .examples button{border:1px solid #cedbd9;border-radius:99px;padding:7px 15px;margin:0 7px 6px 0;background:#fff;color:#235650}.vox .examples button:hover{background:#e9f6f3}.vox .sound{display:flex;flex-wrap:wrap;align-items:center;gap:15px}.vox .sound audio{max-width:100%}.vox footer{margin-top:25px}.vox :focus-visible{outline:2px solid #14837b;outline-offset:2px}
      @media(max-width:700px){.vox{display:block}.vox aside{flex-direction:row;align-items:center;justify-content:space-between;border:0;border-bottom:1px solid #e2e9e7;padding:15px 20px}.vox .tool{display:none}.vox .back{margin:0}.vox .desk{padding:52px 16px;min-height:85svh}.vox .compose{margin-top:72px}.vox .actions button{font-size:13px}.vox .actions small{white-space:nowrap}}
      .vox,.vox *{box-sizing:border-box}.vox .desk,.vox .studio,.vox textarea{min-width:0}.vox .actions,.vox aside{flex-wrap:wrap}.vox button,.vox .back{min-height:44px}.vox .back{display:inline-flex;align-items:center}
      .vox-dialog{position:fixed;inset:0;margin:auto;width:min(420px,calc(100% - 32px));max-height:85svh;overflow:auto;padding:24px;border:1px solid #ccdcd8;border-radius:20px;background:white;color:#163834}.vox-dialog::backdrop{background:#102b2b80}.vox-dialog h2{font-size:22px;margin:10px 0}.vox-dialog p{margin:12px 0}.vox-dialog .dismiss{float:right;width:44px}.vox .vox-dialog form{padding:12px;box-shadow:none}.vox-dialog input{display:block;width:100%;padding:10px;border:1px solid #869e9b;font-size:16px}.vox-dialog form button{margin-top:12px;padding:8px 14px;background:#155c53;color:white;border-radius:10px}
      @media(max-width:420px){.vox aside{gap:8px}.vox .actions{flex-direction:column;align-items:stretch}.vox .actions button{width:100%}.vox .desk{padding:36px 12px}.vox .sound audio{width:100%}.vox .examples button{margin-bottom:8px}}
    `}</style>
  </main>;
}
