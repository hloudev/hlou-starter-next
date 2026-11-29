/* -------------------------------------------------------------------------- */
/*                                DEPENDENCIES                                */
/* -------------------------------------------------------------------------- */

import type { ReactElement } from 'react';
import type { MediaDoc } from '../../contracts';
import type { BlockProps } from '../types';
import type {
  JourneysHrefs,
  JourneysIconName,
  JourneysIslandProps,
  JourneysKind,
} from './island-props';
import { journeysLayoutStyle } from './layout';
import { journeysMessages } from './messages';
import { journeysFirstPaint, readJourneysSnapshot } from './snapshot';
import { SITE_MEDIA_METADATA_KEY, SITE_VERTICALS_METADATA_KEY } from '../types';

import { verticalData } from '../../contracts/guards';
import { Island } from '../../render/island';
import { stateMessages } from '../../site/messages';
import { firstDayOfWeek } from '../../widgets/calendar/locale';
import { blockParts } from '../shared';
import { iconPaths } from '../widget-shell';

/* -------------------------------------------------------------------------- */
/*                                  CONSTANTS                                 */
/* -------------------------------------------------------------------------- */

const STATE_ICONS: JourneysIconName[] = ['calendar', 'pause', 'whatsapp-logo', 'warning-circle'];
const STEPPER: JourneysIconName[] = ['minus', 'plus'];
const MODE: JourneysIconName[] = ['lightning', 'hourglass'];

/** The icons each block draws: only these travel to the island, as path data. */
const ICONS: Record<JourneysKind, JourneysIconName[]> = {
  search: ['magnifying-glass', ...STEPPER, ...STATE_ICONS],
  unitList: ['magnifying-glass', ...MODE, 'users', 'bed', 'clock', ...STEPPER, ...STATE_ICONS],
  unitDetail: [...MODE, 'users', 'check', ...STEPPER, ...STATE_ICONS],
  calendar: [...MODE, ...STEPPER, ...STATE_ICONS],
  experienceList: [...MODE, 'clock', 'warning-circle'],
  experienceDetail: [...MODE, 'clock', 'map-pin', ...STEPPER, ...STATE_ICONS],
  priceFrom: [],
  checkout: [
    'timer',
    'lock',
    'x',
    'arrow-right',
    'check',
    'hourglass',
    'clock',
    'map-pin',
    ...STEPPER,
    ...STATE_ICONS,
  ],
  confirmation: [
    'check',
    'clock',
    'hourglass',
    'x',
    'lock',
    'map-pin',
    'whatsapp-logo',
    'warning-circle',
  ],
  directions: ['map-pin', 'compass', 'phone', 'whatsapp-logo', 'warning-circle'],
};

/** The blocks that open with the preview ribbon on a preview build (JD 13L). */
const RIBBON: ReadonlySet<JourneysKind> = new Set(['search', 'checkout', 'confirmation']);

/** The blocks drawn from the snapshot's offer until `GET /offer` answers (M50 J8b). */
const FIRST_PAINT: ReadonlySet<JourneysKind> = new Set([
  'unitList',
  'unitDetail',
  'experienceList',
  'experienceDetail',
  'priceFrom',
  'directions',
]);

/** The blocks that draw the offer's photos. */
const PHOTOS: ReadonlySet<JourneysKind> = new Set([
  'unitList',
  'unitDetail',
  'experienceList',
  'experienceDetail',
  'checkout',
]);

/* -------------------------------------------------------------------------- */
/*                                    TYPES                                   */
/* -------------------------------------------------------------------------- */

type ShellProps = {
  id: string;
  puck?: unknown;
  style?: unknown;
  elements?: unknown;
  look?: 'hero' | 'compact';
  resultsHref?: string;
  detailHref?: string;
  experienceHref?: string;
  checkoutHref?: string;
  confirmationHref?: string;
  unitTypeId?: string;
  experienceId?: string;
  showSearch?: boolean;
  showExperiences?: boolean;
};

/* -------------------------------------------------------------------------- */
/*                                   HELPERS                                  */
/* -------------------------------------------------------------------------- */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * The snapshot's offer for this block (`{ $journeys }`, M50 J8b), as the
 * island's first paint and photos: what `SiteRender` (or the canvas) put in
 * the metadata, read in the page's locale. Nothing for a kind that draws
 * neither, or a site whose snapshot carries no offer.
 */
