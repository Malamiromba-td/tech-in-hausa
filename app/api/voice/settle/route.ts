import { createHmac, timingSafeEqual } from "node:crypto";
import { database, member, reply, smallBody, uuid } from "@/lib/vox";

import { payments } from "@/lib/voxPayments";
export async function POST(request: Request) {
  const config = payments();
  const secret = config?.secret;
  if (!secret || !config) return reply(503, "setup");
  try {
    const raw = await smallBody(request, 128000);
    const signature = request.headers.get("x-paystack-signature");
    let account: string | undefined;
    let ref: string;
    if (signature !== null) {
      const expected = createHmac("sha512", secret).update(raw).digest();
      if (
        !/^[0-9a-f]{128}$/i.test(signature) ||
        !timingSafeEqual(expected, Buffer.from(signature, "hex"))
      )
        return reply(403, "signature");
      const event = JSON.parse(raw.toString());
      if (event.event !== "charge.success") return reply(200, "ignored");
      ref = event.data.reference;
    } else {
      if (request.headers.get("origin") !== new URL(request.url).origin)
        return reply(403, "origin");
      account = (await member(request))?.id;
      if (!account) return reply(401, "session");
      ref = JSON.parse(raw.toString()).reference;
    }
    if (!uuid.test(ref)) return reply(signature ? 200 : 400, "unknown");
    const db = database();
    const { data: order, error } = await db
      .from("vox_entries")
      .select("owner_id,kobo,state")
      .eq("kind","purchase").eq("mode",config.mode)
      .eq("ref", ref)
      .maybeSingle();
    if (error) return reply(503, "database");
    if (!order || (account && account !== order.owner_id))
      return reply(signature ? 200 : 404, "unknown");
    if (order.state==="done") return reply(200, "credited");
    const response = await fetch(
      "https://api.paystack.co/transaction/verify/" + ref,
      {
        headers: { Authorization: "Bearer " + secret },
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      },
    );
    if (!response.ok) return reply(502, "verification");
    const { data, status } = await response.json();
    if (
      !status ||
      data.domain !== config.mode || data.status !== "success" ||
      data.currency !== "NGN" ||
      data.reference !== ref ||
      data.amount !== order.kobo
    )
      return reply(409, "unverified");
    const settled = await db.rpc("vox_complete", { entry_id: ref, env:config.mode, amount: data.amount, success:true });
    return settled.data === true && !settled.error
      ? reply(200, "credited")
      : reply(503, "credit");
  } catch {
    return reply(400, "invalid");
  }
}
