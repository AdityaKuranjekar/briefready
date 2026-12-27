import { ExtractionError, parsePoints, type Extractor, type FetchLike } from "../extract/model";

interface ServerExtractorOptions {
  fetch?: FetchLike;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export const serverProblems = {
  offline: "Server extraction is unavailable over the network.",
  notSetUp: "Server extraction is not set up.",
  limit: "Server extraction limit reached.",
  timeout: "Server extraction timed out.",
  unavailable: "Server extraction is unavailable.",
};

export function createServerExtractor({ fetch: fetchFn = globalThis.fetch.bind(globalThis), timeoutMs = 25_000, signal }: ServerExtractorOptions = {}): Extractor {
  return {
    async extract(maskedText) {
      const controller = new AbortController();
      const timeoutError = new ExtractionError("timeout", serverProblems.timeout);
      let timer: ReturnType<typeof setTimeout> | undefined;
      const deadline = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(timeoutError);
          controller.abort();
        }, timeoutMs);
      });

      async function requestPoints() {
        let response: Response;
        try {
          response = await fetchFn("/api/extract", {
            method: "POST",
            mode: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text: maskedText }),
            signal: signal ? AbortSignal.any([signal, controller.signal]) : controller.signal,
          });
        } catch {
          throw new ExtractionError("unavailable", serverProblems.offline);
        }
        if (response.status === 404) throw new ExtractionError("unavailable", serverProblems.notSetUp);
        if (response.status === 429) throw new ExtractionError("rate-limited", serverProblems.limit);
        if (response.status === 504) throw timeoutError;
        if (!response.ok) throw new ExtractionError("unavailable", serverProblems.unavailable);

        try {
          const payload: unknown = await response.json();
          if (payload && typeof payload === "object" && "points" in payload && Array.isArray(payload.points)) {
            const { points, dropped } = parsePoints(payload.points);
            if (dropped.length === 0) return points;
          }
        } catch {
          // Keep response contents out of errors shown by extractSafely.
        }
        throw new ExtractionError("bad-response", "Server returned invalid extraction data.");
      }

      try {
        return await Promise.race([deadline, requestPoints()]);
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
