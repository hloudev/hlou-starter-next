'use client';

/* -------------------------------------------------------------------------- */
/*                                DEPENDENCIES                                */
/* -------------------------------------------------------------------------- */
import { useEffect } from 'react';

import type { View } from './shared';

import { getScope } from '../../../state/store';
import { startBooking } from '../book';

/* -------------------------------------------------------------------------- */
/*                                  COMPONENT                                 */
/* -------------------------------------------------------------------------- */

/**
 * A booking scope's book island (decision 396): draws nothing — the scope's
 * own blocks are the wizard. Once hydrated it quotes the scope's selection
 * live into `$state: 'quote.*'` and takes the scope form's bookings
 * (`startBooking`). Without an endpoint (the canvas, a draft) it does nothing.
 */
export function BookView({ view }: { view: View }): null {
  const { target, book, messages, locale } = view;
  useEffect(() => {
    const store = book ? getScope(book.scope) : null;
    if (!target || !book || !store) return;
    return startBooking({
      store,
      config: book,
      target,
      messages,
      locale,
      navigate: (href) => window.location.assign(href),
      pageUrl: window.location.href,
    });
  }, [target, book, messages, locale]);
  return null;
}
