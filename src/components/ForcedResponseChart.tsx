import React, { useState } from 'react';
import { ForcedResponsePoint, ForcedResponseResult } from '../solver/types';

interface ForcedResponseChartProps {
  result: ForcedResponseResult;
  responseNode: number;
  responseShaftName: string;
}

export const ForcedResponseChart: React.FC<ForcedResponseChartProps> = ({
  result,
  responseNode,
  responseShaftName,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const points = result.points;
  if (points.length === 0) return null;

  const fMin = points[0].freqHz;
  const fMax = points[points.length - 1].freqHz;
  const maxAmp = Math.max(1e-4, ...points.map((p) => p.angularAmplitudeDeg)) * 1.12;
  const maxTorque = Math.max(1, ...points.map((p) => p.shaftTorqueNm)) * 1.12;

  const width = 920;
  const height = 310;
  const margin = { top: 22, right: 72, bottom: 44, left: 66 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;

  const xScale = (f: number) => margin.left + ((f - fMin) / Math.max(1e-6, fMax - fMin)) * plotW;
  const yAmpScale = (a: number) => margin.top + plotH - (a / maxAmp) * plotH;
  const yTorqueScale = (t: number) => margin.top + plotH - (t / maxTorque) * plotH;

  const torquePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xScale(p.freqHz).toFixed(1)} ${yTorqueScale(p.shaftTorqueNm).toFixed(1)}`)
    .join(' ');

  const ampPath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xScale(p.freqHz).toFixed(1)} ${yAmpScale(p.angularAmplitudeDeg).toFixed(1)}`)
    .join(' ');

  const hovered: ForcedResponsePoint | null =
    hoverIdx !== null && points[hoverIdx] ? points[hoverIdx] : null;

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-4">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Harmonic Forced Response Sweep (FRF)
          </h3>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            Shaft Torque ({responseShaftName}) · Angular Amplitude (Node N{responseNode})
          </p>
        </div>

        <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
          <span className="flex items-center gap-1.5 text-sky-700">
            <span className="inline-block w-3 h-0.5 bg-sky-600" />
            Vibratory Torque (N·m)
          </span>
          <span className="flex items-center gap-1.5 text-amber-700">
            <span className="inline-block w-3 h-0.5 border-t-2 border-dashed border-amber-600" />
            Twist Amplitude (deg)
          </span>
          {hovered && (
            <span className="bg-slate-100 text-slate-800 px-2.5 py-1 rounded">
              {hovered.freqHz.toFixed(1)} Hz · {hovered.shaftTorqueNm.toFixed(1)} N·m ·{' '}
              {hovered.angularAmplitudeDeg.toFixed(3)}°
            </span>
          )}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-[290px] cursor-crosshair"
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = ((e.clientX - rect.left) / rect.width) * width;
          const t = Math.max(0, Math.min(1, (relX - margin.left) / plotW));
          setHoverIdx(Math.round(t * (points.length - 1)));
        }}
        onMouseLeave={() => setHoverIdx(null)}
      >
        {/* Horizontal grid */}
        {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
          const y = margin.top + plotH - frac * plotH;
          const torqueVal = frac * maxTorque;
          const ampVal = frac * maxAmp;
          return (
            <g key={frac}>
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
                className="fill-sky-700 text-[10px] font-mono tabular-nums"
              >
                {torqueVal.toFixed(0)}
              </text>
              <text
                x={width - margin.right + 8}
                y={y + 3}
                textAnchor="start"
                className="fill-amber-700 text-[10px] font-mono tabular-nums"
              >
                {ampVal.toFixed(2)}°
              </text>
            </g>
          );
        })}

        {/* Vertical grid */}
        {[0, 0.2, 0.4, 0.6, 0.8, 1].map((frac) => {
          const freq = fMin + frac * (fMax - fMin);
          const x = xScale(freq);
          return (
            <g key={frac}>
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
                y={height - margin.bottom + 15}
                textAnchor="middle"
                className="fill-slate-500 text-[10px] font-mono tabular-nums"
              >
                {freq.toFixed(0)} Hz
              </text>
            </g>
          );
        })}

        {/* Curves */}
        <path d={torquePath} fill="none" stroke="#0284C7" strokeWidth="2.2" />
        <path
          d={ampPath}
          fill="none"
          stroke="#D97706"
          strokeWidth="1.8"
          strokeDasharray="5 3"
        />

        {/* Hover crosshair */}
        {hovered && (
          <g>
            <line
              x1={xScale(hovered.freqHz)}
              y1={margin.top}
              x2={xScale(hovered.freqHz)}
              y2={height - margin.bottom}
              stroke="#475569"
              strokeWidth="1"
            />
            <circle
              cx={xScale(hovered.freqHz)}
              cy={yTorqueScale(hovered.shaftTorqueNm)}
              r={4}
              fill="#0284C7"
              stroke="#FFFFFF"
              strokeWidth="1.5"
            />
            <circle
              cx={xScale(hovered.freqHz)}
              cy={yAmpScale(hovered.angularAmplitudeDeg)}
              r={4}
              fill="#D97706"
              stroke="#FFFFFF"
              strokeWidth="1.5"
            />
          </g>
        )}

        {/* Axis Titles */}
        <text
          x={width / 2}
          y={height - 6}
          textAnchor="middle"
          className="fill-slate-600 text-[11px]"
        >
          Excitation Frequency (Hz)
        </text>
        <text
          x={16}
          y={height / 2}
          textAnchor="middle"
          transform={`rotate(-90 16 ${height / 2})`}
          className="fill-sky-700 text-[11px]"
        >
          Vibratory Torque (N·m)
        </text>
        <text
          x={width - 14}
          y={height / 2}
          textAnchor="middle"
          transform={`rotate(90 ${width - 14} ${height / 2})`}
          className="fill-amber-700 text-[11px]"
        >
          Angular Amplitude (deg)
        </text>
      </svg>
    </div>
  );
};
