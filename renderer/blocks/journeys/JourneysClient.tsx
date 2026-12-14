'use client';

/* -------------------------------------------------------------------------- */
/*                                DEPENDENCIES                                */
/* -------------------------------------------------------------------------- */
import { useMemo } from 'react';

import type { ReactElement } from 'react';
import type { View } from './client/shared';
import type { JourneysIslandProps } from './island-props';
import { BookView } from './client/Book';
import { CheckoutView } from './client/Checkout';
import { ConfirmationView, DirectionsView } from './client/Confirmation';
import { CalendarView, ExperienceDetailView, UnitDetailView } from './client/Details';
import { ExperienceListView, PriceFromView, UnitListView } from './client/Lists';
import { ResumeView } from './client/Resume';
import { SearchView } from './client/Search';

/* -------------------------------------------------------------------------- */
/*                                  COMPONENT                                 */
/* -------------------------------------------------------------------------- */

/**
 * The one Hlou Journeys island: every booking block renders
 * through it, so a page loads one Journeys chunk, lazily, whatever blocks it
 * holds (`kernel-journeys-budget`). It reads the public booking API at
 * `endpoint`; without one (the canvas, a draft) it draws and never fetches.
 */
export function JourneysClient(props: JourneysIslandProps): ReactElement | null {
  const { endpoint, buildId } = props;
  const target = useMemo(
    () => (endpoint ? { endpoint, ...(buildId ? { buildId } : {}) } : null),
    [endpoint, buildId]
  );
  const view: View = { ...props, target };
  switch (props.kind) {
    case 'book':
      return <BookView view={view} />;
    case 'search':
      return <SearchView view={view} />;
    case 'unitList':
      return <UnitListView view={view} />;
    case 'unitDetail':
      return <UnitDetailView view={view} />;
    case 'experienceList':
      return <ExperienceListView view={view} />;
    case 'experienceDetail':
      return <ExperienceDetailView view={view} />;
    case 'calendar':
      return <CalendarView view={view} />;
    case 'priceFrom':
      return <PriceFromView view={view} />;
    case 'checkout':
      return <CheckoutView view={view} />;
    case 'confirmation':
      return <ConfirmationView view={view} />;
    case 'directions':
      return <DirectionsView view={view} />;
    case 'resume':
      return <ResumeView view={view} />;
    default:
      return null;
  }
}
