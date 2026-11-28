/* -------------------------------------------------------------------------- */
/*                                DEPENDENCIES                                */
/* -------------------------------------------------------------------------- */

import type { CalendarLabels } from '../../widgets/calendar/Calendar';
import type { DateFieldLabels } from '../../widgets/calendar/DateField';
import type { JourneysMessages } from './messages';

/* -------------------------------------------------------------------------- */
/*                                    TYPES                                   */
/* -------------------------------------------------------------------------- */

/** The ten Journeys blocks, as the one island tells them apart. */
export type JourneysKind =
  | 'search'
  | 'unitList'
  | 'unitDetail'
  | 'experienceList'
  | 'experienceDetail'
  | 'calendar'
  | 'priceFrom'
  | 'checkout'
  | 'confirmation'
  | 'directions';

/** The icons a Journeys block draws, as path data the server picked (the island ships none). */
export type JourneysIconName =
  | 'lightning'
  | 'hourglass'
  | 'users'
  | 'bed'
  | 'timer'
  | 'check'
  | 'minus'
  | 'plus'
  | 'map-pin'
  | 'whatsapp-logo'
  | 'x'
  | 'calendar'
  | 'magnifying-glass'
  | 'lock'
  | 'pause'
  | 'phone'
  | 'compass'
  | 'clock'
  | 'arrow-right'
  | 'warning-circle';

/** The page each step leads to, base path included (`''`: this very page). */
export type JourneysHrefs = {
  results: string;
  detail: string;
  experience: string;
  checkout: string;
  confirmation: string;
};

/**
 * Everything the Journeys island renders from: plain JSON the server shell
 * wrote. `endpoint` empty (the canvas, a draft) draws the block's frame and
 * never fetches.
 */
export type JourneysIslandProps = {
  kind: JourneysKind;
  /** The block's id: the island's element ids start with it. */
  id: string;
  endpoint: string;
  /** A preview build's id (`X-Hlou-Build`): test mode (decision 377). */
  buildId?: string;
  locale: string;
  dir: 'ltr' | 'rtl';
  /** 1 Monday … 7 Sunday. */
  firstDay: number;
  messages: JourneysMessages;
  calendar: DateFieldLabels & CalendarLabels;
  icons: Partial<Record<JourneysIconName, string[]>>;
  hrefs: JourneysHrefs;
  /** The block's own choices. */
  look?: 'hero' | 'compact';
  unitTypeId?: string;
  experienceId?: string;
  showExperiences?: boolean;
  showSearch?: boolean;
  /** Tests: today's `YYYY-MM-DD`. */
  today?: string;
};
