'use client';

/* -------------------------------------------------------------------------- */
/*                                DEPENDENCIES                                */
/* -------------------------------------------------------------------------- */
import { useEffect, useRef, useState } from 'react';

import type { ApiTarget, Quote, Selection, Term } from '../api';

import { postBooking } from '../api';

/* -------------------------------------------------------------------------- */
/*                                  CONSTANTS                                 */
/* -------------------------------------------------------------------------- */

/** An extra ticked or a nationality picked settles before the server prices it (`book.ts` waits as long). */
export const QUOTE_DELAY_MS = 350;

/* -------------------------------------------------------------------------- */
/*                                    HOOK                                    */
/* -------------------------------------------------------------------------- */

/**
 * The server's price for the selection, the extras picked and the guest's nationality
 * (the tourist tax), with the terms it shows. A selection's first price, and a retry,
 * are asked at once; a change of extras or nationality once the clicks settle, so a
 * guest ticking three boxes asks once. A failure says so (`quoteFailed`) and offers to
 * ask again (`retry`). `open`: the site takes bookings.
 */
export function useQuote(
  target: ApiTarget | null,
  open: boolean,
  selectionKey: string,
  extraList: Selection['extras'],
  nationality: string,
  locale: string
): {
  quote: Quote | null;
  setQuote: (quote: Quote) => void;
  quoteFailed: boolean;
  /** The server's answer on the terms; `undefined` from an older API. */
  quoteTerms: Term[] | undefined;
  setQuoteTerms: (terms: Term[]) => void;
  retry: () => void;
} {
  const [quote, setQuote] = useState<Quote | null>(null);
  /* The price did not come back: said, with a way to ask again (`quoteAsk`). */
  const [quoteFailed, setQuoteFailed] = useState(false);
  const [quoteAsk, setQuoteAsk] = useState(0);
  /* The selection the last quote request priced: its first price is asked at once. */
  const quotedKey = useRef<string | null>(null);
  const [quoteTerms, setQuoteTerms] = useState<Term[] | undefined>(undefined);

  useEffect(() => {
    if (!target || !selectionKey || !open) return;
    const [stays, seats] = JSON.parse(selectionKey) as [Selection['stays'], Selection['seats']];
    let live = true;
    const first = quotedKey.current !== selectionKey;
    quotedKey.current = selectionKey;
    const timer = window.setTimeout(
      () => {
        postBooking<{ quote: Quote; terms?: Term[] }>(target, 'quote', {
          stays,
          seats,
          extras: extraList,
          locale,
          ...(nationality ? { nationality } : {}),
        }).then(
          (data) => {
            if (!live) return;
            setQuote(data.quote);
            setQuoteTerms(data.terms);
            setQuoteFailed(false);
          },
          () => {
            if (!live) return;
            setQuote(null);
            setQuoteFailed(true);
          }
        );
      },
      first ? 0 : QUOTE_DELAY_MS
    );
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [target, selectionKey, extraList, open, nationality, locale, quoteAsk]);

  const retry = () => {
    /* Asked again at once, as a first price. */
    quotedKey.current = null;
    setQuoteFailed(false);
    setQuoteAsk((n) => n + 1);
  };

  return { quote, setQuote, quoteFailed, quoteTerms, setQuoteTerms, retry };
}
