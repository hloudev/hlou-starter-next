'use client';

/* -------------------------------------------------------------------------- */
/*                                DEPENDENCIES                                */
/* -------------------------------------------------------------------------- */
import type { ReactElement } from 'react';
import type { Offer, Selection } from '../api';
import type { View } from '../client/shared';
import type { Added, Offered } from './logic';
import { Section } from './Section';

import { childUnder } from '../client/Details';
import { Problem, StepRow } from '../client/shared';
import { dayWeek, departureTime, fill, plural } from '../format';

/* -------------------------------------------------------------------------- */
/*                                 COMPONENTS                                 */
/* -------------------------------------------------------------------------- */

/**
 * Who goes on the experience added to the stay: adults and
 * children under the property's cut-off, the stay's party to start with, within the
 * seats the departure has left.
 */
function ExperienceParty({
  view,
  added,
  under,
  room,
  onChange,
  onRemove,
}: {
  view: View;
  added: Added;
  under: number;
  room: number;
  onChange: (next: Added) => void;
  onRemove: () => void;
}): ReactElement {
  const { messages: m } = view;
  return (
    <div className="hl-jr-grid2">
      <StepRow
        view={view}
        label={m.adultsLabel}
        value={added.adults}
        min={1}
        max={Math.max(1, room - added.children)}
        onChange={(adults) => onChange({ ...added, adults })}
      />
      <StepRow
        view={view}
        label={fill(m.childrenUnder, { under })}
        value={added.children}
        min={0}
        max={Math.max(0, room - added.adults)}
        onChange={(children) => onChange({ ...added, children })}
      />
      <button type="button" className="hl-jr-link" onClick={onRemove}>
        {m.experienceRemove}
      </button>
    </div>
  );
}

/** An experience leaving during the stay, added to it: its departure, then who goes. */
export function ExperienceStep({
  view,
  n,
  offer,
  stay,
  offered,
  added,
  setAdded,
  seatGone,
  onPick,
}: {
  view: View;
  n: number;
  offer: Offer;
  stay: Selection['stays'][number];
  offered: readonly Offered[];
  added: Added | null;
  setAdded: (next: Added | null) => void;
  /** The experience whose seats went while it was being added (its name). */
  seatGone: string;
  /** A departure was clicked (its experience's name): before `setAdded`. */
  onPick: (name: string) => void;
}): ReactElement {
  const { messages: m, locale } = view;
  return (
    <Section n={n} title={m.stepExperience}>
      <p className="hl-jr-soft">{m.experienceLead}</p>
      {seatGone ? <Problem view={view} text={fill(m.experienceFull, { name: seatGone })} /> : null}
      <div className="hl-jr-deps" role="radiogroup" aria-label={m.stepExperience}>
        {offered.map((entry) => {
          const on = added?.departureId === entry.id;
          return (
            <button
              key={entry.id}
              type="button"
              role="radio"
              aria-checked={on}
              className={on ? 'hl-jr-dep hl-jr-dep--on' : 'hl-jr-dep'}
              onClick={() => {
                onPick(entry.experience.name);
                const room = Math.max(1, entry.seatsLeft);
                const adults = Math.min(Math.max(1, stay.adults), room);
                setAdded(
                  on
                    ? null
                    : {
                        experienceId: entry.experience.id,
                        departureId: entry.id,
                        adults,
                        children: Math.min(stay.childAges.length, room - adults),
                      }
                );
              }}
            >
              <b>{entry.experience.name}</b>
              <span>
                {dayWeek(entry.localDate, locale)} ·{' '}
                {departureTime(entry.startsAt, offer.property.timezone, locale)}
              </span>
              <span>{plural(entry.seatsLeft, m.seatsLeft, locale)}</span>
            </button>
          );
        })}
      </div>
      {added ? (
        <ExperienceParty
          view={view}
          added={added}
          under={childUnder(offer)}
          room={offered.find((entry) => entry.id === added.departureId)?.seatsLeft ?? 1}
          onChange={setAdded}
          onRemove={() => setAdded(null)}
        />
      ) : null}
    </Section>
  );
}
