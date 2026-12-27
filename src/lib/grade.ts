/** A neutral reading of the score, as a checker would write it: no praise, no comfort. */
export function verdictFor(score: number, maxScore: number): string {
  const percent = maxScore ? (score / maxScore) * 100 : 0;
  if (percent >= 100) return 'Full score';
  if (percent >= 70) return 'Most answers correct';
  if (percent >= 40) return 'Some answers correct';
  return 'Few answers correct';
}
