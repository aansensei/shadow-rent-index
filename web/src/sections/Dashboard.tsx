import { useMemo, useState } from 'react';
import {
  dayName, medianInterval, money, quantile, useSeen, useTween, useWidth, type Site, type Unit,
} from '../data';
import Market from './Market';

type Filters = { beds: string[]; area: string[]; move: string[]; band: number[]; all: boolean };
const NONE: Filters = { beds: [], area: [], move: [], band: [], all: false };
const BIN = 250;

const bedKey = (u: Unit) => String(Math.min(u.beds, 4));
const bedLabel = (key: string) => (key === '0' ? 'Studio' : key === '4' ? '4+ bed' : `${key} bed`);
const moveKey = (u: Unit) => {
  const date = u.available.match(/^(\d+)\/\d+\/(\d+)$/);
  return date ? `20${date[2]}-${date[1].padStart(2, '0')}` : 'Now';
};
const moveLabel = (key: string) =>
  key === 'Now'
    ? 'Now'
    : new Date(`${key}-15T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' });
const binKey = (u: Unit) => Math.floor(u.rent / BIN) * BIN;

const passes = (u: Unit, f: Filters, skip?: keyof Filters) =>
  (f.all || u.whole) &&
  (skip === 'beds' || !f.beds.length || f.beds.includes(bedKey(u))) &&
  (skip === 'area' || !f.area.length || f.area.includes(u.area)) &&
  (skip === 'move' || !f.move.length || f.move.includes(moveKey(u))) &&
  (skip === 'band' || !f.band.length || f.band.includes(binKey(u)));

const toggle = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
const sorted = (values: number[]) => [...values].sort((a, b) => a - b);
const middle = (values: number[]) => (values.length ? quantile(sorted(values), 0.5) : 0);
const perFoot = (units: Unit[]) => middle(units.filter((u) => u.sqft).map((u) => u.rent / u.sqft!));
const total = (units: Unit[]) => units.reduce((sum, u) => sum + u.rent, 0);
const press = (action: () => void) => ({
  role: 'button',
  tabIndex: 0,
  onClick: action,
  onKeyDown: (event: React.KeyboardEvent) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      action();
    }
  },
});

function Figure({ label, value, format, note }: { label: string; value: number; format: (n: number) => string; note?: string }) {
  const shown = useTween(value);
  return (
    <div className="kpi">
      <dt>{label}</dt>
      <dd>{value ? format(shown) : 'none'}</dd>
      <dd className="note">{note}</dd>
    </div>
  );
}

/** The quartiles, the whiskers (furthest rent within 1.5 boxes of the box) and the rents beyond them. */
function summary(rents: number[]) {
  const list = sorted(rents);
  const [q1, mid, q3] = [0.25, 0.5, 0.75].map((s) => quantile(list, s));
  const reach = 1.5 * (q3 - q1);
  const inside = list.filter((r) => r >= q1 - reach && r <= q3 + reach);
  return { q1, mid, q3, low: inside[0], high: inside.at(-1)!, beyond: list.filter((r) => r < q1 - reach || r > q3 + reach) };
}

function BoxPlot({ selected, all }: { selected: number[]; all: number[] }) {
  const [ref, width] = useWidth<HTMLDivElement>(900);
  const max = Math.ceil(Math.max(1000, ...all, ...selected) / 1000) * 1000;
  const left = width < 560 ? 64 : 96;
  const x = (rent: number) => left + (rent / max) * (width - left - 14);
  const step = width < 560 ? 2000 : 1000;
  const row = (rents: number[], label: string, y: number, faint: boolean) => {
    const box = rents.length ? summary(rents) : null;
    return (
      <g className={faint ? 'bp faint' : 'bp'} style={{ transform: `translateY(${y}px)` }}>
        <text className="tick" x="0" y="22">{label}</text>
        {box && (
          <>
            <line className="whisker" y1="18" y2="18" x1={x(box.low)} x2={x(box.high)} />
            <line className="whisker" y1="8" y2="28" x1={x(box.low)} x2={x(box.low)} />
            <line className="whisker" y1="8" y2="28" x1={x(box.high)} x2={x(box.high)} />
            <rect className="quart" y="2" height="32" style={{ x: x(box.q1), width: Math.max(2, x(box.q3) - x(box.q1)) }} />
            <rect className="median" y="2" width="3" height="32" style={{ x: x(box.mid) - 1.5 }} />
            {box.beyond.map((rent, i) => <circle key={i} className="beyond" cx={x(rent)} cy="18" r="3.5" />)}
          </>
        )}
      </g>
    );
  };
  const box = selected.length ? summary(selected) : null;
  return (
    <figure className="panel boxplot">
      <h3>Box plot of the selection</h3>
      <p className="muted">
        The box holds the middle half and the white line is the median. Whiskers reach the furthest rent within one and a
        half box lengths, and dots are the unusual ones beyond.
      </p>
      <div ref={ref}>
        <svg width={width} height="130" role="img" aria-label="Box plot of rent for the selected homes and for all homes">
          {Array.from({ length: max / step + 1 }, (_, i) => i * step).map((tick) => (
            <g key={tick}>
              <line className="grid" x1={x(tick)} x2={x(tick)} y1="0" y2="108" />
              <text className="tick" x={x(tick)} y="125" textAnchor={tick === 0 ? 'start' : tick === max ? 'end' : 'middle'}>
                ${tick / 1000}k
              </text>
            </g>
          ))}
          {row(selected, 'Selected', 14, false)}
          {row(all, 'All homes', 66, true)}
        </svg>
      </div>
      {box ? (
        <dl className="five">
          {([['Low whisker', box.low], ['25th percentile', box.q1], ['Median', box.mid], ['75th percentile', box.q3], ['High whisker', box.high]] as const).map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{money(value)}</dd>
            </div>
          ))}
          <div>
            <dt>Unusual</dt>
            <dd>{box.beyond.length}</dd>
          </div>
        </dl>
      ) : (
        <p className="readout">No homes match these filters.</p>
      )}
    </figure>
  );
}

function Columns({ title, hint, bars, picked, onPick }: {
  title: string;
  hint: string;
  bars: { key: string; label: string; count: number }[];
  picked: string[];
  onPick: (key: string) => void;
}) {
  const [ref, width] = useWidth<HTMLDivElement>(500);
  const [seenRef, seen] = useSeen<SVGSVGElement>();
  const top = Math.max(1, ...bars.map((b) => b.count));
  const slot = width / Math.max(1, bars.length);
  const every = Math.ceil(52 / slot);
  return (
    <figure className="panel">
      <h3>{title}</h3>
      <p className="muted">{hint}</p>
      <div ref={ref}>
        <svg ref={seenRef} width={width} height="200" aria-label={title}>
          {bars.map((bar, i) => {
            const height = seen ? (bar.count / top) * 150 : 0;
            const on = !picked.length || picked.includes(bar.key);
            return (
              <g key={bar.key} className={on ? 'column' : 'column off'} aria-label={`${bar.label}: ${bar.count} homes`} aria-pressed={picked.includes(bar.key)} {...press(() => onPick(bar.key))}>
                <rect className="hit" x={i * slot} y="0" width={slot} height="172" />
                <rect className="bar" width={Math.max(2, slot - 4)} height="1" style={{ transform: `translate(${i * slot + 2}px, ${170 - height}px) scaleY(${Math.max(height, 0.01)})` }} />
                <text className="count" x={i * slot + slot / 2} y={164 - height}>{bar.count || ''}</text>
                {i % every === 0 && <text className="tick" x={i * slot + slot / 2} y="190" textAnchor="middle">{bar.label}</text>}
              </g>
            );
          })}
        </svg>
      </div>
    </figure>
  );
}

function Scatter({ units, visible }: { units: Unit[]; visible: Set<string> }) {
  const [ref, width] = useWidth<HTMLDivElement>(500);
  const [over, setOver] = useState<Unit>();
  const plotted = units.filter((u) => u.sqft);
  const chosen = plotted.filter((u) => visible.has(u.id));
  const maxFeet = Math.ceil(Math.max(500, ...plotted.map((u) => u.sqft!)) / 500) * 500;
  const maxRent = Math.ceil(Math.max(1000, ...plotted.map((u) => u.rent)) / 1000) * 1000;
  const x = (feet: number) => 46 + (feet / maxFeet) * (width - 58);
  const y = (rent: number) => 250 - (rent / maxRent) * 232;

  const n = chosen.length;
  const meanX = chosen.reduce((s, u) => s + u.sqft!, 0) / (n || 1);
  const meanY = total(chosen) / (n || 1);
  const sxx = chosen.reduce((s, u) => s + (u.sqft! - meanX) ** 2, 0);
  const sxy = chosen.reduce((s, u) => s + (u.sqft! - meanX) * (u.rent - meanY), 0);
  const syy = chosen.reduce((s, u) => s + (u.rent - meanY) ** 2, 0);
  const slope = sxx ? sxy / sxx : 0;
  const fitted = n >= 5 && sxx > 0 && syy > 0;
  const feet = chosen.map((u) => u.sqft!);
  const [from, to] = [Math.min(...feet), Math.max(...feet)];

  return (
    <figure className="panel">
      <h3>Size against rent</h3>
      <p className="muted">
        {fitted
          ? `${money(slope * 100)} more a month for each 100 sq ft. Size alone explains ${Math.round((sxy * sxy * 100) / (sxx * syy))}% of the spread.`
          : 'Fewer than five homes selected, so no line is fitted.'}
      </p>
      <div ref={ref}>
        <svg width={width} height="280" role="img" aria-label="Floor area against monthly rent" onPointerLeave={() => setOver(undefined)}>
          {[0, 0.25, 0.5, 0.75, 1].map((share) => (
            <g key={share}>
              <line className="grid" x1="46" x2={width - 12} y1={y(maxRent * share)} y2={y(maxRent * share)} />
              <text className="tick" x="40" y={y(maxRent * share) + 4} textAnchor="end">${(maxRent * share) / 1000}k</text>
              <text className="tick" x={x(maxFeet * share)} y="270" textAnchor="middle">{share === 1 ? `${maxFeet} sq ft` : maxFeet * share}</text>
            </g>
          ))}
          {plotted.map((u) => (
            <circle
              key={u.id}
              className={visible.has(u.id) ? 'point' : 'point off'}
              r={over?.id === u.id ? 7 : 4}
              style={{ transform: `translate(${x(u.sqft!)}px, ${y(u.rent)}px)` }}
              onPointerEnter={() => visible.has(u.id) && setOver(u)}
              onClick={() => visible.has(u.id) && open(`https://www.madisonproperty.com/unit?id=${u.id}`, '_blank', 'noreferrer')}
            />
          ))}
          {fitted && (
            <line className="fit" x1={x(from)} x2={x(to)} y1={y(meanY + slope * (from - meanX))} y2={y(meanY + slope * (to - meanX))} />
          )}
        </svg>
      </div>
      <p className="readout">
        {over ? `${money(over.rent)}, ${over.sqft} sq ft, ${bedLabel(bedKey(over))}, ${over.area}. Click to open the listing.` : 'Point at a dot to read it.'}
      </p>
    </figure>
  );
}

