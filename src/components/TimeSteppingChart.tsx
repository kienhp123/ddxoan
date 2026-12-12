import React, { useState } from 'react';
import { TimeSteppingPoint, TimeSteppingResult } from '../solver/types';

interface TimeSteppingChartProps {
  result: TimeSteppingResult;
  responseNode: number;
  responseShaftName: string;
}

export const TimeSteppingChart: React.FC<TimeSteppingChartProps> = ({
  result,
  responseNode,
  responseShaftName,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const points = result.points;
  if (points.length === 0) return null;

  const tMin = points[0].timeSec;
  const tMax = points[points.length - 1].timeSec;

  const torqueAbsMax = Math.max(
    1,
    ...points.map((p) => Math.max(Math.abs(p.shaftTorqueNm), Math.abs(p.excitationTorqueNm)))
  ) * 1.15;
  const twistAbsMax = Math.max(0.01, ...points.map((p) => Math.abs(p.twistDeg))) * 1.15;

  const width = 920;
  const height = 310;
  const margin = { top: 22, right: 70, bottom: 44, left: 66 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;

  const xScale = (t: number) => margin.left + ((t - tMin) / Math.max(1e-6, tMax - tMin)) * plotW;
  const yTorqueScale = (val: number) => margin.top + plotH / 2 - (val / torqueAbsMax) * (plotH / 2);
  const yTwistScale = (val: number) => margin.top + plotH / 2 - (val / twistAbsMax) * (plotH / 2);

  const shaftTorquePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xScale(p.timeSec).toFixed(1)} ${yTorqueScale(p.shaftTorqueNm).toFixed(1)}`)
    .join(' ');

  const inputTorquePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xScale(p.timeSec).toFixed(1)} ${yTorqueScale(p.excitationTorqueNm).toFixed(1)}`)
    .join(' ');

  const twistPath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xScale(p.timeSec).toFixed(1)} ${yTwistScale(p.twistDeg).toFixed(1)}`)
    .join(' ');

  const hovered: TimeSteppingPoint | null =
    hoverIdx !== null && points[hoverIdx] ? points[hoverIdx] : null;

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-4">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Newmark-Beta Transient Time-Stepping Simulation
          </h3>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            Shaft Torque ({responseShaftName}) · Relative Twist (Node N{responseNode} vs N0)
          </p>
        </div>

        <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
          <span className="flex items-center gap-1.5 text-sky-700">
            <span className="inline-block w-3 h-0.5 bg-sky-600" />
            Shaft Torque
          </span>
          <span className="flex items-center gap-1.5 text-slate-500">
            <span className="inline-block w-3 h-0.5 border-t border-dashed border-slate-400" />
            Applied Torque
          </span>
          <span className="flex items-center gap-1.5 text-amber-700">
            <span className="inline-block w-3 h-0.5 bg-amber-600" />
            Relative Twist
          </span>
          {hovered && (
            <span className="bg-slate-100 text-slate-800 px-2.5 py-1 rounded">
              t={hovered.timeSec.toFixed(3)}s · {hovered.shaftTorqueNm.toFixed(1)} N·m ·{' '}
              {hovered.twistDeg.toFixed(3)}°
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
          const frac = Math.max(0, Math.min(1, (relX - margin.left) / plotW));
          setHoverIdx(Math.round(frac * (points.length - 1)));
        }}
        onMouseLeave={() => setHoverIdx(null)}
      >
        {[-1, -0.5, 0, 0.5, 1].map((frac) => {
          const y = margin.top + plotH / 2 - frac * (plotH / 2);
          const torqueVal = frac * torqueAbsMax;
          const twistVal = frac * twistAbsMax;
          return (
            <g key={frac}>
              <line
                x1={margin.left}
                y1={y}
                x2={width - margin.right}
                y2={y}
                stroke={frac === 0 ? '#94A3B8' : '#E2E8F0'}
                strokeWidth={frac === 0 ? 1.2 : 1}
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
                {twistVal.toFixed(2)}°
              </text>
            </g>
          );
        })}

        {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
          const t = tMin + frac * (tMax - tMin);
          const x = xScale(t);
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
                {t.toFixed(2)} s
              </text>
            </g>
          );
        })}

        <path
          d={inputTorquePath}
          fill="none"
          stroke="#94A3B8"
          strokeWidth="1.2"
          strokeDasharray="4 3"
        />
        <path d={shaftTorquePath} fill="none" stroke="#0284C7" strokeWidth="2.1" />
        <path d={twistPath} fill="none" stroke="#D97706" strokeWidth="1.6" />

        {hovered && (
          <g>
            <line
              x1={xScale(hovered.timeSec)}
              y1={margin.top}
              x2={xScale(hovered.timeSec)}
              y2={height - margin.bottom}
              stroke="#475569"
              strokeWidth="1"
            />
            <circle
              cx={xScale(hovered.timeSec)}
              cy={yTorqueScale(hovered.shaftTorqueNm)}
              r={4}
              fill="#0284C7"
              stroke="#FFFFFF"
              strokeWidth="1.5"
            />
            <circle
              cx={xScale(hovered.timeSec)}
              cy={yTwistScale(hovered.twistDeg)}
              r={4}
              fill="#D97706"
              stroke="#FFFFFF"
              strokeWidth="1.5"
            />
          </g>
        )}

        <text
          x={width / 2}
          y={height - 6}
          textAnchor="middle"
          className="fill-slate-600 text-[11px]"
        >
          Simulation Time (s)
        </text>
        <text
          x={16}
          y={height / 2}
          textAnchor="middle"
          transform={`rotate(-90 16 ${height / 2})`}
          className="fill-sky-700 text-[11px]"
        >
          Torque (N·m)
        </text>
        <text
          x={width - 14}
          y={height / 2}
          textAnchor="middle"
          transform={`rotate(90 ${width - 14} ${height / 2})`}
          className="fill-amber-700 text-[11px]"
        >
          Relative Twist (deg)
        </text>
      </svg>
    </div>
  );
};
