import React, { useState } from 'react';
import { ModalAnalysisResult, ModalModeResult } from '../solver/types';

interface ModalChartsProps {
  modalResult: ModalAnalysisResult;
  selectedModeIndex: number;
  onSelectMode: (index: number) => void;
  ratedRpm: number;
  excitationOrders: number[];
}

export const ModalCharts: React.FC<ModalChartsProps> = ({
  modalResult,
  selectedModeIndex,
  onSelectMode,
  ratedRpm,
  excitationOrders,
}) => {
  const [hoverRpm, setHoverRpm] = useState<number | null>(null);

  const activeMode: ModalModeResult =
    modalResult.modes[selectedModeIndex] ?? modalResult.modes[0];

  const elasticModes = modalResult.modes.filter((m) => !m.isRigidBody);
  const maxModeHz = Math.max(
    50,
    ...elasticModes.map((m) => m.frequencyHz * 1.2)
  );
  const maxRpm = Math.max(1000, ratedRpm * 1.5);

  // Campbell diagram geometry
  const width = 560;
  const height = 280;
  const margin = { top: 20, right: 24, bottom: 42, left: 56 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;

  const xScale = (rpm: number) => margin.left + (rpm / maxRpm) * plotW;
  const yScale = (hz: number) => margin.top + plotH - Math.min(1, hz / maxModeHz) * plotH;

  // Mode shape bar/line plot geometry
  const mWidth = 420;
  const mHeight = 280;
  const mMargin = { top: 20, right: 20, bottom: 42, left: 48 };
  const mPlotW = mWidth - mMargin.left - mMargin.right;
  const mPlotH = mHeight - mMargin.top - mMargin.bottom;
  const nodeCount = activeMode ? activeMode.nodeShapes.length : 2;
  const mX = (idx: number) =>
    mMargin.left + (nodeCount > 1 ? (idx / (nodeCount - 1)) * mPlotW : mPlotW / 2);
  const mY = (val: number) => mMargin.top + mPlotH / 2 - val * (mPlotH / 2) * 0.85;

  // Critical speed crossings (RPM where order * rpm / 60 == freqHz)
  const crossings: Array<{ modeIndex: number; order: number; rpm: number; hz: number }> = [];
  for (const mode of elasticModes) {
    for (const order of excitationOrders) {
      if (order <= 0) continue;
      const critRpm = (mode.frequencyHz * 60) / order;
      if (critRpm >= 0 && critRpm <= maxRpm) {
        crossings.push({
          modeIndex: mode.modeIndex,
          order,
          rpm: critRpm,
          hz: mode.frequencyHz,
        });
      }
    }
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
      {/* Mode Shape Plot */}
      <div className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-4">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Eigenmode Shape — Mode {activeMode?.modeIndex ?? 0}
            </h3>
            <p className="text-xs text-slate-500 font-mono tabular-nums">
              {activeMode?.isRigidBody
                ? 'Rigid Body Rotation · 0.00 Hz'
                : `${activeMode?.frequencyHz.toFixed(2)} Hz · ${activeMode?.cpm.toFixed(0)} CPM · ζ=${(
                    (activeMode?.dampingRatio ?? 0) * 100
                  ).toFixed(2)}%`}
            </p>
          </div>
          <div className="flex items-center gap-1">
            {modalResult.modes.slice(0, 6).map((m) => (
              <button
                key={m.modeIndex}
                type="button"
                onClick={() => onSelectMode(m.modeIndex)}
                className={`px-2 py-1 text-xs font-mono rounded border transition-colors whitespace-nowrap shrink-0 ${
                  m.modeIndex === activeMode?.modeIndex
                    ? 'bg-sky-600 text-white border-sky-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                M{m.modeIndex}
              </button>
            ))}
          </div>
        </div>

        <svg viewBox={`0 0 ${mWidth} ${mHeight}`} className="w-full h-[250px]">
          {/* Grid lines */}
          {[-1, -0.5, 0, 0.5, 1].map((tick) => {
            const y = mY(tick);
            return (
              <g key={tick}>
                <line
                  x1={mMargin.left}
                  y1={y}
                  x2={mWidth - mMargin.right}
                  y2={y}
                  stroke={tick === 0 ? '#94A3B8' : '#E2E8F0'}
                  strokeWidth={tick === 0 ? 1.2 : 1}
                  strokeDasharray={tick === 0 ? undefined : '3 3'}
                />
                <text
                  x={mMargin.left - 8}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-slate-500 text-[10px] font-mono tabular-nums"
                >
                  {tick.toFixed(1)}
                </text>
              </g>
            );
          })}

          {activeMode && (
            <>
              <path
                d={activeMode.nodeShapes
                  .map((v, i) => `${i === 0 ? 'M' : 'L'} ${mX(i).toFixed(1)} ${mY(v).toFixed(1)}`)
                  .join(' ')}
                fill="none"
                stroke="#0284C7"
                strokeWidth="2.4"
              />
              {activeMode.nodeShapes.map((v, i) => (
                <g key={i}>
                  <line
                    x1={mX(i)}
                    y1={mY(0)}
                    x2={mX(i)}
                    y2={mY(v)}
                    stroke="#0284C7"
                    strokeOpacity="0.3"
                    strokeWidth="1.5"
                  />
                  <circle
                    cx={mX(i)}
                    cy={mY(v)}
                    r={4.5}
                    fill="#FFFFFF"
                    stroke="#0284C7"
                    strokeWidth="2"
                  />
                  <text
                    x={mX(i)}
                    y={mHeight - 16}
                    textAnchor="middle"
                    className="fill-slate-600 text-[10px] font-mono"
                  >
                    N{i}
                  </text>
                  <text
                    x={mX(i)}
                    y={v >= 0 ? mY(v) - 9 : mY(v) + 15}
                    textAnchor="middle"
                    className="fill-slate-800 text-[10px] font-mono tabular-nums"
                  >
                    {v.toFixed(2)}
                  </text>
                </g>
              ))}
            </>
          )}

          <text
            x={mWidth / 2}
            y={mHeight - 2}
            textAnchor="middle"
            className="fill-slate-500 text-[10px]"
          >
            Finite Element Node Index
          </text>
        </svg>
      </div>

      {/* Campbell Diagram */}
      <div className="xl:col-span-7 bg-white border border-slate-200 rounded-lg p-4">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Campbell Diagram & Critical Speeds
            </h3>
            <p className="text-xs text-slate-500 font-mono tabular-nums">
              Rated Speed: {ratedRpm} RPM · Excitation Orders: {excitationOrders.map((o) => `${o}x`).join(', ')}
            </p>
          </div>
          {hoverRpm !== null && (
            <div className="text-xs font-mono tabular-nums text-slate-700 bg-slate-100 px-2.5 py-1 rounded">
              {hoverRpm.toFixed(0)} RPM ({(hoverRpm / 60).toFixed(1)} Hz 1x)
            </div>
          )}
        </div>

        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-[250px] cursor-crosshair"
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const relX = ((e.clientX - rect.left) / rect.width) * width;
            const clamped = Math.max(margin.left, Math.min(width - margin.right, relX));
            const rpm = ((clamped - margin.left) / plotW) * maxRpm;
            setHoverRpm(rpm);
          }}
          onMouseLeave={() => setHoverRpm(null)}
        >
          {/* Horizontal frequency grid */}
          {[0, 0.25, 0.5, 0.75, 1].map((f) => {
            const hz = f * maxModeHz;
            const y = yScale(hz);
            return (
              <g key={f}>
                <line
                  x1={margin.left}
                  y1={y}
                  x2={width - margin.right}
                  y2={y}
                  stroke="#E2E8F0"
                  strokeWidth="1"
                />
                <text
                  x={margin.left - 8}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-slate-500 text-[10px] font-mono tabular-nums"
                >
                  {hz.toFixed(0)}
                </text>
              </g>
            );
          })}

          {/* Vertical RPM grid */}
          {[0, 0.25, 0.5, 0.75, 1].map((f) => {
            const rpm = f * maxRpm;
            const x = xScale(rpm);
            return (
              <g key={f}>
                <line
                  x1={x}
                  y1={margin.top}
                  x2={x}
                  y2={height - margin.bottom}
                  stroke="#E2E8F0"
                  strokeWidth="1"
                />
                <text
                  x={x}
                  y={height - margin.bottom + 14}
                  textAnchor="middle"
                  className="fill-slate-500 text-[10px] font-mono tabular-nums"
                >
                  {rpm.toFixed(0)}
                </text>
              </g>
            );
          })}

          {/* Rated operating speed line */}
          <line
            x1={xScale(ratedRpm)}
            y1={margin.top}
            x2={xScale(ratedRpm)}
            y2={height - margin.bottom}
            stroke="#0F172A"
            strokeWidth="1.2"
            strokeDasharray="4 3"
          />
          <text
            x={xScale(ratedRpm) + 4}
            y={margin.top + 11}
            className="fill-slate-700 text-[10px] font-mono"
          >
            Rated
          </text>

          {/* Excitation order lines */}
          {excitationOrders.map((order) => {
            const endHz = (order * maxRpm) / 60;
            const clippedRpm = endHz > maxModeHz ? (maxModeHz * 60) / order : maxRpm;
            const clippedHz = Math.min(endHz, maxModeHz);
            return (
              <g key={order}>
                <line
                  x1={xScale(0)}
                  y1={yScale(0)}
                  x2={xScale(clippedRpm)}
                  y2={yScale(clippedHz)}
                  stroke="#94A3B8"
                  strokeWidth="1.1"
                  strokeDasharray="5 3"
                />
                <text
                  x={xScale(clippedRpm) - 4}
                  y={yScale(clippedHz) + 12}
                  textAnchor="end"
                  className="fill-slate-500 text-[9px] font-mono"
                >
                  {order}x
                </text>
              </g>
            );
          })}

          {/* Natural frequency horizontal lines */}
          {elasticModes.slice(0, 5).map((m) => {
            const y = yScale(m.frequencyHz);
            const isActive = m.modeIndex === activeMode?.modeIndex;
            return (
              <g key={m.modeIndex}>
                <line
                  x1={margin.left}
                  y1={y}
                  x2={width - margin.right}
                  y2={y}
                  stroke={isActive ? '#0284C7' : '#38BDF8'}
                  strokeWidth={isActive ? 2.2 : 1.3}
                />
                <text
                  x={margin.left + 6}
                  y={y - 4}
                  className={`text-[10px] font-mono ${
                    isActive ? 'fill-sky-700 font-semibold' : 'fill-slate-600'
                  }`}
                >
                  f{m.modeIndex}={m.frequencyHz.toFixed(1)} Hz
                </text>
              </g>
            );
          })}

          {/* Resonance crossing markers */}
          {crossings.map((c, idx) => (
            <circle
              key={`${c.modeIndex}-${c.order}-${idx}`}
              cx={xScale(c.rpm)}
              cy={yScale(c.hz)}
              r={4}
              fill="#F59E0B"
              stroke="#FFFFFF"
              strokeWidth="1.5"
            />
          ))}

          {/* Hover crosshair */}
          {hoverRpm !== null && (
            <line
              x1={xScale(hoverRpm)}
              y1={margin.top}
              x2={xScale(hoverRpm)}
              y2={height - margin.bottom}
              stroke="#0284C7"
              strokeWidth="1"
            />
          )}

          {/* Axis labels */}
          <text
            x={width / 2}
            y={height - 4}
            textAnchor="middle"
            className="fill-slate-600 text-[10px]"
          >
            Shaft Rotational Speed (RPM)
          </text>
          <text
            x={14}
            y={height / 2}
            textAnchor="middle"
            transform={`rotate(-90 14 ${height / 2})`}
            className="fill-slate-600 text-[10px]"
          >
            Frequency (Hz)
          </text>
        </svg>
      </div>
    </div>
  );
};
