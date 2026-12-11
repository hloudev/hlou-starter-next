/* -------------------------------------------------------------------------- */
/*                                    TYPES                                   */
/* -------------------------------------------------------------------------- */

/*
 * The hand-off between a booking scope's form island and its book island
 * (decision 396). Both load on their own (the book island lazily, in the
 * Journeys chunk), so they meet here, on `globalThis` like the scope
 * registry: the book island registers its booker by scope id, the form waits
 * for it. No React, no zod, no Journeys code: the form island imports it.
 */

/** A form field the guest typed, as the form island read it. */
export type BookFormField = { key: string; type: string };

/** What the form hands the book island: its typed values and their fields. */
export type BookFormInput = {
  values: Record<string, unknown>;
  fields: BookFormField[];
};

/** The booking's outcome; a failure carries its code and the words the form shows. */
export type BookResult = { ok: true } | { ok: false; code: string; message: string };

export type Booker = (input: BookFormInput) => Promise<BookResult>;

type Entry = { booker: Booker | null; waiting: Array<(booker: Booker) => void> };

/* -------------------------------------------------------------------------- */
/*                                  CONSTANTS                                 */
/* -------------------------------------------------------------------------- */

/** How long a form waits for a book island still loading. */
export const BOOKER_WAIT_MS = 10_000;

/* -------------------------------------------------------------------------- */
/*                                   HELPERS                                  */
/* -------------------------------------------------------------------------- */

function entries(): Map<string, Entry> {
  const holder = globalThis as { __hlBookers?: Map<string, Entry> };
  return (holder.__hlBookers ??= new Map());
}

function entryOf(scopeId: string): Entry {
  const all = entries();
  let entry = all.get(scopeId);
  if (!entry) {
    entry = { booker: null, waiting: [] };
    all.set(scopeId, entry);
  }
  return entry;
}

/* -------------------------------------------------------------------------- */
/*                                  FUNCTIONS                                 */
/* -------------------------------------------------------------------------- */

/** The book island of scope `scopeId` takes the bookings; returns the release. */
export function registerBooker(scopeId: string, booker: Booker): () => void {
  const entry = entryOf(scopeId);
  entry.booker = booker;
  for (const resolve of entry.waiting.splice(0)) resolve(booker);
  return () => {
    if (entry.booker === booker) entry.booker = null;
  };
}

/** The booker of scope `scopeId`, waiting up to `waitMs` for its island; `null` if none came. */
export function bookerOf(scopeId: string, waitMs = BOOKER_WAIT_MS): Promise<Booker | null> {
  const entry = entryOf(scopeId);
  if (entry.booker) return Promise.resolve(entry.booker);
  return new Promise((resolve) => {
    const done = (booker: Booker | null) => {
      clearTimeout(timer);
      entry.waiting = entry.waiting.filter((fn) => fn !== done);
      resolve(booker);
    };
    const timer = setTimeout(() => done(null), waitMs);
    entry.waiting.push(done);
  });
}

/** Forgets every booker (tests). */
export function clearBookers(): void {
  entries().clear();
}
