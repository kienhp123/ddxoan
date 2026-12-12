export function zeros(rows: number, cols: number): number[][] {
  return Array.from({ length: rows }, () => new Array<number>(cols).fill(0));
}

export function transpose(A: number[][]): number[][] {
  const rows = A.length;
  const cols = A[0]?.length ?? 0;
  const out = zeros(cols, rows);
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      out[j][i] = A[i][j];
    }
  }
  return out;
}

export function matMul(A: number[][], B: number[][]): number[][] {
  const rows = A.length;
  const inner = A[0]?.length ?? 0;
  const cols = B[0]?.length ?? 0;
  const out = zeros(rows, cols);
  for (let i = 0; i < rows; i++) {
    for (let k = 0; k < inner; k++) {
      const aik = A[i][k];
      if (aik === 0) continue;
      for (let j = 0; j < cols; j++) {
        out[i][j] += aik * B[k][j];
      }
    }
  }
  return out;
}

export function matVec(A: number[][], v: number[]): number[] {
  const rows = A.length;
  const cols = A[0]?.length ?? 0;
  const out = new Array<number>(rows).fill(0);
  for (let i = 0; i < rows; i++) {
    let sum = 0;
    for (let j = 0; j < cols; j++) {
      sum += A[i][j] * v[j];
    }
    out[i] = sum;
  }
  return out;
}

/**
 * Symmetric positive-definite Cholesky factorization A = L * L^T
 */
export function cholesky(A: number[][]): number[][] {
  const n = A.length;
  const L = zeros(n, n);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      let sum = A[i][j];
      for (let k = 0; k < j; k++) {
        sum -= L[i][k] * L[j][k];
      }
      if (i === j) {
        if (sum <= 1e-18) {
          sum = 1e-18;
        }
        L[i][j] = Math.sqrt(sum);
      } else {
        L[i][j] = sum / L[j][j];
      }
    }
  }
  return L;
}

/**
 * Invert lower-triangular matrix L
 */
export function invertLowerTriangular(L: number[][]): number[][] {
  const n = L.length;
  const inv = zeros(n, n);
  for (let i = 0; i < n; i++) {
    inv[i][i] = 1 / L[i][i];
    for (let j = 0; j < i; j++) {
      let sum = 0;
      for (let k = j; k < i; k++) {
        sum -= L[i][k] * inv[k][j];
      }
      inv[i][j] = sum / L[i][i];
    }
  }
  return inv;
}

/**
 * Solve symmetric positive-definite linear system A * x = b using precomputed Cholesky L
 */
export function solveWithCholesky(L: number[][], b: number[]): number[] {
  const n = L.length;
  const y = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    let sum = b[i];
    for (let j = 0; j < i; j++) {
      sum -= L[i][j] * y[j];
    }
    y[i] = sum / L[i][i];
  }
  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = y[i];
    for (let j = i + 1; j < n; j++) {
      sum -= L[j][i] * x[j];
    }
    x[i] = sum / L[i][i];
  }
  return x;
}

/**
 * Classical cyclic/max-off-diagonal Jacobi eigenvalue solver for real symmetric matrices.
 * Returns ascending eigenvalues and column-normalized eigenvectors V (V[row][mode]).
 */
