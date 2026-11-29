'use client';

/* -------------------------------------------------------------------------- */
/*                                DEPENDENCIES                                */
/* -------------------------------------------------------------------------- */
import { useEffect, useState } from 'react';

import type { ReactElement } from 'react';
import type { Availability, Offer, OfferExperience, OfferUnitType } from '../api';
import type { Search, View } from './shared';
import { SearchView } from './Search';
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
  useOffer,
  useQuery,
} from './shared';

import { getBooking } from '../api';
import { dayRange, dayShort, fill, plural } from '../format';

/* -------------------------------------------------------------------------- */
/*                                   HELPERS                                  */
/* -------------------------------------------------------------------------- */

type Result = Availability['unitTypes'][number];

/** The stay's own price: its nights (and anything priced with them), taxes aside. */
export function stayPrice(result: Result): number | null {
  const quote = result.quote;
  if (!quote) return null;
  return quote.totalMinor - quote.taxesMinor;
}

/** An experience's length: « 2 h », « 1 h 30 ». */
export function durationText(view: View, minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0
    ? fill(view.messages.duration, { h })
    : fill(view.messages.durationMinutes, { h, m: String(m).padStart(2, '0') });
}

/** « à partir de 240 TND / nuit » (« / pers. » for a per-person price). */
export function priceFromText(
  view: View,
  offer: Offer,
  priceFrom: { amountMinor: number; basis: 'unit' | 'person' },
  unit: 'night' | 'outing'
): string {
  const money = moneyOf(view, offer.property.currency);
  const { messages: m } = view;
  const per =
    unit === 'night' ? m.perNight : priceFrom.basis === 'person' ? m.perPerson : m.perGroup;
  return `${fill(m.from, { amount: money(priceFrom.amountMinor) })} ${per}`;
}

/** The units a stay page lists: every published type (drafts too on a preview build). */
function listedUnitTypes(offer: Offer): OfferUnitType[] {
  return offer.unitTypes.filter(
    (unit) => unit.status === 'published' || offer.environment === 'preview'
  );
}

function listedExperiences(offer: Offer): OfferExperience[] {
  return offer.experiences.filter(
    (experience) => experience.status === 'published' || offer.environment === 'preview'
  );
}

/* -------------------------------------------------------------------------- */
/*                                 COMPONENTS                                 */
/* -------------------------------------------------------------------------- */

/** One unit type's row: photo, mode, name, line, capacity, then its price and action. */
function UnitRow({
  view,
  offer,
  unit,
  search,
  result,
}: {
  view: View;
  offer: Offer;
  unit: OfferUnitType;
  search: Search | null;
  result: Result | null;
}): ReactElement {
  const { messages: m, locale } = view;
  const money = moneyOf(view, offer.property.currency);
  const free = result?.available === true && result.quote !== null;
  const off = result !== null && !free;
  const price = result ? stayPrice(result) : null;
  const mode = result?.bookingMode ?? unit.bookingMode;
  const nights = search ? plural(result?.quote?.stays[0]?.nights ?? 0, m.nights, locale) : '';
  return (
    <article className={off ? 'hl-jr-result hl-jr-result--off' : 'hl-jr-result'}>
      <Photo view={view} id={unit.id} className="hl-jr-result__media" />
      <div className="hl-jr-result__body">
        <ModeTag view={view} mode={mode} />
        <h3 className="hl-jr-h3">{unit.name}</h3>
        {unit.summary ? <p className="hl-jr-soft">{unit.summary}</p> : null}
        <div className="hl-jr-amen">
          <span>
            <Icon view={view} name="users" />
            {fill(m.sleeps, { count: unit.maxOccupancy })}
          </span>
          {unit.amenities.slice(0, 2).map((amenity) => (
            <span key={amenity}>
              <Icon view={view} name="bed" />
              {amenity}
            </span>
          ))}
        </div>
      </div>
      <div className="hl-jr-result__side">
        {off ? (
          <>
            <span className="hl-jr-label">{m.unavailable}</span>
            {result && result.alternatives.length > 0 ? (
              <>
                <span className="hl-jr-soft">{m.tryDates}</span>
                <div className="hl-jr-chips">
                  {result.alternatives.slice(0, 3).map((stay) => (
                    <a
                      key={stay.checkIn}
                      className="hl-jr-chip"
                      href={hrefWith('', {
                        ...searchParams({ ...search!, from: stay.checkIn, to: stay.checkOut }),
                      })}
                    >
                      {dayRange(stay.checkIn, stay.checkOut, locale, view.dir)}
                    </a>
                  ))}
                </div>
              </>
            ) : null}
          </>
        ) : search && price !== null ? (
          <>
            <span className="hl-jr-price">{money(price)}</span>
            <span className="hl-jr-soft">{fill(m.forStay, { nights })}</span>
            <a
              className="hl-jr-btn"
              href={hrefWith(view.hrefs.checkout, { unit: unit.id, ...searchParams(search) })}
            >
              {mode === 'instant' ? m.choose : m.ask}
            </a>
          </>
        ) : (
          <>
            {unit.priceFrom ? (
              <span className="hl-jr-soft">
                {priceFromText(view, offer, unit.priceFrom, 'night')}
              </span>
            ) : null}
            <a
              className="hl-jr-btn hl-jr-btn--ghost"
              href={hrefWith(view.hrefs.detail, { unit: unit.id })}
            >
              {m.see}
            </a>
          </>
        )}
      </div>
    </article>
  );
}

