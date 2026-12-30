import { createCloudflareCounter, type CounterBinding } from "./counter";
import { handle, type Dependencies, type Env } from "./handle";

export { FixedWindowCounter } from "./counter";
export { ProjectRoom } from "./projects";

interface WorkerEnv extends Env {
  ASSETS: NonNullable<Dependencies["assets"]>;
  COUNTERS: CounterBinding;
  /** Absent locally and in tests; the Durable Object limits still apply. */
  API_LIMIT?: { limit(options: { key: string }): Promise<{ success: boolean }> };
}

// One per counter binding, which lives as long as the isolate.
const caches = new WeakMap<CounterBinding, NonNullable<Dependencies["cache"]>>();

export default {
  fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const limiter = env.API_LIMIT;
    const cache = caches.get(env.COUNTERS) ?? {};
    caches.set(env.COUNTERS, cache);
    return handle(request, env, {
      assets: env.ASSETS,
      cache,
      ...(limiter ? { limit: async (network: string) => (await limiter.limit({ key: network })).success } : {}),
      counter: createCloudflareCounter(env.COUNTERS),
      // Cloudflare sets this header. Requests without it share one bucket.
      visitorKey: (incoming) => incoming.headers.get("CF-Connecting-IP") ?? "unknown",
      logger: (line) => console.log(line),
    });
  },
};
