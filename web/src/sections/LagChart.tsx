import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { monthAdd, monthName, percent, useWidth, type Site } from '../data';

const MARGIN = { top: 18, right: 14, bottom: 28, left: 40 };

export default function LagChart({ site }: { site: Site }) {
  const { market, fits, best } = site.lag;
  const [ref, width] = useWidth<HTMLDivElement>();
  const [shift, setShift] = useState(0);
  const [hover, setHover] = useState<number>();
  const drag = useRef<{ x: number; shift: number }>(undefined);
  const tween = useRef(0);

  const months = useMemo(() => Object.keys(market).sort(), [market]);
  const height = Math.max(280, Math.min(370, width * 0.38));
  const inner = { w: width - MARGIN.left - MARGIN.right, h: height - MARGIN.top - MARGIN.bottom };
  const step = inner.w / (months.length - 1);

  const shadow = months.map((month) => site.official[monthAdd(month, shift)]);
  const top = Math.ceil(Math.max(...Object.values(market), ...Object.values(site.official)) / 4) * 4;
  const x = (index: number) => MARGIN.left + index * step;
  const y = (value: number) => MARGIN.top + inner.h * (1 - value / top);

  const path = (values: (number | undefined)[]) => {
    let previous = -3;
    return values
      .map((value, index) => {
        if (value === undefined) return '';
        // a single month with no published index is bridged, a longer hole breaks the line
        const command = `${index - previous <= 2 ? 'L' : 'M'}${x(index).toFixed(1)},${y(value).toFixed(1)}`;
        previous = index;
        return command;
      })
      .join('');
  };

  const lastShadow = shadow.reduce((last, value, index) => (value === undefined ? last : index), 0);
  const unpublished = months.length - 1 - lastShadow;

  useEffect(() => () => cancelAnimationFrame(tween.current), []);

  const glide = (target: number) => {
    cancelAnimationFrame(tween.current);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return setShift(target);
    const from = shift;
    const start = performance.now();
    const frame = (now: number) => {
      const t = Math.min(1, (now - start) / 1100);
      setShift(Math.round(from + (target - from) * (1 - (1 - t) ** 3)));
      if (t < 1) tween.current = requestAnimationFrame(frame);
    };
    tween.current = requestAnimationFrame(frame);
  };

  const down = (event: PointerEvent<SVGSVGElement>) => {
    cancelAnimationFrame(tween.current);
    drag.current = { x: event.clientX, shift };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const move = (event: PointerEvent<SVGSVGElement>) => {
    if (drag.current) {
      const moved = Math.round((drag.current.x - event.clientX) / step);
      setShift(Math.max(0, Math.min(fits.length - 1, drag.current.shift + moved)));
    }
    const left = event.currentTarget.getBoundingClientRect().left;
    const index = Math.round((event.clientX - left - MARGIN.left) / step);
    setHover(index >= 0 && index < months.length ? index : undefined);
  };

  const at = hover ?? months.length - 1;
  const fit = fits[shift];

  return (
    <figure className="lag">
      <div className="lag-bar">
        <ul className="legend">
          <li><i className="key sun" />Asking rent, Zillow <b>{percent(market[months[at]])}</b></li>
          <li>
            <i className="key shade" />Official CPI rent, BLS{' '}
            <b>{shadow[at] === undefined ? 'not published yet' : percent(shadow[at]!)}</b>
          </li>
        </ul>
        <p className="lag-month">
          {monthName(months[at])}
          {shift > 0 && <span> (official figure for {monthName(monthAdd(months[at], shift))})</span>}
        </p>
      </div>
      <div ref={ref}>
        <svg
          width={width}
          height={height}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={() => (drag.current = undefined)}
          onPointerCancel={() => (drag.current = undefined)}
          onPointerLeave={() => setHover(undefined)}
          role="img"
          aria-label={`Yearly change in asking rent and in official CPI rent. The official line is moved back ${shift} months.`}
        >
          <defs>
            <filter id="soft" x="-5%" y="-20%" width="110%" height="160%">
              <feGaussianBlur stdDeviation="7" />
            </filter>
          </defs>
          {unpublished > 0 && (
            <g>
              <rect className="unknown" x={x(lastShadow)} y={MARGIN.top} width={unpublished * step} height={inner.h} />
              {unpublished * step > 70 && (
                <text className="unknown-label" x={x(lastShadow) + (unpublished * step) / 2} y={MARGIN.top + 18}>
                  CPI not out yet
                </text>
              )}
            </g>
          )}
          {Array.from({ length: top / 4 + 1 }, (_, i) => i * 4).map((tick) => (
            <g key={tick}>
              <line className="grid" x1={MARGIN.left} x2={width - MARGIN.right} y1={y(tick)} y2={y(tick)} />
              <text className="tick" x={MARGIN.left - 8} y={y(tick) + 4} textAnchor="end">{tick}%</text>
            </g>
          ))}
          {months.map((month, index) =>
            month.endsWith('-01') && (width > 620 || Number(month.slice(0, 4)) % 2 === 0) ? (
              <text key={month} className="tick" x={x(index)} y={height - 8} textAnchor="middle">
                {month.slice(0, 4)}
              </text>
            ) : null,
          )}
          <path className="cast" d={path(shadow)} transform="translate(5 14)" filter="url(#soft)" />
          <path className="line shade" d={path(shadow)} />
          <path className="line sun" d={path(months.map((month) => market[month]))} />
          {hover !== undefined && (
            <g>
              <line className="cursor" x1={x(hover)} x2={x(hover)} y1={MARGIN.top} y2={MARGIN.top + inner.h} />
              <circle className="dot sun" cx={x(hover)} cy={y(market[months[hover]])} r="5" />
              {shadow[hover] !== undefined && <circle className="dot shade" cx={x(hover)} cy={y(shadow[hover]!)} r="5" />}
            </g>
          )}
        </svg>
      </div>
      <div className="lag-controls">
        <label>
          <span>Move the official line back</span>
          <input
            type="range"
            min="0"
            max={fits.length - 1}
            value={shift}
            onChange={(event) => {
              cancelAnimationFrame(tween.current);
              setShift(Number(event.target.value));
            }}
          />
        </label>
        <dl>
          <div><dt>Months moved</dt><dd>{shift}</dd></div>
          <div><dt>Correlation</dt><dd>{fit.r.toFixed(2)}</dd></div>
        </dl>
        <button type="button" onClick={() => glide(shift === best ? 0 : best)}>
          {shift === best ? 'Put it back' : 'Line them up'}
        </button>
      </div>
      <figcaption>
        Change from the same month a year earlier, United States. A correlation of 1.00 would be a perfect match. One
        large swing, 2021 to 2023, drives most of the fit, and a match in past data is not a forecast. BLS
        published no October 2025 index, so the line is drawn straight across that month.
      </figcaption>
    </figure>
  );
}
