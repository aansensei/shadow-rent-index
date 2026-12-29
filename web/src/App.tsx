import { useEffect, useState } from 'react';
import { bedName, dayName, money, monthName, percent, reducedMotion, useJson, type Geo, type Site } from './data';
import Author from './sections/Author';
import Dashboard from './sections/Dashboard';
import Estimator from './sections/Estimator';
import Forecast from './sections/Forecast';
import Now from './sections/Now';
import LagChart from './sections/LagChart';
import MadisonMap from './sections/MadisonMap';
import RentCheck from './sections/RentCheck';

const NAV = [
  ['forecast', 'Forecast'],
  ['dashboard', 'Dashboard'],
  ['madison', 'Map'],
  ['check', 'Your rent'],
  ['estimate', 'Fair price'],
  ['method', 'Method'],
  ['author', 'Author'],
] as const;

/** The id of the section under the upper part of the screen. */
function useActiveSection(ready: boolean) {
  const [active, setActive] = useState('');
  useEffect(() => {
    if (!ready) return;
    const update = () => {
      const passed = NAV.filter(([id]) => document.getElementById(id)!.getBoundingClientRect().top < innerHeight * 0.4);
      setActive(passed.at(-1)?.[0] ?? '');
    };
    addEventListener('scroll', update, { passive: true });
    update();
    return () => removeEventListener('scroll', update);
  }, [ready]);
  return active;
}

/** Appears after the first screen, with a ring showing how far down the page you are. */
function ToTop() {
  const [done, setDone] = useState(0);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const update = () => {
      setShown(scrollY > innerHeight);
      setDone(scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight));
    };
    addEventListener('scroll', update, { passive: true });
    update();
    return () => removeEventListener('scroll', update);
  }, []);
  return (
    <button
      type="button"
      className={shown ? 'to-top shown' : 'to-top'}
      aria-label="Return to top"
      style={{ '--done': `${Math.round(done * 360)}deg` } as React.CSSProperties}
      onClick={() => scrollTo({ top: 0, behavior: reducedMotion() ? 'instant' : 'smooth' })}
    >
      <span aria-hidden="true">↑</span>
    </button>
  );
}