/** One experience's row (« Pendant votre séjour »): photo, name, when, price per person. */
function ExperienceRow({
  view,
  offer,
  experience,
}: {
  view: View;
  offer: Offer;
  experience: OfferExperience;
}): ReactElement {
  return (
    <article className="hl-jr-result hl-jr-result--outing">
      <Photo view={view} id={experience.id} className="hl-jr-result__media" />
      <div className="hl-jr-result__body">
        <ModeTag view={view} mode={experience.bookingMode} />
        <h3 className="hl-jr-h3">{experience.name}</h3>
        {experience.summary ? <p className="hl-jr-soft">{experience.summary}</p> : null}
        <div className="hl-jr-amen">
          <span>
            <Icon view={view} name="clock" />
            {durationText(view, experience.durationMin)}
          </span>
        </div>
      </div>
      <div className="hl-jr-result__side">
        {experience.priceFrom ? (
          <span className="hl-jr-soft">
            {priceFromText(view, offer, experience.priceFrom, 'outing')}
          </span>
        ) : null}
        <a
          className="hl-jr-btn hl-jr-btn--ghost"
          href={hrefWith(view.hrefs.experience, { experience: experience.id })}
        >
          {view.messages.see}
        </a>
      </div>
    </article>
  );
}

/**
 * `unitTypeList`: with a search in the query, « Libre du 2 déc. au 4 déc. »,
 * each type with its price for the stay (taken ones greyed, with free dates
 * nearby); without one, every type « à partir de ». Then the outings
 * (« Pendant votre séjour ») when the block shows them.
 */
export function UnitListView({ view }: { view: View }): ReactElement {
  const { messages: m, locale } = view;
  const { offer, failed } = useOffer(view);
  const query = useQuery();
  const search = searchOf(query);
  const key = search ? JSON.stringify(search) : '';
  const [answer, setAnswer] = useState<{ key: string; data: Availability | null; failed: boolean }>(
    {
      key: '',
      data: null,
      failed: false,
    }
  );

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
      (data) => live && setAnswer({ key, data, failed: false }),
      () => live && setAnswer({ key, data: null, failed: true })
    );
    return () => {
      live = false;
    };
  }, [view.target, key, locale]);

  if (!view.target && !offer) return <Pending rows={3} />;
  if (failed) return <Problem view={view} text={m.error} />;
  if (!offer || (search && answer.key !== key)) return <Pending rows={3} />;
  if (offer.bookings !== 'open') return <StateCard view={view} offer={offer} />;
  if (search && answer.failed) return <Problem view={view} text={m.error} />;

  const results = new Map((answer.data?.unitTypes ?? []).map((row) => [row.unitTypeId, row]));
  const units = listedUnitTypes(offer);
  /* Free ones first, in the offer's order; taken ones after. */
  const ordered = search
    ? [...units].sort(
        (a, b) =>
          Number(results.get(b.id)?.available ?? false) -
          Number(results.get(a.id)?.available ?? false)
      )
    : units;
  const experiences = view.showExperiences ? listedExperiences(offer) : [];
  const anyFree = !search || ordered.some((unit) => results.get(unit.id)?.available);

  return (
    <div className="hl-jr-list">
      <div className="hl-jr-list__head">
        <h2 className="hl-jr-h2">
          {search
            ? fill(m.resultsTitle, {
                from: dayShort(search.from, locale),
                to: dayShort(search.to, locale),
              })
            : m.calendarTitle}
        </h2>
        {view.showSearch ? <SearchView view={{ ...view, look: 'compact' }} /> : null}
      </div>
      {search ? null : <p className="hl-jr-soft">{m.pickDates}</p>}
      {anyFree ? null : <p className="hl-jr-soft">{m.noResults}</p>}
      {ordered.map((unit) => (
        <UnitRow
          key={unit.id}
          view={view}
          offer={offer}
          unit={unit}
          search={search}
          result={search ? (results.get(unit.id) ?? null) : null}
        />
      ))}
      {experiences.length > 0 ? (
        <>
          <p className="hl-jr-eyebrow">{m.duringStay}</p>
          {experiences.map((experience) => (
            <ExperienceRow key={experience.id} view={view} offer={offer} experience={experience} />
          ))}
        </>
      ) : null}
    </div>
  );
}

/** `experienceList`: the outings, each with its length and « à partir de ». */
export function ExperienceListView({ view }: { view: View }): ReactElement {
  const { offer, failed } = useOffer(view);
  if (failed) return <Problem view={view} text={view.messages.error} />;
  if (!offer) return <Pending rows={2} />;
  return (
    <div className="hl-jr-list">
      {listedExperiences(offer).map((experience) => (
        <ExperienceRow key={experience.id} view={view} offer={offer} experience={experience} />
      ))}
    </div>
  );
}

/** `priceFrom`: « à partir de 240 TND / nuit » for one unit type or outing. */
export function PriceFromView({ view }: { view: View }): ReactElement | null {
  const { offer } = useOffer(view);
  if (!offer) return <span className="hl-jr-from hl-jr-from--pending" aria-busy="true" />;
  const unit = offer.unitTypes.find((entry) => entry.id === view.unitTypeId);
  const experience = offer.experiences.find((entry) => entry.id === view.experienceId);
  const target = unit ?? experience ?? null;
  const priceFrom =
    target?.priceFrom ??
    (!view.unitTypeId && !view.experienceId
      ? (listedUnitTypes(offer)
          .map((entry) => entry.priceFrom)
          .filter((entry) => entry !== null)
          .sort((a, b) => a.amountMinor - b.amountMinor)[0] ?? null)
      : null);
  if (!priceFrom) return null;
  return (
    <span className="hl-jr-from">
      {priceFromText(view, offer, priceFrom, experience && !unit ? 'outing' : 'night')}
    </span>
  );
}
