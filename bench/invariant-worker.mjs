import "./runtime.mjs";
import { parentPort, workerData } from "node:worker_threads";

const { runCases } = await import("./invariant-cases.ts");
parentPort.postMessage(await runCases(workerData.seed, workerData.first, workerData.end));
