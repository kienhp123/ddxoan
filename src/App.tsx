import { useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import {
  assembleSystem,
  runTimeStepping,
  solveForcedResponse,
  solveModalAnalysis,
} from './solver/assembly';
import { PRESET_MODELS } from './solver/presets';
import {
  ForcedResponseConfig,
  TimeSteppingConfig,
  TorsionalModel,
  TransientWaveform,
} from './solver/types';
import { ShaftSchematic } from './components/ShaftSchematic';
import { ModalCharts } from './components/ModalCharts';
import { ForcedResponseChart } from './components/ForcedResponseChart';
import { TimeSteppingChart } from './components/TimeSteppingChart';
import { ModelEditorPanel } from './components/ModelEditorPanel';

type WorkspaceTab = 'model' | 'modal' | 'forced' | 'transient';

const STORAGE_KEY = 'opentorsion_active_model_v1';

function loadInitialModel(): TorsionalModel {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as TorsionalModel;
      if (parsed && Array.isArray(parsed.shafts) && parsed.shafts.length > 0) {
        return parsed;
      }
    }
  } catch {
    // Fallback to default benchmark
  }
  return structuredClone(PRESET_MODELS[0]);
}

export function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('modal');
  const [model, setModel] = useState<TorsionalModel>(loadInitialModel);
  const [selectedNode, setSelectedNode] = useState<number | null>(0);
  const [selectedShaftId, setSelectedShaftId] = useState<string | null>(
    () => model.shafts[0]?.id ?? null
  );
  const [selectedModeIndex, setSelectedModeIndex] = useState<number>(1);

  const [forcedConfig, setForcedConfig] = useState<ForcedResponseConfig>({
    excitationNode: 0,
    amplitudeNm: 45,
    freqMinHz: 2,
    freqMaxHz: 180,
    steps: 260,
    responseNode: 5,
    responseShaftId: 's2',
  });

  const [timeConfig, setTimeConfig] = useState<TimeSteppingConfig>({
    excitationNode: 0,
    waveform: 'step',
    amplitudeNm: 120,
    meanTorqueNm: 25,
    frequencyHz: 45,
    durationSec: 0.4,
    dtSec: 0.0005,
    responseNode: 5,
    responseShaftId: 's2',
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(model));
    } catch {
      // Ignore storage quota errors
    }
  }, [model]);

  const system = useMemo(() => assembleSystem(model), [model]);
  const modalResult = useMemo(() => solveModalAnalysis(system), [system]);

  const effectiveForcedConfig = useMemo<ForcedResponseConfig>(() => {
    const maxNode = Math.max(0, system.nodeCount - 1);
    const shaftExists = system.shaftProperties.some((s) => s.id === forcedConfig.responseShaftId);
    return {
      ...forcedConfig,
      excitationNode: Math.min(forcedConfig.excitationNode, maxNode),
      responseNode: Math.min(forcedConfig.responseNode, maxNode),
      responseShaftId: shaftExists
        ? forcedConfig.responseShaftId
        : system.shaftProperties[0]?.id ?? '',
    };
  }, [forcedConfig, system]);

  const effectiveTimeConfig = useMemo<TimeSteppingConfig>(() => {
    const maxNode = Math.max(0, system.nodeCount - 1);
    const shaftExists = system.shaftProperties.some((s) => s.id === timeConfig.responseShaftId);
    return {
      ...timeConfig,
      excitationNode: Math.min(timeConfig.excitationNode, maxNode),
      responseNode: Math.min(timeConfig.responseNode, maxNode),
      responseShaftId: shaftExists
        ? timeConfig.responseShaftId
        : system.shaftProperties[0]?.id ?? '',
    };
  }, [timeConfig, system]);

  const forcedResult = useMemo(
    () => solveForcedResponse(system, effectiveForcedConfig),
    [system, effectiveForcedConfig]
  );

  const timeResult = useMemo(
    () => runTimeStepping(system, effectiveTimeConfig),
    [system, effectiveTimeConfig]
  );

  const safeModeIndex = Math.min(
    selectedModeIndex,
    Math.max(0, modalResult.modes.length - 1)
  );
  const activeMode = modalResult.modes[safeModeIndex] ?? null;
  const firstElasticMode = modalResult.modes.find((m) => !m.isRigidBody) ?? modalResult.modes[0];

  const criticalCrossingsCount = useMemo(() => {
    let count = 0;
    const maxRpm = model.ratedRpm * 1.5;
    for (const m of modalResult.modes) {
      if (m.isRigidBody) continue;
      for (const order of model.excitationOrders) {
        const rpm = (m.frequencyHz * 60) / order;
        if (rpm > 0 && rpm <= maxRpm) count++;
      }
    }
    return count;
  }, [modalResult, model.ratedRpm, model.excitationOrders]);

  const handleSelectPreset = (presetId: string) => {
    const found = PRESET_MODELS.find((p) => p.id === presetId);
    if (!found) return;
    const next = structuredClone(found);
    setModel(next);
    setSelectedShaftId(next.shafts[0]?.id ?? null);
    setSelectedNode(0);
    setSelectedModeIndex(1);

    const lastNode = Math.max(
      1,
      ...next.shafts.flatMap((s) => [s.nodeLeft, s.nodeRight]),
      ...next.disks.map((d) => d.node)
    );
    const targetShaftId = next.shafts[Math.min(1, next.shafts.length - 1)]?.id ?? '';
    setForcedConfig((prev) => ({
      ...prev,
      excitationNode: 0,
      responseNode: lastNode,
      responseShaftId: targetShaftId,
      freqMaxHz: next.id === 'four-mass-propulsion' ? 120 : 200,
    }));
    setTimeConfig((prev) => ({
      ...prev,
      excitationNode: 0,
      responseNode: lastNode,
      responseShaftId: targetShaftId,
    }));
  };

  const handleResetPreset = () => {
    handleSelectPreset(model.id);
  };

  const handleExportCsv = () => {
    const lines: string[] = [];
    if (activeTab === 'forced') {
      lines.push('freq_hz,rpm,angular_amplitude_deg,phase_deg,shaft_torque_nm');
      for (const pt of forcedResult.points) {
        lines.push(
          `${pt.freqHz.toFixed(4)},${pt.rpm.toFixed(2)},${pt.angularAmplitudeDeg.toFixed(
            6
          )},${pt.phaseDeg.toFixed(3)},${pt.shaftTorqueNm.toFixed(4)}`
        );
      }
    } else if (activeTab === 'transient') {
      lines.push('time_s,excitation_torque_nm,shaft_torque_nm,twist_deg,velocity_rad_s');
      for (const pt of timeResult.points) {
        lines.push(
          `${pt.timeSec.toFixed(6)},${pt.excitationTorqueNm.toFixed(4)},${pt.shaftTorqueNm.toFixed(
            4
          )},${pt.twistDeg.toFixed(6)},${pt.velocityRadS.toFixed(6)}`
        );
      }
    } else {
      lines.push('mode_index,type,frequency_hz,omega_rad_s,cpm,damping_ratio');
      for (const m of modalResult.modes) {
        lines.push(
          `${m.modeIndex},${m.isRigidBody ? 'rigid_body' : 'elastic'},${m.frequencyHz.toFixed(
            4
          )},${m.omegaRadS.toFixed(4)},${m.cpm.toFixed(2)},${m.dampingRatio.toFixed(6)}`
        );
      }
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `opentorsion_${model.id}_${activeTab}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const responseShaftName =
    system.shaftProperties.find((s) => s.id === effectiveForcedConfig.responseShaftId)?.name ??
    'Shaft';
  const timeShaftName =
    system.shaftProperties.find((s) => s.id === effectiveTimeConfig.responseShaftId)?.name ??
    'Shaft';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="bg-white border-b border-slate-200 px-6 py-3 flex items-center justify-between gap-8">
        <a
          href="#top"
          className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        >
          OpenTorsion
        </a>

        <nav className="flex items-center gap-6 overflow-x-auto">
          {(
            [
              ['model', 'Model Builder'],
              ['modal', 'Modal Analysis'],
              ['forced', 'Forced Response'],
              ['transient', 'Time Stepping'],
            ] as const
          ).map(([tabKey, label]) => (
            <button
              key={tabKey}
              type="button"
              onClick={() => setActiveTab(tabKey)}
              className={`text-sm font-medium pb-0.5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === tabKey
                  ? 'border-sky-600 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </header>

      {/* Main Split Console Workspace */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-5 flex flex-col lg:flex-row gap-5">
        {/* Left Control & Parameter Column */}
        <aside className="w-full lg:w-[370px] shrink-0 space-y-4">
          <ModelEditorPanel
            model={model}
            presets={PRESET_MODELS}
            selectedNode={selectedNode}
            selectedShaftId={selectedShaftId}
            onSelectPreset={handleSelectPreset}
            onResetPreset={handleResetPreset}
            onUpdateModel={setModel}
          />

          {/* Active Solver Controls */}
          {activeTab === 'forced' && (
            <div className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-3">
              <h3 className="text-xs font-semibold text-slate-900">
                Harmonic Excitation Parameters
              </h3>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block">
                  <span className="text-[11px] text-slate-500">Excitation Node</span>
                  <select
                    value={effectiveForcedConfig.excitationNode}
                    onChange={(e) =>
                      setForcedConfig({ ...forcedConfig, excitationNode: Number(e.target.value) })
                    }
                    className="mt-0.5 w-full px-2 py-1.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded"
                  >
                    {Array.from({ length: system.nodeCount }, (_, i) => (
                      <option key={i} value={i}>
                        Node N{i}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="text-[11px] text-slate-500">Amplitude (N·m)</span>
                  <input
                    type="number"
                    min={1}
                    step="5"
                    value={forcedConfig.amplitudeNm}
                    onChange={(e) =>
                      setForcedConfig({
                        ...forcedConfig,
                        amplitudeNm: Math.max(0.1, Number(e.target.value)),
                      })
                    }
                    className="mt-0.5 w-full px-2 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] text-slate-500">Min Freq (Hz)</span>
                  <input
                    type="number"
                    min={0.5}
                    value={forcedConfig.freqMinHz}
                    onChange={(e) =>
                      setForcedConfig({
                        ...forcedConfig,
                        freqMinHz: Math.max(0.5, Number(e.target.value)),
                      })
                    }
                    className="mt-0.5 w-full px-2 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] text-slate-500">Max Freq (Hz)</span>
                  <input
                    type="number"
                    min={10}
                    value={forcedConfig.freqMaxHz}
                    onChange={(e) =>
                      setForcedConfig({
                        ...forcedConfig,
                        freqMaxHz: Math.max(10, Number(e.target.value)),
                      })
                    }
                    className="mt-0.5 w-full px-2 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] text-slate-500">Response Node</span>
                  <select
                    value={effectiveForcedConfig.responseNode}
                    onChange={(e) =>
                      setForcedConfig({ ...forcedConfig, responseNode: Number(e.target.value) })
                    }
                    className="mt-0.5 w-full px-2 py-1.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded"
                  >
                    {Array.from({ length: system.nodeCount }, (_, i) => (
                      <option key={i} value={i}>
                        Node N{i}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="text-[11px] text-slate-500">Torque Shaft</span>
                  <select
                    value={effectiveForcedConfig.responseShaftId}
                    onChange={(e) =>
                      setForcedConfig({ ...forcedConfig, responseShaftId: e.target.value })
                    }
                    className="mt-0.5 w-full px-2 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded"
                  >
                    {system.shaftProperties.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          )}

          {activeTab === 'transient' && (
            <div className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-3">
              <h3 className="text-xs font-semibold text-slate-900">
                Time-Stepping Solver Configuration
              </h3>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block">
                  <span className="text-[11px] text-slate-500">Waveform</span>
                  <select
                    value={timeConfig.waveform}
                    onChange={(e) =>
                      setTimeConfig({
                        ...timeConfig,
                        waveform: e.target.value as TransientWaveform,
                      })
                    }
                    className="mt-0.5 w-full px-2 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded"
                  >
                    <option value="step">Step Load</option>
                    <option value="sine">Harmonic Sine</option>
                    <option value="impulse">Short-Circuit Shock</option>
                    <option value="sweep">Frequency Ramp</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-[11px] text-slate-500">Excitation Node</span>
                  <select
                    value={effectiveTimeConfig.excitationNode}
                    onChange={(e) =>
                      setTimeConfig({ ...timeConfig, excitationNode: Number(e.target.value) })
                    }
                    className="mt-0.5 w-full px-2 py-1.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded"
                  >
                    {Array.from({ length: system.nodeCount }, (_, i) => (
                      <option key={i} value={i}>
                        Node N{i}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="text-[11px] text-slate-500">Amplitude (N·m)</span>
                  <input
                    type="number"
                    step="10"
                    value={timeConfig.amplitudeNm}
                    onChange={(e) =>
                      setTimeConfig({ ...timeConfig, amplitudeNm: Number(e.target.value) })
                    }
                    className="mt-0.5 w-full px-2 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] text-slate-500">Mean Torque (N·m)</span>
                  <input
                    type="number"
                    step="5"
                    value={timeConfig.meanTorqueNm}
                    onChange={(e) =>
                      setTimeConfig({ ...timeConfig, meanTorqueNm: Number(e.target.value) })
                    }
                    className="mt-0.5 w-full px-2 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] text-slate-500">Excitation Freq (Hz)</span>
                  <input
                    type="number"
                    min={1}
                    value={timeConfig.frequencyHz}
                    onChange={(e) =>
                      setTimeConfig({
                        ...timeConfig,
                        frequencyHz: Math.max(1, Number(e.target.value)),
                      })
                    }
                    className="mt-0.5 w-full px-2 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] text-slate-500">Duration (s)</span>
                  <input
                    type="number"
                    step="0.05"
                    min={0.05}
                    max={5}
                    value={timeConfig.durationSec}
                    onChange={(e) =>
                      setTimeConfig({
                        ...timeConfig,
                        durationSec: Math.max(0.05, Math.min(5, Number(e.target.value))),
                      })
                    }
                    className="mt-0.5 w-full px-2 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] text-slate-500">Response Node</span>
                  <select
                    value={effectiveTimeConfig.responseNode}
                    onChange={(e) =>
                      setTimeConfig({ ...timeConfig, responseNode: Number(e.target.value) })
                    }
                    className="mt-0.5 w-full px-2 py-1.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded"
                  >
                    {Array.from({ length: system.nodeCount }, (_, i) => (
                      <option key={i} value={i}>
                        Node N{i}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="text-[11px] text-slate-500">Torque Shaft</span>
                  <select
                    value={effectiveTimeConfig.responseShaftId}
                    onChange={(e) =>
                      setTimeConfig({ ...timeConfig, responseShaftId: e.target.value })
                    }
                    className="mt-0.5 w-full px-2 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded"
                  >
                    {system.shaftProperties.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          )}
        </aside>

        {/* Main Viewport Stage */}
        <section className="flex-1 min-w-0 space-y-4">
          {/* Precision KPI Strip */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-lg p-3.5">
              <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">
                First Elastic Mode
              </div>
              <div className="mt-1 flex items-baseline">
                <span className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
                  {firstElasticMode && !firstElasticMode.isRigidBody
                    ? firstElasticMode.frequencyHz.toFixed(2)
                    : '0.00'}
                </span>
                <span className="text-xs font-mono text-slate-400 ml-1.5">Hz</span>
              </div>
              <div className="mt-0.5 text-xs font-mono tabular-nums text-slate-500">
                {firstElasticMode && !firstElasticMode.isRigidBody
                  ? `${firstElasticMode.cpm.toFixed(0)} CPM`
                  : 'Unconstrained'}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-3.5">
              <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">
                Critical Speeds
              </div>
              <div className="mt-1 flex items-baseline">
                <span className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
                  {criticalCrossingsCount}
                </span>
                <span className="text-xs font-mono text-slate-400 ml-1.5">crossings</span>
              </div>
              <div className="mt-0.5 text-xs font-mono tabular-nums text-amber-700">
                0–{Math.round(model.ratedRpm * 1.5)} RPM sweep
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-3.5">
              <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">
                Peak FRF Torque
              </div>
              <div className="mt-1 flex items-baseline">
                <span className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
                  {forcedResult.peakTorqueNm.toFixed(1)}
                </span>
                <span className="text-xs font-mono text-slate-400 ml-1.5">N·m</span>
              </div>
              <div className="mt-0.5 text-xs font-mono tabular-nums text-slate-500">
                @ {forcedResult.peakTorqueFreqHz.toFixed(1)} Hz
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-3.5">
              <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">
                Max Transient Torque
              </div>
              <div className="mt-1 flex items-baseline">
                <span className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
                  {timeResult.maxTorqueNm.toFixed(1)}
                </span>
                <span className="text-xs font-mono text-slate-400 ml-1.5">N·m</span>
              </div>
              <div className="mt-0.5 text-xs font-mono tabular-nums text-slate-500">
                RMS {timeResult.rmsTorqueNm.toFixed(1)} N·m · {timeResult.maxTwistDeg.toFixed(2)}°
              </div>
            </div>
          </div>

          {/* Interactive Shaft-Line Schematic */}
          <ShaftSchematic
            model={model}
            system={system}
            activeMode={activeTab === 'modal' ? activeMode : null}
            selectedNode={selectedNode}
            selectedShaftId={selectedShaftId}
            onSelectNode={(n) => setSelectedNode(n)}
            onSelectShaft={(id) => setSelectedShaftId(id)}
          />

          {/* Active Analysis Viewport */}
          {activeTab === 'modal' && (
            <ModalCharts
              modalResult={modalResult}
              selectedModeIndex={safeModeIndex}
              onSelectMode={(idx) => setSelectedModeIndex(idx)}
              ratedRpm={model.ratedRpm}
              excitationOrders={model.excitationOrders}
            />
          )}

          {activeTab === 'forced' && (
            <ForcedResponseChart
              result={forcedResult}
              responseNode={effectiveForcedConfig.responseNode}
              responseShaftName={responseShaftName}
            />
          )}

          {activeTab === 'transient' && (
            <TimeSteppingChart
              result={timeResult}
              responseNode={effectiveTimeConfig.responseNode}
              responseShaftName={timeShaftName}
            />
          )}

          {activeTab === 'model' && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              <div className="bg-white border border-slate-200 rounded-lg p-4">
                <h3 className="text-sm font-semibold text-slate-900 mb-2">
                  Assembled Stiffness Matrix K (kN·m/rad)
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs font-mono tabular-nums border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-1.5 pr-2 text-left">DOF</th>
                        {system.K.map((_, j) => (
                          <th key={j} className="py-1.5 px-2 text-right">
                            q{j}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {system.K.map((row, i) => (
                        <tr key={i} className="border-b border-slate-100">
                          <td className="py-1.5 pr-2 font-semibold text-slate-700">q{i}</td>
                          {row.map((val, j) => (
                            <td
                              key={j}
                              className={`py-1.5 px-2 text-right ${
                                Math.abs(val) < 1e-6 ? 'text-slate-300' : 'text-slate-800'
                              }`}
                            >
                              {(val / 1000).toFixed(2)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-lg p-4">
                <h3 className="text-sm font-semibold text-slate-900 mb-2">
                  Reduced Inertia Matrix M (kg·m²)
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs font-mono tabular-nums border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-1.5 pr-2 text-left">DOF</th>
                        {system.M.map((_, j) => (
                          <th key={j} className="py-1.5 px-2 text-right">
                            q{j}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {system.M.map((row, i) => (
                        <tr key={i} className="border-b border-slate-100">
                          <td className="py-1.5 pr-2 font-semibold text-slate-700">q{i}</td>
                          {row.map((val, j) => (
                            <td
                              key={j}
                              className={`py-1.5 px-2 text-right ${
                                Math.abs(val) < 1e-6 ? 'text-slate-300' : 'text-slate-800'
                              }`}
                            >
                              {val.toFixed(4)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* Bottom Telemetry & Natural Frequencies Table */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-900">
                Natural Frequencies & Modal Damping Summary
              </h3>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                Generalized Eigenvalue Solver (Cholesky + Jacobi)
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 bg-slate-50/40">
                    <th className="py-2 px-4 text-left font-medium">Mode</th>
                    <th className="py-2 px-4 text-left font-medium">Classification</th>
                    <th className="py-2 px-4 text-right font-medium">Frequency (Hz)</th>
                    <th className="py-2 px-4 text-right font-medium">ω (rad/s)</th>
                    <th className="py-2 px-4 text-right font-medium">CPM</th>
                    <th className="py-2 px-4 text-right font-medium">Damping Ratio ζ</th>
                  </tr>
                </thead>
                <tbody className="font-mono tabular-nums">
                  {modalResult.modes.map((m) => {
                    const isSelected = m.modeIndex === safeModeIndex;
                    return (
                      <tr
                        key={m.modeIndex}
                        onClick={() => {
                          setSelectedModeIndex(m.modeIndex);
                          setActiveTab('modal');
                        }}
                        className={`border-b border-slate-100 cursor-pointer transition-colors ${
                          isSelected ? 'bg-sky-50/60' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-2 px-4 font-semibold text-slate-900">
                          Mode {m.modeIndex}
                        </td>
                        <td className="py-2 px-4 font-sans text-slate-600">
                          {m.isRigidBody ? 'Rigid Body Rotation' : 'Elastic Torsional Mode'}
                        </td>
                        <td className="py-2 px-4 text-right text-slate-900">
                          {m.frequencyHz.toFixed(3)}
                        </td>
                        <td className="py-2 px-4 text-right text-slate-700">
                          {m.omegaRadS.toFixed(2)}
                        </td>
                        <td className="py-2 px-4 text-right text-slate-700">
                          {m.cpm.toFixed(1)}
                        </td>
                        <td className="py-2 px-4 text-right text-slate-700">
                          {(m.dampingRatio * 100).toFixed(3)}%
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

export default App;
