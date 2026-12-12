import {
  AssembledSystem,
  ForcedResponseConfig,
  ForcedResponsePoint,
  ForcedResponseResult,
  ModalAnalysisResult,
  ModalModeResult,
  ShaftElement,
  TimeSteppingConfig,
  TimeSteppingPoint,
  TimeSteppingResult,
  TorsionalModel,
} from './types';
import {
  cholesky,
  invertLowerTriangular,
  jacobiEigen,
  matMul,
  matVec,
  solveComplexLinearSystem,
  solveWithCholesky,
  transpose,
  zeros,
} from './linalg';

export function computeShaftProperties(shaft: ShaftElement): {
  stiffness: number;
  inertia: number;
  damping: number;
} {
  if (shaft.mode === 'datasheet') {
    return {
      stiffness: Math.max(0, shaft.stiffness),
      inertia: Math.max(0, shaft.inertia),
      damping: Math.max(0, shaft.damping),
    };
  }
  const do4 = Math.pow(Math.max(0, shaft.outerDiameter), 4);
  const di4 = Math.pow(Math.max(0, Math.min(shaft.innerDiameter, shaft.outerDiameter * 0.99)), 4);
  const J = (Math.PI / 32) * (do4 - di4);
  const L = Math.max(1e-6, shaft.length);
  const G = Math.max(0, shaft.shearModulusGPa) * 1e9;
  const rho = Math.max(0, shaft.density);

  return {
    stiffness: (G * J) / L,
    inertia: rho * J * L,
    damping: Math.max(0, shaft.damping),
  };
}

