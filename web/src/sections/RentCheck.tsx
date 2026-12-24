import { useState } from 'react';
import { bedName, dayName, money, useWidth, type Site, type Unit } from '../data';

const AREAS: Record<string, (unit: Unit) => boolean> = {
  'All areas': () => true,
  Campus: (unit) => unit.area === 'Campus',
  Downtown: (unit) => unit.area === 'Downtown',
  'Everywhere else': (unit) => unit.area !== 'Campus' && unit.area !== 'Downtown',
};

const median = (sorted: number[]) => (sorted[(sorted.length - 1) >> 1] + sorted[sorted.length >> 1]) / 2;

export default function RentCheck({ site }: { site: Site }) {
  const [beds, setBeds] = useState(1);
  const [area, setArea] = useState('All areas');
  const [typed, setTyped] = useState('1400');
  const [open, setOpen] = useState<Unit>();
  const [ref, width] = useWidth<HTMLDivElement>(900);

  const units = site.listings.units
    .filter((u) => u.whole && Math.min(u.beds, 4) === beds && AREAS[area](u))
    .sort((a, b) => a.rent - b.rent);
  const rents = units.map((u) => u.rent);
  const mine = Number(typed);
  const below = rents.filter((r) => r < mine).length;
  const share = rents.length ? Math.round((below / rents.length) * 100) : 0;

  const values = mine > 0 ? [...rents, mine] : rents;
  const low = Math.floor(Math.min(...values) / 250) * 250;
  const high = Math.ceil(Math.max(...values) / 250) * 250 + (rents.length ? 0 : 250);
  const size = width < 600 ? 9 : 14;
  const x = (rent: number) => size + ((rent - low) / (high - low || 1)) * (width - size * 2);

  const stacks = new Map<number, number>();
  const dots = units.map((unit) => {
    const column = Math.round(x(unit.rent) / size);
    const level = stacks.get(column) ?? 0;
    stacks.set(column, level + 1);
    return { unit, column, level };
  });
  const tallest = Math.max(4, ...stacks.values());
  const height = tallest * size + 54;
  const floor = height - 28;
  const interval = [250, 500, 1000, 2000].find((i) => ((high - low) / i) * 60 < width) ?? 2000;

  return (
    <div className="check">
      <form onSubmit={(event) => event.preventDefault()}>
        <fieldset>
          <legend>Bedrooms</legend>
          <div className="segments">
            {[0, 1, 2, 3, 4].map((n) => (
              <button type="button" key={n} aria-pressed={beds === n} onClick={() => { setBeds(n); setOpen(undefined); }}>
                {n === 0 ? 'Studio' : n === 4 ? '4+' : n}
              </button>
            ))}
          </div>
        </fieldset>
        <label>
          Area
          <select value={area} onChange={(event) => { setArea(event.target.value); setOpen(undefined); }}>
            {Object.keys(AREAS).map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
        <label>
          Your monthly rent
          <span className="money">
            $
            <input inputMode="numeric" value={typed} onChange={(e) => setTyped(e.target.value.replace(/\D/g, '').slice(0, 5))} />
          </span>
        </label>
      </form>

      <p className="verdict" aria-live="polite">
        {!rents.length
          ? `No ${bedName(beds)} homes are listed in this area today.`
          : !mine
            ? `Type your rent to compare it with today's ${bedName(beds)} listings.`
            : `${money(mine)} is higher than ${share}% of the ${bedName(beds)} rents listed today.`}
      </p>
      {rents.length > 0 && <p className="muted">{rents.length} {rents.length === 1 ? 'home' : 'homes'}, middle asking rent {money(median(rents))}. Each dot is one home.</p>}

      <div ref={ref}>
        <svg width={width} height={height}>
          <line className="axis" x1="0" x2={width} y1={floor} y2={floor} />
          {Array.from({ length: Math.floor((high - low) / interval) + 1 }, (_, i) => low + i * interval).map((tick) => (
            <text key={tick} className="tick" x={x(tick)} y={height - 6} textAnchor="middle">{money(tick)}</text>
          ))}
          {dots.map(({ unit, column, level }) => (
            <circle
              key={unit.id}
              className={`home${mine && unit.rent < mine ? ' under' : ''}${open?.id === unit.id ? ' open' : ''}`}
              cx={column * size}
              cy={floor - size / 2 - 2 - level * size}
              r={size / 2 - 1}
              tabIndex={0}
              role="button"
              aria-label={`${money(unit.rent)}, ${unit.area}`}
              onClick={() => setOpen(unit)}
              onFocus={() => setOpen(unit)}
              onPointerEnter={() => setOpen(unit)}
            />
          ))}
          {mine > 0 && (
            <g className="mine" transform={`translate(${x(mine)} 0)`}>
              <line y1="18" y2={floor} />
              <text y="12" textAnchor={x(mine) < 50 ? 'start' : x(mine) > width - 50 ? 'end' : 'middle'}>Your rent</text>
            </g>
          )}
        </svg>
      </div>

      <p className="unit">
        {open ? (
          <>
            <b>{money(open.rent)}</b> {open.type.toLowerCase()} in {open.area}, {open.baths.toLowerCase()} bath
            {open.sqft ? `, ${open.sqft.toLocaleString('en-US')} sq ft` : ''}, available {open.available.toLowerCase()}.{' '}
            <a href={`https://www.madisonproperty.com/unit?id=${open.id}`} target="_blank" rel="noreferrer">
              See the listing
            </a>
          </>
        ) : (
          'Point at or tap a dot to read the listing.'
        )}
      </p>
      <p className="source">
        Listed by Madison Property Management, collected {dayName(site.listings.date)}. One landlord, mostly near campus
        and downtown, so this is a sample of the city and not the whole market. Single rooms and sublets are left out.
      </p>
    </div>
  );
}
