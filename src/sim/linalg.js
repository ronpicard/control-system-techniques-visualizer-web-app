/** Small dense linear algebra on arrays of rows, plus complex helpers ([re, im]). */
export const zeros = (r, c = r) => Array.from({ length: r }, () => new Array(c).fill(0))
export const eye = (n) => zeros(n).map((row, i) => ((row[i] = 1), row))
export const diag = (d) => zeros(d.length).map((row, i) => ((row[i] = d[i]), row))
export const T = (A) => A[0].map((_, j) => A.map((r) => r[j]))
export const add = (A, B, k = 1) => A.map((r, i) => r.map((v, j) => v + k * B[i][j]))
export const scale = (A, k) => A.map((r) => r.map((v) => v * k))
export const trace = (A) => A.reduce((s, r, i) => s + r[i], 0)
export const symmetrise = (A) => A.map((r, i) => r.map((v, j) => (v + A[j][i]) / 2))

export function mul(A, B) {
  const R = zeros(A.length, B[0].length)
  for (let i = 0; i < A.length; i++) {
    for (let k = 0; k < B.length; k++) {
      const a = A[i][k]
      if (a === 0) continue
      for (let j = 0; j < B[0].length; j++) R[i][j] += a * B[k][j]
    }
  }
  return R
}

/** Solves A·X = B with partial pivoting. Returns { X, det }. */
export function solve(A, B) {
  const n = A.length
  const m = B[0].length
  const W = A.map((r, i) => [...r, ...B[i]])
  let det = 1
  for (let c = 0; c < n; c++) {
    let p = c
    for (let r = c + 1; r < n; r++) if (Math.abs(W[r][c]) > Math.abs(W[p][c])) p = r
    if (Math.abs(W[p][c]) < 1e-300) throw new Error('Singular matrix')
    if (p !== c) {
      ;[W[p], W[c]] = [W[c], W[p]]
      det = -det
    }
    det *= W[c][c]
    for (let r = 0; r < n; r++) {
      if (r === c) continue
      const f = W[r][c] / W[c][c]
      if (f === 0) continue
      for (let k = c; k < n + m; k++) W[r][k] -= f * W[c][k]
    }
  }
  return { X: W.map((r, i) => r.slice(n).map((v) => v / r[i])), det }
}
export const inverse = (A) => solve(A, eye(A.length)).X

/** Lower-triangular Cholesky factor, or null when A is not positive definite. */
export function cholesky(A) {
  const n = A.length
  const L = zeros(n)
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      let s = A[i][j]
      for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k]
      if (i === j) {
        if (!(s > 0)) return null
        L[i][i] = Math.sqrt(s)
      } else L[i][j] = s / L[j][j]
    }
  }
  return L
}

export const cMul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]]
export const cSub = (a, b) => [a[0] - b[0], a[1] - b[1]]
export function cDiv(a, b) {
  const d = b[0] * b[0] + b[1] * b[1]
  return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]
}

/** Monic characteristic polynomial, highest power first (Faddeev–LeVerrier). */
export function charPoly(A) {
  const n = A.length
  const c = [1]
  let M = eye(n)
  for (let k = 1; k <= n; k++) {
    const AM = mul(A, M)
    c.push(-trace(AM) / k)
    M = add(AM, eye(n), c[k])
  }
  return c
}

/** All roots of a monic polynomial (Durand–Kerner), sorted right to left. */
export function roots(poly) {
  const c = [...poly]
  const out = []
  const size = Math.max(...c.map(Math.abs))
  while (c.length > 1 && Math.abs(c[c.length - 1]) < 1e-11 * size) {
    c.pop()
    out.push([0, 0])
  }
  const n = c.length - 1
  if (n > 0) {
    const radius = 1 + Math.max(...c.slice(1).map((v, i) => Math.abs(v) ** (1 / (i + 1))))
    let z = Array.from({ length: n }, (_, i) => {
      const a = (2 * Math.PI * i) / n + 0.4
      return [radius * Math.cos(a), radius * Math.sin(a)]
    })
    for (let it = 0; it < 500; it++) {
      let delta = 0
      z = z.map((zi, i) => {
        let num = [1, 0]
        for (let k = 1; k <= n; k++) {
          num = cMul(num, zi)
          num[0] += c[k]
        }
        let den = [1, 0]
        z.forEach((zj, j) => {
          if (j !== i) den = cMul(den, cSub(zi, zj))
        })
        if (Math.hypot(...den) < 1e-300) den = [1e-12, 1e-12]
        const d = cDiv(num, den)
        delta = Math.max(delta, Math.hypot(...d))
        return cSub(zi, d)
      })
      if (delta < 1e-13 * radius) break
    }
    for (const r of z) out.push(Math.abs(r[1]) < 1e-6 * (1 + Math.abs(r[0])) ? [r[0], 0] : r)
  }
  return out.sort((a, b) => b[0] - a[0] || b[1] - a[1])
}
export const eigenvalues = (A) => roots(charPoly(A))