export function assembleSystem(model: TorsionalModel): AssembledSystem {
  const warnings: string[] = [];
  let maxNode = 0;

  for (const s of model.shafts) {
    maxNode = Math.max(maxNode, s.nodeLeft, s.nodeRight);
  }
  for (const d of model.disks) {
    maxNode = Math.max(maxNode, d.node);
  }
  for (const g of model.gears) {
    maxNode = Math.max(maxNode, g.nodeA, g.nodeB);
  }

  const nodeCount = Math.max(2, maxNode + 1);
  const Mraw = zeros(nodeCount, nodeCount);
  const Craw = zeros(nodeCount, nodeCount);
  const Kraw = zeros(nodeCount, nodeCount);

  const shaftProperties = model.shafts.map((s) => {
    const props = computeShaftProperties(s);
    const i = s.nodeLeft;
    const j = s.nodeRight;

    if (i !== j && i >= 0 && j >= 0) {
      Kraw[i][i] += props.stiffness;
      Kraw[j][j] += props.stiffness;
      Kraw[i][j] -= props.stiffness;
      Kraw[j][i] -= props.stiffness;

      Craw[i][i] += props.damping;
      Craw[j][j] += props.damping;
      Craw[i][j] -= props.damping;
      Craw[j][i] -= props.damping;

      // Consistent torsional shaft inertia matrix: (I_s / 6) * [2 1; 1 2]
      const m11 = props.inertia / 3;
      const m12 = props.inertia / 6;
      Mraw[i][i] += m11;
      Mraw[j][j] += m11;
      Mraw[i][j] += m12;
      Mraw[j][i] += m12;
    }

    return {
      id: s.id,
      name: s.name,
      nodeLeft: s.nodeLeft,
      nodeRight: s.nodeRight,
      ...props,
    };
  });

  for (const d of model.disks) {
    if (d.node >= 0 && d.node < nodeCount) {
      Mraw[d.node][d.node] += Math.max(0, d.inertia);
      Craw[d.node][d.node] += Math.max(0, d.externalDamping);
    }
  }

  // Build gear constraint graph: theta_A = -ratio * theta_B -> theta_B = -(1 / ratio) * theta_A
  const adj: Array<Array<{ to: number; factor: number }>> = Array.from({ length: nodeCount }, () => []);
  for (const g of model.gears) {
    if (g.nodeA >= 0 && g.nodeB >= 0 && g.nodeA !== g.nodeB) {
      Mraw[g.nodeA][g.nodeA] += Math.max(0, g.inertiaA);
      Mraw[g.nodeB][g.nodeB] += Math.max(0, g.inertiaB);
      const r = Math.abs(g.ratio) > 1e-9 ? g.ratio : 1;
      // External mesh reverses rotation: theta_B = -(1/r) * theta_A
      adj[g.nodeA].push({ to: g.nodeB, factor: -1 / r });
      adj[g.nodeB].push({ to: g.nodeA, factor: -r });
    }
  }

  const dofMap = new Array<number>(nodeCount).fill(-1);
  const scaleMap = new Array<number>(nodeCount).fill(1);
  let dofCount = 0;

  for (let start = 0; start < nodeCount; start++) {
    if (dofMap[start] !== -1) continue;
    const dofIdx = dofCount++;
    dofMap[start] = dofIdx;
    scaleMap[start] = 1;
    const queue: number[] = [start];
    while (queue.length > 0) {
      const curr = queue.shift()!;
      for (const edge of adj[curr]) {
        if (dofMap[edge.to] === -1) {
          dofMap[edge.to] = dofIdx;
          scaleMap[edge.to] = scaleMap[curr] * edge.factor;
          queue.push(edge.to);
        }
      }
    }
  }

  const T = zeros(nodeCount, dofCount);
  for (let node = 0; node < nodeCount; node++) {
    T[node][dofMap[node]] = scaleMap[node];
  }

  const Tt = transpose(T);
  const M = matMul(Tt, matMul(Mraw, T));
  const K = matMul(Tt, matMul(Kraw, T));
  const C = matMul(Tt, matMul(Craw, T));

  // Regularize any massless DOF so Cholesky remains well-conditioned
  for (let i = 0; i < dofCount; i++) {
    if (M[i][i] < 1e-9) {
      M[i][i] = 1e-6;
      warnings.push(`DOF ${i} had near-zero rotational inertia; regularized to 1e-6 kg·m² for numerical stability.`);
    }
  }

  // Add Rayleigh damping C += alpha * M + beta * K
  const alpha = Math.max(0, model.rayleighAlpha);
  const beta = Math.max(0, model.rayleighBeta);
  if (alpha > 0 || beta > 0) {
    for (let i = 0; i < dofCount; i++) {
      for (let j = 0; j < dofCount; j++) {
        C[i][j] += alpha * M[i][j] + beta * K[i][j];
      }
    }
  }

  return {
    nodeCount,
    dofCount,
    dofMap,
    scaleMap,
    T,
    M,
    C,
    K,
    shaftProperties,
    warnings,
  };
}

export function solveModalAnalysis(system: AssembledSystem): ModalAnalysisResult {
  const { M, C, K, T, dofCount, nodeCount } = system;
  const L = cholesky(M);
  const Linv = invertLowerTriangular(L);
  const LinvT = transpose(Linv);

  // Standard symmetric eigenproblem: A = L^{-1} K L^{-T}
  const A = matMul(Linv, matMul(K, LinvT));
  const { values, vectors } = jacobiEigen(A);

  // Recover physical eigenvectors Phi_dof = L^{-T} * Y
  const PhiDof = matMul(LinvT, vectors);
  const PhiPhys = matMul(T, PhiDof);

  let totalInertia = 0;
  for (let i = 0; i < dofCount; i++) {
    for (let j = 0; j < dofCount; j++) {
      totalInertia += M[i][j];
    }
  }

  const modes: ModalModeResult[] = [];
  for (let r = 0; r < dofCount; r++) {
    const lambda = Math.max(0, values[r]);
    const omega = Math.sqrt(lambda);
    const freqHz = omega / (2 * Math.PI);
    const isRigidBody = freqHz < 0.05;

    const rawShape = Array.from({ length: nodeCount }, (_, node) => PhiPhys[node][r]);
    let maxAbs = 0;
    let maxValSigned = 1;
    for (const val of rawShape) {
      if (Math.abs(val) > maxAbs) {
        maxAbs = Math.abs(val);
        maxValSigned = val;
      }
    }
    const signFlip = maxValSigned < 0 ? -1 : 1;
    const nodeShapes =
      maxAbs > 1e-12 ? rawShape.map((v) => (v * signFlip) / maxAbs) : rawShape.map(() => 1);

    const phiR = Array.from({ length: dofCount }, (_, i) => PhiDof[i][r]);
    const mPhi = matVec(M, phiR);
    const cPhi = matVec(C, phiR);
    let modalMass = 0;
    let modalDamping = 0;
    for (let i = 0; i < dofCount; i++) {
      modalMass += phiR[i] * mPhi[i];
      modalDamping += phiR[i] * cPhi[i];
    }
    const dampingRatio =
      !isRigidBody && modalMass > 1e-15 ? modalDamping / (2 * omega * modalMass) : 0;

    modes.push({
      modeIndex: r,
      isRigidBody,
      omegaRadS: isRigidBody ? 0 : omega,
      frequencyHz: isRigidBody ? 0 : freqHz,
      cpm: isRigidBody ? 0 : freqHz * 60,
      dampingRatio,
      nodeShapes,
    });
  }

  return {
    modes,
    totalInertia,
    dofCount,
    nodeCount,
  };
}

