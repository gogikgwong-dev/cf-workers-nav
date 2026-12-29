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

// EdgeOne Makers KV only provides get/put/delete/list: put(key, value)
// takes no metadata/expirationTtl options and there is no
// getWithMetadata (see pages.edgeone.ai/document/kv-storage). workers.js
// was written for Cloudflare KV and calls getWithMetadata() during
// login rate-limiting, which threw on EdgeOne and made every login
// fail with a generic password error. Adapt the binding to the
// Cloudflare-shaped API workers.js expects.
function adaptKv(kv) {
  if (!kv || typeof kv.get !== "function") return kv;
  if (typeof kv.getWithMetadata === "function") return kv;
  return {
    get: (...args) => kv.get(...args),
    delete: (...args) => kv.delete(...args),
    // Drop Cloudflare-only options (metadata/expirationTtl); callers
    // already embed expiry/timestamp in the value or key name.
    put: (key, value) => kv.put(key, value),
    async getWithMetadata(key) {
      const value = await kv.get(key);
      let metadata = null;
      try {
        const parsed = JSON.parse(value);
        if (parsed && typeof parsed === "object" && "expiredAt" in parsed) {
          metadata = { expiredAt: parsed.expiredAt };
        }
      } catch {}
      return { value, metadata };
    },
    async list(options) {
      const result = await kv.list(options);
      const keys = (result?.keys ?? []).map((entry) => ({
        ...entry,
        metadata: entry.metadata ?? {
          timestamp: Number(String(entry.name).split("_")[1]) || 0,
        },
      }));
      return { ...result, keys };
    },
  };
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
    CARD_ORDER: adaptKv(
      contextEnv.CARD_ORDER ?? GLOBAL_ENV?.CARD_ORDER ?? GLOBAL_CARD_ORDER
    ),
  };
  return worker.fetch(context.request, mergedEnv, context);
}
