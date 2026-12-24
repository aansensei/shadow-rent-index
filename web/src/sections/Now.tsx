import { useState, type ReactNode } from 'react';
import { monthName, percent, signed, useTween, type Site } from '../data';

function Reading({ site, month, children }: { site: Site; month: string; children?: ReactNode }) {
  const value = useTween(site.lag.market[month], 400);
  const official = site.official[month];
  return (
    <div>
      <p className="when">{monthName(month)}</p>
      <p className="big sun-text">{percent(value)}</p>
      <p>
        Yearly rise in asking rent. The official CPI rent figure{' '}
        {official === undefined ? 'was not published for that month.' : `that month said ${percent(official)}.`}
      </p>
      {children}
    </div>
  );
}

export default function Now({ site }: { site: Site }) {
  const { market, now } = site.lag;
  const months = Object.keys(market).sort();
  const peak = months.reduce((a, b) => (market[b] > market[a] ? b : a));
  const [picked, setPicked] = useState(months.indexOf(peak));
  const apart = Math.abs(now.market.value - now.official.value);
  return (
    <section className="now" aria-labelledby="now-title">
      <h2 id="now-title">
        {apart < 0.5 ? 'Today the two nearly agree. They did not in ' : 'The gap today is small next to '}
        {peak.slice(0, 4)}.
      </h2>
      <div className="pair">
        <Reading site={site} month={months[picked]}>
          <label className="scrub">
            <span>Drag to change this month: <b>{monthName(months[picked])}</b></span>
            <input type="range" min="0" max={months.length - 1} value={picked} onChange={(e) => setPicked(Number(e.target.value))} />
          </label>
        </Reading>
        <Reading site={site} month={now.market.month} />
      </div>
      <p>
        Momentum, the last three months of asking rent stated as a yearly rate and adjusted for season:{' '}
        <b>{signed(site.momentum.us.value)}</b> for the United States and <b>{signed(site.momentum.madison.value)}</b> for
        the Madison metro.
      </p>
      <p className="why">
        The lag matters when the market turns. A central bank reading only the official figure can stay too loose while
        new leases are already jumping, or stay too tight after they have cooled.
      </p>
    </section>
  );
}
