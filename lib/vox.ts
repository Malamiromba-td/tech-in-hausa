import "server-only";
import { createClient } from "@supabase/supabase-js";
import { createHmac } from "node:crypto";

export const uuid =
  /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;
export function setting(name: string) {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value > 0 && value <= 2147483647
    ? value
    : 0;
}
export function database() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!.trim(),
    process.env.SUPABASE_SERVICE_ROLE_KEY!.trim(),
    {
      auth: { persistSession: false, autoRefreshToken: false },
    },
  );
}
export async function member(request: Request) {
  const auth = request.headers.get("authorization");
  if (!auth) return null;
  if (!auth.startsWith("Bearer ")) throw Error("Session expired");
  const { data, error } = await database().auth.getUser(auth.slice(7));
  if (error || !data.user?.email_confirmed_at) throw Error("Session expired");
  return data.user;
}
export function fingerprint(value: string) {
  if ((process.env.VOX_COOKIE_SECRET?.length ?? 0) < 32)
    throw Error("Missing signing key");
  return createHmac("sha256", process.env.VOX_COOKIE_SECRET!)
    .update(value)
    .digest("hex");
}
export const reply = (status: number, code: string) =>
  Response.json({ code }, { status, headers: { "Cache-Control": "no-store" } });
export async function smallBody(request: Request | Response, limit = 16384) {
  const reader = request.body?.getReader();
  if (!reader) throw Error();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw Error();
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}
