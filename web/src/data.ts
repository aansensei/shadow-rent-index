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
};

export type Zip = { month: string; rent: number; change: number | null; history: [string, number][] };

export type Site = {
  status: Record<'listings' | 'zori' | 'cpi', { ok: boolean; checked: string; latest: string }>;
  official: Months;
  lag: {
    market: Months;
    fits: { shift: number; r: number; n: number }[];
    best: number;
    now: { market: Point; official: Point };
  };
  madison: Point;
  zips: Record<string, Zip>;
  listings: { date: string; units: Unit[]; excluded: number };
  history: { date: string; units: number; median: Record<string, number> }[];
};

export type Geo = { zips: Record<string, number[][][]>; lakes: Record<string, number[][][]> };

export function useJson<T>(path: string) {
  const [data, setData] = useState<T>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    fetch(path)
      .then((response) => (response.ok ? response.json() : Promise.reject()))
      .then(setData, () => setFailed(true));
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
