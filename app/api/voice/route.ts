export const maxDuration = 90;
const fail = (status: number) => new Response(null, {status, headers: {'Cache-Control':'no-store'}});

export async function POST(request: Request) {
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') return fail(415);
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return fail(403);
  if (Number(request.headers.get('content-length')) > 16384) return fail(413);
  let input;
  try { input = await request.json(); } catch { return fail(400); }
  const text = typeof input?.text === 'string' ? input.text.trim() : '';
  if (!text || text.length > 1500 || typeof input.requestId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.requestId)) return fail(422);
  const key = process.env.AWARRI_API_KEY;
  if (!key) return fail(503);
  try {
    const job = await fetch('https://api.studio.awarri.com/v1/voice/tts/synthesize', {
      method:'POST', redirect:'error', signal:AbortSignal.timeout(60000),
      headers:{'Content-Type':'application/json','X-API-Key':key,'X-Idempotency-Key':input.requestId},
      body:JSON.stringify({text,language:'hausa'})
    });
    if (!job.ok) return fail(job.status === 429 ? 429 : 502);
    const {audioUrl,audioFormat} = await job.json();
    const url = new URL(audioUrl);
    if (url.origin !== 'https://storage.googleapis.com' || url.username || url.password || !['wav','mp3'].includes(audioFormat)) return fail(502);
    const audio = await fetch(url,{redirect:'error',signal:AbortSignal.timeout(20000)});
    if (!audio.ok || !audio.body) return fail(502);
    return new Response(audio.body,{headers:{'Content-Type':audioFormat === 'wav' ? 'audio/wav' : 'audio/mpeg','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
  } catch { return fail(502); }
}
