'use client';

/* -------------------------------------------------------------------------- */
/*                                DEPENDENCIES                                */
/* -------------------------------------------------------------------------- */
import { useEffect, useState } from 'react';

import type { ReactElement, ReactNode } from 'react';
import type { CalendarValue } from '../../../widgets/calendar/Calendar';
import type { Availability, Departure, Offer, OfferExperience, OfferUnitType, Quote } from '../api';
import type { Search, View } from './shared';
import { durationText, priceFromText } from './Lists';
import { GuestsField } from './Search';
import {
  hrefWith,
  Icon,
  ModeTag,
  moneyOf,
  Pending,
  Photo,
  Problem,
  searchOf,
  searchParams,
  StateCard,
  StepRow,
  useOffer,
  useQuery,
} from './shared';

import { Calendar } from '../../../widgets/calendar/Calendar';
import { getBooking } from '../api';
import { dayWeek, departureTime, fill, plural, shiftDay } from '../format';

/* -------------------------------------------------------------------------- */
/*                                  CONSTANTS                                 */
/* -------------------------------------------------------------------------- */

/** How far ahead an outing's departures are listed. */
const DEPARTURE_DAYS = 14;

/** The cut-off when the API names none (the children policy's default: « moins de 12 ans »). */
const DEFAULT_CHILD_MAX_AGE = 11;

/* -------------------------------------------------------------------------- */
/*                                   HELPERS                                  */
/* -------------------------------------------------------------------------- */

type Line = { label: string; amountMinor: number };

/** « moins de 12 ans »: the property's child cut-off plus one (decision 378). */
export function childUnder(offer: Offer): number {
  return (offer.property.childMaxAge ?? DEFAULT_CHILD_MAX_AGE) + 1;
}

/**
 * Children as a seat request carries them (decisions 378, 379): a count is enough
 * with one cut-off, so each child goes as the cut-off's age.
 */
export function childAgesFor(count: number, offer: Offer): number[] {
  const age = offer.property.childMaxAge ?? DEFAULT_CHILD_MAX_AGE;
  return Array.from({ length: Math.max(0, Math.min(20, Math.round(count))) }, () => age);
}

/** What a child pays on an outing: the adult price less « Tarif enfant », half up. */
export function childSeatMinor(adultMinor: number, discountPercent: number | null | undefined) {
  if (!discountPercent || discountPercent <= 0) return adultMinor;
  const kept = Math.max(0, 100 - Math.min(100, discountPercent));
  return Math.floor((adultMinor * kept * 2 + 100) / 200);
}

/**
 * A quote's lines as the guest reads them: the nights of each stay in one
 * line (« Tente Dune · 2 nuits »), each extra and outing by name — an outing's
 * adults and children apart (« Méharée · 1 enfant (−12 ans) », decision 378) —
 * and the taxes. A zero line (VAT included) is left out.
 */
