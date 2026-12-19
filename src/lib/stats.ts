// Descriptive statistics. Values are in cents; results stay in cents (may be fractional).
// Conventions (stated in the app next to every table):
//   * Quartiles use linear interpolation between closest ranks — the same as
//     Excel QUARTILE.INC / PERCENTILE.INC (Hyndman–Fan type 7).
//   * Variance and standard deviation are SAMPLE statistics (divide by n − 1);
//     they are not defined for a single observation.

export interface Describe {
  count: number
  sum: number
  mean: number | null
  median: number | null
  min: number | null
  max: number | null
  range: number | null
  variance: number | null // cents²
  sd: number | null
  q1: number | null
  q2: number | null
  q3: number | null
  iqr: number | null
}

/** Quantile of an already-sorted array, p in [0, 1] (QUARTILE.INC method). */
export function quantileSorted(sorted: number[], p: number): number | null {
  const n = sorted.length
  if (n === 0) return null
  if (n === 1) return sorted[0]
  const h = (n - 1) * p
  const lo = Math.floor(h)
  const hi = Math.min(lo + 1, n - 1)
  return sorted[lo] + (h - lo) * (sorted[hi] - sorted[lo])
}

export function describe(values: number[]): Describe {
  const xs = values.filter((v) => Number.isFinite(v)).slice().sort((a, b) => a - b)
  const n = xs.length
  const sum = xs.reduce((s, v) => s + v, 0)
  if (n === 0) return { count: 0, sum: 0, mean: null, median: null, min: null, max: null, range: null, variance: null, sd: null, q1: null, q2: null, q3: null, iqr: null }
  const mean = sum / n
  const variance = n > 1 ? xs.reduce((s, v) => s + (v - mean) ** 2, 0) / (n - 1) : null
  const q1 = quantileSorted(xs, 0.25)!
  const q2 = quantileSorted(xs, 0.5)!
  const q3 = quantileSorted(xs, 0.75)!
  return {
    count: n, sum, mean, median: q2, min: xs[0], max: xs[n - 1], range: xs[n - 1] - xs[0],
    variance, sd: variance === null ? null : Math.sqrt(variance), q1, q2, q3, iqr: q3 - q1,
  }
}

/** Percentage change from `before` to `after`; null (shown as N/A) when `before` is 0. */
export function pctChange(before: number, after: number): number | null {
  if (before === 0) return null
  return ((after - before) / Math.abs(before)) * 100
}
