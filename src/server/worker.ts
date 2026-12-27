import { createCloudflareCounter, type CounterBinding } from "./counter";
import { handle, type Dependencies, type Env } from "./handle";

export { FixedWindowCounter } from "./counter";

interface WorkerEnv extends Env {
  ASSETS: NonNullable<Dependencies["assets"]>;
  COUNTERS: CounterBinding;
}

export default {
  fetch(request: Request, env: WorkerEnv): Promise<Response> {
    return handle(request, env, {
      assets: env.ASSETS,
      counter: createCloudflareCounter(env.COUNTERS),
      // Cloudflare sets this header. Requests without it share one bucket.
      visitorKey: (incoming) => incoming.headers.get("CF-Connecting-IP") ?? "unknown",
      logger: (line) => console.log(line),
    });
  },
};