export function quoteLines(view: View, offer: Offer, quote: Quote): Line[] {
  const { messages: m, locale } = view;
  const name = (list: Array<{ id: string; name: string }>, id: unknown) =>
    list.find((entry) => entry.id === id)?.name ?? '';
  const out: Line[] = [];
  const nights = new Map<string, Line & { count: number }>();
  for (const line of quote.lines) {
    if (line.amountMinor === 0) continue;
    if (line.kind === 'night') {
      const key = String(line.ref?.stay ?? line.params.unitTypeId);
      const entry = nights.get(key);
      if (entry) {
        entry.amountMinor += line.amountMinor;
        entry.count += 1;
      } else {
        const created = {
          label: name(offer.unitTypes, line.params.unitTypeId),
          amountMinor: line.amountMinor,
          count: 1,
        };
        nights.set(key, created);
        out.push(created);
      }
    } else if (line.kind === 'extra') {
      out.push({ label: name(offer.extras, line.params.extraId), amountMinor: line.amountMinor });
    } else if (line.kind === 'seat') {
      const experience = name(offer.experiences, line.params.experienceId);
      const party = line.ref?.party;
      const count = Number(line.params.count) || line.quantity;
      const under = Number(line.params.under) || childUnder(offer);
      const label =
        party === 'child'
          ? `${experience} · ${plural(count, m.children, locale)} (${fill(m.childTag, { under })})`
          : party === 'adult'
            ? `${experience} · ${plural(count, m.adults, locale)}`
            : `${experience} × ${Number(line.params.participants) || line.quantity}`;
      out.push({ label, amountMinor: line.amountMinor });
    } else {
      out.push({
        label: line.key.endsWith('touristTax')
          ? m.taxLine
          : fill(m.vat, { percent: line.params.percent ?? '' }),
        amountMinor: line.amountMinor,
      });
    }
  }
  for (const entry of nights.values()) {
    entry.label = `${entry.label} · ${plural(entry.count, m.nights, locale)}`;
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/*                                 COMPONENTS                                 */
/* -------------------------------------------------------------------------- */

/** The gallery: one large photo and two small ones (the site's media fill where it has none). */
function Gallery({
  view,
  id,
  small = 2,
}: {
  view: View;
  id: string;
  small?: number;
}): ReactElement {
  return (
    <div className="hl-jr-gallery">
      <Photo view={view} id={id} className="hl-jr-gallery__main" />
      {small > 0 ? (
        <div className="hl-jr-gallery__side">
          {Array.from({ length: small }, (_, index) => (
            <Photo key={index} view={view} id={id} index={index + 1} />
          ))}
        </div>
      ) : null}
    </div>
  );
}

/**
 * A stay of one unit type: the two-month calendar (the M40 grid), the guests,
 * then the stay's price from `GET /availability` — or « Pris à ces dates »
 * with the free dates nearby — and « Réserver » to the checkout.
 */
function StayPicker({
  view,
  offer,
  unit,
  children,
}: {
  view: View;
  offer: Offer;
  unit: OfferUnitType;
  /** The detail's own text, above the calendar in the main column. */
  children?: ReactNode;
}): ReactElement {
  const { messages: m, locale } = view;
  const query = useQuery();
  const [dates, setDates] = useState<CalendarValue>(null);
  const [adults, setAdults] = useState(2);
  const [childAges, setChildAges] = useState<number[]>([]);
  const [result, setResult] = useState<{
    key: string;
    row: Availability['unitTypes'][number] | null;
  }>({
    key: '',
    row: null,
  });
  const money = moneyOf(view, offer.property.currency);

  /* A search in the query (from the results) fills the picker. */
  const current = query?.toString() ?? null;
  useEffect(() => {
    const found = searchOf(current === null ? null : new URLSearchParams(current));
    if (!found) return;
    setDates({ from: found.from, to: found.to });
    setAdults(found.adults);
    setChildAges(found.childAges);
  }, [current]);

  const range = typeof dates === 'object' && dates !== null && dates.to ? dates : null;
  const search: Search | null = range?.to
    ? { from: range.from, to: range.to, adults, childAges }
    : null;
  const key = search ? JSON.stringify(search) : '';

  useEffect(() => {
    if (!view.target || !key) return;
    const value = JSON.parse(key) as Search;
    let live = true;
    getBooking<Availability>(view.target, 'availability', {
      locale,
      from: value.from,
      to: value.to,
      adults: value.adults,
      children: value.childAges.length > 0 ? value.childAges.join(',') : undefined,
    }).then(
      (data) =>
        live &&
        setResult({ key, row: data.unitTypes.find((row) => row.unitTypeId === unit.id) ?? null }),
      () => live && setResult({ key, row: null })
    );
    return () => {
      live = false;
    };
  }, [view.target, key, locale, unit.id]);

  const row = result.key === key ? result.row : null;
  const free = row?.available === true && row.quote !== null;
  const lines = free && row.quote ? quoteLines(view, offer, row.quote) : [];

  return (
    <div className="hl-jr-detail__grid">
      <div className="hl-jr-detail__main">
        {children}
        <section className="hl-dp hl-jr-cal" aria-label={m.calendarTitle}>
          <p className="hl-jr-label">{m.calendarTitle}</p>
          <Calendar
            mode="range"
            value={dates}
            min="today"
            minNights={1}
            months={2}
            firstDay={view.firstDay}
            locale={locale}
            dir={view.dir}
            labels={view.calendar}
            onChange={setDates}
            onClose={() => undefined}
            {...(view.today ? { today: view.today } : {})}
          />
        </section>
      </div>
      <aside className="hl-jr-card hl-jr-summary hl-jr-detail__side">
        {unit.priceFrom ? (
          <p className="hl-jr-price">{priceFromText(view, offer, unit.priceFrom, 'night')}</p>
        ) : null}
        <GuestsField
          view={view}
          adults={adults}
          childAges={childAges}
          onChange={(nextAdults, nextAges) => {
            setAdults(nextAdults);
            setChildAges(nextAges);
          }}
        />
        {search && result.key !== key ? <Pending rows={1} /> : null}
        {search && result.key === key && !free ? (
          <div className="hl-jr-taken">
            <span className="hl-jr-label">{m.unavailable}</span>
            {row && row.alternatives.length > 0 ? (
              <div className="hl-jr-chips">
                <span className="hl-jr-soft">{m.tryDates}</span>
                {row.alternatives.slice(0, 3).map((stay) => (
                  <button
                    key={stay.checkIn}
                    type="button"
                    className="hl-jr-chip"
                    onClick={() => setDates({ from: stay.checkIn, to: stay.checkOut })}
                  >
                    {dayWeek(stay.checkIn, locale)}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
        {free && row.quote ? (
          <>
            {lines.map((line, index) => (
              <div key={index} className="hl-jr-line">
                <span>{line.label}</span>
                <span>{money(line.amountMinor)}</span>
              </div>
            ))}
            <div className="hl-jr-total">
              <span>{m.totalLabel}</span>
              <b>{money(row.quote.totalMinor)}</b>
            </div>
            <a
              className="hl-jr-btn hl-jr-btn--wide"
              href={hrefWith(view.hrefs.checkout, { unit: unit.id, ...searchParams(search!) })}
            >
              {row.bookingMode === 'instant' ? m.choose : m.ask}
            </a>
          </>
        ) : null}
        {!search ? <p className="hl-jr-soft">{m.pickDates}</p> : null}
      </aside>
    </div>
  );
}

/** The unit type a block names, or the one the query names (`?unit=`). */
function useUnit(view: View, offer: Offer | null): OfferUnitType | null {
  const query = useQuery();
  const id = view.unitTypeId || query?.get('unit') || '';
  return offer?.unitTypes.find((unit) => unit.id === id) ?? null;
}

/**
 * `unitTypeDetail`: the gallery, the mode, the name and description, the
 * amenities, the availability calendar, and the sticky card that prices the
 * stay (JD 9C).
 */
export function UnitDetailView({ view }: { view: View }): ReactElement {
  const { messages: m } = view;
  const { offer, failed } = useOffer(view);
  const unit = useUnit(view, offer);
  if (failed) return <Problem view={view} text={m.error} />;
  if (!offer) return <Pending rows={3} />;
  if (!unit) return <Problem view={view} text={m.nothingChosen} />;
  const text = (
    <>
      <ModeTag view={view} mode={unit.bookingMode} />
      <h1 className="hl-jr-h1">{unit.name}</h1>
      {unit.description || unit.summary ? (
        <p className="hl-jr-lead">{unit.description ?? unit.summary}</p>
      ) : null}
      {unit.amenities.length > 0 ? (
        <div>
          <p className="hl-jr-label">{m.amenities}</p>
          <div className="hl-jr-amen">
            <span>
              <Icon view={view} name="users" />
              {fill(m.sleeps, { count: unit.maxOccupancy })}
            </span>
            {unit.amenities.map((amenity) => (
              <span key={amenity}>
                <Icon view={view} name="check" />
                {amenity}
              </span>
            ))}
          </div>
        </div>
      ) : null}
    </>
  );
  return (
    <div className="hl-jr-detail">
      <Gallery view={view} id={unit.id} />
      {offer.bookings === 'open' ? (
        <StayPicker view={view} offer={offer} unit={unit}>
          {text}
        </StayPicker>
      ) : (
        <div className="hl-jr-detail__main">
          {text}
          <StateCard view={view} offer={offer} />
        </div>
      )}
    </div>
  );
}

/** `availabilityCalendar`: the two-month calendar of one unit type, pricing the dates picked. */
export function CalendarView({ view }: { view: View }): ReactElement {
  const { offer, failed } = useOffer(view);
  const unit = useUnit(view, offer);
  if (failed) return <Problem view={view} text={view.messages.error} />;
  if (!offer) return <Pending rows={2} />;
  if (offer.bookings !== 'open') return <StateCard view={view} offer={offer} />;
  if (!unit) return <Problem view={view} text={view.messages.nothingChosen} />;
  return <StayPicker view={view} offer={offer} unit={unit} />;
}

/** The outing a block names, or the one the query names (`?experience=`). */
function useExperience(view: View, offer: Offer | null): OfferExperience | null {
  const query = useQuery();
  const id = view.experienceId || query?.get('experience') || '';
  return offer?.experiences.find((experience) => experience.id === id) ?? null;
}

/**
 * `experienceDetail`: the outing, its next departures with the seats left
 * (`GET /experiences/:id/departures`), the participants, and « Réserver ».
 */
export function ExperienceDetailView({ view }: { view: View }): ReactElement {
  const { messages: m, locale } = view;
  const { offer, failed } = useOffer(view);
  const experience = useExperience(view, offer);
  const [departures, setDepartures] = useState<Departure[] | null>(null);
  const [chosen, setChosen] = useState('');
  const [adults, setAdults] = useState(2);
  const [kids, setKids] = useState(0);
  const today = view.today ?? new Date().toISOString().slice(0, 10);
  const experienceId = experience?.id ?? '';

  useEffect(() => {
    if (!view.target || !experienceId) return;
    let live = true;
    getBooking<{ departures: Departure[] }>(view.target, `experiences/${experienceId}/departures`, {
      from: today,
      to: shiftDay(today, DEPARTURE_DAYS),
    }).then(
      (data) => {
        if (!live) return;
        setDepartures(data.departures);
        setChosen((current) => current || data.departures.find((d) => d.seatsLeft > 0)?.id || '');
      },
      () => live && setDepartures([])
    );
    return () => {
      live = false;
    };
  }, [view.target, experienceId, today]);

  if (failed) return <Problem view={view} text={m.error} />;
  if (!offer) return <Pending rows={3} />;
  if (!experience) return <Problem view={view} text={m.nothingChosen} />;
  const departure = departures?.find((entry) => entry.id === chosen) ?? null;
  const open = offer.bookings === 'open';
  const seatsMax = Math.max(
    1,
    Math.min(experience.capacity, departure?.seatsLeft ?? experience.capacity)
  );
  const under = childUnder(offer);
  const money = moneyOf(view, offer.property.currency);
  const discounted =
    experience.pricingMode === 'per_person' &&
    experience.priceFrom &&
    experience.childDiscountPercent
      ? childSeatMinor(experience.priceFrom.amountMinor, experience.childDiscountPercent)
      : null;

  return (
    <div className="hl-jr-detail">
      <Gallery view={view} id={experience.id} small={0} />
      <div className="hl-jr-detail__grid">
        <div className="hl-jr-detail__main">
          <ModeTag view={view} mode={experience.bookingMode} />
          <h1 className="hl-jr-h1">{experience.name}</h1>
          {experience.description || experience.summary ? (
            <p className="hl-jr-lead">{experience.description ?? experience.summary}</p>
          ) : null}
          <div className="hl-jr-amen">
            <span>
              <Icon view={view} name="clock" />
              {durationText(view, experience.durationMin)}
            </span>
            {experience.meetingPoint ? (
              <span>
                <Icon view={view} name="map-pin" />
                {experience.meetingPoint}
              </span>
            ) : null}
          </div>
          {open ? (
            <section aria-label={m.departures}>
              <p className="hl-jr-label">{m.departures}</p>
              {departures === null ? (
                <Pending rows={3} />
              ) : (
                <div className="hl-jr-deps" role="radiogroup" aria-label={m.departures}>
                  {departures.map((entry) => {
                    const full = entry.seatsLeft <= 0;
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        role="radio"
                        aria-checked={entry.id === chosen}
                        disabled={full}
                        className={entry.id === chosen ? 'hl-jr-dep hl-jr-dep--on' : 'hl-jr-dep'}
                        onClick={() => setChosen(entry.id)}
                      >
                        <b>{dayWeek(entry.localDate, locale)}</b>
                        <span>
                          {departureTime(entry.startsAt, offer.property.timezone, locale)}
                        </span>
                        <span className="hl-jr-soft">
                          {durationText(view, experience.durationMin)}
                        </span>
                        <span>{full ? m.full : plural(entry.seatsLeft, m.seatsLeft, locale)}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          ) : (
            <StateCard view={view} offer={offer} />
          )}
        </div>
        {open ? (
          <aside className="hl-jr-card hl-jr-summary hl-jr-detail__side">
            {experience.priceFrom ? (
              <p className="hl-jr-price">
                {priceFromText(view, offer, experience.priceFrom, 'outing')}
              </p>
            ) : null}
            {discounted !== null ? (
              <p className="hl-jr-soft">
                {fill(m.childPrice, { under, amount: money(discounted) })}
              </p>
            ) : null}
            {/* Adults and children (decision 378): a child is under the property's cut-off. */}
            <StepRow
              view={view}
              label={m.adultsLabel}
              value={adults}
              min={1}
              max={Math.max(1, seatsMax - kids)}
              onChange={setAdults}
            />
            <StepRow
              view={view}
              label={fill(m.childrenUnder, { under })}
              value={kids}
              min={0}
              max={Math.max(0, seatsMax - adults)}
              onChange={setKids}
            />
            <a
              className="hl-jr-btn hl-jr-btn--wide"
              aria-disabled={!departure || undefined}
              href={
                departure
                  ? hrefWith(view.hrefs.checkout, {
                      experience: experience.id,
                      departure: departure.id,
                      date: departure.localDate,
                      adults,
                      ...(kids > 0 ? { kids } : {}),
                    })
                  : undefined
              }
            >
              {experience.bookingMode === 'instant' ? m.choose : m.ask}
            </a>
          </aside>
        ) : null}
      </div>
    </div>
  );
}
