import { useState } from 'react';

const WORK = [
  ['The Shrinkflation Detective', 'Part 2 of this series on hidden inflation', 'https://github.com/aansensei/shrinkflation-detective'],
  ['Same Wallet', 'Why an ad A/B test can call the wrong winner', 'https://github.com/aansensei/ad-auction-interference-sim'],
  ['Macro Event Lab', 'Who predicts the first published GDP, CPI and payrolls best', 'https://aansensei.dev/macro-event-lab/'],
] as const;

/** A sundial signature: the name stands on the ground and its shadow follows the sun. */
export default function Author() {
  // 0 is sunrise on the left, 100 is sunset on the right
  const [sun, setSun] = useState(24);
  const angle = (sun / 100) * Math.PI;
  const height = Math.sin(angle);
  // a low sun throws a long shadow, away from the side it is on
  const lean = Math.max(-62, Math.min(62, -Math.cos(angle) * 68));
  const length = Math.min(1.5, 0.35 + (1 - height) * 1.3);
  const follow = (event: React.PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    setSun(Math.round(Math.max(2, Math.min(98, ((event.clientX - box.left) / box.width) * 100))));
  };

  return (
    <section id="author" aria-labelledby="author-title">
      <h2 id="author-title">Who casts this shadow</h2>
      <div className="sundial" onPointerMove={(e) => (e.pointerType === 'mouse' || e.buttons > 0) && follow(e)} onPointerDown={follow}>
        <i className="daystar" aria-hidden="true" style={{ left: `${sun}%`, top: `${58 - height * 46}%` }} />
        <p className="name">
          <b>An Nguyen</b>
          <span aria-hidden="true" style={{ transform: `scaleY(${-length}) skewX(${lean}deg)`, opacity: 0.16 + height * 0.2 }}>
            An Nguyen
          </span>
        </p>
      </div>
      <label className="sun-slider">
        <span>Move the sun</span>
        <input type="range" min="2" max="98" value={sun} onChange={(e) => setSun(Number(e.target.value))} />
      </label>
      <p className="lead">
        I build things that make hidden numbers visible, then test whether they hold up.
      </p>
      <p className="links">
        <a href="https://aansensei.dev" target="_blank" rel="noreferrer">aansensei.dev</a>
        <a href="https://github.com/aansensei" target="_blank" rel="noreferrer">GitHub</a>
        <a href="https://github.com/aansensei/shadow-rent-index" target="_blank" rel="noreferrer">Source of this page</a>
      </p>
      <ul className="work">
        {WORK.map(([name, what, url]) => (
          <li key={name}>
            <a href={url} target="_blank" rel="noreferrer">
              <b>{name}</b>
              <span>{what}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
