import "server-only";

export const packs = [
  {id:"starter",name:"Starter",kobo:50000,credits:10},
  {id:"creator",name:"Creator",kobo:200000,credits:45},
  {id:"pro",name:"Pro",kobo:500000,credits:120},
  {id:"business",name:"Business",kobo:1000000,credits:250}
];

export function environment() {
  if (process.env.VOX_PAYMENTS==="test") return "test";
  if (process.env.VOX_PAYMENTS==="live" && process.env.VERCEL_ENV==="production" &&
      process.env.VOX_LIVE_APPROVED==="true" && process.env.AWARRI_API_KEY) return "live";
  return null;
}
export function trialBudget() {
  const n=Number(process.env.VOX_TRIAL_BUDGET);
  return Number.isInteger(n) && n>0 && n<=1000 ? n : 0;
}
export function payments() {
  const secret=process.env.PAYSTACK_SECRET_KEY?.trim();
  const mode=environment();
  if (!secret || !mode || !secret.startsWith("sk_"+mode+"_")) return null;
  return {mode,secret};
}
