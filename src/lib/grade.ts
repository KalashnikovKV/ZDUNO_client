export function verdictFor(score: number, maxScore: number): string {
  const percent = maxScore ? (score / maxScore) * 100 : 0;
  if (percent >= 100) return 'Full marks';
  if (percent >= 70) return 'Well done';
  if (percent >= 40) return 'Good effort';
  return 'Worth another look';
}
