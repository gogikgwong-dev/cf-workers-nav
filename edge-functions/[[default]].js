import worker from "../workers.js";

export async function onRequest(context) {
  const kv = typeof CARD_ORDER !== "undefined" ? CARD_ORDER : undefined;
  const env = { ...context.env, CARD_ORDER: kv };
  return worker.fetch(context.request, env, context);
}
