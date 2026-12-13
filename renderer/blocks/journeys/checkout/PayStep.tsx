'use client';

/* -------------------------------------------------------------------------- */
/*                                DEPENDENCIES                                */
/* -------------------------------------------------------------------------- */
import type { ReactElement } from 'react';
import type { Quote } from '../api';
import type { View } from '../client/shared';
import type { PayChoice } from './logic';
import { settledBy } from './logic';
import { Section } from './Section';

import { Icon } from '../client/shared';
import { fill } from '../format';

/* -------------------------------------------------------------------------- */
/*                                  COMPONENT                                 */
/* -------------------------------------------------------------------------- */

/** The ways to pay the site offers here, each with what it settles. */
export function PayStep({
  view,
  n,
  quote,
  choices,
  picked,
  onPick,
  money,
}: {
  view: View;
  n: number;
  quote: Quote;
  choices: readonly PayChoice[];
  picked: PayChoice | null;
  onPick: (choice: PayChoice) => void;
  money: (minor: number) => string;
}): ReactElement {
  const { messages: m } = view;
  const depositPercent =
    quote.totalMinor > 0 ? Math.round((quote.deposit.amountMinor / quote.totalMinor) * 100) : 0;
  return (
    <Section n={n} title={m.stepPay}>
      <div className="hl-jr-grid2" role="radiogroup" aria-label={m.stepPay}>
        {choices.map((option) => {
          const amount = settledBy(option, quote);
          const title =
            option === 'deposit'
              ? fill(m.payDeposit, { percent: depositPercent })
              : option === 'full'
                ? m.payFull
                : option === 'at_property'
                  ? m.payLater
                  : m.payTransfer;
          const hint =
            option === 'deposit'
              ? fill(m.payDepositHint, {
                  amount: money(amount),
                  rest: money(quote.totalMinor - amount),
                })
              : option === 'full'
                ? fill(m.payFullHint, { amount: money(amount) })
                : option === 'at_property'
                  ? m.payLaterHint
                  : m.payTransferHint;
          return (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={option === picked}
              className={option === picked ? 'hl-jr-choice hl-jr-choice--on' : 'hl-jr-choice'}
              onClick={() => onPick(option)}
            >
              <span className="hl-jr-choice__dot" aria-hidden="true" />
              <b>{title}</b>
              <span className="hl-jr-choice__amount">{money(amount)}</span>
              <small>{hint}</small>
            </button>
          );
        })}
      </div>
      {picked === 'deposit' || picked === 'full' ? (
        <p className="hl-jr-note">
          <Icon view={view} name="lock" />
          {view.buildId ? m.state.testCard : m.secureNote}
        </p>
      ) : null}
    </Section>
  );
}
