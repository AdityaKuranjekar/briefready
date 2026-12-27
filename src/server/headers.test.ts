import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { securityHeaders } from "./handle";

it("serves pages with the same security headers as the Worker", () => {
  const lines = readFileSync("public/_headers", "utf8").trim().split(/\r?\n/);
  expect(lines[0]).toBe("/*");
  const served = Object.fromEntries(lines.slice(1).map((line) => {
    const at = line.indexOf(":");
    return [line.slice(0, at).trim(), line.slice(at + 1).trim()];
  }));
  expect(served).toEqual(securityHeaders);
});
