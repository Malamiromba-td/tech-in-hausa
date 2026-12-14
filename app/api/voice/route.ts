import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import {
  database,
  fingerprint,
  member,
  reply,
  setting,
  smallBody,
  uuid,
} from "@/lib/vox";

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
  if (process.env.VOX_ENABLED !== "true") return reply(503, "disabled");
  let user;
  try {
    user = await member(request);
  } catch {
    return reply(401, "session");
  }
  try {
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY)
      return reply(503, "database_config");
    if (!/^[A-Za-z0-9._-]+$/.test(process.env.SUPABASE_SERVICE_ROLE_KEY.trim()))
      return reply(503, "database_key_format");
    if ((process.env.VOX_COOKIE_SECRET?.length ?? 0) < 32)
      return reply(503, "cookie_config");
    const db = database();
    // Vercel overwrites this header. On other hosts require a trusted adapter.
    const ip = process.env.VERCEL
      ? request.headers.get("x-vercel-forwarded-for")?.split(",")[0].trim()
      : null;
    if (!ip) return reply(503, "network");
    const cookie = request.cookies.get("__Host-vox")?.value || "";
    const [id, sig] = cookie.split(".");
    const visitor =
      uuid.test(id) && sig === fingerprint(id) ? id : randomUUID();
    const guestCookie = visitor + "." + fingerprint(visitor);
    const freeKey = process.env.AWARRI_FREE_API_KEY;
    // Optional one-credit trials. Reuse the atomic lifetime pool, including
    // previous usage. Never reset quotas or fund a trial on registration.
    const trials = process.env.VOX_TRIAL_CREDITS !== undefined;
    const trialBudget = setting("VOX_TRIAL_CREDITS");
    const length = Array.from(text).length;
    const units = trials ? Math.ceil(length / 225) * 225 : length;
    const allowance = trials
      ? (trialBudget <= 1000 ? trialBudget * 225 : 0)
      : setting("VOX_FREE_POOL_CHARACTERS");
    const freeCap = freeKey && process.env.VOX_FREE_HARD_CAP_VERIFIED === "true"
      ? allowance : 0;
    if (trials && freeCap && length > 225 && !user) return reply(422, "trial_length");
    const reserve = (job: string, pool: number) => db.rpc("vox_reserve", {
      job,
      network: fingerprint("ip:" + ip),
      visitor,
      member_id: user?.id ?? null,
      units,
      guest_limit: trials ? 225 : setting("VOX_GUEST_CHARACTERS") || freeCap,
      pool_limit: pool,
    });
    let jobId = input.requestId;
    const { data, error, status } = await reserve(jobId, freeCap);
    if (error) {
      console.error("VOX quota reservation failed", { status, code: error.code });
      if (status === 0) {
        const detail = error.message + " " + error.details;
        const reason = /ENOTFOUND|EAI_AGAIN/i.test(detail) ? "database_dns"
          : /header|ByteString/i.test(detail) ? "database_header"
          : /timeout|timed out/i.test(detail) ? "database_timeout" : "database_connection";
        return reply(503, reason);
      }
      if (status === 401 || status === 403 || error.code === "42501")
        return reply(503, "database_access");
      if (error.code === "PGRST202") return reply(503, "database_schema");
      return reply(503, "meter");
    }
    const attach = (r: Response) => {
      r.headers.append(
        "Set-Cookie",
        "__Host-vox=" +
          guestCookie +
          "; Path=/; Secure; HttpOnly; Max-Age=31536000; " +
          (isSiteGuest(request) ? "SameSite=None; Partitioned" : "SameSite=Lax"),
      );
      return r;
    };
    if (data !== "free" && data !== "paid")
      return attach(
        reply(
          data === "signup" ? 401 : data === "payment" ? 402 : 409,
          String(data),
        ),
      );
    try {
      const providerKey = data === "free" ? freeKey : key;
      if (!providerKey) throw Error("configuration");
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
      let job = await synthesize(providerKey);
      if (data === "free" && (job.status === 400 || job.status === 403)) {
        const failure = await job.clone().json().catch(() => ({}));
        if (failure.errorCode === "API_KEY_CREDIT_LIMIT_REACHED" ||
            failure.errorCode === "INSUFFICIENT_CREDITS") {
          const closed = await db.rpc("vox_finish", {job: jobId, delivered: false});
          if (closed.error) return attach(reply(503, "meter"));
          if (!user) return attach(reply(401, "signup"));
          jobId = randomUUID();
          const paid = await reserve(jobId, 0);
          if (paid.error) return attach(reply(503, "meter"));
          if (paid.data === "payment") return attach(reply(402, "payment"));
          if (paid.data !== "paid" || !key) throw Error("configuration");
          job = await synthesize(key);
        }
      }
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
      const result = await db.rpc("vox_finish", {
        job: jobId,
        delivered: true,
      });
      if (result.error) throw Error("meter");
      return attach(
        new Response(new Uint8Array(bytes), {
          headers: {
            "Content-Type": audioFormat === "mp3" ? "audio/mpeg" : "audio/wav",
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
          },
        }),
      );
    } catch {
      await db.rpc("vox_finish", { job: jobId, delivered: false });
      return attach(reply(502, "generation"));
    }
  } catch {
    return reply(503, "setup");
  }
}