export function jacobiEigen(A: number[][], maxIter = 200): { values: number[]; vectors: number[][] } {
  const n = A.length;
  const M = A.map((row) => [...row]);
  const V = zeros(n, n);
  for (let i = 0; i < n; i++) V[i][i] = 1;

  if (n <= 1) {
    return { values: n === 1 ? [M[0][0]] : [], vectors: V };
  }

  const limit = Math.max(maxIter, n * n * 25);
  for (let iter = 0; iter < limit; iter++) {
    let p = 0;
    let q = 1;
    let maxVal = 0;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const val = Math.abs(M[i][j]);
        if (val > maxVal) {
          maxVal = val;
          p = i;
          q = j;
        }
      }
    }
    if (maxVal < 1e-12) break;

    const app = M[p][p];
    const aqq = M[q][q];
    const apq = M[p][q];
    const tau = (aqq - app) / (2 * apq);
    const t =
      tau >= 0
        ? 1 / (tau + Math.sqrt(1 + tau * tau))
        : -1 / (-tau + Math.sqrt(1 + tau * tau));
    const c = 1 / Math.sqrt(1 + t * t);
    const s = t * c;

    M[p][p] = app - t * apq;
    M[q][q] = aqq + t * apq;
    M[p][q] = 0;
    M[q][p] = 0;

    for (let r = 0; r < n; r++) {
      if (r === p || r === q) continue;
      const mrp = M[r][p];
      const mrq = M[r][q];
      M[r][p] = c * mrp - s * mrq;
      M[p][r] = M[r][p];
      M[r][q] = s * mrp + c * mrq;
      M[q][r] = M[r][q];
    }

    for (let r = 0; r < n; r++) {
      const vrp = V[r][p];
      const vrq = V[r][q];
      V[r][p] = c * vrp - s * vrq;
      V[r][q] = s * vrp + c * vrq;
    }
  }

  const indices = Array.from({ length: n }, (_, i) => i).sort((a, b) => M[a][a] - M[b][b]);
  const values = indices.map((idx) => M[idx][idx]);
  const vectors = zeros(n, n);
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      vectors[row][col] = V[row][indices[col]];
    }
  }
  return { values, vectors };
}

/**
 * Solve complex linear system (A_re + j A_im) * (x_re + j x_im) = b_re + j b_im
 * via Gaussian elimination with partial pivoting.
 */
export function solveComplexLinearSystem(
  Are: number[][],
  Aim: number[][],
  bre: number[],
  bim: number[]
): { re: number[]; im: number[] } {
  const n = bre.length;
  const rMat = Are.map((r) => [...r]);
  const iMat = Aim.map((r) => [...r]);
  const rVec = [...bre];
  const iVec = [...bim];

  for (let k = 0; k < n; k++) {
    let pivotRow = k;
    let pivotMag = rMat[k][k] * rMat[k][k] + iMat[k][k] * iMat[k][k];
    for (let i = k + 1; i < n; i++) {
      const mag = rMat[i][k] * rMat[i][k] + iMat[i][k] * iMat[i][k];
      if (mag > pivotMag) {
        pivotMag = mag;
        pivotRow = i;
      }
    }

    if (pivotRow !== k) {
      [rMat[k], rMat[pivotRow]] = [rMat[pivotRow], rMat[k]];
      [iMat[k], iMat[pivotRow]] = [iMat[pivotRow], iMat[k]];
      [rVec[k], rVec[pivotRow]] = [rVec[pivotRow], rVec[k]];
      [iVec[k], iVec[pivotRow]] = [iVec[pivotRow], iVec[k]];
    }

    const pr = rMat[k][k];
    const pi = iMat[k][k];
    const denom = pr * pr + pi * pi;
    if (denom < 1e-24) continue;

    for (let i = k + 1; i < n; i++) {
      const ar = rMat[i][k];
      const ai = iMat[i][k];
      if (ar === 0 && ai === 0) continue;
      // factor = (ar + j ai) / (pr + j pi)
      const fr = (ar * pr + ai * pi) / denom;
      const fi = (ai * pr - ar * pi) / denom;

      for (let j = k; j < n; j++) {
        const kr = rMat[k][j];
        const ki = iMat[k][j];
        rMat[i][j] -= fr * kr - fi * ki;
        iMat[i][j] -= fr * ki + fi * kr;
      }
      rVec[i] -= fr * rVec[k] - fi * iVec[k];
      iVec[i] -= fr * iVec[k] + fi * rVec[k];
    }
  }

  const xRe = new Array<number>(n).fill(0);
  const xIm = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sr = rVec[i];
    let si = iVec[i];
    for (let j = i + 1; j < n; j++) {
      const ar = rMat[i][j];
      const ai = iMat[i][j];
      sr -= ar * xRe[j] - ai * xIm[j];
      si -= ar * xIm[j] + ai * xRe[j];
    }
    const pr = rMat[i][i];
    const pi = iMat[i][i];
    const denom = pr * pr + pi * pi;
    if (denom > 1e-24) {
      xRe[i] = (sr * pr + si * pi) / denom;
      xIm[i] = (si * pr - sr * pi) / denom;
    }
  }

  return { re: xRe, im: xIm };
}
