import { randomUUID } from "node:crypto";
import { database, member, reply } from "@/lib/vox";

import { packs, payments, environment, trialBudget } from "@/lib/voxPayments";
export async function POST(request: Request) {
  const origin = new URL(request.url).origin;
  if (request.headers.get("origin") !== origin) return reply(403, "origin");
  const config = payments();
  if (!config || process.env.VOX_ENABLED !== "true" ||
     (config.mode === "live" && !process.env.AWARRI_API_KEY)) return reply(503,"checkout_disabled");
  const {secret, mode} = config;
  const input = await request.json().catch(()=>null);
  const pack = packs.find(p=>p.id===input?.pack);
  if (!pack) return reply(400,"pack");
  const {kobo:amount,credits} = pack;
  try {
    const user = await member(request);
    if (!user?.email) return reply(401, "session");
    if(mode==="test" && user.id!==process.env.VOX_ADMIN_USER_ID) return reply(403,"test_only");
    const reference = randomUUID();
    const db = database();
    const { error } = await db
      .from("vox_entries")
      .insert({ ref:reference, owner_id:user.id, kobo:amount, units:credits, kind:"purchase", state:"pending", mode });
    if (error) return reply(503, "order");
    const response = await fetch(
      "https://api.paystack.co/transaction/initialize",
      {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(10000),
        headers: {
          Authorization: "Bearer " + secret,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          reference,
          amount,
          currency: "NGN",
          email: user.email,
          callback_url: origin + "/voice",
        }),
      },
    );
    const body = await response.json();
    if (
      !response.ok ||
      !body.status ||
      new URL(body.data.authorization_url).origin !==
        "https://checkout.paystack.com"
    )
      return reply(502, "checkout");
    return Response.json(
      { url: body.data.authorization_url },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return reply(503, "checkout");
  }
}

export async function GET(request:Request) {
  const env = environment();
  if (!env) return reply(503,"checkout_disabled");
  try {
    const user = await member(request);
    if (!user) return reply(401,"session");
    const db=database();
    const admin=user.id===process.env.VOX_ADMIN_USER_ID;
    if(env==="test" && !admin) return reply(403,"test_only");
    const start = Math.max(0,Math.min(100000,Number(new URL(request.url).searchParams.get("start")) || 0));
    const [balance,history,people,trial]=await Promise.all([
      db.rpc("vox_balance",{uid:user.id,env}),
      db.from("vox_entries").select("ref,kind,state,units,kobo,created_at").eq("owner_id",user.id)
        .eq("mode",env).order("created_at",{ascending:false}).limit(20),
      admin ? db.rpc("vox_overview",{env,start_at:Math.floor(start)}) : null,
      db.rpc("vox_trial_left",{uid:user.id,env,budget:trialBudget()})
    ]);
    if (trial.error || balance.error || history.error || people?.error) return reply(503,"ledger");
    return Response.json({mode:env,trial:trial.data,balance:balance.data,history:history.data,people:people?.data,
      packs:payments() && process.env.VOX_ENABLED==="true" && (env==="test" || process.env.AWARRI_API_KEY) ? packs : []},
      {headers:{"Cache-Control":"private, no-store","Vary":"Authorization"}});
  } catch {return reply(401,"session");}
}
