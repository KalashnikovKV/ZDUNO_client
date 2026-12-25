const R = 13;

/** Pie wedge for the time that is left, starting at twelve o'clock and shrinking anticlockwise. */
export function wedge(fraction: number): string {
  const f = Math.min(1, Math.max(0, fraction));
  if (f <= 0) return '';
  // Near-full arcs collapse to a point in SVG, so they are drawn as a whole disc.
  if (f >= 0.999) return `M20 ${20 - R}a${R} ${R} 0 1 1 0 ${2 * R}a${R} ${R} 0 1 1 0 ${-2 * R}Z`;
  const angle = f * 2 * Math.PI;
  const x = 20 + R * Math.sin(angle);
  const y = 20 - R * Math.cos(angle);
  return `M20 20L20 ${20 - R}A${R} ${R} 0 ${f > 0.5 ? 1 : 0} 1 ${x.toFixed(2)} ${y.toFixed(2)}Z`;
}
