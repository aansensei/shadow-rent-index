import { useState } from 'react';
import { money, quantile, useSeen, useTween, type Site } from '../data';

const AREAS = ['Campus', 'Downtown', 'Outer areas'];

export default function Estimator({ site }: { site: Site }) {
  const { model, listings } = site;
  const [home, setHome] = useState({ sqft: 700, beds: 1, baths: 1, area: 'Campus', house: false, now: false });
  const [ref, seen] = useSeen<HTMLDivElement>();
  const set = (patch: Partial<typeof home>) => setHome({ ...home, ...patch });

  const b = model.beta;
  const log =
    b.intercept + b.size * Math.log(home.sqft) + (home.beds ? b[`bed${Math.min(home.beds, 4)}` as 'bed1'] : 0) + b.baths * home.baths +
    b.downtown * Number(home.area === 'Downtown') + b.outer * Number(home.area === 'Outer areas') +
    b.house * Number(home.house) + b.now * Number(home.now);
  const rent = Math.exp(log);
  const low = Math.exp(log + model.low);
  const high = Math.exp(log + model.high);
  const shown = useTween(rent, 350);

  // comparable homes: same kind of area and bedroom count, floor area within a fifth
  const comps = listings.units
    .filter(
      (u) =>
        u.whole && u.sqft && Math.min(u.beds, 4) === Math.min(home.beds, 4) &&
        (home.area === 'Outer areas' ? !AREAS.includes(u.area) : u.area === home.area) &&
        Math.abs(u.sqft / home.sqft - 1) <= 0.2,
    )
    .map((u) => u.rent)
    .sort((a, z) => a - z);
  const comp = comps.length ? quantile(comps, 0.5) : 0;

  const reach = Math.max(...model.effects.flatMap((e) => [Math.abs(e.low), Math.abs(e.high)]));
  const place = (value: number) => 50 + (value / reach) * 50;
  const deals = listings.units
    .filter((u) => u.whole && u.expected)
    .sort((a, z) => a.rent / a.expected! - z.rent / z.expected!)
    .slice(0, 5);

  return (
    <section id="estimate" aria-labelledby="estimate-title">
      <h2 id="estimate-title">What should a home like this ask?</h2>
      <p className="lead">
        A price model fitted this morning on {model.n} listed homes. It explains {Math.round(model.r2 * 100)}% of the
        differences in rent, and its typical miss on a home it has not seen is {model.typicalMiss}%.
      </p>
      <div className="estimator">
        <form onSubmit={(e) => e.preventDefault()}>
          <label>
            <span>Floor area <b>{home.sqft} sq ft</b></span>
            <input type="range" min="200" max="2400" step="25" value={home.sqft} onChange={(e) => set({ sqft: Number(e.target.value) })} />
          </label>
          <label>
            <span>Bedrooms <b>{home.beds === 0 ? 'Studio' : home.beds}</b></span>
            <input type="range" min="0" max="5" value={home.beds} onChange={(e) => set({ beds: Number(e.target.value) })} />
          </label>
          <label>
            <span>Bathrooms <b>{home.baths}</b></span>
            <input type="range" min="1" max="3" step="0.5" value={home.baths} onChange={(e) => set({ baths: Number(e.target.value) })} />
          </label>
          <div className="chips" role="group" aria-label="Area">
            {AREAS.map((a) => (
              <button type="button" key={a} aria-pressed={home.area === a} onClick={() => set({ area: a })}>{a}</button>
            ))}
          </div>
          <label className="check-box">
            <input type="checkbox" checked={home.house} onChange={(e) => set({ house: e.target.checked })} />
            House, townhome or duplex
          </label>
          <label className="check-box">
            <input type="checkbox" checked={home.now} onChange={(e) => set({ now: e.target.checked })} />
            Open now
          </label>
        </form>
        <div className="estimate" aria-live="polite">
          <p className="big">{money(shown)}<small> a month</small></p>
          <p>8 in 10 similar homes ask between <b>{money(low)}</b> and <b>{money(high)}</b>.</p>
          <p>That is {money(rent * 12)} a year, or an income of {money(rent * 40)} at 30% of pay.</p>
          <p className="comps">
            {comps.length >= 3 ? (
              <>
                <b>{comps.length} comparable listings</b> today ask {money(comps[0])} to {money(comps.at(-1)!)}, middle{' '}
                {money(comp)}.
                {Math.abs(rent / comp - 1) > 0.15 && ' The model and the comparables disagree here, so trust the range less.'}
              </>
            ) : (
              'Fewer than 3 comparable listings today, so there is nothing to check the model against.'
            )}
          </p>
        </div>
      </div>

      <h3>What moves the price</h3>
      <p>
        Change in rent with everything else held equal. The bar is the 95% interval. A bar that touches zero means the
        data cannot tell that factor from no effect. These are associations, not causes.
      </p>
      <div className="effects" ref={ref}>
        {model.effects.map((e) => {
          const clear = e.low > 0 || e.high < 0;
          return (
            <div key={e.name} className={clear ? '' : 'unsure'}>
              <span>{e.label}</span>
              <span className="track">
                <i style={{ left: `${seen ? place(e.low) : 50}%`, width: `${seen ? place(e.high) - place(e.low) : 0}%` }} />
                <b style={{ left: `${seen ? place(e.value) : 50}%` }} />
              </span>
              <span className="number">{e.value > 0 ? '+' : ''}{e.value}%{clear ? '' : ' (unclear)'}</span>
            </div>
          );
        })}
      </div>

      <h3>Asking the least for what they offer</h3>
      <ul className="deals">
        {deals.map((u) => (
          <li key={u.id}>
            <a href={`https://www.madisonproperty.com/unit?id=${u.id}`} target="_blank" rel="noreferrer">
              <b>{money(u.rent)}</b>
              <span>{u.beds === 0 ? 'Studio' : `${u.beds} bed`}, {u.sqft} sq ft, {u.area}</span>
              <em>{Math.round((1 - u.rent / u.expected!) * 100)}% under similar homes</em>
            </a>
          </li>
        ))}
      </ul>
      <p className="source">The model does not see condition, light, parking or noise, so a low price can have a good reason.</p>
    </section>
  );
}
