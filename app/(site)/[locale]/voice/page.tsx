'use client';
import { useEffect, useRef, useState, type FormEvent } from 'react';

export default function VoicePage() {
  const [text,setText] = useState('');
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  const [audio,setAudio] = useState<{url:string; extension:string}>();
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
      const response = await fetch('/api/voice',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(attempt.current),signal:AbortSignal.timeout(90000)});
      if (!response.ok) {
        setMessage(response.status === 503 ? 'Har yanzu ana haɗa wannan shafi da Awarri.' : response.status === 429 ? 'An kai iyakar amfani. A sake gwadawa daga baya.' : 'An samu matsala wajen samar da sauti. A sake gwadawa.');
        return;
      }
      const blob = await response.blob();
      if (!blob.size || !['audio/wav','audio/mpeg'].includes(blob.type)) throw Error();
      setAudio({url:URL.createObjectURL(blob),extension:blob.type === 'audio/wav' ? 'wav':'mp3'});
      attempt.current = null;
      setMessage('An gama. Saurari sautinka.');
    } catch { setMessage('Haɗin ya katse. A sake gwadawa.'); }
    finally { setBusy(false); }
  }
  return <main lang="ha" className="mx-auto max-w-3xl px-6 py-12">
    <a href="/" className="underline">TechInHausa</a>
    <h1 className="mt-10 text-4xl font-semibold">Rubutu zuwa murya</h1>
    <p className="my-4">Rubuta saƙonka da Hausa. Za a aika shi zuwa Awarri domin samar da sautin da za ka iya saurara ko saukewa.</p>
    <form onSubmit={generate} className="space-y-4 rounded-xl border p-5">
      <label htmlFor="script" className="block font-semibold">Rubutunka</label>
      <textarea id="script" rows={6} maxLength={1500} required value={text} onChange={e=>setText(e.target.value)} className="w-full rounded-md border p-3" placeholder="Barkanmu da sake haɗuwa a TechInHausa." />
      <small className="block">{text.length} / 1,500</small>
      <button disabled={busy || !text.trim()} className="rounded-md bg-slate-900 px-4 py-3 text-white disabled:opacity-50">Maida rubutu zuwa murya</button>
      <p role="status">{message}</p>
      {audio && <div className="space-y-3"><audio controls src={audio.url} className="w-full" /><a className="underline" href={audio.url} download={'techinhausa.'+audio.extension}>Sauke sauti</a></div>}
    </form>
  </main>;
}
