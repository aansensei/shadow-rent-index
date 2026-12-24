import { lazy, Suspense, useEffect, useState } from 'react';
import { dayName, monthAdd, monthName, money, quantile, signed, type Geo, type Site, type Zip } from '../data';

// three.js is only fetched when the map section renders
const Relief = lazy(() => import('./Relief'));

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
  const [picked, setPicked] = useState('53703');
  const [focus, setFocus] = useState(false);
  const [back, setBack] = useState(0);
  const [playing, setPlaying] = useState(false);
  // months available for time travel: each needs the month a year before it for its change
  const span = Math.max(...Object.values(site.zips).map((z) => z.history.length)) - 13;
  useEffect(() => {
    if (!playing) return;
    if (back === 0) return setPlaying(false);
    const timer = setTimeout(() => setBack(back - 1), 170);
    return () => clearTimeout(timer);
  }, [playing, back]);

  const at = (z: Zip) => {
    const i = z.history.length - 1 - back;
    if (i < 0) return null;
    const [month, rent] = z.history[i];
    const before = z.history[i - 12]?.[1];
    return { month, rent, change: before ? (rent / before - 1) * 100 : null };
  };
  // one height scale for every month, so blocks visibly grow as time moves forward
  const ceiling = Math.max(...Object.values(site.zips).flatMap((z) => z.history.slice(-span - 1).map(([, rent]) => rent)));
  const values = Object.fromEntries(Object.entries(site.zips).map(([code, z]) => [code, at(z)]));
  // counted from the newest month, because the picked ZIP may not reach back that far
  const month = monthName(monthAdd(site.madison.month, -back));
  // Zillow has no index for the campus itself, so it shows the middle of its current listings
  const campusHomes = site.listings.units
    .filter((u) => u.whole && u.area === 'Campus')
    .map((u) => u.rent)
    .sort((a, b) => a - b);
  const campusRent = back === 0 && campusHomes.length ? quantile(campusHomes, 0.5) : null;
  const zip = site.zips[picked];
  const now = zip ? at(zip) : null;
  const ranked = Object.entries(site.zips)
    .flatMap(([code, z]) => (at(z) ? [{ code, ...at(z)! }] : []))
    .sort((a, b) => b.rent - a.rent);

  return (
    <div className="map">
      <div className="map-canvas">
        <div className="time">
          <button
            type="button"
            className="ghost"
            onClick={() => {
              if (!playing && back === 0) setBack(span);
              setPlaying(!playing);
            }}
          >
            {playing ? 'Pause' : 'Play the years'}
          </button>
          <input
            type="range"
            aria-label="Month shown on the map"
            aria-valuetext={month}
            min="0"
            max={span}
            value={span - back}
            onChange={(e) => {
              setPlaying(false);
              setBack(span - Number(e.target.value));
            }}
          />
          <b>{month}</b>
        </div>
        <div className="zoom" role="group" aria-label="Map view">
          <button type="button" aria-pressed={!focus} onClick={() => setFocus(false)}>Whole metro</button>
          <button type="button" aria-pressed={focus} onClick={() => setFocus(true)}>Campus and Isthmus</button>
        </div>
        <div className="stage">
          <Suspense fallback={<div className="relief">Building the map…</div>}>
            <Relief geo={geo} values={values} names={NAMES} ceiling={ceiling} picked={picked} campusRent={campusRent} focus={focus} onPick={setPicked} />
          </Suspense>
        </div>
        <ul className="map-key">
          <li><i className="key sun" />Pillar height: typical asking rent</li>
          <li><i className="ramp" />Ground: change in a year, falling, flat, up 5% or more</li>
          <li><i className="blank" />Not enough data</li>
          <li><i className="key campus" />UW campus</li>
          <li>Drag to turn, click a place, double click to reset</li>
        </ul>
      </div>
      <aside>
        {zip && (
          <div className="zip-card">
            <h3>{NAMES[picked]}</h3>
            <p className="muted">ZIP {picked}, {month}</p>
            <p className="big">{now ? money(now.rent) : 'no data'}<small>{now ? ' a month' : ''}</small></p>
            <p>{!now || now.change === null ? 'Not enough history for a yearly change.' : `${signed(now.change)} from a year earlier.`}</p>
            <Spark history={zip.history} />
          </div>
        )}
        {picked === 'campus' && (
          <div className="zip-card">
            <h3>UW campus</h3>
            <p className="muted">Listings, {dayName(site.listings.date)}</p>
            <p className="big">{campusRent === null ? 'no data' : money(campusRent)}<small>{campusRent === null ? '' : ' a month'}</small></p>
            <p>
              {campusRent === null
                ? 'Listings are collected from today on, so there is no figure for past months.'
                : `The middle of ${campusHomes.length} homes listed as Campus by Madison Property Management. A different measure from the ZIP figures, so it has no pillar.`}
            </p>
          </div>
        )}
        <ul className="zip-list">
          {campusRent !== null && (
            <li className="campus-row">
              <button type="button" aria-pressed={picked === 'campus'} onClick={() => setPicked('campus')}>
                <span><i className="key campus" /> UW campus, listings</span>
                <b>{money(campusRent)}</b>
              </button>
            </li>
          )}
          {ranked.map(({ code, rent }) => (
            <li key={code}>
              <button type="button" aria-pressed={code === picked} onClick={() => setPicked(code)}>
                <span>{NAMES[code]}</span>
                <b>{money(rent)}</b>
              </button>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