function Spread({ units, picked, onPick }: { units: Unit[]; picked: string[]; onPick: (key: string) => void }) {
  const [ref, width] = useWidth<HTMLDivElement>(500);
  const groups = ['0', '1', '2', '3', '4'].map((key) => ({
    key,
    rents: sorted(units.filter((u) => bedKey(u) === key).map((u) => u.rent)),
  }));
  const max = Math.ceil(Math.max(1000, ...groups.flatMap((g) => (g.rents.length ? [quantile(g.rents, 0.95)] : []))) / 1000) * 1000;
  const x = (rent: number) => 62 + (Math.min(rent, max) / max) * (width - 74);
  return (
    <figure className="panel">
      <h3>Spread by bedrooms</h3>
      <p className="muted">Box: middle half. Line: 5th to 95th percentile. White mark: median.</p>
      <div ref={ref}>
        <svg width={width} height="230" aria-label="Rent spread by bedroom count">
          {[0, 0.5, 1].map((share) => (
            <text key={share} className="tick" x={x(max * share)} y="224" textAnchor={share === 1 ? 'end' : 'middle'}>{money(max * share)}</text>
          ))}
          {groups.map(({ key, rents }, i) => {
            const at = (share: number) => (rents.length ? x(quantile(rents, share)) : 62);
            return (
              <g key={key} className={!picked.length || picked.includes(key) ? 'box' : 'box off'} aria-label={`${bedLabel(key)}: ${rents.length} homes`} aria-pressed={picked.includes(key)} transform={`translate(0 ${i * 40 + 6})`} {...press(() => onPick(key))}>
                <rect className="hit" x="0" y="0" width={width} height="36" />
                <text className="tick" x="0" y="22">{bedLabel(key)}</text>
                {rents.length > 0 && (
                  <>
                    <line className="whisker" x1={at(0.05)} x2={at(0.95)} y1="18" y2="18" />
                    <rect className="quart" height="20" y="8" style={{ x: at(0.25), width: Math.max(2, at(0.75) - at(0.25)) }} />
                    <rect className="median" width="3" height="20" y="8" style={{ x: at(0.5) - 1.5 }} />
                  </>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </figure>
  );
}

type AreaRow = { area: string; homes: number; median: number; range: [number, number] | null; total: number; foot: number };

function Areas({ rows, sum, picked, onPick }: { rows: AreaRow[]; sum: AreaRow; picked: string[]; onPick: (area: string) => void }) {
  const [order, setOrder] = useState<'homes' | 'median' | 'total' | 'foot'>('total');
  const list = [...rows].sort((a, b) => b[order] - a[order]);
  const max = Math.max(1, ...rows.flatMap((r) => [r.median, r.range?.[1] ?? 0]));
  const head = (key: typeof order, label: string) => (
    <th scope="col" aria-sort={order === key ? 'descending' : 'none'}>
      <button type="button" onClick={() => setOrder(key)}>{label}{order === key ? ' ↓' : ''}</button>
    </th>
  );
  const cells = (r: AreaRow) => (
    <>
      <td>{r.homes}</td>
      <td>{money(r.median)}</td>
      <td className="interval">
        {r.range ? (
          <span title={`95% interval ${money(r.range[0])} to ${money(r.range[1])}`}>
            <i style={{ left: `${(r.range[0] / max) * 100}%`, width: `${((r.range[1] - r.range[0]) / max) * 100}%` }} />
            <b style={{ left: `${(r.median / max) * 100}%` }} />
            <em>{money(r.range[0])} to {money(r.range[1])}</em>
          </span>
        ) : (
          <em>too few homes</em>
        )}
      </td>
      <td>{money(r.total)}</td>
      <td>{money(r.total * 12)}</td>
      <td>{r.foot ? `$${r.foot.toFixed(2)}` : ''}</td>
    </>
  );
  return (
    <figure className="panel wide">
      <h3>Totals by area</h3>
      <p className="muted">Click an area to filter everything. Totals add up the asking rent of every selected home, which the industry calls the rent roll.</p>
      <div className="scroll">
        <table className="areas">
          <thead>
            <tr>
              <th scope="col">Area</th>
              {head('homes', 'Homes')}
              {head('median', 'Median')}
              <th scope="col">95% interval of the median</th>
              {head('total', 'Total a month')}
              <th scope="col">Total a year</th>
              {head('foot', 'Per sq ft')}
            </tr>
          </thead>
          <tbody>
            {list.map((r) => (
              <tr key={r.area} className={!picked.length || picked.includes(r.area) ? '' : 'off'}>
                <th scope="row">
                  <button type="button" aria-pressed={picked.includes(r.area)} onClick={() => onPick(r.area)}>{r.area}</button>
                </th>
                {cells(r)}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr><th scope="row">All selected</th>{cells(sum)}</tr>
          </tfoot>
        </table>
      </div>
    </figure>
  );
}

function Listings({ units, date }: { units: Unit[]; date: string }) {
  const columns = {
    rent: ['Rent', (u: Unit) => u.rent],
    sqft: ['Sq ft', (u: Unit) => u.sqft ?? 0],
    foot: ['Per sq ft', (u: Unit) => (u.sqft ? u.rent / u.sqft : 0)],
    gap: ['Against model', (u: Unit) => (u.expected ? u.rent / u.expected - 1 : 0)],
  } as const;
  const [order, setOrder] = useState<{ key: keyof typeof columns; up: boolean }>({ key: 'gap', up: true });
  const [all, setAll] = useState(false);
  const value = columns[order.key][1];
  const list = [...units].sort((a, b) => (value(a) - value(b)) * (order.up ? 1 : -1));

  const download = () => {
    const fields = ['id', 'beds', 'baths', 'sqft', 'rent', 'expected', 'available', 'area', 'city', 'type', 'lease', 'since'] as const;
    const csv = [fields.join(','), ...list.map((u) => fields.map((f) => `"${u[f] ?? ''}"`).join(','))].join('\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    link.download = `madison-listings-${date}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  return (
    <figure className="panel wide listings">
      <div className="panel-head">
        <div>
          <h3>Listings</h3>
          <p className="muted">"Against model" is how far the asking rent sits from what similar homes ask. Sort by any column.</p>
        </div>
        <button type="button" className="ghost" onClick={download} disabled={!units.length}>Download {units.length} rows as CSV</button>
      </div>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Home</th>
              {(Object.keys(columns) as (keyof typeof columns)[]).map((key) => (
                <th scope="col" key={key} aria-sort={order.key === key ? (order.up ? 'ascending' : 'descending') : 'none'}>
                  <button type="button" onClick={() => setOrder({ key, up: order.key === key ? !order.up : true })}>
                    {columns[key][0]}{order.key === key ? (order.up ? ' ↑' : ' ↓') : ''}
                  </button>
                </th>
              ))}
              <th scope="col">Move in</th>
            </tr>
          </thead>
          <tbody>
            {list.slice(0, all ? undefined : 8).map((u) => {
              const gap = u.expected ? Math.round((u.rent / u.expected - 1) * 100) : null;
              return (
                <tr key={u.id}>
                  <th scope="row">
                    <a href={`https://www.madisonproperty.com/unit?id=${u.id}`} target="_blank" rel="noreferrer">
                      {bedLabel(bedKey(u))} {u.type.toLowerCase()}, {u.area}
                    </a>
                  </th>
                  <td>{money(u.rent)}</td>
                  <td>{u.sqft ?? ''}</td>
                  <td>{u.sqft ? `$${(u.rent / u.sqft).toFixed(2)}` : ''}</td>
                  <td className={gap !== null && gap < 0 ? 'below' : ''}>{gap === null ? '' : `${gap > 0 ? '+' : ''}${gap}%`}</td>
                  <td>{moveLabel(moveKey(u))}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {list.length > 8 && (
        <button type="button" className="ghost" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${list.length}`}</button>
      )}
    </figure>
  );
}

export default function Dashboard({ site }: { site: Site }) {
  const [filters, setFilters] = useState<Filters>(NONE);
  const units = site.listings.units;
  const set = (patch: Partial<Filters>) => setFilters({ ...filters, ...patch });
  const view = (skip?: keyof Filters) => units.filter((u) => passes(u, filters, skip));
  const chosen = useMemo(() => units.filter((u) => passes(u, filters)), [units, filters]);
  const visible = new Set(chosen.map((u) => u.id));

  const areaNames = [...new Set(units.map((u) => u.area))].sort();
  const row = (area: string, list: Unit[]): AreaRow => ({
    area,
    homes: list.length,
    median: middle(list.map((u) => u.rent)),
    range: medianInterval(list.map((u) => u.rent)),
    total: total(list),
    foot: perFoot(list),
  });
  const areaRows = useMemo(() => {
    const open = view('area');
    return areaNames.map((a) => row(a, open.filter((u) => u.area === a))).filter((r) => r.homes);
  }, [units, filters]);
  const sum = useMemo(() => row('All selected', chosen), [chosen]);
  const ranked = useMemo(() => [...chosen].sort((a, b) => a.rent - b.rent), [chosen]);
  const cheapest = ranked.at(0);
  const dearest = ranked.at(-1);
  const describe = (u: Unit) => `${bedLabel(bedKey(u))} in ${u.area}`;

  const bins = view('band').map(binKey);
  const binBars = bins.length
    ? Array.from({ length: (Math.max(...bins) - Math.min(...bins)) / BIN + 1 }, (_, i) => Math.min(...bins) + i * BIN).map((b) => ({
        key: String(b),
        label: money(b),
        count: bins.filter((x) => x === b).length,
      }))
    : [];
  const moves = [...new Set(units.map(moveKey))].sort((a, b) => (a === 'Now' ? -1 : b === 'Now' ? 1 : a.localeCompare(b)));
  const open = view('move');
  const latest = site.history.at(-1)!;
  const active = JSON.stringify(filters) !== JSON.stringify(NONE);

  const chips = (label: string, options: string[], picked: string[], name: (o: string) => string, apply: (next: string[]) => void) => (
    <fieldset>
      <legend>{label}</legend>
      <div className="chips">
        {options.map((o) => (
          <button type="button" key={o} aria-pressed={picked.includes(o)} onClick={() => apply(toggle(picked, o))}>{name(o)}</button>
        ))}
      </div>
    </fieldset>
  );

  return (
    <section id="dashboard" aria-labelledby="dashboard-title">
      <h2 id="dashboard-title">Today's market, cut any way</h2>
      <p className="lead">
        {units.filter((u) => u.whole).length} homes listed on {dayName(site.listings.date)}. Every number and chart follows
        your filters, and the data refreshes each morning.
      </p>
      <div className="filters">
        {chips('Bedrooms', ['0', '1', '2', '3', '4'], filters.beds, bedLabel, (beds) => set({ beds }))}
        {chips('Area', areaNames, filters.area, (a) => a, (area) => set({ area }))}
        <label className="check-box">
          <input type="checkbox" checked={filters.all} onChange={(e) => set({ all: e.target.checked })} />
          Include single rooms and sublets
        </label>
        <button type="button" className="ghost" disabled={!active} onClick={() => setFilters(NONE)}>Clear filters</button>
      </div>

      <dl className="kpis" aria-live="polite">
        <Figure label="Homes" value={sum.homes} format={(n) => String(Math.round(n))} note={`of ${units.length} listed`} />
        <Figure label="Median rent" value={sum.median} format={money} note={sum.range ? `95% interval ${money(sum.range[0])} to ${money(sum.range[1])}` : 'too few for an interval'} />
        <Figure label="Total a month" value={sum.total} format={money} note="all selected rents added up" />
        <Figure label="Total a year" value={sum.total * 12} format={money} note="if every home were let" />
        <Figure label="Median per sq ft" value={sum.foot} format={(n) => `$${n.toFixed(2)}`} note="monthly" />
        <Figure label="Income needed" value={sum.median * 40} format={money} note="a year, for the median at 30% of pay" />
        <Figure label="Lowest rent" value={cheapest?.rent ?? 0} format={money} note={cheapest ? describe(cheapest) : 'no homes match'} />
        <Figure label="Highest rent" value={dearest?.rent ?? 0} format={money} note={dearest ? describe(dearest) : 'no homes match'} />
      </dl>

      <BoxPlot selected={chosen.map((u) => u.rent)} all={units.filter((u) => filters.all || u.whole).map((u) => u.rent)} />

      <p className="changes">
        {latest.changes
          ? `Since the previous day: ${latest.changes.added} new, ${latest.changes.removed} gone, ${latest.changes.raised} raised, ${latest.changes.cut} cut.`
          : 'Day to day changes (new, gone, raised, cut) appear after the second daily collection.'}
      </p>

      <div className="panels">
        <Columns title="How rents are spread" hint={`Homes in each ${money(BIN)} band. Click a bar to filter.`} bars={binBars} picked={filters.band.map(String)} onPick={(k) => set({ band: toggle(filters.band, Number(k)) })} />
        <Columns title="When homes open" hint="Madison leases turn over in August. Click a month to filter." bars={moves.map((m) => ({ key: m, label: moveLabel(m), count: open.filter((u) => moveKey(u) === m).length }))} picked={filters.move} onPick={(k) => set({ move: toggle(filters.move, k) })} />
        <Scatter units={units.filter((u) => filters.all || u.whole)} visible={visible} />
        <Spread units={view('beds')} picked={filters.beds} onPick={(k) => set({ beds: toggle(filters.beds, k) })} />
        <Areas rows={areaRows} sum={sum} picked={filters.area} onPick={(a) => set({ area: toggle(filters.area, a) })} />
        <Listings units={chosen} date={site.listings.date} />
      </div>
      <p className="source">
        One landlord, Madison Property Management. The intervals describe spread within this list, not error about the
        whole city.
      </p>
      {site.floorplans && <Market market={site.floorplans} picked={filters.beds} />}
    </section>
  );
}
