'use client';

/* -------------------------------------------------------------------------- */
/*                                DEPENDENCIES                                */
/* -------------------------------------------------------------------------- */
import { useEffect, useState } from 'react';

import type { ReactElement } from 'react';
import type { Draft, DraftWhat } from '../checkout/draft';
import type { View } from './shared';
import { guestsText, Icon, Photo, useMounted, useOffer } from './shared';

import {
  clearDraft,
  EMPTY_GUEST,
  localDay,
  onDraftChange,
  readDraft,
  settlePaymentDraft,
} from '../checkout/draft';
import { dayRange, dayWeek, nightsBetween, plural, shiftDay } from '../format';

/* -------------------------------------------------------------------------- */
/*                                   HELPERS                                  */
/* -------------------------------------------------------------------------- */

/** What the canvas draws: a stay two weeks out, so the designer sees the block. */
function sample(view: View): Draft {
  const from = shiftDay(view.today ?? localDay(new Date()), 14);
  return {
    v: 1,
    kind: 'checkout',
    savedAt: '',
    href: '#',
    key: '',
    what: {
      ...(view.first?.unitTypes[0] ? { unitTypeId: view.first.unitTypes[0].id } : {}),
      from,
      to: shiftDay(from, 2),
      adults: 2,
      children: 0,
    },
    extras: {},
    added: null,
    guest: EMPTY_GUEST,
    choice: null,
  };
}

/** « 12 – 14 déc. · 2 nuits · 2 adultes », or « mer. 12 déc. · 2 adultes » for an outing. */
function whenText(view: View, what: DraftWhat): string {
  const { locale, dir, messages: m } = view;
  const party = guestsText(view, what.adults, what.children);
  if (!what.to) return `${dayWeek(what.from, locale)} · ${party}`;
  const nights = plural(nightsBetween(what.from, what.to), m.nights, locale);
  return `${dayRange(what.from, what.to, locale, dir)} · ${nights} · ${party}`;
}

/* -------------------------------------------------------------------------- */
/*                                  COMPONENT                                 */
/* -------------------------------------------------------------------------- */

/**
 * `bookingResume` (« Réservation en cours »): the booking this guest started on
 * this device and did not finish (`checkout/draft.ts`), with « Reprendre » back
 * to the filled checkout and « Effacer », which asks once, then drops it and
 * the hold. A booking left at the payment page reads « Paiement en attente »
 * and leads to its confirmation page, which offers to pay again; the block
 * first asks the booking how it stands, and says nothing when it is paid or
 * gone (`settlePaymentDraft`). With none it
 * draws nothing (the block's frame folds away, `site.css`); the canvas draws a
 * sample so the block can be placed.
 */
export function ResumeView({ view }: { view: View }): ReactElement | null {
  const { messages: m, target } = view;
  const r = m.resume_;
  const mounted = useMounted();
  const { offer, failed } = useOffer(view);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [asking, setAsking] = useState(false);

  /* The payment draft the booking's own state confirmed as still waiting (its href). */
  const [waiting, setWaiting] = useState<string | null>(null);

  /* The property's zone, from the snapshot at first paint: the draft's first day is
     past by its calendar, not the device's (JD1). */
  const zone = offer?.property.timezone;
  useEffect(() => {
    /* No zone yet (no snapshot, the offer on its way): reading now could drop, by the
       device's day, a draft still good at the property. An offer that failed reads anyway. */
    if (!target || (!zone && !failed)) return;
    let live = true;
    let asked = '';
    const read = () => {
      const kept = readDraft(target, new Date(), zone);
      setDraft(kept);
      /* « Paiement en attente » is said only once the booking says so: paid since, or
         run out, the draft goes without the confirmation page being opened (L4c). */
      if (kept?.kind !== 'payment' || kept.href === asked) return;
      asked = kept.href;
      void settlePaymentDraft(target, kept).then((dropped) => {
        if (live && !dropped) setWaiting(kept.href);
      });
    };
    read();
    const stop = onDraftChange(target, read);
    return () => {
      live = false;
      stop();
    };
  }, [target, zone, failed]);

  const kept = draft?.kind === 'payment' && draft.href !== waiting ? null : draft;
  const shown = target ? kept : mounted ? sample(view) : null;
  if (!shown) return null;

  const pay = shown.kind === 'payment';
  const { what } = shown;
  const id = what.unitTypeId ?? what.experienceId;
  const name =
    offer?.unitTypes.find((entry) => entry.id === what.unitTypeId)?.name ??
    offer?.experiences.find((entry) => entry.id === what.experienceId)?.name ??
    '';
  const line = [name, whenText(view, what)].filter(Boolean).join(' · ');
  const card = view.look === 'card';

  return (
    <div
      className={card ? 'hl-jr-resume hl-jr-resume--card' : 'hl-jr-resume'}
      role="region"
      aria-label={pay ? r.payTitle : r.title}
    >
      {card ? <Photo view={view} id={id} className="hl-jr-resume__media" /> : null}
      <span className="hl-jr-resume__icon" aria-hidden="true">
        <Icon view={view} name={pay ? 'lock' : 'calendar'} />
      </span>
      <div className="hl-jr-resume__text">
        <b>{pay ? r.payTitle : r.title}</b>
        <span>{pay ? `${r.payLead} ${line}` : line}</span>
      </div>
      <div className="hl-jr-resume__actions" aria-live="polite">
        {asking ? (
          <>
            <span className="hl-jr-soft">{m.clearAsk}</span>
            <button
              type="button"
              className="hl-jr-link"
              onClick={() => {
                if (target) clearDraft(target);
                setAsking(false);
              }}
            >
              {m.clearYes}
            </button>
            <button type="button" className="hl-jr-link" onClick={() => setAsking(false)}>
              {m.clearNo}
            </button>
          </>
        ) : (
          <>
            <a className="hl-jr-btn" href={shown.href}>
              <Icon view={view} name="arrow-right" />
              {pay ? r.payCta : r.cta}
            </a>
            <button type="button" className="hl-jr-link" onClick={() => setAsking(true)}>
              {r.clear}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
