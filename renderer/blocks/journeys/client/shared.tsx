'use client';

/* -------------------------------------------------------------------------- */
/*                                DEPENDENCIES                                */
/* -------------------------------------------------------------------------- */
import { useEffect, useState, useSyncExternalStore } from 'react';

import type { ReactElement, ReactNode } from 'react';
import type { ApiTarget, BookingMode, Offer } from '../api';
import type { JourneysIconName, JourneysIslandProps } from '../island-props';

import { loadOffer } from '../api';
import { fill, money as formatMoney, plural } from '../format';

/* The Journeys island's shared parts: the props every view reads, the offer
   every block shares, the query a step hands the next, and the small pieces
   (icon, stepper, state card) they draw with. Site tokens only. */

/* -------------------------------------------------------------------------- */
/*                                    TYPES                                   */
/* -------------------------------------------------------------------------- */

/** The island's props plus where it calls (`null`: drawn only, never fetches). */
export type View = JourneysIslandProps & { target: ApiTarget | null };

/** A search as the steps hand it on in the URL (`from`, `to`, `adults`, `children=8,5`). */
export type Search = { from: string; to: string; adults: number; childAges: number[] };

/* -------------------------------------------------------------------------- */
/*                                   HELPERS                                  */
/* -------------------------------------------------------------------------- */

const subscribeNever = () => () => undefined;

/** `false` on the server and while hydrating, then `true`: the first render matches the HTML. */
export function useMounted(): boolean {
  return useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false
  );
}

/** The page's query, once mounted (`null` before: the server knows none). */
export function useQuery(): URLSearchParams | null {
  const mounted = useMounted();
  return mounted ? new URLSearchParams(window.location.search) : null;
}

const STAY_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The search a query carries; `null` without a valid stay. */
export function searchOf(query: URLSearchParams | null): Search | null {
  if (!query) return null;
  const from = query.get('from') ?? '';
  const to = query.get('to') ?? '';
  if (!STAY_DAY.test(from) || !STAY_DAY.test(to) || to <= from) return null;
  const adults = Math.min(100, Math.max(1, Number(query.get('adults')) || 2));
  return { from, to, adults, childAges: agesOf(query.get('children')) };
}

/** `8,5` → `[8, 5]`; ages 0–17 only. */
export function agesOf(value: string | null): number[] {
  return (value ?? '')
    .split(',')
    .filter((part) => /^\d{1,2}$/.test(part))
    .map(Number)
    .filter((age) => age <= 17)
    .slice(0, 20);
}

/** A search as query params. */
export function searchParams(search: Search): Record<string, string | number> {
  return {
    from: search.from,
    to: search.to,
    adults: search.adults,
    ...(search.childAges.length > 0 ? { children: search.childAges.join(',') } : {}),
  };
}

/** A step's page with its query; `''` is this very page. */
export function hrefWith(
  base: string,
  params: Record<string, string | number | undefined>
): string {
  const path = base || (typeof window === 'undefined' ? '' : window.location.pathname);
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') query.set(key, String(value));
  }
  const search = query.toString();
  if (!search) return path;
  return `${path}${path.includes('?') ? '&' : '?'}${search}`;
}

/** The view's money formatter. */
export function moneyOf(view: View, currency: string): (minor: number) => string {
  return (minor) => formatMoney(minor, currency, view.locale);
}

/** « 2 adultes · 1 enfant ». */
export function guestsText(view: View, adults: number, children: number): string {
  const { messages: m, locale } = view;
  return children > 0
    ? `${plural(adults, m.adults, locale)} · ${plural(children, m.children, locale)}`
    : plural(adults, m.adults, locale);
}

/** A WhatsApp link from a phone number as the owner typed it. */
export function whatsappHref(phone: string | null): string | null {
  const digits = (phone ?? '').replace(/\D/g, '');
  return digits.length >= 6 ? `https://wa.me/${digits}` : null;
}

/* -------------------------------------------------------------------------- */
/*                                    HOOKS                                   */
/* -------------------------------------------------------------------------- */

/**
 * The site's offer (`GET /offer`), shared by every Journeys block on the
 * page. It starts from the snapshot's offer when the block has one (`first`,
 * M50 J8b) — names, photos, « à partir de » — and the API's answer replaces
 * it. Without either it stays `null` (the canvas, while it loads); `failed`
 * when the API could not be read.
 */
export function useOffer(view: View): { offer: Offer | null; failed: boolean } {
  const [state, setState] = useState<{ offer: Offer | null; failed: boolean }>({
    offer: view.first ?? null,
    failed: false,
  });
  const { target, locale } = view;
  useEffect(() => {
    if (!target) return;
    let live = true;
    loadOffer(target, locale).then(
      (offer) => live && setState({ offer, failed: false }),
      () => live && setState({ offer: null, failed: true })
    );
    return () => {
      live = false;
    };
  }, [target, locale]);
  return state;
}

/* -------------------------------------------------------------------------- */
/*                                 COMPONENTS                                 */
/* -------------------------------------------------------------------------- */

