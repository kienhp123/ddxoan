import React from 'react';
import { AssembledSystem, ModalModeResult, TorsionalModel } from '../solver/types';

interface ShaftSchematicProps {
  model: TorsionalModel;
  system: AssembledSystem;
  activeMode?: ModalModeResult | null;
  selectedNode: number | null;
  selectedShaftId: string | null;
  onSelectNode: (node: number) => void;
  onSelectShaft: (shaftId: string) => void;
}

export const ShaftSchematic: React.FC<ShaftSchematicProps> = ({
  model,
  system,
  activeMode,
  selectedNode,
  selectedShaftId,
  onSelectNode,
  onSelectShaft,
}) => {
  const width = 920;
  const height = 220;
  const padX = 64;
  const centerY = activeMode ? 128 : 112;
  const nodeCount = Math.max(2, system.nodeCount);

  const nodeX = (n: number) => {
    if (nodeCount <= 1) return width / 2;
    return padX + (n / (nodeCount - 1)) * (width - 2 * padX);
  };

  // Scale disk radius by log inertia for clear visual hierarchy
  const maxInertia = Math.max(0.01, ...model.disks.map((d) => d.inertia));
  const diskHalfH = (inertia: number) => {
    const norm = Math.log10(1 + (inertia / maxInertia) * 9);
    return 20 + norm * 30;
  };

  const modePoints = activeMode
    ? activeMode.nodeShapes.map((val, idx) => ({
        x: nodeX(idx),
        y: centerY - val * 58,
        val,
        idx,
      }))
    : [];

  const modePath =
    modePoints.length > 0
      ? modePoints.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')
      : '';

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200 bg-slate-50/70">
        <div className="flex items-center gap-3 text-xs text-slate-600">
          <span className="font-semibold text-slate-900">Shaft-Line Finite Element Topology</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">
            {system.nodeCount} Nodes / {system.dofCount} Independent DOFs
          </span>
          {activeMode && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-sky-700 font-medium">
                Mode {activeMode.modeIndex}:{' '}
                {activeMode.isRigidBody ? '0.00 Hz (Rigid Body)' : `${activeMode.frequencyHz.toFixed(2)} Hz`}
              </span>
            </>
          )}
        </div>
        <span className="text-xs text-slate-500">Click node or shaft to inspect</span>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-[210px] min-w-[640px] select-none"
          role="img"
          aria-label="Torsional shaft-line finite element schematic"
        >
          {/* Coordinate centerline */}
          <line
            x1={28}
            y1={centerY}
            x2={width - 28}
            y2={centerY}
            stroke="#CBD5E1"
            strokeWidth="1"
            strokeDasharray="6 4"
          />

          {/* Zero-amplitude baseline when eigenmode overlay is active */}
          {activeMode && (
            <text x={14} y={centerY - 62} className="fill-sky-700 text-[10px] font-mono">
              +1.0 φ
            </text>
          )}
          {activeMode && (
            <text x={14} y={centerY + 66} className="fill-sky-700 text-[10px] font-mono">
              -1.0 φ
            </text>
          )}

          {/* Shaft elements */}
          {system.shaftProperties.map((shaft) => {
            const x1 = nodeX(shaft.nodeLeft);
            const x2 = nodeX(shaft.nodeRight);
            const minX = Math.min(x1, x2);
            const span = Math.max(20, Math.abs(x2 - x1));
            const rawShaft = model.shafts.find((s) => s.id === shaft.id);
            const isDatasheet = rawShaft?.mode === 'datasheet';
            const dia = rawShaft ? rawShaft.outerDiameter : 0.04;
            const halfThick = isDatasheet ? 9 : Math.max(6, Math.min(16, dia * 160));
            const isSelected = selectedShaftId === shaft.id;

            return (
              <g
                key={shaft.id}
                onClick={() => onSelectShaft(shaft.id)}
                className="cursor-pointer"
              >
                <rect
                  x={minX}
                  y={centerY - halfThick}
                  width={span}
                  height={halfThick * 2}
                  rx={2}
                  fill={isSelected ? '#E0F2FE' : isDatasheet ? '#F1F5F9' : '#E2E8F0'}
                  stroke={isSelected ? '#0284C7' : '#64748B'}
                  strokeWidth={isSelected ? 1.75 : 1.1}
                />
                {isDatasheet && (
                  <line
                    x1={minX + 6}
                    y1={centerY}
                    x2={minX + span - 6}
                    y2={centerY}
                    stroke="#64748B"
                    strokeWidth="1"
                    strokeDasharray="2 2"
                  />
                )}
                <text
                  x={minX + span / 2}
                  y={centerY + halfThick + 16}
                  textAnchor="middle"
                  className="fill-slate-600 text-[10px] font-mono"
                >
                  k={(shaft.stiffness / 1000).toFixed(1)} kN·m/rad
                </text>
              </g>
            );
          })}

          {/* Gear stages */}
          {model.gears.map((gear) => {
            const xa = nodeX(gear.nodeA);
            const xb = nodeX(gear.nodeB);
            const midX = (xa + xb) / 2;
            return (
              <g key={gear.id}>
                <line
                  x1={xa}
                  y1={centerY}
                  x2={xb}
                  y2={centerY}
                  stroke="#D97706"
                  strokeWidth="1.5"
                  strokeDasharray="3 3"
                />
                <rect
                  x={xa - 7}
                  y={centerY - 22}
                  width={14}
                  height={44}
                  rx={2}
                  fill="#FEF3C7"
                  stroke="#D97706"
                  strokeWidth="1.2"
                />
                <rect
                  x={xb - 9}
                  y={centerY - 34}
                  width={18}
                  height={68}
                  rx={2}
                  fill="#FEF3C7"
                  stroke="#D97706"
                  strokeWidth="1.2"
                />
                <text
                  x={midX}
                  y={centerY - 40}
                  textAnchor="middle"
                  className="fill-amber-700 text-[10px] font-mono font-semibold"
                >
                  u={gear.ratio.toFixed(2)}:1
                </text>
              </g>
            );
          })}

          {/* Lumped Disks */}
          {model.disks.map((disk) => {
            const x = nodeX(disk.node);
            const hh = diskHalfH(disk.inertia);
            const isSelected = selectedNode === disk.node;
            return (
              <g
                key={disk.id}
                onClick={() => onSelectNode(disk.node)}
                className="cursor-pointer"
              >
                <rect
                  x={x - 10}
                  y={centerY - hh}
                  width={20}
                  height={hh * 2}
                  rx={3}
                  fill={isSelected ? '#BAE6FD' : '#CBD5E1'}
                  stroke={isSelected ? '#0284C7' : '#334155'}
                  strokeWidth={isSelected ? 1.8 : 1.2}
                />
                <text
                  x={x}
                  y={centerY - hh - 7}
                  textAnchor="middle"
                  className="fill-slate-700 text-[10px] font-mono"
                >
                  I={disk.inertia.toFixed(disk.inertia < 0.1 ? 3 : 1)}
                </text>
              </g>
            );
          })}

          {/* Mode shape overlay curve */}
          {activeMode && modePoints.length > 0 && (
            <g>
              <path
                d={modePath}
                fill="none"
                stroke="#0284C7"
                strokeWidth="2.2"
              />
              {modePoints.map((pt) => (
                <g key={`mode-pt-${pt.idx}`}>
                  <line
                    x1={pt.x}
                    y1={centerY}
                    x2={pt.x}
                    y2={pt.y}
                    stroke="#0284C7"
                    strokeWidth="1"
                    strokeOpacity="0.45"
                  />
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={4}
                    fill="#FFFFFF"
                    stroke="#0284C7"
                    strokeWidth="2"
                  />
                </g>
              ))}
            </g>
          )}

          {/* Node markers & indices */}
          {Array.from({ length: nodeCount }, (_, n) => {
            const x = nodeX(n);
            const isSelected = selectedNode === n;
            return (
              <g
                key={`node-${n}`}
                onClick={() => onSelectNode(n)}
                className="cursor-pointer"
              >
                <circle
                  cx={x}
                  cy={centerY}
                  r={isSelected ? 6 : 4.5}
                  fill={isSelected ? '#0284C7' : '#0F172A'}
                  stroke="#FFFFFF"
                  strokeWidth="1.5"
                />
                <text
                  x={x}
                  y={height - 14}
                  textAnchor="middle"
                  className={`text-[11px] font-mono font-semibold ${
                    isSelected ? 'fill-sky-700' : 'fill-slate-700'
                  }`}
                >
                  N{n}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};
