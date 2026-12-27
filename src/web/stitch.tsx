/** The drawing language: thread that is sewn means settled, an empty buttonhole means someone still has to answer. */
export function Settled() {
  return <svg className="mark" viewBox="0 0 28 28" aria-hidden="true">
    <path className="sew" pathLength="1" d="M5 15.5 11.5 22 23.5 7" />
  </svg>;
}

export function Open() {
  return <svg className="mark" viewBox="0 0 28 28" aria-hidden="true">
    <rect x="4" y="9.5" width="20" height="9" rx="4.5" strokeDasharray="3.2 2.6" />
  </svg>;
}

/** One stitch for each item in the brief. */
export function Seam({ settled, open }: { settled: number; open: number }) {
  return <div className="seam" aria-hidden="true">
    {Array.from({ length: settled + open }, (_, index) => <i key={index} className={index < settled ? "sewn" : ""} />)}
  </div>;
}
