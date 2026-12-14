'use client';

/* -------------------------------------------------------------------------- */
/*                                DEPENDENCIES                                */
/* -------------------------------------------------------------------------- */
import { useCallback, useMemo, useRef, useState } from 'react';

import type { ApiTarget, Selection } from '../api';
import type { Holds } from './hold';
import { createHolds, errorCode, holdKey } from './hold';

import { BOOKING_ERRORS, BookingApiError } from '../api';

/* -------------------------------------------------------------------------- */
/*                                    TYPES                                   */
/* -------------------------------------------------------------------------- */

/** Where the booking page's hold stands, and so what the page shows. */
export type Phase =
  | { kind: 'loading' }
  | { kind: 'ready'; holdId: string; expiresAt: string }
  | { kind: 'gone'; alternatives: Array<{ checkIn: string; checkOut: string }> }
  | { kind: 'expired' }
  | { kind: 'failed' }
  | { kind: 'handoff'; link: string; amountMinor: number };

/* -------------------------------------------------------------------------- */
/*                                   HELPERS                                  */
/* -------------------------------------------------------------------------- */

/** Dates gone, with the free ones nearby the API names. */
export function goneOf(details: Record<string, unknown> | null): Phase {
  const alternatives = details?.alternatives;
  return {
    kind: 'gone',
    alternatives: Array.isArray(alternatives)
      ? (alternatives as Array<{ checkIn: string; checkOut: string }>)
      : [],
  };
}

/**
 * A refusal that is about an outing's seats and leaves something standing: a hold
 * was there before, or the selection has nights of its own. Also on a page just
 * opened: an outing kept from a visit before, sold out since, must not cost the
 * guest their nights. An outing booked alone is simply gone.
 */
export function seatGone(
  details: Record<string, unknown> | null,
  hadHold: boolean,
  next: Pick<Selection, 'stays'>
): boolean {
  return Boolean(details?.departureId) && (hadHold || next.stays.length > 0);
}

/* -------------------------------------------------------------------------- */
/*                                    HOOK                                    */
/* -------------------------------------------------------------------------- */

/**
 * The booking page's hold (`hold.ts` is the rule; this is its place on the
 * page): `hold(selection)` holds the nights or seats as the page opens, again
 * on demand, and again when an experience joins the stay. Calls run one after
 * another (`queue`), each with the hold the last one left. `onSeatGone`: the
 * experience's seats went while it was being added; the stay's hold still stands.
 */
export function useHold(
  target: ApiTarget | null,
  onSeatGone: () => void
): {
  holds: Holds | null;
  phase: Phase;
  setPhase: (phase: Phase) => void;
  hold: (next: Selection) => void;
  /** Every hold asked so far has answered once this settles. */
  queue: { current: Promise<void> };
} {
  const holds = useMemo(() => (target ? createHolds(target) : null), [target]);
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const queue = useRef<Promise<void>>(Promise.resolve());

  const hold = useCallback(
    (next: Selection) => {
      if (!holds) return;
      queue.current = queue.current.then(async () => {
        const before = holds.held();
        /* Already held as asked (the checkout flushed it before the timer fired). */
        if (before?.key !== holdKey(next)) {
          setPhase((current) => (current.kind === 'ready' ? current : { kind: 'loading' }));
        }
        try {
          const held = await holds.take(next);
          setPhase({ kind: 'ready', holdId: held.id, expiresAt: held.expiresAt });
        } catch (error) {
          const code = errorCode(error);
          const details = error instanceof BookingApiError ? error.details : null;
          if (code === BOOKING_ERRORS.holdExpired) {
            setPhase({ kind: 'expired' });
          } else if (code !== BOOKING_ERRORS.unavailable) {
            setPhase({ kind: 'failed' });
          } else if (seatGone(details, Boolean(before), next)) {
            onSeatGone();
          } else {
            setPhase(goneOf(details));
          }
        }
      });
    },
    [holds, onSeatGone]
  );

  return { holds, phase, setPhase, hold, queue };
}
