import React from 'react';
import { EmptyState } from '../kit.jsx';

// Plain SVG, real data only. Each chart keeps a screen-reader table with the exact values.
function Figure({ title, unit, data, minimum = 1, children }) {
  return (
    <figure className="ap-chart">
      <figcaption>
        <strong>{title}</strong>
        <span>{unit}</span>
      </figcaption>
      {data.length < minimum || !data.some((d) => d.value > 0) ? (
        <EmptyState title="Not enough data yet" />
      ) : (
        <>
          {children}
          <table className="ap-sr">
            <caption>{title}</caption>
            <tbody>
              {data.map((d) => (
                <tr key={d.name}>
                  <th scope="row">{d.name}</th>
                  <td>{d.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </figure>
  );
}

const points = (data, width, height, pad) => {
  const max = Math.max(1, ...data.map((d) => d.value));
  return data.map((d, i) => [
    pad + (i * (width - pad * 2)) / Math.max(1, data.length - 1),
    height - pad - (d.value / max) * (height - pad * 2),
  ]);
};

export function Sparkline({ data }) {
  if (data.length < 2) return null;
  return (
    <svg className="ap-spark" viewBox="0 0 100 28" aria-hidden="true" preserveAspectRatio="none">
      <polyline points={points(data, 100, 28, 2).join(' ')} />
    </svg>
  );
}

export function AreaChart({ title, unit, data }) {
  const xy = points(data, 600, 200, 28),
    max = Math.max(1, ...data.map((d) => d.value));
  return (
    <Figure title={title} unit={unit} data={data} minimum={2}>
      <svg viewBox="0 0 600 200" role="img" aria-label={`${title}, ${unit}`}>
        <line className="ap-axis" x1="28" y1="172" x2="572" y2="172" />
        <text x="4" y="32">
          {max}
        </text>
        <text x="12" y="176">
          0
        </text>
        {xy.length > 1 && (
          <>
            <path
              className="ap-area"
              d={`M${xy[0][0]},172 L${xy.join(' L')} L${xy.at(-1)[0]},172Z`}
            />
            <polyline className="ap-line" points={xy.join(' ')} />
          </>
        )}
        {xy.map(([x, y], i) => (
          <circle key={data[i].name} cx={x} cy={y} r="4">
            <title>{`${data[i].name}: ${data[i].value}`}</title>
          </circle>
        ))}
        <text x="28" y="192">
          {data[0]?.name}
        </text>
        <text x="572" y="192" textAnchor="end">
          {data.at(-1)?.name}
        </text>
      </svg>
    </Figure>
  );
}

export function BarChart({ title, unit, data }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <Figure title={title} unit={unit} data={data}>
      <ul className="ap-bars" aria-hidden="true">
        {data.map((d) => (
          <li key={d.name} title={`${d.name}: ${d.value}`}>
            <span>{d.name}</span>
            <i>
              <b className={`ap-fill-${d.level}`} style={{ width: `${(d.value / max) * 100}%` }} />
            </i>
            <strong>{d.value}</strong>
          </li>
        ))}
      </ul>
    </Figure>
  );
}

export function Donut({ title, unit, data }) {
  const total = data.reduce((sum, d) => sum + d.value, 0);
  let offset = 25;
  return (
    <Figure title={title} unit={unit} data={data}>
      <div className="ap-donut">
        <svg viewBox="0 0 42 42" role="img" aria-label={`${title}: ${total} in total`}>
          {data
            .filter((d) => d.value)
            .map((d) => {
              const share = (d.value / total) * 100,
                start = offset;
              offset -= share;
              return (
                <circle
                  key={d.name}
                  className={`ap-stroke-${d.level}`}
                  cx="21"
                  cy="21"
                  r="15.915"
                  strokeDasharray={`${share} ${100 - share}`}
                  strokeDashoffset={start}
                >
                  <title>{`${d.name}: ${d.value}`}</title>
                </circle>
              );
            })}
          <text x="21" y="23" textAnchor="middle">
            {total}
          </text>
        </svg>
        <ul>
          {data.map((d) => (
            <li key={d.name}>
              <i className={`ap-fill-${d.level}`} />
              <span>{d.name}</span>
              <strong>{d.value}</strong>
            </li>
          ))}
        </ul>
      </div>
    </Figure>
  );
}
