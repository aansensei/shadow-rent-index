import { useEffect, useRef, useState } from 'react';

export type Months = Record<string, number>;
export type Point = { month: string; value: number };

export type Unit = {
  id: string;
  beds: number;
  baths: string;
  sqft: number | null;
  rent: number;
  available: string;
  area: string;
  city: string;
  type: string;
  lease: string;
  whole: boolean;
  since: string;
  expected: number | null;
};

export type Backtest = { horizon: number; n: number; model: number; naive: number; bias: number; low: number; high: number };

export type PriceModel = {
  beta: Record<'intercept' | 'size' | 'bed1' | 'bed2' | 'bed3' | 'bed4' | 'baths' | 'downtown' | 'outer' | 'house' | 'now', number>;
  effects: { name: string; label: string; value: number; low: number; high: number }[];
  n: number;
  r2: number;
  typicalMiss: number;
  low: number;
  high: number;
};

export type Zip = { month: string; rent: number; change: number | null; history: [string, number][] };

type PlanStats = { plans: number; rented: number; low: number; median: number; high: number };

export type Site = {
  status: Record<'listings' | 'zori' | 'cpi', { ok: boolean; checked: string; latest: string }> & {
    floorplans?: { ok: boolean; checked: string; latest: string };
  };
  floorplans: {
    date: string;
    buildings: number;
    all: PlanStats;
    beds: (PlanStats & { beds: number })[];
    history: { date: string; plans: number; rented: number }[];
  } | null;
  official: Months;
  lag: {
    market: Months;
    fits: { shift: number; r: number; n: number }[];
    best: number;
    now: { market: Point; official: Point };
  };
  madison: Point;
  zips: Record<string, Zip>;
  forecast: { delay: number; path: Point[]; backtest: Backtest[] };
  record: Record<string, { made: string; value: number; low: number; high: number }>;
  momentum: { us: Point; madison: Point };
  model: PriceModel;
  listings: { date: string; units: Unit[] };
  history: {
    date: string;
    units: number;
    median: Record<string, number>;
    changes: { added: number; removed: number; raised: number; cut: number } | null;
  }[];
};

export type Geo = {
  campus: number[][][]; zips: Record<string, number[][][]>; lakes: Record<string, number[][][]> };

export function useJson<T>(path: string) {
  const [data, setData] = useState<T>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let seen = '';
    const load = () =>
      fetch(path, { cache: 'no-cache' })
        .then((response) => (response.ok ? response.text() : Promise.reject()))
        .then(
          (text) => {
            if (text === seen) return;
            seen = text;
            setData(JSON.parse(text));
            setFailed(false);
          },
          () => seen || setFailed(true),
        );
    load();
    // an open tab picks up the next daily publish without a reload
    const onShow = () => document.visibilityState === 'visible' && load();
    const timer = setInterval(load, 30 * 60 * 1000);
    document.addEventListener('visibilitychange', onShow);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onShow);
    };
  }, [path]);
  return { data, failed };
}

export function useWidth<T extends HTMLElement>(initial = 960) {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(initial);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

export function monthAdd(month: string, count: number) {
  const [year, number] = month.split('-').map(Number);
  const index = year * 12 + number - 1 + count;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

export const monthName = (month: string) =>
  new Date(`${month}-15T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });

export const dayName = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export const money = (value: number) => `$${Math.round(value).toLocaleString('en-US')}`;
export const percent = (value: number) => `${value.toFixed(1)}%`;
export const signed = (value: number) => `${value > 0 ? '+' : ''}${value.toFixed(1)}%`;
export const bedName = (beds: number) => (beds === 0 ? 'studio' : beds >= 4 ? '4+ bedroom' : `${beds}\u2011bedroom`);

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Glides from the value on screen to the new one. */
export function useTween(target: number, duration = 600) {
  const [value, setValue] = useState(target);
  const shown = useRef(target);
  useEffect(() => {
    const from = shown.current;
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const t = reducedMotion() ? 1 : Math.min(1, (now - start) / duration);
      shown.current = from + (target - from) * (1 - (1 - t) ** 3);
      setValue(shown.current);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);
  return value;
}

/** True from the first time the element scrolls into view. */
export function useSeen<T extends Element>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setSeen(true);
          observer.disconnect();
        }
      },
      { threshold: 0.25 },
    );
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  return [ref, seen] as const;
}

export function quantile(sorted: number[], share: number) {
  const position = (sorted.length - 1) * share;
  const low = Math.floor(position);
  return sorted[low] + (sorted[Math.ceil(position)] - sorted[low]) * (position - low);
}

/** 95% interval for the median from 1,000 resamples. The fixed seed keeps it stable between renders. */
export function medianInterval(values: number[]): [number, number] | null {
  if (values.length < 5) return null;
  let seed = 2026;
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const medians = Array.from({ length: 1000 }, () => {
    const sample = values.map(() => values[Math.floor(random() * values.length)]).sort((a, b) => a - b);
    return quantile(sample, 0.5);
  }).sort((a, b) => a - b);
  return [quantile(medians, 0.025), quantile(medians, 0.975)];
}
