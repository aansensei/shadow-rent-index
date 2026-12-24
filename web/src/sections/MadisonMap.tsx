import { useMemo, useState } from 'react';
import { monthName, money, signed, useWidth, type Geo, type Site, type Zip } from '../data';

const NAMES: Record<string, string> = {
  '53527': 'Cottage Grove',
  '53532': 'DeForest',
  '53562': 'Middleton',
  '53590': 'Sun Prairie',
  '53593': 'Verona',
  '53597': 'Waunakee',
  '53703': 'Downtown and Isthmus',
  '53704': 'Northside',
  '53705': 'Near West',
  '53711': 'Southwest and Fitchburg',
  '53713': 'South Madison',
  '53714': 'East Side',
  '53715': 'Vilas and Greenbush',
  '53716': 'Southeast and Monona',
  '53717': 'West Towne',
  '53718': 'Far East',
  '53719': 'Southwest',
  '53726': 'University Heights',
};

// vertical squash that tips the ground away from the viewer
const TILT = 0.78;
const POST = 130;

function shadeFor(change: number | null | undefined) {
  if (change === null || change === undefined) return 'var(--ground)';
  const strength = Math.round(Math.max(0, Math.min(1, change / 5)) * 62) + 6;
  return `color-mix(in oklab, var(--shade) ${strength}%, var(--card))`;
}

function Spark({ history }: { history: Zip['history'] }) {
  const values = history.map(([, value]) => value);
  const low = Math.min(...values);
  const span = Math.max(...values) - low || 1;
  const points = values.map((v, i) => `${(i / (values.length - 1)) * 300},${66 - ((v - low) / span) * 60}`);
  return (
    <div className="spark">
      <svg viewBox="0 0 300 72" role="img" aria-label="Typical rent over the past five years">
        <polyline points={points.join(' ')} />
      </svg>
      <p>
        <span>{monthName(history[0][0])}: {money(values[0])}</span>
        <span>{monthName(history.at(-1)![0])}: {money(values.at(-1)!)}</span>
      </p>
    </div>
  );
}

export default function MadisonMap({ site, geo }: { site: Site; geo: Geo }) {
  const [ref, width] = useWidth<HTMLDivElement>(640);
  const [picked, setPicked] = useState('53703');

  const shape = useMemo(() => {
    const all = Object.values(geo.zips).flat(2);
    const lons = all.map((p) => p[0]);
    const lats = all.map((p) => p[1]);
    const [west, east, south, north] = [Math.min(...lons), Math.max(...lons), Math.min(...lats), Math.max(...lats)];
    const squeeze = Math.cos((((south + north) / 2) * Math.PI) / 180);
    const scale = (width - 24) / ((east - west) * squeeze);
    // room above the northernmost ground for the posts that stand on it
    const headroom = POST * 0.55 * Math.min(1, width / 640);
    const project = ([lon, lat]: number[]) => [
      12 + (lon - west) * squeeze * scale,
      headroom + (north - lat) * scale * TILT,
    ];
    const path = (rings: number[][][]) =>
      rings.map((ring) => `M${ring.map((p) => project(p).map((n) => n.toFixed(1)).join(',')).join('L')}Z`).join('');
    const centre = (rings: number[][][]) => {
      const ring = rings.reduce((a, b) => (b.length > a.length ? b : a));
      let area = 0;
      let cx = 0;
      let cy = 0;
      for (let i = 0; i < ring.length - 1; i++) {
        const [x1, y1] = project(ring[i]);
        const [x2, y2] = project(ring[i + 1]);
        const cross = x1 * y2 - x2 * y1;
        area += cross;
        cx += (x1 + x2) * cross;
        cy += (y1 + y2) * cross;
      }
      return [cx / (3 * area), cy / (3 * area)];
    };
    return {
      height: (north - south) * scale * TILT + headroom + 16,
      zips: Object.entries(geo.zips).map(([code, rings]) => ({ code, d: path(rings), at: centre(rings) })),
      lakes: Object.entries(geo.lakes).map(([name, rings]) => ({ name, d: path(rings), at: centre(rings) })),
    };
  }, [geo, width]);

  const rents = Object.values(site.zips).map((z) => z.rent);
  const [low, high] = [Math.min(...rents), Math.max(...rents)];
  const size = Math.min(1, width / 640);
  const rise = (rent: number) => (28 + ((rent - low) / (high - low)) * (POST - 50)) * size;
  const zip = site.zips[picked];
  const ranked = Object.entries(site.zips).sort((a, b) => b[1].rent - a[1].rent);
  const posts = shape.zips.filter((z) => site.zips[z.code]).sort((a, b) => a.at[1] - b.at[1]);

  return (
    <div className="map">
      <div ref={ref} className="map-canvas">
        <svg width={width} height={shape.height} role="img" aria-label="Madison ZIP codes with a post for typical rent">
          {shape.zips.map(({ code, d }) => (
            <path
              key={code}
              d={d}
              className={code === picked ? 'area picked' : 'area'}
              style={{ fill: shadeFor(site.zips[code]?.change) }}
              onClick={() => site.zips[code] && setPicked(code)}
            />
          ))}
          {shape.lakes.map(({ name, d }) => <path key={name} d={d} className="lake" />)}
          {posts.map(({ code, at: [px, py] }) => {
            const tall = rise(site.zips[code].rent);
            const wide = 11 * size;
            return (
              <g key={code} className={code === picked ? 'post picked' : 'post'} onClick={() => setPicked(code)}>
                <path className="post-shadow" d={`M${px - wide / 2},${py}l${tall * 0.62},${-tall * 0.2}h${wide}L${px + wide / 2},${py}z`} />
                <rect x={px - wide / 2} y={py - tall} width={wide} height={tall} rx={wide / 2} />
              </g>
            );
          })}
          {shape.lakes
            .filter(({ name }) => name === 'Mendota Lk' || name === 'Monona Lk')
            .map(({ name, at }) => (
              <text key={name} className="lake-name" x={at[0] - 34 * size} y={at[1] - 8}>{name.replace(' Lk', '')}</text>
            ))}
          {zip && posts.filter((p) => p.code === picked).map(({ code, at: [px, py] }) => (
            <g key={code} className="flag" transform={`translate(${px} ${py - rise(zip.rent) - 14})`}>
              <rect x="-38" y="-20" width="76" height="26" rx="13" />
              <text y="-2">{money(zip.rent)}</text>
            </g>
          ))}
        </svg>
        <ul className="map-key">
          <li><i className="key sun" />Post height: typical asking rent</li>
          <li><i className="ramp" />Ground: change in a year, 0% to 5% or more</li>
          <li><i className="blank" />Not enough data</li>
        </ul>
      </div>
      <aside>
        {zip && (
          <div className="zip-card">
            <h3>{NAMES[picked]}</h3>
            <p className="muted">ZIP {picked}, {monthName(zip.month)}</p>
            <p className="big">{money(zip.rent)}<small> a month</small></p>
            <p>{zip.change === null ? 'Not enough history for a yearly change.' : `${signed(zip.change)} from a year earlier.`}</p>
            <Spark history={zip.history} />
          </div>
        )}
        <ul className="zip-list">
          {ranked.map(([code, z]) => (
            <li key={code}>
              <button type="button" aria-pressed={code === picked} onClick={() => setPicked(code)}>
                <span>{NAMES[code]}</span>
                <b>{money(z.rent)}</b>
              </button>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
