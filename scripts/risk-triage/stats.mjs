export function confusionMatrix(items) {
  const matrix = { tp: 0, fn: 0, fp: 0, tn: 0 };
  for (const { highRisk, sentToHuman } of items) {
    if (highRisk && sentToHuman) matrix.tp++;
    else if (highRisk) matrix.fn++;
    else if (sentToHuman) matrix.fp++;
    else matrix.tn++;
  }
  return matrix;
}

export function cohenKappa({ tp, fn, fp, tn }) {
  const n = tp + fn + fp + tn;
  if (n === 0) return NaN;
  const observed = (tp + tn) / n;
  const expected = ((tp + fn) * (tp + fp) + (fp + tn) * (fn + tn)) / (n * n);
  return expected === 1 ? 1 : (observed - expected) / (1 - expected);
}

function binomialCdf(k, n, p) {
  let sum = 0;
  let term = (1 - p) ** n;
  for (let i = 0; i <= k; i++) {
    sum += term;
    term *= ((n - i) / (i + 1)) * (p / (1 - p));
  }
  return Math.min(1, sum);
}

function bisect(f, lo, hi) {
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid)) hi = mid;
    else lo = mid;
  }
  return (lo + hi) / 2;
}

export function clopperPearson(successes, n, alpha = 0.05) {
  if (n === 0) return [0, 1];
  const lower = successes === 0 ? 0 : bisect((p) => 1 - binomialCdf(successes - 1, n, p) >= alpha / 2, 0, 1);
  const upper = successes === n ? 1 : bisect((p) => binomialCdf(successes, n, p) <= alpha / 2, 0, 1);
  return [lower, upper];
}

export function thresholdTable(items, thresholds) {
  return thresholds.map((threshold) => {
    const released = items.filter((item) => item.probability >= threshold);
    return {
      threshold,
      released: released.length,
      falseNegatives: released.filter((item) => item.highRisk).map((item) => item.pr),
      falsePositives: items.filter((item) => item.probability < threshold && !item.highRisk).map((item) => item.pr),
    };
  });
}
