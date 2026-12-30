import result from "./result.json";
import { TrustPage, type TrustResult } from "./TrustPage";

export function Accuracy() {
  return <TrustPage result={result as TrustResult | null} onBack={() => { location.hash = ""; }} />;
}
