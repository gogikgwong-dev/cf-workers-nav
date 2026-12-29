import worker from "../workers.js";

// EdgeOne exposes environment variables differently by runtime:
// - EdgeOne Pages/Makers edge functions: context.env
// - EdgeOne standalone Edge Functions: a global `env` object (env.NAME)
// - Node-like runtimes: process.env
// Some setups also inject each variable as a bare global. Capture the
// globals at module scope, before any local `env` binding can shadow them.
const GLOBAL_ENV = typeof env !== "undefined" ? env : undefined;
const GLOBAL_ADMIN_PASSWORD =
  typeof ADMIN_PASSWORD !== "undefined" ? ADMIN_PASSWORD : undefined;
const GLOBAL_JWT_SECRET =
  typeof JWT_SECRET !== "undefined" ? JWT_SECRET : undefined;
const GLOBAL_CARD_ORDER =
  typeof CARD_ORDER !== "undefined" ? CARD_ORDER : undefined;

function pickEnvValue(...values) {
  for (const value of values) {
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (trimmed) return trimmed;
    } else if (value !== undefined && value !== null) {
      return value;
    }
  }
  return undefined;
}

export async function onRequest(context) {
  const contextEnv = context?.env ?? {};
  const processEnv =
    typeof process !== "undefined" ? process.env : undefined;
  const mergedEnv = {
    ...(GLOBAL_ENV ?? {}),
    ...(processEnv ?? {}),
    ...contextEnv,
    ADMIN_PASSWORD: pickEnvValue(
      contextEnv.ADMIN_PASSWORD,
      GLOBAL_ENV?.ADMIN_PASSWORD,
      GLOBAL_ADMIN_PASSWORD,
      processEnv?.ADMIN_PASSWORD
    ),
    JWT_SECRET: pickEnvValue(
      contextEnv.JWT_SECRET,
      GLOBAL_ENV?.JWT_SECRET,
      GLOBAL_JWT_SECRET,
      processEnv?.JWT_SECRET
    ),
    CARD_ORDER:
      contextEnv.CARD_ORDER ?? GLOBAL_ENV?.CARD_ORDER ?? GLOBAL_CARD_ORDER,
  };
  return worker.fetch(context.request, mergedEnv, context);
}
