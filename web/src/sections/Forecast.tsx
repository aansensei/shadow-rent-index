import { useState } from 'react';
import { dayName, monthAdd, monthName, percent, signed, useSeen, useWidth, type Site } from '../data';

const monthsBetween = (a: string, b: string) => {
  const [ya, ma] = a.split('-').map(Number);
  const [yb, mb] = b.split('-').map(Number);
  return (yb - ya) * 12 + mb - ma;
};

export default function Forecast({ site }: { site: Site }) {
  const { path, backtest, delay } = site.forecast;
  const [ref, width] = useWidth<HTMLDivElement>();
  const [seenRef, seen] = useSeen<SVGSVGElement>();
  const [at, setAt] = useState<number>();

  const last = Object.keys(site.official).sort().at(-1)!;
  const actual = Array.from({ length: 72 }, (_, i) => monthAdd(last, i - 71));
  const months = [...actual, ...path.map((p) => p.month)];
  const year = backtest.find((b) => b.horizon === 12)!;
  const points = path.map((p) => ({
    ...p,
    ahead: monthsBetween(last, p.month),
    low: p.value + year.low,
    high: p.value + year.high,
  }));
  const yearOut = points.find((p) => p.ahead === 12) ?? points.at(-1)!;

  const height = Math.max(260, Math.min(340, width * 0.36));
  const top = Math.ceil(Math.max(...actual.map((m) => site.official[m] ?? 0), yearOut.high) / 2) * 2;
  const x = (i: number) => 40 + (i * (width - 54)) / (months.length - 1);
  const y = (v: number) => 14 + (height - 42) * (1 - v / top);
  const start = actual.length - 1;
  const line = actual
    .map((m, i) => (site.official[m] === undefined ? '' : `${x(i)},${y(site.official[m])}`))
    .filter(Boolean);
  const ahead = [`${x(start)},${y(site.official[last])}`, ...points.map((p, i) => `${x(start + 1 + i)},${y(p.value)}`)];
  const yearX = x(months.indexOf(yearOut.month));
  const weak = x(start + 6) - x(start);
  const month = at === undefined ? yearOut.month : months[at];
  const predicted = points.find((p) => p.month === month);
  const worst = Math.max(...backtest.flatMap((b) => [b.model, b.naive]));
  const records = Object.entries(site.record);

  return (
    <section id="forecast" aria-labelledby="forecast-title">
      <h2 id="forecast-title">What the official figure does next</h2>
      <p className="lead">
        If the {delay} month delay holds, today's asking rents already describe next year's CPI rent. It was tested on
        the past before being shown.
      </p>
      <figure className="panel">
        <div className="forecast-head">
          <p className="big">{percent(predicted ? predicted.value : site.official[month] ?? yearOut.value)}</p>
          <p>
            <b>{monthName(month)}</b>
            <br />
            {predicted
              ? predicted.ahead === 12
                ? `Forecast yearly rise in CPI rent. 8 in 10 past misses would put it between ${percent(predicted.low)} and ${percent(predicted.high)}.`
                : predicted.ahead <= 6
                  ? 'The model says this, but at this distance "no change" did better in the test.'
                  : 'The model says this. Accuracy at this exact distance has not been tested.'

              : 'Published yearly rise in CPI rent.'}
          </p>
        </div>
        <div ref={ref}>
          <svg
            ref={seenRef}
            width={width}
            height={height}
            className={seen ? 'drawn' : ''}
            role="img"
            aria-label="CPI rent, published and forecast"
            onPointerMove={(e) => {
              const i = Math.round(((e.clientX - e.currentTarget.getBoundingClientRect().left - 40) / (width - 54)) * (months.length - 1));
              setAt(i >= 0 && i < months.length ? i : undefined);
            }}
            onPointerLeave={() => setAt(undefined)}
          >
            {Array.from({ length: top / 2 + 1 }, (_, i) => i * 2).map((tick) => (
              <g key={tick}>
                <line className="grid" x1="40" x2={width - 14} y1={y(tick)} y2={y(tick)} />
                <text className="tick" x="32" y={y(tick) + 4} textAnchor="end">{tick}%</text>
              </g>
            ))}
            {months.map((m, i) => (m.endsWith('-01') ? <text key={m} className="tick" x={x(i)} y={height - 6} textAnchor="middle">{m.slice(0, 4)}</text> : null))}
            <rect className="weak" x={x(start)} y="14" width={weak} height={height - 42} />
            {width > 620 && <text className="unknown-label" x={x(start) + weak / 2} y="28">weak</text>}
            <line className="band" x1={yearX} x2={yearX} y1={y(yearOut.high)} y2={y(Math.max(0, yearOut.low))} />
            <polyline className="line shade draw" pathLength="1" points={line.join(' ')} />
            <polyline className="ahead" points={ahead.join(' ')} />
            {at !== undefined && <line className="cursor" x1={x(at)} x2={x(at)} y1="14" y2={height - 28} />}
            <circle className="marker" r="6" style={{ transform: `translate(${x(months.indexOf(month))}px, ${y(predicted?.value ?? site.official[month] ?? yearOut.value)}px)` }} />
          </svg>
        </div>
      </figure>

      <h3>Did it work in the past?</h3>
      <p>
        Each forecast was made using only months up to its own date, then compared with what was published. The bar to
        beat is "no change". Average miss in percentage points, shorter is better.
      </p>
      <div className="backtest">
        {backtest.map((b) => (
          <div key={b.horizon}>
            <h4>{b.horizon} months ahead</h4>
            {([['Market model', b.model], ['No change', b.naive]] as const).map(([name, miss]) => (
              <p key={name} className={miss === Math.min(b.model, b.naive) ? 'best' : ''}>
                <span>{name}</span>
                <i style={{ width: seen ? `${(miss / worst) * 100}%` : 0 }} />
                <b>{miss.toFixed(2)}</b>
              </p>
            ))}
            <p className="muted">{b.n} test months</p>
          </div>
        ))}
      </div>
      <p>
        At 12 months the market model misses by {year.model.toFixed(2)} points against {year.naive.toFixed(2)} for no
        change. Closer in, no change wins and the model should not be trusted. Its average error at 12 months was{' '}
        {signed(year.bias).replace('%', ' points')} (below zero means it guessed too low).
      </p>
      <p className="muted">
        Root mean square error. Test months overlap, so they hold far less independent evidence than their count, and
        Zillow history is today's revised version, not what was on screen at the time.
      </p>
      {records.length > 0 && (
        <details>
          <summary>Forecasts on record, to be scored as CPI is published</summary>
          <div className="scroll">
            <table>
              <thead>
                <tr><th scope="col">Month</th><th scope="col">Recorded</th><th scope="col">Forecast</th><th scope="col">Range</th><th scope="col">Published</th></tr>
              </thead>
              <tbody>
                {records.map(([m, r]) => (
                  <tr key={m}>
                    <th scope="row">{monthName(m)}</th>
                    <td>{dayName(r.made)}</td>
                    <td>{percent(r.value)}</td>
                    <td>{percent(r.low)} to {percent(r.high)}</td>
                    <td>{site.official[m] === undefined ? 'not yet' : percent(site.official[m])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </section>
  );
}
