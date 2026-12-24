import { bedName, dayName, money, monthName, percent, useJson, type Geo, type Site } from './data';
import LagChart from './sections/LagChart';
import MadisonMap from './sections/MadisonMap';
import RentCheck from './sections/RentCheck';

const REPO = 'https://github.com/aansensei/shadow-rent-index';

function Now({ site }: { site: Site }) {
  const { market, now } = site.lag;
  const peak = Object.keys(market).reduce((a, b) => (market[b] > market[a] ? b : a));
  const apart = Math.abs(now.market.value - now.official.value);
  return (
    <section className="now" aria-labelledby="now-title">
      <h2 id="now-title">
        {apart < 0.5 ? 'Today the two nearly agree. They did not in ' : 'The gap today is small next to '}
        {peak.slice(0, 4)}.
      </h2>
      <div className="pair">
        <div>
          <p className="when">{monthName(peak)}</p>
          <p className="big sun-text">{percent(market[peak])}</p>
          <p>Yearly rise in asking rent. The official CPI rent figure that month said {percent(site.official[peak])}.</p>
        </div>
        <div>
          <p className="when">{monthName(now.market.month)}</p>
          <p className="big sun-text">{percent(now.market.value)}</p>
          <p>Yearly rise in asking rent. The official CPI rent figure says {percent(now.official.value)}.</p>
        </div>
      </div>
      <p className="why">
        The lag matters when the market turns. A central bank reading only the official figure can stay too loose while
        new leases are already jumping, or stay too tight after they have cooled.
      </p>
    </section>
  );
}

function Method({ site }: { site: Site }) {
  const { status, history } = site;
  const latest = history.at(-1)!;
  const sources = [
    ['Zillow Observed Rent Index', 'https://www.zillow.com/research/data/', 'Typical asking rent by market and ZIP code, monthly', status.zori],
    ['CPI rent of primary residence, BLS via FRED', 'https://fred.stlouisfed.org/series/CUUR0000SEHA', 'The official figure, monthly', status.cpi],
    ['Madison Property Management', 'https://www.madisonproperty.com/SearchResults', 'Every listed home with its asking rent, daily', status.listings],
  ] as const;
  return (
    <section className="method" id="method" aria-labelledby="method-title">
      <h2 id="method-title">Collected every morning by GitHub Actions</h2>
      <p>
        No server and no database. A scheduled job reads three public sources, saves what it finds in the repository,
        and republishes this page. If a source stops answering, the last good copy stays up and is marked old.
      </p>
      <ul className="sources">
        {sources.map(([name, url, what, state]) => (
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
  return (
    <>
      <header>
        <a className="brand" href="./">
          <img src="./favicon.svg" alt="" width="28" height="28" />
          Shadow Rent
        </a>
        <nav>
          <a href="#madison">Madison</a>
          <a href="#check">Check a rent</a>
          <a href="#method">Method</a>
          <a href={REPO}>GitHub</a>
        </nav>
      </header>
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
              <LagChart site={data} />
            </section>
            <Now site={data} />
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
            <Method site={data} />
          </>
        )}
      </main>
      <footer>
        <p>
          Built by <a href="https://aansensei.dev">An Nguyen</a>. Part 1 of a series on hidden inflation. Part 2 is{' '}
          <a href="https://github.com/aansensei/shrinkflation-detective">The Shrinkflation Detective</a>.
        </p>
        <p>
          Rent index data from Zillow Research. CPI from the U.S. Bureau of Labor Statistics. Map outlines from the U.S.
          Census Bureau. Not affiliated with any of them.
        </p>
      </footer>
    </>
  );
}