function snapshotOffer(
  puck: unknown,
  kind: JourneysKind,
  locale: string,
  preview: boolean
): Pick<JourneysIslandProps, 'first' | 'photos'> {
  if (!FIRST_PAINT.has(kind) && !PHOTOS.has(kind)) return {};
  const metadata = isRecord(puck) && isRecord(puck.metadata) ? puck.metadata : {};
  const data = readJourneysSnapshot(
    verticalData(metadata[SITE_VERTICALS_METADATA_KEY], 'journeys')
  );
  if (!data) return {};
  const media = metadata[SITE_MEDIA_METADATA_KEY];
  const painted = journeysFirstPaint(data, {
    locale,
    source: '',
    media: isRecord(media) ? (media as Record<string, MediaDoc>) : {},
    environment: preview ? 'preview' : 'production',
  });
  return {
    ...(FIRST_PAINT.has(kind) ? { first: painted.offer } : {}),
    ...(PHOTOS.has(kind) && Object.keys(painted.photos).length > 0
      ? { photos: painted.photos }
      : {}),
  };
}

/* -------------------------------------------------------------------------- */
/*                                 COMPONENTS                                 */
/* -------------------------------------------------------------------------- */

/**
 * The preview build's ribbon (decision 377, JD 13L): Hlou's sandbox stripe,
 * the one colour outside the site's tokens a Journeys block may draw, because
 * a production build never shows it. Static: no script.
 */
export function TestRibbon({ text }: { text: string }): ReactElement {
  return (
    <div className="hl-jr-ribbon" role="note">
      <span>{text}</span>
    </div>
  );
}

/**
 * Every Journeys block's server shell: the block root (its style, the
 * `--jr-*` layout of `JOURNEYS_BLOCK_LAYOUT`), the ribbon on a preview build,
 * and the one Journeys island with this block's kind, the visitor's copy,
 * the icons it draws and the booking endpoint. In the canvas (or a draft, no
 * endpoint) the island draws and never fetches.
 */
export function JourneysShell({
  kind,
  blockKey,
  props,
}: {
  kind: JourneysKind;
  blockKey: string;
  props: BlockProps<ShellProps>;
}): ReactElement {
  const { root, context } = blockParts(props, blockKey);
  const canvas = context.mode === 'canvas';
  const endpoint = canvas ? '' : (context.bookingEndpoint ?? '');
  const state = stateMessages(context.locale);
  const hrefs: JourneysHrefs = {
    results: props.resultsHref ?? '',
    detail: props.detailHref ?? '',
    experience: props.experienceHref ?? '',
    checkout: props.checkoutHref ?? '',
    confirmation: props.confirmationHref ?? '',
  };
  const icons: JourneysIslandProps['icons'] = {};
  for (const name of ICONS[kind]) icons[name] = iconPaths(name);
  const messages = journeysMessages(context.locale);
  const island: JourneysIslandProps = {
    kind,
    id: props.id,
    endpoint,
    ...(context.formBuildId && !canvas ? { buildId: context.formBuildId } : {}),
    locale: context.locale,
    dir: context.dir,
    firstDay: firstDayOfWeek(context.locale),
    messages,
    calendar: { ...state.date, close: state.close, nights: state.nights },
    icons,
    hrefs,
    ...(props.look ? { look: props.look } : {}),
    ...(props.unitTypeId ? { unitTypeId: props.unitTypeId } : {}),
    ...(props.experienceId ? { experienceId: props.experienceId } : {}),
    ...(props.showSearch !== undefined ? { showSearch: props.showSearch } : {}),
    ...(props.showExperiences !== undefined ? { showExperiences: props.showExperiences } : {}),
    ...snapshotOffer(props.puck, kind, context.locale, Boolean(context.formBuildId) || canvas),
  };
  const ribbon = RIBBON.has(kind) && island.buildId !== undefined;
  return (
    <div
      {...root}
      className={[root.className, 'hl-jr', `hl-jr--${kind}`].filter(Boolean).join(' ')}
      style={{ ...journeysLayoutStyle(), ...root.style }}
    >
      {ribbon ? <TestRibbon text={messages.state.ribbon} /> : null}
      <div className="hl-jr__inner">
        <Island name="journeys" markers={endpoint !== '' && context.islands} props={island} />
      </div>
    </div>
  );
}
