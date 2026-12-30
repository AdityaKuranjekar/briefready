export type SectionId = "general" | "reading" | "ai" | "connections" | "terms" | "accuracy" | "privacy";

const PATHS: Record<SectionId, string> = {
  general: "M4 7h10M18 7h2M4 17h4M12 17h8M16 4.5v5M10 14.5v5",
  reading: "M12 6c-2-1.5-5-2-8-1.5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5v-13c-3-.5-6 0-8 1.5zM12 6v13",
  ai: "M12 3l2 6.5 6.5 2.5-6.5 2.5-2 6.5-2-6.5L3.5 12 10 9.500z",
  connections: "M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4",
  terms: "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6",
  accuracy: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 12.5l2.500 2.500L16 9.500",
  privacy: "M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3M12 14.500v2",
};

export function SectionIcon({ name }: { name: SectionId }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