export function solveForcedResponse(
  system: AssembledSystem,
  config: ForcedResponseConfig
): ForcedResponseResult {
  const { M, C, K, T, dofCount, nodeCount, shaftProperties } = system;
  const fMin = Math.max(0.1, config.freqMinHz);
  const fMax = Math.max(fMin + 1, config.freqMaxHz);
  const steps = Math.max(20, Math.min(800, Math.round(config.steps)));

  // Excitation vector in physical nodes -> F_dof = T^T * F_phys
  const fPhys = new Array<number>(nodeCount).fill(0);
  const exNode = Math.max(0, Math.min(nodeCount - 1, config.excitationNode));
  fPhys[exNode] = config.amplitudeNm;

  const Tt = transpose(T);
  const fDof = matVec(Tt, fPhys);
  const fIm = new Array<number>(dofCount).fill(0);

  const respNode = Math.max(0, Math.min(nodeCount - 1, config.responseNode));
  const targetShaft =
    shaftProperties.find((s) => s.id === config.responseShaftId) ?? shaftProperties[0];

  const points: ForcedResponsePoint[] = [];
  let peakAmplitudeDeg = 0;
  let peakAmplitudeFreqHz = fMin;
  let peakTorqueNm = 0;
  let peakTorqueFreqHz = fMin;

  for (let s = 0; s <= steps; s++) {
    const freqHz = fMin + ((fMax - fMin) * s) / steps;
    const omega = 2 * Math.PI * freqHz;
    const omega2 = omega * omega;

    // Dynamic stiffness matrix Z(w) = (K - w^2 M) + j (w C)
    const Are = zeros(dofCount, dofCount);
    const Aim = zeros(dofCount, dofCount);
    for (let i = 0; i < dofCount; i++) {
      for (let j = 0; j < dofCount; j++) {
        Are[i][j] = K[i][j] - omega2 * M[i][j];
        Aim[i][j] = omega * C[i][j];
      }
    }

    const thetaDof = solveComplexLinearSystem(Are, Aim, fDof, fIm);
    const thetaPhysRe = matVec(T, thetaDof.re);
    const thetaPhysIm = matVec(T, thetaDof.im);

    const re = thetaPhysRe[respNode];
    const im = thetaPhysIm[respNode];
    const ampRad = Math.hypot(re, im);
    const ampDeg = (ampRad * 180) / Math.PI;
    const ampMrad = ampRad * 1000;
    const phaseDeg = (Math.atan2(im, re) * 180) / Math.PI;

    let shaftTorqueNm = 0;
    if (targetShaft) {
      const nl = Math.max(0, Math.min(nodeCount - 1, targetShaft.nodeLeft));
      const nr = Math.max(0, Math.min(nodeCount - 1, targetShaft.nodeRight));
      const dRe = thetaPhysRe[nr] - thetaPhysRe[nl];
      const dIm = thetaPhysIm[nr] - thetaPhysIm[nl];
      // T = (k + j*w*c) * (theta_R - theta_L)
      const tr = targetShaft.stiffness * dRe - omega * targetShaft.damping * dIm;
      const ti = targetShaft.stiffness * dIm + omega * targetShaft.damping * dRe;
      shaftTorqueNm = Math.hypot(tr, ti);
    }

    if (ampDeg > peakAmplitudeDeg) {
      peakAmplitudeDeg = ampDeg;
      peakAmplitudeFreqHz = freqHz;
    }
    if (shaftTorqueNm > peakTorqueNm) {
      peakTorqueNm = shaftTorqueNm;
      peakTorqueFreqHz = freqHz;
    }

    points.push({
      freqHz,
      rpm: freqHz * 60,
      angularAmplitudeDeg: ampDeg,
      angularAmplitudeMrad: ampMrad,
      phaseDeg,
      shaftTorqueNm,
    });
  }

  return {
    points,
    peakAmplitudeDeg,
    peakAmplitudeFreqHz,
    peakTorqueNm,
    peakTorqueFreqHz,
  };
}

