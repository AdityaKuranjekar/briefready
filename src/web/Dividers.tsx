// Deterministic, multi-scale tears keep the same contour across renders.
function tornEdge(index: number) {
  let seed = (index + 1) * 137;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647 - .5;
  };
  let y = 12;
  let path = "M0 12";
  for (let x = 3; x < 1444; x += 2 + Math.floor((random() + .5) * 5)) {
    y = Math.max(5, Math.min(19, y + random() * 3));
    path += ` L${x} ${(y + random() * 2).toFixed(1)}`;
  }
  return path + " V26 H0 Z";
}

const edges = Array.from({ length: 6 }, (_, index) => tornEdge(index));

export function Tear({ index }: { index: number }) {
  return <svg className="tear" width="1440" height="26" viewBox="0 0 1440 26" preserveAspectRatio="none" aria-hidden="true">
    <path d={edges[index]} fill="currentColor" />
  </svg>;
}
