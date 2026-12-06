import React, { useEffect, useId, useRef, useState } from 'react';
import { useCount, useReducedMotion } from '../motion.js';
export function ProgressRing({ value, label = 'Profile strength' }) {
  const number = useCount(value),
    radius = 42,
    circumference = 2 * Math.PI * radius;
  return (
    <div className="spm-ring" role="img" aria-label={`${label}: ${value}%`}>
      <svg viewBox="0 0 112 112" aria-hidden="true">
        <circle cx="56" cy="56" r={radius} className="spm-ring-track" />
        <circle
          cx="56"
          cy="56"
          r={radius}
          className="spm-ring-value"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - value / 100)}
          style={{ '--ring-start': circumference }}
        />
      </svg>
      <strong aria-hidden="true">
        {number}
        <small>%</small>
      </strong>
    </div>
  );
}
export function BarChart({ title, items, maxValue, valueLabel = 'Applications' }) {
  const ref = useRef(null),
    id = useId(),
    reduced = useReducedMotion();
  const [width, setWidth] = useState(600),
    [animate, setAnimate] = useState(true);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.max(240, entry.contentRect.width)),
    );
    observer.observe(ref.current);
    const timer = setTimeout(() => setAnimate(false), 850);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
    };
  }, []);
  const height = 250,
    left = 38,
    top = 20,
    bottom = 48,
    plotHeight = height - top - bottom,
    plotWidth = width - left - 12;
  const max = maxValue || Math.max(4, Math.ceil(Math.max(0, ...items.map((x) => x.value)) / 4) * 4),
    step = plotWidth / Math.max(1, items.length),
    tickCount = Math.min(items.length, Math.max(2, Math.floor(plotWidth / 88))),
    tickIndices = new Set(Array.from({ length: tickCount }, (_, i) => Math.round(i * (items.length - 1) / Math.max(1, tickCount - 1))));
  return (
    <div className="spm-chart" ref={ref}>
      <svg
        width="100%"
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-labelledby={id}
      >
        <title id={id}>
          {title}; {valueLabel.toLowerCase()} by date. Exact values are in the adjacent accessible
          table.
        </title>
        {[0, 1, 2, 3, 4].map((t) => {
          const y = top + plotHeight * (1 - t / 4);
          return (
            <g key={t}>
              <line x1={left} x2={width - 12} y1={y} y2={y} className="spm-gridline" />
              <text x={left - 10} y={y + 4} textAnchor="end">
                {(max * t) / 4}
              </text>
            </g>
          );
        })}
        <line x1={left} x2={left} y1={top} y2={top + plotHeight} className="spm-axis" />
        {items.map((item, i) => {
          const barHeight = Math.max(0, (item.value / max) * plotHeight),
            x = left + i * step + step * 0.18;
          return (
            <g key={item.key || item.label}>
              <rect
                className={
                  animate && !reduced ? 'spm-chart-bar spm-chart-animate' : 'spm-chart-bar'
                }
                x={x}
                y={top + plotHeight - barHeight}
                width={Math.max(1, step * 0.64)}
                height={barHeight}
                rx="3"
              >
                <title>
                  {item.fullLabel || item.label}: {item.value}
                </title>
              </rect>
              {tickIndices.has(i) && (
                <text x={x + step * 0.32} y={height - 25} textAnchor="middle">
                  {item.label}
                </text>
              )}
            </g>
          );
        })}
        <text x={left} y={height - 4}>
          {valueLabel} · UTC
        </text>
      </svg>
      <table className="spm-sr-only">
        <caption>{title} data</caption>
        <thead>
          <tr>
            <th scope="col">Date or item</th>
            <th scope="col">{valueLabel}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, i) => (
            <tr key={i}>
              <th scope="row">{item.fullLabel || item.label}</th>
              <td>{item.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
