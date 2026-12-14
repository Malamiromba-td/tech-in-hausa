import { NextRequest } from "next/server";
import {
  database,
  fingerprint,
  member,
  reply,
  smallBody,
  uuid,
} from "@/lib/vox";

import { environment,trialBudget } from "@/lib/voxPayments";
export const maxDuration = 90;
// Keep guest metering on the VOX deployment so Vercel sees each visitor's IP.
function isSiteGuest(request: NextRequest) {
  return request.nextUrl.origin === "https://tech-in-hausa.vercel.app" &&
    request.headers.get("origin") === "https://techinhausa.org" &&
    !request.headers.has("authorization");
}

function allowSite(response: Response) {
  response.headers.set("Access-Control-Allow-Origin", "https://techinhausa.org");
  response.headers.set("Access-Control-Allow-Credentials", "true");
  response.headers.append("Vary", "Origin");
  return response;
}

export function OPTIONS(request: NextRequest) {
  if (!isSiteGuest(request) || request.headers.get("access-control-request-method") !== "POST")
    return reply(403, "origin");
  return allowSite(new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Methods": "POST",
      "Access-Control-Allow-Headers": "Content-Type",
      "Cache-Control": "no-store",
    },
  }));
}

export async function POST(request: NextRequest) {
  if (isSiteGuest(request)) return allowSite(await generate(request));
  if (request.headers.get("origin") !== request.nextUrl.origin)
    return reply(403, "origin");
  return generate(request);
}

// Pending accounts have no password, session or confirmed email. Only an
// administrator can assign the waitlist tag. Never expose the directory.
const attempts = new Map<string, { count: number; until: number }>();
async function register(request: NextRequest, input: Record<string, unknown>) {
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  if (input.website) return reply(200, "received");
  if (!name || name.length > 80 || /[<>\x00-\x1f]/.test(name) ||
      email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      input.consent !== true) return reply(422, "invalid");
  try {
    const ip = request.headers.get("x-vercel-forwarded-for")?.split(",")[0].trim();
    if (!ip || process.env.VERCEL_ENV !== "production") return reply(503, "setup");
    const now = Date.now();
    const id = fingerprint("waitlist:" + ip);
    const entry = attempts.get(id);
    if (!entry || entry.until <= now) {
      if (attempts.size >= 5000) {
        attempts.forEach((v, k) => { if (v.until <= now) attempts.delete(k); });
        if (attempts.size >= 5000) return reply(429, "limit");
      }
      attempts.set(id, { count: 1, until: now + 600000 });
    } else if (++entry.count > 5) return reply(429, "limit");
    const { error } = await database().auth.admin.createUser({
      email, email_confirm: false,
      user_metadata: { full_name: name },
      app_metadata: { vox_waitlist: true, vox_consent_at: new Date().toISOString() },
    });
    if (error && !["email_exists", "user_already_exists"].includes(error.code || ""))
      return reply(error.status === 429 ? 429 : 503, "registration");
    return reply(200, "received");
  } catch { return reply(503, "registration"); }
}

async function generate(request: NextRequest) {
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json")
    return reply(415, "json");
  let input;
  try {
    input = JSON.parse((await smallBody(request)).toString());
  } catch {
    return reply(400, "body");
  }
  if (input?.action === "waitlist") return register(request, input);
  const text = typeof input?.text === "string" ? input.text.trim() : "";
  if (!text || text.length > 1500 || !uuid.test(input.requestId))
    return reply(422, "script");
  const key = process.env.AWARRI_API_KEY;

  let user;
  try {
    user = await member(request);
  } catch {
    return reply(401, "session");
  }
  if (!user) return reply(401,"signup");
  if (environment()==="test" && user.id!==process.env.VOX_ADMIN_USER_ID) return reply(403,"test_only");
  const env = environment();
  if (!env || process.env.VOX_ENABLED !== "true") return reply(402,"payment");
  const cost = Math.ceil(Array.from(text).length / 225);
  if (input.cost !== cost || input.mode !== env) return reply(409,"quote");
  const jobId = input.requestId;
  const db=database();
  const params={uid:user.id,env,job:jobId,cost};
  const {data,error}=input.spend===true
    ? await db.rpc("vox_buy_voice",params)
    : await db.rpc("vox_trial",{...params,budget:trialBudget()});
  if(error) return reply(503,"meter");
  if(data==="duplicate") return reply(409,"duplicate");
  if(data!=="paid" && data!=="trial") return reply(402,"payment");
  const finish=(delivered:boolean)=>db.rpc("vox_complete",{entry_id:jobId,env,amount:0,success:delivered});
  try {
    if(env==="test"){
      const result=await finish(true);
      return result.error || result.data!==true ? reply(503,"meter") : reply(200,"simulated");
    }
    if(!key) throw Error("configuration");
      const synthesize = (apiKey: string) => fetch(
        "https://api.studio.awarri.com/v1/voice/tts/synthesize",
        {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(60000),
          headers: {
            "Content-Type": "application/json",
            "X-API-Key": apiKey,
            "X-Idempotency-Key": jobId,
          },
          body: JSON.stringify({ text, language: "hausa" }),
        },
      );
      const job = await synthesize(key);
      if (!job.ok) throw Error("provider");
      const { audioUrl, audioFormat } = await job.json();
      const url = new URL(audioUrl);
      if (
        url.origin !== "https://storage.googleapis.com" ||
        url.username ||
        url.password ||
        !["mp3", "wav"].includes(audioFormat)
      )
        throw Error("audio");
      const audio = await fetch(url, {
        redirect: "error",
        signal: AbortSignal.timeout(20000),
      });
      if (!audio.ok || !audio.body) throw Error("audio");
      const bytes = await smallBody(audio, 4_000_000);
      if (!bytes.byteLength) throw Error("size");
      const result = await finish(true);
      if (result.error || result.data!==true) throw Error("meter");
      return (
        new Response(new Uint8Array(bytes), {
          headers: {
            "Content-Type": audioFormat === "mp3" ? "audio/mpeg" : "audio/wav",
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
          },
        })
      );
    } catch {
      await finish(false);
      return reply(502,"generation");
    }
}