/** An icon the server handed over, in the current colour. */
export function Icon({ view, name }: { view: View; name: JourneysIconName }): ReactElement | null {
  const paths = view.icons[name];
  if (!paths || paths.length === 0) return null;
  return (
    <svg className="hl-jr-icon" viewBox="0 0 256 256" aria-hidden="true">
      {paths.map((d, index) => (
        <path key={index} d={d} />
      ))}
    </svg>
  );
}

/** « Confirmé tout de suite » (`Lightning`) or « Réponse sous 24 h » (`Hourglass`): never colour alone. */
export function ModeTag({ view, mode }: { view: View; mode: BookingMode }): ReactElement {
  const instant = mode === 'instant';
  return (
    <span className={instant ? 'hl-jr-mode' : 'hl-jr-mode hl-jr-mode--request'}>
      <Icon view={view} name={instant ? 'lightning' : 'hourglass'} />
      {instant ? view.messages.instant : view.messages.answerIn}
    </span>
  );
}

/**
 * An entry's photo (`index` of its own, from the site's library through the
 * snapshot, M50 J8b), or the site's media fill where it has none.
 */
export function Photo({
  view,
  id,
  index = 0,
  className = '',
}: {
  view: View;
  id: string | undefined;
  index?: number;
  className?: string;
}): ReactElement {
  const photo = id ? view.photos?.[id]?.[index] : undefined;
  if (!photo) return <div className={`hl-jr-media ${className}`} aria-hidden="true" />;
  return (
    <img
      className={`hl-jr-media ${className}`}
      src={photo.src}
      srcSet={photo.srcSet}
      sizes={photo.sizes}
      alt={photo.alt}
      loading="lazy"
      decoding="async"
    />
  );
}

/** A busy line the size of a row: what a block draws while it reads the API. */
export function Pending({ rows = 2 }: { rows?: number }): ReactElement {
  return (
    <div className="hl-jr-pending" aria-busy="true">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="hl-jr-pending__row" />
      ))}
    </div>
  );
}

/** A worded error line (`WarningCircle`), with an optional action. */
export function Problem({
  view,
  text,
  children,
}: {
  view: View;
  text: string;
  children?: ReactNode;
}): ReactElement {
  return (
    <div className="hl-jr-problem" role="alert">
      <Icon view={view} name="warning-circle" />
      <span>{text}</span>
      {children}
    </div>
  );
}

/** A −/+ stepper (the M40 look), labelled by its row. */
export function Stepper({
  view,
  label,
  value,
  min,
  max,
  onChange,
}: {
  view: View;
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}): ReactElement {
  const { messages: m } = view;
  return (
    <span className="hl-jr-step">
      <button
        type="button"
        aria-label={fill(m.less, { label })}
        disabled={value <= min}
        onClick={() => onChange(Math.max(min, value - 1))}
      >
        <Icon view={view} name="minus" />
      </button>
      <b aria-live="polite">{value}</b>
      <button
        type="button"
        aria-label={fill(m.more, { label })}
        disabled={value >= max}
        onClick={() => onChange(Math.min(max, value + 1))}
      >
        <Icon view={view} name="plus" />
      </button>
    </span>
  );
}

/** A labelled −/+ row: the guests' popover, an outing's adults and children. */
export function StepRow({
  view,
  label,
  hint,
  value,
  min,
  max,
  onChange,
}: {
  view: View;
  label: string;
  hint?: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}): ReactElement {
  return (
    <div className="hl-jr-pop__row">
      <span>
        {label}
        {hint ? <small>{hint}</small> : null}
      </span>
      <Stepper view={view} label={label} value={value} min={min} max={max} onChange={onChange} />
    </div>
  );
}

/**
 * The booking block on a production site that takes no bookings
 * (decision 377, JD 13J / 13K): « Réservations bientôt ouvertes » while the
 * vertical is in `setup`, « Réservations fermées pour le moment » when paused,
 * with « Écrire sur WhatsApp » when the property has a number.
 */
export function StateCard({ view, offer }: { view: View; offer: Offer }): ReactElement {
  const { messages: m } = view;
  const soon = offer.bookings === 'not_open';
  const whatsapp = whatsappHref(offer.property.whatsapp ?? offer.property.phone);
  return (
    <div className="hl-jr-state" role="status">
      <span className={soon ? 'hl-jr-seal hl-jr-seal--small' : 'hl-jr-seal hl-jr-seal--small'}>
        <Icon view={view} name={soon ? 'calendar' : 'pause'} />
      </span>
      <div className="hl-jr-state__text">
        <b>{soon ? m.state.soonTitle : m.state.closedTitle}</b>
        <span>{soon ? m.state.soonBody : m.state.closedBody}</span>
      </div>
      {whatsapp ? (
        <a className="hl-jr-btn hl-jr-btn--ghost" href={whatsapp} rel="noopener">
          <Icon view={view} name="whatsapp-logo" />
          {m.state.write}
        </a>
      ) : null}
    </div>
  );
}
