import worker from "../workers.js";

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

// Fallback until an EdgeOne KV namespace is approved and bound as
// CARD_ORDER. Without any KV binding, login rate-limiting threw and
// every login failed with a generic password error. Per-isolate only,
// not persistent; bind a real KV namespace for persistence.
const memoryStore = new Map();
const memoryKv = {
  async get(key) {
    return memoryStore.has(key) ? memoryStore.get(key) : null;
  },
  async put(key, value) {
    memoryStore.set(key, value);
  },
  async delete(key) {
    memoryStore.delete(key);
  },
  async list(options = {}) {
    const prefix = options.prefix ?? "";
    return {
      keys: [...memoryStore.keys()]
        .filter((name) => name.startsWith(prefix))
        .map((name) => ({ name })),
      list_complete: true,
    };
  },
};

// EdgeOne Makers KV only provides get/put/delete/list, no
// getWithMetadata/metadata. Adapt to the Cloudflare-shaped API.
function adaptKv(kv) {
  const base = kv && typeof kv.get === "function" ? kv : memoryKv;
  if (typeof base.getWithMetadata === "function") return base;
  return {
    get: (...args) => base.get(...args),
    delete: (...args) => base.delete(...args),
    put: (key, value) => base.put(key, value),
    async getWithMetadata(key) {
      const value = await base.get(key);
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
      const result = await base.list(options);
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
