export type ShaftInputMode = 'dimensions' | 'datasheet';

export interface ShaftElement {
  id: string;
  name: string;
  nodeLeft: number;
  nodeRight: number;
  mode: ShaftInputMode;
  // Dimensions parameters
  length: number; // m
  outerDiameter: number; // m
  innerDiameter: number; // m
  shearModulusGPa: number; // GPa (steel ~80.77)
  density: number; // kg/m^3 (steel ~7850)
  // Datasheet parameters
  stiffness: number; // N*m/rad
  inertia: number; // kg*m^2
  damping: number; // N*m*s/rad
}

export interface DiskElement {
  id: string;
  name: string;
  node: number;
  inertia: number; // kg*m^2
  externalDamping: number; // N*m*s/rad
}

export interface GearElement {
  id: string;
  name: string;
  nodeA: number;
  nodeB: number;
  ratio: number; // theta_A / theta_B = -ratio (i.e. speed_A / speed_B)
  inertiaA: number; // kg*m^2
  inertiaB: number; // kg*m^2
}

export interface TorsionalModel {
  id: string;
  name: string;
  description: string;
  ratedRpm: number;
  excitationOrders: number[];
  shafts: ShaftElement[];
  disks: DiskElement[];
  gears: GearElement[];
  rayleighAlpha: number; // 1/s
  rayleighBeta: number; // s
}

export interface ForcedResponseConfig {
  excitationNode: number;
  amplitudeNm: number;
  freqMinHz: number;
  freqMaxHz: number;
  steps: number;
  responseNode: number;
  responseShaftId: string;
}

export type TransientWaveform = 'step' | 'sine' | 'impulse' | 'sweep';

export interface TimeSteppingConfig {
  excitationNode: number;
  waveform: TransientWaveform;
  amplitudeNm: number;
  meanTorqueNm: number;
  frequencyHz: number;
  durationSec: number;
  dtSec: number;
  responseNode: number;
  responseShaftId: string;
}

export interface AssembledSystem {
  nodeCount: number;
  dofCount: number;
  dofMap: number[]; // physical node -> independent DOF index
  scaleMap: number[]; // physical node -> theta_phys / theta_dof
  T: number[][]; // nodeCount x dofCount
  M: number[][]; // dofCount x dofCount
  C: number[][]; // dofCount x dofCount
  K: number[][]; // dofCount x dofCount
  shaftProperties: Array<{
    id: string;
    name: string;
    nodeLeft: number;
    nodeRight: number;
    stiffness: number;
    inertia: number;
    damping: number;
  }>;
  warnings: string[];
}

export interface ModalModeResult {
  modeIndex: number;
  isRigidBody: boolean;
  omegaRadS: number;
  frequencyHz: number;
  cpm: number;
  dampingRatio: number;
  nodeShapes: number[]; // normalized to max abs = 1 across physical nodes
}

export interface ModalAnalysisResult {
  modes: ModalModeResult[];
  totalInertia: number;
  dofCount: number;
  nodeCount: number;
}

export interface ForcedResponsePoint {
  freqHz: number;
  rpm: number;
  angularAmplitudeDeg: number;
  angularAmplitudeMrad: number;
  phaseDeg: number;
  shaftTorqueNm: number;
}

export interface ForcedResponseResult {
  points: ForcedResponsePoint[];
  peakAmplitudeDeg: number;
  peakAmplitudeFreqHz: number;
  peakTorqueNm: number;
  peakTorqueFreqHz: number;
}

export interface TimeSteppingPoint {
  timeSec: number;
  excitationTorqueNm: number;
  twistDeg: number;
  velocityRadS: number;
  shaftTorqueNm: number;
}

export interface TimeSteppingResult {
  points: TimeSteppingPoint[];
  maxTorqueNm: number;
  minTorqueNm: number;
  maxTwistDeg: number;
  rmsTorqueNm: number;
}
