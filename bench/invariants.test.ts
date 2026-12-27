import process from "node:process";
import { availableParallelism } from "node:os";
import { Worker } from "node:worker_threads";
import { expect, it } from "vitest";
import { runCases } from "./invariant-cases";

const count = process.env.STRESS === "1" ? 20_000 : 2_000;
const seed = Number(process.env.STRESS_SEED ?? 0x5eed2026) >>> 0;
const replay = process.env.STRESS_INDEX === undefined ? null : Number(process.env.STRESS_INDEX);

function shard(first: number, end: number): ReturnType<typeof runCases> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./invariant-worker.mjs", import.meta.url), { workerData: { seed, first, end } });
    worker.once("message", resolve);
    worker.once("error", (cause) => reject(new Error(`Worker failed, base seed ${seed}, indices ${first}–${end - 1}`, { cause })));
    worker.once("exit", (code) => {
      if (code) reject(new Error(`Worker exited ${code}, base seed ${seed}, indices ${first}–${end - 1}`));
    });
  });
}

it(`keeps brief invariants across ${replay === null ? count.toLocaleString("en-US") : "one replayed"} generated messages`, async () => {
  const start = performance.now();
  const workers = replay === null && count === 20_000 ? Math.min(8, availableParallelism()) : 1;
  const chunks = replay === null
    ? await Promise.all(Array.from({ length: workers }, (_, index) =>
      shard(Math.floor(count * index / workers), Math.floor(count * (index + 1) / workers))))
    : [await runCases(seed, replay, replay + 1)];
  const elapsed = Math.round(performance.now() - start);
  console.info(`seed=${seed} cases=${replay === null ? count : 1} workers=${workers} elapsed_ms=${elapsed}`);
  expect(chunks.flat(), `base seed ${seed}; replay with STRESS_INDEX=<index>`).toEqual([]);
}, 120_000);
