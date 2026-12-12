import React, { useState } from 'react';
import { Plus, Trash2, RotateCcw } from 'lucide-react';
import { computeShaftProperties } from '../solver/assembly';
import { DiskElement, GearElement, ShaftElement, TorsionalModel } from '../solver/types';

interface ModelEditorPanelProps {
  model: TorsionalModel;
  presets: TorsionalModel[];
  selectedNode: number | null;
  selectedShaftId: string | null;
  onSelectPreset: (presetId: string) => void;
  onResetPreset: () => void;
  onUpdateModel: (next: TorsionalModel) => void;
}

type EditorSection = 'shafts' | 'disks' | 'gears' | 'global';

export const ModelEditorPanel: React.FC<ModelEditorPanelProps> = ({
  model,
  presets,
  selectedNode,
  selectedShaftId,
  onSelectPreset,
  onResetPreset,
  onUpdateModel,
}) => {
  const [section, setSection] = useState<EditorSection>('shafts');

  const updateShaft = (id: string, patch: Partial<ShaftElement>) => {
    onUpdateModel({
      ...model,
      shafts: model.shafts.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    });
  };

  const addShaft = () => {
    const maxNode = Math.max(
      0,
      ...model.shafts.flatMap((s) => [s.nodeLeft, s.nodeRight]),
      ...model.disks.map((d) => d.node)
    );
    const nextId = `s${Date.now().toString(36)}`;
    const newShaft: ShaftElement = {
      id: nextId,
      name: `Shaft Segment ${model.shafts.length + 1}`,
      nodeLeft: maxNode,
      nodeRight: maxNode + 1,
      mode: 'dimensions',
      length: 0.35,
      outerDiameter: 0.032,
      innerDiameter: 0,
      shearModulusGPa: 80.77,
      density: 7850,
      stiffness: 24000,
      inertia: 0.0003,
      damping: 0.1,
    };
    onUpdateModel({
      ...model,
      shafts: [...model.shafts, newShaft],
      disks: [
        ...model.disks,
        {
          id: `d${Date.now().toString(36)}`,
          name: `Node ${maxNode + 1} Disk`,
          node: maxNode + 1,
          inertia: 0.025,
          externalDamping: 0.05,
        },
      ],
    });
  };

  const removeShaft = (id: string) => {
    if (model.shafts.length <= 1) return;
    onUpdateModel({
      ...model,
      shafts: model.shafts.filter((s) => s.id !== id),
    });
  };

  const updateDisk = (id: string, patch: Partial<DiskElement>) => {
    onUpdateModel({
      ...model,
      disks: model.disks.map((d) => (d.id === id ? { ...d, ...patch } : d)),
    });
  };

  const addDisk = () => {
    const nextDisk: DiskElement = {
      id: `d${Date.now().toString(36)}`,
      name: `Lumped Disk ${model.disks.length + 1}`,
      node: selectedNode ?? 0,
      inertia: 0.02,
      externalDamping: 0.05,
    };
    onUpdateModel({ ...model, disks: [...model.disks, nextDisk] });
  };

  const removeDisk = (id: string) => {
    if (model.disks.length <= 1) return;
    onUpdateModel({ ...model, disks: model.disks.filter((d) => d.id !== id) });
  };

  const updateGear = (id: string, patch: Partial<GearElement>) => {
    onUpdateModel({
      ...model,
      gears: model.gears.map((g) => (g.id === id ? { ...g, ...patch } : g)),
    });
  };

  const addGear = () => {
    const maxNode = Math.max(
      1,
      ...model.shafts.flatMap((s) => [s.nodeLeft, s.nodeRight])
    );
    const nextGear: GearElement = {
      id: `g${Date.now().toString(36)}`,
      name: `Gear Stage ${model.gears.length + 1}`,
      nodeA: Math.max(0, maxNode - 1),
      nodeB: maxNode,
      ratio: 2.0,
      inertiaA: 0.005,
      inertiaB: 0.02,
    };
    onUpdateModel({ ...model, gears: [...model.gears, nextGear] });
  };

  const removeGear = (id: string) => {
    onUpdateModel({ ...model, gears: model.gears.filter((g) => g.id !== id) });
  };

  return (
    <div className="space-y-4">
      {/* Preset Selector */}
      <div className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <label htmlFor="preset-select" className="text-xs font-semibold text-slate-700">
            Powertrain Benchmark
          </label>
          <button
            type="button"
            onClick={onResetPreset}
            className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            title="Reset current benchmark to defaults"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        </div>
        <select
          id="preset-select"
          value={model.id}
          onChange={(e) => onSelectPreset(e.target.value)}
          className="w-full px-2.5 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-600"
        >
          {presets.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <p className="text-xs text-slate-500 leading-relaxed">{model.description}</p>
      </div>

      {/* Component Tabs */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="grid grid-cols-4 border-b border-slate-200 bg-slate-50 p-1 gap-1">
          {(
            [
              ['shafts', `Shafts (${model.shafts.length})`],
              ['disks', `Disks (${model.disks.length})`],
              ['gears', `Gears (${model.gears.length})`],
              ['global', 'System'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSection(key)}
              className={`py-1.5 px-2 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                section === key
                  ? 'bg-white text-slate-900 border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="p-3.5 space-y-3 max-h-[540px] overflow-y-auto">
          {section === 'shafts' && (
            <>
              {model.shafts.map((shaft) => {
                const props = computeShaftProperties(shaft);
                const isSelected = selectedShaftId === shaft.id;
                return (
                  <div
                    key={shaft.id}
                    className={`p-3 rounded-md border space-y-2.5 ${
                      isSelected ? 'border-sky-500 bg-sky-50/30' : 'border-slate-200 bg-slate-50/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <input
                        type="text"
                        value={shaft.name}
                        onChange={(e) => updateShaft(shaft.id, { name: e.target.value })}
                        className="text-xs font-semibold text-slate-900 bg-transparent border-b border-transparent focus:border-sky-600 focus:outline-none w-full"
                      />
                      <button
                        type="button"
                        onClick={() => removeShaft(shaft.id)}
                        disabled={model.shafts.length <= 1}
                        className="text-slate-400 hover:text-rose-600 disabled:opacity-30 shrink-0"
                        aria-label={`Remove ${shaft.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <label className="block">
                        <span className="text-[11px] text-slate-500">Node L</span>
                        <input
                          type="number"
                          min={0}
                          max={20}
                          value={shaft.nodeLeft}
                          onChange={(e) =>
                            updateShaft(shaft.id, { nodeLeft: Math.max(0, Number(e.target.value)) })
                          }
                          className="mt-0.5 w-full px-2 py-1 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[11px] text-slate-500">Node R</span>
                        <input
                          type="number"
                          min={0}
                          max={20}
                          value={shaft.nodeRight}
                          onChange={(e) =>
                            updateShaft(shaft.id, { nodeRight: Math.max(0, Number(e.target.value)) })
                          }
                          className="mt-0.5 w-full px-2 py-1 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[11px] text-slate-500">Spec Mode</span>
                        <select
                          value={shaft.mode}
                          onChange={(e) =>
                            updateShaft(shaft.id, {
                              mode: e.target.value as 'dimensions' | 'datasheet',
                            })
                          }
                          className="mt-0.5 w-full px-1.5 py-1 text-xs bg-white border border-slate-200 rounded"
                        >
                          <option value="dimensions">Geometry</option>
                          <option value="datasheet">Datasheet</option>
                        </select>
                      </label>
                    </div>

                    {shaft.mode === 'dimensions' ? (
                      <div className="grid grid-cols-2 gap-2">
                        <label className="block">
                          <span className="text-[11px] text-slate-500">Length L (m)</span>
                          <input
                            type="number"
                            step="0.01"
                            min={0.01}
                            value={shaft.length}
                            onChange={(e) =>
                              updateShaft(shaft.id, { length: Math.max(0.01, Number(e.target.value)) })
                            }
                            className="mt-0.5 w-full px-2 py-1 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded"
                          />
                        </label>
                        <label className="block">
                          <span className="text-[11px] text-slate-500">Outer Dia D₀ (m)</span>
                          <input
                            type="number"
                            step="0.002"
                            min={0.005}
                            value={shaft.outerDiameter}
                            onChange={(e) =>
                              updateShaft(shaft.id, {
                                outerDiameter: Math.max(0.005, Number(e.target.value)),
                              })
                            }
                            className="mt-0.5 w-full px-2 py-1 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded"
                          />
                        </label>
                        <label className="block">
                          <span className="text-[11px] text-slate-500">Inner Dia Dᵢ (m)</span>
                          <input
                            type="number"
                            step="0.002"
                            min={0}
                            value={shaft.innerDiameter}
                            onChange={(e) =>
                              updateShaft(shaft.id, {
                                innerDiameter: Math.max(0, Number(e.target.value)),
                              })
                            }
                            className="mt-0.5 w-full px-2 py-1 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded"
                          />
                        </label>
                        <label className="block">
                          <span className="text-[11px] text-slate-500">Shear G (GPa)</span>
                          <input
                            type="number"
                            step="0.5"
                            min={1}
                            value={shaft.shearModulusGPa}
                            onChange={(e) =>
                              updateShaft(shaft.id, {
                                shearModulusGPa: Math.max(1, Number(e.target.value)),
                              })
                            }
                            className="mt-0.5 w-full px-2 py-1 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded"
                          />
                        </label>
                      </div>
                    ) : (
                      <div className="grid grid-cols-3 gap-2">
                        <label className="block">
                          <span className="text-[11px] text-slate-500">k (N·m/rad)</span>
                          <input
                            type="number"
                            step="100"
                            min={1}
                            value={shaft.stiffness}
                            onChange={(e) =>
                              updateShaft(shaft.id, {
                                stiffness: Math.max(1, Number(e.target.value)),
                              })
                            }
                            className="mt-0.5 w-full px-2 py-1 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded"
                          />
                        </label>
                        <label className="block">
                          <span className="text-[11px] text-slate-500">I (kg·m²)</span>
                          <input
                            type="number"
                            step="0.001"
                            min={0}
                            value={shaft.inertia}
                            onChange={(e) =>
                              updateShaft(shaft.id, { inertia: Math.max(0, Number(e.target.value)) })
                            }
                            className="mt-0.5 w-full px-2 py-1 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded"
                          />
                        </label>
                        <label className="block">
                          <span className="text-[11px] text-slate-500">c (N·m·s/rad)</span>
                          <input
                            type="number"
                            step="0.1"
                            min={0}
                            value={shaft.damping}
                            onChange={(e) =>
                              updateShaft(shaft.id, { damping: Math.max(0, Number(e.target.value)) })
                            }
                            className="mt-0.5 w-full px-2 py-1 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded"
                          />
                        </label>
                      </div>
                    )}

                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 pt-1 border-t border-slate-200/70">
                      <span>k = {(props.stiffness / 1000).toFixed(2)} kN·m/rad</span>
                      <span>I = {props.inertia.toFixed(4)} kg·m²</span>
                    </div>
                  </div>
                );
              })}

              <button
                type="button"
                onClick={addShaft}
                className="w-full py-2 px-3 text-xs font-medium text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-md inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Shaft Element
              </button>
            </>
          )}

          {section === 'disks' && (
            <>
              {model.disks.map((disk) => {
                const isSelected = selectedNode === disk.node;
                return (
                  <div
                    key={disk.id}
                    className={`p-3 rounded-md border space-y-2 ${
                      isSelected ? 'border-sky-500 bg-sky-50/30' : 'border-slate-200 bg-slate-50/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <input
                        type="text"
                        value={disk.name}
                        onChange={(e) => updateDisk(disk.id, { name: e.target.value })}
                        className="text-xs font-semibold text-slate-900 bg-transparent border-b border-transparent focus:border-sky-600 focus:outline-none w-full"
                      />
                      <button
                        type="button"
                        onClick={() => removeDisk(disk.id)}
                        disabled={model.disks.length <= 1}
                        className="text-slate-400 hover:text-rose-600 disabled:opacity-30 shrink-0"
                        aria-label={`Remove ${disk.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <label className="block">
                        <span className="text-[11px] text-slate-500">Node</span>
                        <input
                          type="number"
                          min={0}
                          max={20}
                          value={disk.node}
                          onChange={(e) =>
                            updateDisk(disk.id, { node: Math.max(0, Number(e.target.value)) })
                          }
                          className="mt-0.5 w-full px-2 py-1 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[11px] text-slate-500">Inertia (kg·m²)</span>
                        <input
                          type="number"
                          step="0.005"
                          min={0.0001}
                          value={disk.inertia}
                          onChange={(e) =>
                            updateDisk(disk.id, {
                              inertia: Math.max(0.0001, Number(e.target.value)),
                            })
                          }
                          className="mt-0.5 w-full px-2 py-1 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[11px] text-slate-500">Ext. Damp (c)</span>
                        <input
                          type="number"
                          step="0.05"
                          min={0}
                          value={disk.externalDamping}
                          onChange={(e) =>
                            updateDisk(disk.id, {
                              externalDamping: Math.max(0, Number(e.target.value)),
                            })
                          }
                          className="mt-0.5 w-full px-2 py-1 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded"
                        />
                      </label>
                    </div>
                  </div>
                );
              })}

              <button
                type="button"
                onClick={addDisk}
                className="w-full py-2 px-3 text-xs font-medium text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-md inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Lumped Disk
              </button>
            </>
          )}

          {section === 'gears' && (
            <>
              {model.gears.length === 0 ? (
                <p className="text-xs text-slate-500 py-2">
                  No gear constraint stages in this direct-drive model.
                </p>
              ) : (
                model.gears.map((gear) => (
                  <div
                    key={gear.id}
                    className="p-3 rounded-md border border-slate-200 bg-slate-50/50 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <input
                        type="text"
                        value={gear.name}
                        onChange={(e) => updateGear(gear.id, { name: e.target.value })}
                        className="text-xs font-semibold text-slate-900 bg-transparent border-b border-transparent focus:border-sky-600 focus:outline-none w-full"
                      />
                      <button
                        type="button"
                        onClick={() => removeGear(gear.id)}
                        className="text-slate-400 hover:text-rose-600 shrink-0"
                        aria-label={`Remove ${gear.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <label className="block">
                        <span className="text-[11px] text-slate-500">Node A</span>
                        <input
                          type="number"
                          min={0}
                          max={20}
                          value={gear.nodeA}
                          onChange={(e) =>
                            updateGear(gear.id, { nodeA: Math.max(0, Number(e.target.value)) })
                          }
                          className="mt-0.5 w-full px-2 py-1 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[11px] text-slate-500">Node B</span>
                        <input
                          type="number"
                          min={0}
                          max={20}
                          value={gear.nodeB}
                          onChange={(e) =>
                            updateGear(gear.id, { nodeB: Math.max(0, Number(e.target.value)) })
                          }
                          className="mt-0.5 w-full px-2 py-1 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[11px] text-slate-500">Ratio (ωA/ωB)</span>
                        <input
                          type="number"
                          step="0.1"
                          min={0.1}
                          value={gear.ratio}
                          onChange={(e) =>
                            updateGear(gear.id, { ratio: Math.max(0.1, Number(e.target.value)) })
                          }
                          className="mt-0.5 w-full px-2 py-1 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded"
                        />
                      </label>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="block">
                        <span className="text-[11px] text-slate-500">Inertia A (kg·m²)</span>
                        <input
                          type="number"
                          step="0.001"
                          min={0}
                          value={gear.inertiaA}
                          onChange={(e) =>
                            updateGear(gear.id, { inertiaA: Math.max(0, Number(e.target.value)) })
                          }
                          className="mt-0.5 w-full px-2 py-1 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[11px] text-slate-500">Inertia B (kg·m²)</span>
                        <input
                          type="number"
                          step="0.001"
                          min={0}
                          value={gear.inertiaB}
                          onChange={(e) =>
                            updateGear(gear.id, { inertiaB: Math.max(0, Number(e.target.value)) })
                          }
                          className="mt-0.5 w-full px-2 py-1 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded"
                        />
                      </label>
                    </div>
                  </div>
                ))
              )}

              <button
                type="button"
                onClick={addGear}
                className="w-full py-2 px-3 text-xs font-medium text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-md inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Gear Stage
              </button>
            </>
          )}

          {section === 'global' && (
            <div className="space-y-3">
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Rated Shaft Speed (RPM)</span>
                <input
                  type="number"
                  step="50"
                  min={50}
                  max={20000}
                  value={model.ratedRpm}
                  onChange={(e) =>
                    onUpdateModel({ ...model, ratedRpm: Math.max(50, Number(e.target.value)) })
                  }
                  className="mt-1 w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded"
                />
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">Rayleigh α (1/s)</span>
                  <input
                    type="number"
                    step="0.05"
                    min={0}
                    value={model.rayleighAlpha}
                    onChange={(e) =>
                      onUpdateModel({
                        ...model,
                        rayleighAlpha: Math.max(0, Number(e.target.value)),
                      })
                    }
                    className="mt-1 w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">Rayleigh β (s)</span>
                  <input
                    type="number"
                    step="0.00005"
                    min={0}
                    value={model.rayleighBeta}
                    onChange={(e) =>
                      onUpdateModel({
                        ...model,
                        rayleighBeta: Math.max(0, Number(e.target.value)),
                      })
                    }
                    className="mt-1 w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded"
                  />
                </label>
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                System damping matrix C = C_element + α·M + β·K.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
