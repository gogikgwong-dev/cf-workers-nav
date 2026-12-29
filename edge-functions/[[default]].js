import worker from "../workers.js";

export async function onRequest(context) {
  const kv = typeof CARD_ORDER !== "undefined" ? CARD_ORDER : undefined;
  const env = {
    ...context.env,
    ADMIN_PASSWORD: context.env?.ADMIN_PASSWORD ?? (typeof ADMIN_PASSWORD !== "undefined" ? ADMIN_PASSWORD : undefined),
    JWT_SECRET: context.env?.JWT_SECRET ?? (typeof JWT_SECRET !== "undefined" ? JWT_SECRET : undefined),
    CARD_ORDER: kv,
  };
  return worker.fetch(context.request, env, context);
}