function Method({ site }: { site: Site }) {
  const { status, history } = site;
  const latest = history.at(-1)!;
  const sources = [
    ['Zillow Observed Rent Index', 'https://www.zillow.com/research/data/', 'Typical asking rent by market and ZIP code, monthly', status.zori],
    ['CPI rent of primary residence, BLS via FRED', 'https://fred.stlouisfed.org/series/CUUR0000SEHA', 'The official figure, monthly', status.cpi],
    ['Madison Property Management', 'https://www.madisonproperty.com/SearchResults', 'Every listed home with its asking rent, daily', status.listings],
    ['Madison Campus and Downtown Apartments', 'https://www.madisoncampusanddowntownapartments.com/search.j', 'Floor plan asking rents near campus and downtown, daily', status.floorplans],
  ] as const;
  return (
    <section className="method" id="method" aria-labelledby="method-title">
      <h2 id="method-title">Collected every day by GitHub Actions</h2>
      <p>
        No server and no database. A scheduled job reads four public sources, saves what it finds in the repository,
        and republishes this page. If a source stops answering, the last good copy stays up and is marked old.
      </p>
      <ul className="sources">
        {sources.map(([name, url, what, state]) => state && (
          <li key={name}>
            <a href={url} target="_blank" rel="noreferrer">{name}</a>
            <span>{what}</span>
            <span className={state.ok ? 'state' : 'state old'}>
              {state.ok ? `Checked ${dayName(state.checked)}` : `Not reachable ${dayName(state.checked)}, showing an older copy`}
            </span>
          </li>
        ))}
      </ul>

      <h3>The daily record</h3>
      <p>
        {history.length === 1
          ? `Collection started on ${dayName(latest.date)}. Each day adds one row, so a local trend appears over the coming months.`
          : `${history.length} days collected since ${dayName(history[0].date)}. The most recent are below.`}
      </p>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Homes</th>
              {[0, 1, 2, 3, 4].map((n) => <th scope="col" key={n}>{bedName(n)}</th>)}
            </tr>
          </thead>
          <tbody>
            {history.slice(-10).reverse().map((day) => (
              <tr key={day.date}>
                <th scope="row">{day.date}</th>
                <td>{day.units}</td>
                {[0, 1, 2, 3, 4].map((n) => <td key={n}>{day.median[n] ? money(day.median[n]) : ''}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3>What this does not show</h3>
      <ul className="limits">
        <li>Asking rents are not signed rents, and they are not what sitting tenants pay.</li>
        <li>CPI is published for the country and large regions, not for Madison, so the delay is measured nationally.</li>
        <li>Zillow revises its history, and the delay shown here can move when new months arrive.</li>
        <li>That asking rents lead CPI rent is well documented. This page makes it visible and does not claim to have found it.</li>
      </ul>
    </section>
  );
}

export default function App() {
  const site = useJson<Site>('./data/site.json');
  const geo = useJson<Geo>('./data/geo.json');
  const data = site.data;
  const active = useActiveSection(Boolean(data));
  return (
    <>
      <div className="site-bar">
      <header>
        <a className="brand" href="./">
          <img src="./favicon.svg" alt="" width="28" height="28" />
          Shadow Rent
        </a>
        {/* on narrow screens the links fill the screen as a popover, which closes on Escape */}
        <button type="button" className="menu-button" popoverTarget="sections" aria-label="Open menu">
          {NAV.find(([id]) => id === active)?.[1] ?? 'Menu'}
          <i aria-hidden="true" />
        </button>
        <nav id="sections" popover="auto" onClick={(e) => (e.target as HTMLElement).closest('a') && e.currentTarget.matches(':popover-open') && e.currentTarget.hidePopover()}>
          <button type="button" className="menu-close" popoverTarget="sections" popoverTargetAction="hide" aria-label="Close menu">×</button>
          {NAV.map(([id, label]) => (
            <a key={id} href={`#${id}`} aria-current={active === id ? 'true' : undefined}>{label}</a>
          ))}
        </nav>
      </header>
      </div>
      <main>
        {site.failed && <p className="notice" role="alert">The data file did not load. Reload the page to try again.</p>}
        {!data && !site.failed && <p className="notice" role="status">Loading the data.</p>}
        {data && (
          <>
            <section className="hero">
              <h1>Rent moves first. The official number follows {data.lag.best} months later.</h1>
              <p className="lead">
                Inflation reports average what every tenant pays, including leases signed long ago. Asking rents show
                what a new lease costs now. Drag the violet shadow back in time and watch it fit.
              </p>
              <p className="updated">
                Last updated <time dateTime={data.listings.date}>{dayName(data.listings.date)}</time>
              </p>
              <LagChart site={data} />
            </section>
            <Now site={data} />
            <Forecast site={data} />
            <Dashboard site={data} />
            <section id="madison" aria-labelledby="madison-title">
              <h2 id="madison-title">Madison, post by post</h2>
              <p className="lead">
                Across the metro, asking rent is up {percent(data.madison.value)} in the year to {monthName(data.madison.month)}.
                Pick a neighborhood.
              </p>
              {geo.data ? <MadisonMap site={data} geo={geo.data} /> : <p className="notice">{geo.failed ? 'The map outlines did not load.' : 'Loading the map.'}</p>}
            </section>
            <section id="check" className="night" aria-labelledby="check-title">
              <div className="inner">
                <h2 id="check-title">Where does your rent sit?</h2>
                <RentCheck site={data} />
              </div>
            </section>
            <Estimator site={data} />
            <Method site={data} />
            <Author />
          </>
        )}
      </main>
      <footer>
        <details className="disclaimer">
          <summary>
            <b>Disclaimer</b>
            <span>Personal research project. Estimates, not professional advice.</span>
          </summary>
          <ul>
            <li>
              This is a personal research project. It is not financial, investment, legal or housing advice, so do not
              sign, price or trade anything on it alone.
            </li>
            <li>
              Forecasts and price estimates come from simple statistical models of public data. They can be wrong, and a
              good past test does not promise a good next one.
            </li>
            <li>
              Rents shown are asking rents, not signed ones. The daily listings can be incomplete or out of date.
              Check the original listing before relying on a price.
            </li>
            <li>
              Not affiliated with or endorsed by Zillow, the Bureau of Labor Statistics, the Census Bureau,
              OpenStreetMap, Madison Property Management, Madison Campus and Downtown Apartments or the University of Wisconsin.
            </li>
            <li>This page sets no cookies and has no trackers. GitHub, which hosts it, keeps ordinary server logs.</li>
          </ul>
        </details>
        <p>
          Built by <a href="https://aansensei.dev" target="_blank" rel="noreferrer">An Nguyen</a>. Part 1 of a series on
          hidden inflation. Part 2 is{' '}
          <a href="https://github.com/aansensei/shrinkflation-detective" target="_blank" rel="noreferrer">
            The Shrinkflation Detective
          </a>
          .
        </p>
        <p>
          Rent index data from Zillow Research. CPI from the U.S. Bureau of Labor Statistics. Map outlines from the U.S.
          Census Bureau. Campus outline © OpenStreetMap contributors.
        </p>
      </footer>
      <ToTop />
    </>
  );
}