/**
 * Time-stepping transient torsional simulation using unconditionally stable
 * Newmark-Beta average acceleration method (gamma = 0.5, beta = 0.25).
 */
export function runTimeStepping(
  system: AssembledSystem,
  config: TimeSteppingConfig
): TimeSteppingResult {
  const { M, C, K, T, dofCount, nodeCount, shaftProperties } = system;
  const Tt = transpose(T);
  const dt = Math.max(1e-4, Math.min(0.02, config.dtSec));
  const duration = Math.max(0.05, Math.min(10, config.durationSec));
  const totalSteps = Math.min(6000, Math.max(20, Math.round(duration / dt)));
  const stride = Math.max(1, Math.floor(totalSteps / 500));

  const gamma = 0.5;
  const beta = 0.25;
  const a0 = 1 / (beta * dt * dt);
  const a1 = gamma / (beta * dt);
  const a2 = 1 / (beta * dt);
  const a3 = 1 / (2 * beta) - 1;
  const a4 = gamma / beta - 1;
  const a5 = (dt / 2) * (gamma / beta - 2);

  // K_eff = K + a1 * C + a0 * M (symmetric positive-definite)
  const Keff = zeros(dofCount, dofCount);
  for (let i = 0; i < dofCount; i++) {
    for (let j = 0; j < dofCount; j++) {
      Keff[i][j] = K[i][j] + a1 * C[i][j] + a0 * M[i][j];
    }
  }
  const L = cholesky(Keff);

  const exNode = Math.max(0, Math.min(nodeCount - 1, config.excitationNode));
  const respNode = Math.max(0, Math.min(nodeCount - 1, config.responseNode));
  const targetShaft =
    shaftProperties.find((s) => s.id === config.responseShaftId) ?? shaftProperties[0];

  const evalTorque = (t: number): number => {
    const mean = config.meanTorqueNm;
    const amp = config.amplitudeNm;
    const f = config.frequencyHz;
    switch (config.waveform) {
      case 'step':
        return t >= 0.02 ? mean + amp : mean;
      case 'sine':
        return mean + amp * Math.sin(2 * Math.PI * f * t);
      case 'impulse':
        return t >= 0.02 && t <= 0.045
          ? mean + amp * Math.sin((Math.PI * (t - 0.02)) / 0.025)
          : mean;
      case 'sweep': {
        const instFreq = f * (0.25 + (1.75 * t) / duration);
        return mean + amp * Math.sin(2 * Math.PI * instFreq * t * 0.5);
      }
    }
  };

  let u = new Array<number>(dofCount).fill(0);
  let v = new Array<number>(dofCount).fill(0);
  const f0Phys = new Array<number>(nodeCount).fill(0);
  f0Phys[exNode] = evalTorque(0);
  const f0Dof = matVec(Tt, f0Phys);
  const mL = cholesky(M);
  let a = solveWithCholesky(mL, f0Dof);

  const points: TimeSteppingPoint[] = [];
  let maxTorqueNm = -Infinity;
  let minTorqueNm = Infinity;
  let maxTwistDeg = 0;
  let sumTorqueSq = 0;
  let sampleCount = 0;

  for (let step = 0; step <= totalSteps; step++) {
    const t = step * dt;
    const torqueIn = evalTorque(t);

    if (step > 0) {
      const fPhys = new Array<number>(nodeCount).fill(0);
      fPhys[exNode] = torqueIn;
      const fDof = matVec(Tt, fPhys);

      // RHS = F_{n+1} + M*(a0*u + a2*v + a3*a) + C*(a1*u + a4*v + a5*a)
      const mTermVec = new Array<number>(dofCount);
      const cTermVec = new Array<number>(dofCount);
      for (let i = 0; i < dofCount; i++) {
        mTermVec[i] = a0 * u[i] + a2 * v[i] + a3 * a[i];
        cTermVec[i] = a1 * u[i] + a4 * v[i] + a5 * a[i];
      }
      const mPart = matVec(M, mTermVec);
      const cPart = matVec(C, cTermVec);
      const rhs = new Array<number>(dofCount);
      for (let i = 0; i < dofCount; i++) {
        rhs[i] = fDof[i] + mPart[i] + cPart[i];
      }

      const uNext = solveWithCholesky(L, rhs);
      const aNext = new Array<number>(dofCount);
      const vNext = new Array<number>(dofCount);
      for (let i = 0; i < dofCount; i++) {
        aNext[i] = a0 * (uNext[i] - u[i]) - a2 * v[i] - a3 * a[i];
        vNext[i] = v[i] + dt * ((1 - gamma) * a[i] + gamma * aNext[i]);
      }
      u = uNext;
      v = vNext;
      a = aNext;
    }

    const uPhys = matVec(T, u);
    const vPhys = matVec(T, v);

    // Twist of response node relative to reference node 0 (scaled if geared)
    const refAngle = uPhys[0] * (system.scaleMap[respNode] / system.scaleMap[0]);
    const twistRad = respNode === 0 ? uPhys[0] : uPhys[respNode] - refAngle;
    const twistDeg = (twistRad * 180) / Math.PI;
    const vel = vPhys[respNode];

    let shaftTorqueNm = 0;
    if (targetShaft) {
      const nl = Math.max(0, Math.min(nodeCount - 1, targetShaft.nodeLeft));
      const nr = Math.max(0, Math.min(nodeCount - 1, targetShaft.nodeRight));
      shaftTorqueNm =
        targetShaft.stiffness * (uPhys[nr] - uPhys[nl]) +
        targetShaft.damping * (vPhys[nr] - vPhys[nl]);
    }

    maxTorqueNm = Math.max(maxTorqueNm, shaftTorqueNm);
    minTorqueNm = Math.min(minTorqueNm, shaftTorqueNm);
    maxTwistDeg = Math.max(maxTwistDeg, Math.abs(twistDeg));
    sumTorqueSq += shaftTorqueNm * shaftTorqueNm;
    sampleCount++;

    if (step % stride === 0 || step === totalSteps) {
      points.push({
        timeSec: t,
        excitationTorqueNm: torqueIn,
        twistDeg,
        velocityRadS: vel,
        shaftTorqueNm,
      });
    }
  }

  return {
    points,
    maxTorqueNm: maxTorqueNm === -Infinity ? 0 : maxTorqueNm,
    minTorqueNm: minTorqueNm === Infinity ? 0 : minTorqueNm,
    maxTwistDeg,
    rmsTorqueNm: sampleCount > 0 ? Math.sqrt(sumTorqueSq / sampleCount) : 0,
  };
}
