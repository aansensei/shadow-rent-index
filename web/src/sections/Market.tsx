import { dayName, money, useSeen, type Site } from '../data';

const size = (beds: number) => (beds === 0 ? 'Studio' : beds >= 5 ? '5+ bed' : `${beds} bed`);

/** Asking rent by size across the buildings of the second source, with the share already marked rented. */
export default function Market({ market, picked }: { market: NonNullable<Site['floorplans']>; picked: string[] }) {
  const [ref, seen] = useSeen<HTMLElement>();
  const top = Math.max(...market.beds.map((b) => b.high));
  const at = (rent: number) => `${(rent / top) * 100}%`;
  const share = (part: { rented: number; plans: number }) => Math.round((part.rented / part.plans) * 100);
  const first = market.history[0];
  return (
    <figure className="panel market" ref={ref}>
      <h3>The wider campus and downtown market</h3>
      <p className="muted">
        {market.all.plans.toLocaleString('en-US')} floor plans in {market.buildings} buildings from many landlords, listed
        on Madison Campus and Downtown Apartments, {dayName(market.date)}. {share(market.all)}% are already marked rented.
        {market.history.length > 1 && ` On ${dayName(first.date)} it was ${share(first)}%.`}
      </p>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Size</th>
              <th scope="col">Floor plans</th>
              <th scope="col">Marked rented</th>
              <th scope="col">Lowest</th>
              <th scope="col">Median start</th>
              <th scope="col">Highest</th>
              <th scope="col" className="span">Lowest to highest</th>
            </tr>
          </thead>
          <tbody>
            {market.beds.map((b) => (
              <tr key={b.beds} className={picked.length && !picked.includes(String(Math.min(b.beds, 4))) ? 'aside' : ''}>
                <th scope="row">{size(b.beds)}</th>
                <td>{b.plans}</td>
                <td>{share(b)}%</td>
                <td>{money(b.low)}</td>
                <td>{money(b.median)}</td>
                <td>{money(b.high)}</td>
                <td className="span">
                  <span className={seen ? 'reach in' : 'reach'}>
                    <i style={{ left: at(b.low), width: at(b.high - b.low) }} />
                    <b style={{ left: at(b.median) }} />
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="source">
        Advertised starting rents, rented plans included. Prices that are plainly per person are left out. The bedroom filter above highlights a row. Some buildings also
        appear in the list above, so the two should not be added together.
      </p>
    </figure>
  );
}
