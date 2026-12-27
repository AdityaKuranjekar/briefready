import { extractWithRules } from "../extract/rules";
import type { ExtractedPoint } from "../engine/types";

export async function extractMessage(source: string): Promise<ExtractedPoint[]> {
  return extractWithRules(source);
}
