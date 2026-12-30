export interface ExpectedConfirmed {
  type: string;
  quote: string;
}

export interface BenchCase {
  id: string;
  trade: string;
  language: string;
  tags: string[];
  message: string;
  expected: {
    confirmed: ExpectedConfirmed[];
    unclear: string[];
    missing: string[];
    mustMask: string[];
  };
}

export interface CasesFile {
  provenance: string;
  cases: BenchCase[];
}

export interface WilsonMetric {
  k: number;
  n: number;
  rate: number;
  low: number;
  high: number;
}

export interface CaseScore {
  id: string;
  trade: string;
  language: string;
  tags: string[];
  wrongConfirmed: number;
  confirmedTotal: number;
  missedUnclear: number;
  unclearTotal: number;
  missedMissing: number;
  missingTotal: number;
  badQuotes: number;
  quotesTotal: number;
  leakedPrivate: number;
  privateTotal: number;
  elapsedMs: number;
}

export interface GroupSummary {
  cases: number;
  wrongConfirmed: WilsonMetric;
  missedUnclear: WilsonMetric;
  missedMissing: WilsonMetric;
  quoteExactness: WilsonMetric;
  leakedPrivate: WilsonMetric;
  timeMs: { mean: number; p50: number; p95: number; max: number };
}

export interface AggregateSummary {
  overall: GroupSummary;
  byLanguage: Record<string, GroupSummary>;
  byTrade: Record<string, GroupSummary>;
}

export function validateCases(data: unknown): string[];
export function splitCases(cases: BenchCase[]): { dev: BenchCase[]; locked: BenchCase[] };
export function wilsonInterval(k: number, n: number, z?: number): WilsonMetric;
export function scoreCase(testCase: BenchCase, brief: unknown, maskedText: string, elapsedMs: number): CaseScore;
export function aggregateResults(rows: CaseScore[]): AggregateSummary;
export function formatTable(summary: AggregateSummary): string;
