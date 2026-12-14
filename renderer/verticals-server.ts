/* -------------------------------------------------------------------------- */
/*                                DEPENDENCIES                                */
/* -------------------------------------------------------------------------- */

import type { ReactElement } from 'react';
import type { BlockDefinition, SiteRenderContext } from './blocks/types';
import type { MediaDoc, ResolvedCollection } from './contracts';
import type { JourneysSource } from './contracts/guards';
import type { ScopeBook } from './state/schema';
import type { RendererVerticalKey, VerticalBlockKey } from './verticals';
import {
  availabilityCalendarBlock,
  bookingCheckoutBlock,
  bookingConfirmationBlock,
  bookingResumeBlock,
  bookingSearchBlock,
  directionsBlock,
  experienceDetailBlock,
  experienceListBlock,
  priceFromBlock,
  unitTypeDetailBlock,
  unitTypeListBlock,
} from './blocks/journeys';
import { BookIsland as JourneysBookIsland } from './blocks/journeys/Component';
import { readJourneysSnapshot, resolveJourneysSource } from './blocks/journeys/snapshot';
import { compileJourneysSpec } from './spec/verticals-journeys';

/* -------------------------------------------------------------------------- */
/*          WHAT A VERTICAL RUNS WHEN A PAGE IS RENDERED (refactor V2)         */
/* -------------------------------------------------------------------------- */

/*
 * The code behind `verticals.ts`: per vertical, what the renderer calls on the server
 * (a build, the canvas, the starter). `blocks/index.ts`, `spec/compile.ts`,
 * `resolve/index.ts` and the scope block read it, so none of them imports a
 * vertical's folder.
 *
 * Its island's client component is not here: a server module imports client code
 * through `render/island.tsx` alone (`client-boundary.test.ts`), and the kernel loads
 * each island as its own chunk (`apps/builder/kernel/islands.tsx`).
 *
 * A new vertical adds its key to `verticals.ts` and its entry here; the mapped type
 * below refuses a registry that misses one, or a block its descriptor does not list.
 */

/** What a spec compile hands a vertical for its file's body. */
export interface VerticalSpecCompileContext {
  /** The site's enabled locales, the source first. */
  locales: readonly string[];
  /** A spec media path → the snapshot's media id. */
  media: (path: string) => string;
  /** Is this a spec media path? */
  isMediaPath: (value: unknown) => value is string;
}

/** What a binding is read with: the page's language, the site's, its media. */
export interface VerticalSourceContext {
  locale: string;
  source: string;
  media: Record<string, MediaDoc>;
}

export interface RendererVerticalServer<K extends RendererVerticalKey = RendererVerticalKey> {
  /** Its block definitions, by key: exactly the blocks its descriptor lists. */
  blocks: { readonly [B in VerticalBlockKey<K>]: BlockDefinition };
  /**
   * `hlou/site/verticals/<key>.json`'s body → the vertical's part of the snapshot
   * (decision 395), or null when the body paints nothing.
   */
  compileSpec(
    body: unknown,
    ctx: VerticalSpecCompileContext
  ): { data: unknown; preview?: unknown } | null;
  /**
   * One of its binding sources as a resolved collection, from its part of the
   * snapshot (`verticalData`, unvalidated). An absent part resolves to an empty one.
   */
  resolveSource(data: unknown, source: string, ctx: VerticalSourceContext): ResolvedCollection;
  /**
   * The shell of the island a booking scope mounts (`scope.book.to` names the
   * vertical); only for a vertical whose descriptor says `books`.
   */
  BookIsland?: (props: {
    scopeId: string;
    book: ScopeBook;
    context: SiteRenderContext;
  }) => ReactElement | null;
}

export const RENDERER_VERTICAL_SERVER: {
  readonly [K in RendererVerticalKey]: RendererVerticalServer<K>;
} = {
  journeys: {
    blocks: {
      bookingSearch: bookingSearchBlock,
      unitTypeList: unitTypeListBlock,
      unitTypeDetail: unitTypeDetailBlock,
      availabilityCalendar: availabilityCalendarBlock,
      priceFrom: priceFromBlock,
      experienceList: experienceListBlock,
      experienceDetail: experienceDetailBlock,
      bookingCheckout: bookingCheckoutBlock,
      bookingConfirmation: bookingConfirmationBlock,
      directions: directionsBlock,
      bookingResume: bookingResumeBlock,
    },
    compileSpec: compileJourneysSpec,
    /* The descriptor's sources are the snapshot reader's: `verticalBindingOf` let
       no other through. */
    resolveSource: (data, source, ctx) =>
      resolveJourneysSource(readJourneysSnapshot(data), source as JourneysSource, ctx),
    BookIsland: JourneysBookIsland,
  },
};

/** Every vertical's block definitions, in one record: what `blockRegistry` spreads. */
export const VERTICAL_BLOCKS = Object.assign(
  {},
  ...Object.values(RENDERER_VERTICAL_SERVER).map((vertical) => vertical.blocks)
) as { readonly [B in VerticalBlockKey]: BlockDefinition };
