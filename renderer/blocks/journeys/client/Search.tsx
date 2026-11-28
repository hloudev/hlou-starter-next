'use client';

/* -------------------------------------------------------------------------- */
/*                                DEPENDENCIES                                */
/* -------------------------------------------------------------------------- */
import { useEffect, useRef, useState } from 'react';

import type { ReactElement } from 'react';
import type { CalendarValue } from '../../../widgets/calendar/Calendar';
import type { Search as SearchValue, View } from './shared';
import {
  guestsText,
  hrefWith,
  Icon,
  searchOf,
  searchParams,
  StateCard,
  Stepper,
  useOffer,
  useQuery,
} from './shared';

import { DateField } from '../../../widgets/calendar/DateField';
import { fill } from '../format';

/* -------------------------------------------------------------------------- */
/*                                  CONSTANTS                                 */
/* -------------------------------------------------------------------------- */

const MAX_ADULTS = 20;
const MAX_CHILDREN = 10;
const DEFAULT_CHILD_AGE = 8;
const AGES = Array.from({ length: 18 }, (_, age) => age);

/* -------------------------------------------------------------------------- */
/*                                 COMPONENTS                                 */
/* -------------------------------------------------------------------------- */

/** The guests field: adults, children and each child's age, in a popover. */
export function GuestsField({
  view,
  adults,
  childAges,
  onChange,
}: {
  view: View;
  adults: number;
  childAges: number[];
  onChange: (adults: number, childAges: number[]) => void;
}): ReactElement {
  const { messages: m, id } = view;
  const pop = useRef<HTMLDivElement>(null);
  const popId = `${id}-guests`;
  const setChildren = (count: number) =>
    onChange(
      adults,
      Array.from({ length: count }, (_, index) => childAges[index] ?? DEFAULT_CHILD_AGE)
    );
  return (
    <div className="hl-jr-field hl-jr-guests">
      <span className="hl-jr-label" id={`${popId}-label`}>
        {m.guests}
      </span>
      <button
        type="button"
        className="hl-jr-field__value"
        aria-labelledby={`${popId}-label ${popId}-value`}
        aria-haspopup="dialog"
        popoverTarget={popId}
        id={`${popId}-value`}
      >
        {guestsText(view, adults, childAges.length)}
      </button>
      <div
        ref={pop}
        id={popId}
        popover="auto"
        role="dialog"
        aria-label={m.guests}
        className="hl-jr-pop"
      >
        <div className="hl-jr-pop__row">
          <span>{m.adultsLabel}</span>
          <Stepper
            view={view}
            label={m.adultsLabel}
            value={adults}
            min={1}
            max={MAX_ADULTS}
            onChange={(next) => onChange(next, childAges)}
          />
        </div>
        <div className="hl-jr-pop__row">
          <span>
            {m.childrenLabel}
            <small>{m.childrenHint}</small>
          </span>
          <Stepper
            view={view}
            label={m.childrenLabel}
            value={childAges.length}
            min={0}
            max={MAX_CHILDREN}
            onChange={setChildren}
          />
        </div>
        {childAges.map((age, index) => (
          <label key={index} className="hl-jr-pop__row">
            <span>{fill(m.childAge, { n: index + 1 })}</span>
            <select
              className="hl-jr-select"
              value={age}
              onChange={(event) =>
                onChange(
                  adults,
                  childAges.map((value, at) => (at === index ? Number(event.target.value) : value))
                )
              }
            >
              {AGES.map((value) => (
                <option key={value} value={value}>
                  {fill(m.years, { n: value })}
                </option>
              ))}
            </select>
          </label>
        ))}
        <button
          type="button"
          className="hl-jr-btn hl-jr-btn--wide"
          onClick={() => pop.current?.hidePopover()}
        >
          {m.done}
        </button>
      </div>
    </div>
  );
}

/** The stay's two dates as the M40 split date field (Arrivée / Départ). */
export function StayDates({
  view,
  value,
  onChange,
  inert,
}: {
  view: View;
  value: CalendarValue;
  onChange: (value: CalendarValue) => void;
  inert: boolean;
}): ReactElement {
  const { messages: m } = view;
  return (
    <DateField
      id={`${view.id}-dates`}
      mode="range"
      look="split"
      months="auto"
      value={value}
      min="today"
      minNights={1}
      firstDay={view.firstDay}
      locale={view.locale}
      dir={view.dir}
      label={m.calendarTitle}
      fromLabel={m.arrival}
      toLabel={m.departure}
      labels={view.calendar}
      onChange={onChange}
      inert={inert}
    />
  );
}

/**
 * `bookingSearch`: dates and guests, then « Voir les disponibilités » to the
 * results page with the search in its query. The hero look sits on a photo
 * with the pop shadow; the compact one tops a results list. While the site
 * takes no bookings it is the setup / paused card instead (13J, 13K).
 */
export function SearchView({ view }: { view: View }): ReactElement {
  const { messages: m } = view;
  const { offer } = useOffer(view);
  const query = useQuery();
  const [search, setSearch] = useState<SearchValue | null>(null);
  const [adults, setAdults] = useState(2);
  const [childAges, setChildAges] = useState<number[]>([]);
  const [dates, setDates] = useState<CalendarValue>(null);

  /* The current search, once mounted: a results page's compact bar shows it. */
  const current = query?.toString() ?? null;
  useEffect(() => {
    const found = searchOf(current === null ? null : new URLSearchParams(current));
    if (!found) return;
    setSearch(found);
    setAdults(found.adults);
    setChildAges(found.childAges);
    setDates({ from: found.from, to: found.to });
  }, [current]);

  if (offer && offer.bookings !== 'open') return <StateCard view={view} offer={offer} />;

  const range = typeof dates === 'object' && dates !== null ? dates : null;
  const ready = Boolean(range?.from && range.to);
  const submit = () => {
    if (!range?.from || !range.to) {
      document.getElementById(`${view.id}-dates-b0`)?.click();
      return;
    }
    const next: SearchValue = { from: range.from, to: range.to, adults, childAges };
    window.location.assign(hrefWith(view.hrefs.results, searchParams(next)));
  };

  return (
    <form
      className={view.look === 'compact' ? 'hl-jr-search hl-jr-search--compact' : 'hl-jr-search'}
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      data-ready={ready || undefined}
      data-search={search ? 'current' : undefined}
    >
      <StayDates view={view} value={dates} onChange={setDates} inert={!view.target} />
      <GuestsField
        view={view}
        adults={adults}
        childAges={childAges}
        onChange={(nextAdults, nextAges) => {
          setAdults(nextAdults);
          setChildAges(nextAges);
        }}
      />
      <button type="submit" className="hl-jr-btn" aria-label={m.search}>
        <Icon view={view} name="magnifying-glass" />
        <span className="hl-jr-search__cta">{m.search}</span>
      </button>
    </form>
  );
}
