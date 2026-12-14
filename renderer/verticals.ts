/* -------------------------------------------------------------------------- */
/*                    THE VERTICALS THE RENDERER KNOWS (V2)                   */
/* -------------------------------------------------------------------------- */

/*
 * A vertical's part of the renderer, as data (refactor V2, REVIEW V7–V9): the one
 * place this package lists what a vertical puts on the wire. The compile, the guards,
 * the binding resolver, the scope's schema and the endpoint helpers read it, so none
 * of them names a vertical.
 *
 * The renderer imports no `@hlou/*` and is vendored into the starter, so its
 * registration is this file, inside the renderer. No import here, on purpose: a
 * browser island may read it (`contracts/guards.ts` does) without taking zod, React or
 * a block with it. The code a vertical brings is listed beside it:
 *
 *   - `verticals-server.ts`  its blocks, its spec compile, its binding resolver, its
 *                            book island's shell (what renders on the server);
 *   - `render/island.tsx`    its island's client component (the only file a client
 *                            component may be imported into, `client-boundary.test.ts`),
 *                            and the kernel's loader beside it.
 *
 * Both are typed against this list: a vertical declared here and missing there does
 * not compile.
 */

/**
 * The verticals a site may run, as the renderer spells them. A literal copy of
 * `VERTICALS` in `@hlou/contracts/verticals`; a contracts test keeps the two equal
 * (through `SITE_SPEC_VERTICALS`, which is this list).
 */
export const RENDERER_VERTICAL_KEYS = ['journeys'] as const;
export type RendererVerticalKey = (typeof RENDERER_VERTICAL_KEYS)[number];

/** What one vertical puts on the wire. Every string in it is stored or served. */
export interface RendererVertical {
  /** Its id: the key under `snapshot.verticals` and of `hlou/site/verticals/<key>.json`. */
  key: RendererVerticalKey;
  /**
   * The binding's first spelling, kept for good: `{ $journeys: 'offer' }` reads the
   * same as `{ $vertical: { key: 'journeys', source: 'offer' } }`. Stored documents
   * and starter folders carry it and are never rewritten. Null for a vertical that
   * only ever had `$vertical`.
   */
  bindingAlias: `$${string}` | null;
  /** The read-only sources a binding may name. */
  bindingSources: readonly string[];
  /**
   * In a scope's catalog, the kind of a source's records when they are all of one
   * (`unitTypes` are stays); a source left out says each record's own `kind`.
   */
  sourceKinds: Readonly<Record<string, 'stay' | 'activity'>>;
  /** Its segment of the public API, between `/api/v1` and the project id. */
  publicSegment: `/public/${string}/`;
  /** The name of its island (`render/island.tsx`): one lazy chunk for all its blocks. */
  island: string;
  /** Its blocks, in shelf order. */
  blocks: readonly string[];
  /** A scope may book with it: `scope.book.to` takes its key. */
  books: boolean;
}

export const RENDERER_VERTICALS = {
  /* Hlou Journeys: the « Réservation » shelf, the offer as a binding source. */
  journeys: {
    key: 'journeys',
    bindingAlias: '$journeys',
    /* `offer` (decision 397): the stays then the activities, each with its `kind`. */
    bindingSources: ['unitTypes', 'experiences', 'extras', 'property', 'offer'],
    sourceKinds: { unitTypes: 'stay', experiences: 'activity' },
    publicSegment: '/public/journeys/',
    island: 'journeys',
    blocks: [
      'bookingSearch',
      'unitTypeList',
      'unitTypeDetail',
      'availabilityCalendar',
      'priceFrom',
      'experienceList',
      'experienceDetail',
      'bookingCheckout',
      'bookingConfirmation',
      'directions',
      'bookingResume',
    ],
    books: true,
  },
} as const satisfies { readonly [K in RendererVerticalKey]: RendererVertical & { key: K } };

/** A block a vertical brings. */
export type VerticalBlockKey<K extends RendererVerticalKey = RendererVerticalKey> =
  (typeof RENDERER_VERTICALS)[K]['blocks'][number];

/** An island a vertical brings. */
export type VerticalIslandName = (typeof RENDERER_VERTICALS)[RendererVerticalKey]['island'];

/** A vertical a scope may book with: `scope.book.to`. */
export type BookingVerticalKey = {
  [K in RendererVerticalKey]: (typeof RENDERER_VERTICALS)[K]['books'] extends true ? K : never;
}[RendererVerticalKey];

export const BOOKING_VERTICAL_KEYS = RENDERER_VERTICAL_KEYS.filter(
  (key): key is BookingVerticalKey => RENDERER_VERTICALS[key].books
);

/** Every vertical's blocks, vertical by vertical, in shelf order. */
export const VERTICAL_BLOCK_KEYS = RENDERER_VERTICAL_KEYS.flatMap(
  (key): readonly VerticalBlockKey[] => RENDERER_VERTICALS[key].blocks
);

/* -------------------------------------------------------------------------- */
/*                                  FUNCTIONS                                 */
/* -------------------------------------------------------------------------- */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function isRendererVerticalKey(value: unknown): value is RendererVerticalKey {
  return typeof value === 'string' && (RENDERER_VERTICAL_KEYS as readonly string[]).includes(value);
}

/** A vertical's descriptor, or null for a key the renderer does not know. */
export function rendererVertical(key: unknown): RendererVertical | null {
  return isRendererVerticalKey(key) ? RENDERER_VERTICALS[key] : null;
}

/** The vertical a block belongs to, or null for one of the renderer's own. */
export function blockVertical(blockKey: string): RendererVerticalKey | null {
  for (const key of RENDERER_VERTICAL_KEYS) {
    if ((RENDERER_VERTICALS[key].blocks as readonly string[]).includes(blockKey)) return key;
  }
  return null;
}

/** A binding to a vertical's source, whichever way it was written. */
export interface VerticalBinding {
  key: RendererVerticalKey;
  source: string;
}

function hasSource(vertical: RendererVertical, source: string): boolean {
  return vertical.bindingSources.includes(source);
}

/**
 * What a vertical binding reads, or null for anything else. Two spellings, one
 * meaning: `{ $vertical: { key, source } }`, and the vertical's alias
 * (`{ $journeys: source }`). A key the renderer does not know, or a source the
 * vertical does not have, is no binding: the value is left as it is.
 */
export function verticalBindingOf(value: unknown): VerticalBinding | null {
  if (!isRecord(value)) return null;
  const named = value.$vertical;
  if (isRecord(named)) {
    const vertical = rendererVertical(named.key);
    return vertical && typeof named.source === 'string' && hasSource(vertical, named.source)
      ? { key: vertical.key, source: named.source }
      : null;
  }
  for (const key of RENDERER_VERTICAL_KEYS) {
    const vertical: RendererVertical = RENDERER_VERTICALS[key];
    const source = vertical.bindingAlias ? value[vertical.bindingAlias] : undefined;
    if (typeof source === 'string' && hasSource(vertical, source)) return { key, source };
  }
  return null;
}

/**
 * The key a vertical source's resolved collection carries (`journeys.unitTypes`), read
 * back: its vertical and its source, or null for a site collection's.
 */
export function verticalOfCollectionKey(collectionKey: string): VerticalBinding | null {
  const dot = collectionKey.indexOf('.');
  if (dot < 0) return null;
  const key = collectionKey.slice(0, dot);
  return isRendererVerticalKey(key) ? { key, source: collectionKey.slice(dot + 1) } : null;
}
