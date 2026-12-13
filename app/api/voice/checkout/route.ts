import { randomUUID } from "node:crypto";
import { database, member, reply, setting } from "@/lib/vox";

export async function POST(request: Request) {
  const origin = new URL(request.url).origin;
  if (request.headers.get("origin") !== origin) return reply(403, "origin");
  const amount = setting("VOX_PACK_KOBO"),
    credits = setting("VOX_PACK_CHARACTERS");
  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (
    process.env.VOX_ENABLED !== "true" ||
    !process.env.AWARRI_API_KEY ||
    !secret ||
    !amount ||
    !credits
  )
    return reply(503, "checkout_disabled");
  try {
    const user = await member(request);
    if (!user?.email) return reply(401, "session");
    const reference = randomUUID();
    const db = database();
    const { error } = await db
      .from("vox_orders")
      .insert({ reference, member: user.id, kobo: amount, credits });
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

export function GET() {
  const amount = setting("VOX_PACK_KOBO"),
    credits = setting("VOX_PACK_CHARACTERS");
  return Response.json(
    {
      amount,
      credits,
      available: Boolean(
        process.env.VOX_ENABLED === "true" &&
        process.env.AWARRI_API_KEY &&
        process.env.PAYSTACK_SECRET_KEY &&
        amount &&
        credits,
      ),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
