'use client';

/* -------------------------------------------------------------------------- */
/*                                DEPENDENCIES                                */
/* -------------------------------------------------------------------------- */
import type { ReactElement, ReactNode } from 'react';
import type { Quote } from '../api';
import type { View } from '../client/shared';

import { Icon, Pending, Problem } from '../client/shared';

/* -------------------------------------------------------------------------- */
/*                                  COMPONENT                                 */
/* -------------------------------------------------------------------------- */

/**
 * The card beside the form: the hold's time, the quote's lines and total, what is
 * charged now and what is left, and the button that books. A price that did not
 * come back says so and offers to ask again.
 */
export function Summary({
  view,
  holdLine,
  quote,
  lines,
  request,
  now,
  later,
  quoteFailed,
  onRetry,
  cta,
  disabled,
  money,
}: {
  view: View;
  holdLine: ReactNode;
  quote: Quote | null;
  lines: ReadonlyArray<{ label: string; amountMinor: number }>;
  /** A request charges nothing now and says no « later ». */
  request: boolean;
  now: number;
  later: number;
  quoteFailed: boolean;
  onRetry: () => void;
  cta: string;
  disabled: boolean;
  money: (minor: number) => string;
}): ReactElement {
  const { messages: m } = view;
  return (
    <aside className="hl-jr-card hl-jr-summary hl-jr-checkout__side" aria-label={m.checkoutTitle}>
      <p className="hl-jr-label">{m.checkoutTitle}</p>
      {holdLine}
      {quote ? (
        <>
          {lines.map((line, index) => (
            <div key={index} className="hl-jr-line">
              <span>{line.label}</span>
              <span>{money(line.amountMinor)}</span>
            </div>
          ))}
          <div className="hl-jr-total">
            <span>{m.totalLabel}</span>
            <b>{money(quote.totalMinor)}</b>
          </div>
          <div className="hl-jr-now">
            <div>
              <span>{request ? m.nothingNow : m.nowLabel}</span>
              <span>{money(now)}</span>
            </div>
            {request ? null : (
              <div>
                <span>{m.laterLabel}</span>
                <span>{money(later)}</span>
              </div>
            )}
          </div>
        </>
      ) : quoteFailed ? (
        <Problem view={view} text={m.quoteError}>
          <button type="button" className="hl-jr-btn hl-jr-btn--ghost" onClick={onRetry}>
            {m.retry}
          </button>
        </Problem>
      ) : (
        <Pending rows={3} />
      )}
      <button type="submit" className="hl-jr-btn hl-jr-btn--wide" disabled={disabled}>
        <Icon view={view} name="lock" />
        {cta}
      </button>
    </aside>
  );
}
