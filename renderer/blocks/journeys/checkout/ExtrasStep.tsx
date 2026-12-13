'use client';

/* -------------------------------------------------------------------------- */
/*                                DEPENDENCIES                                */
/* -------------------------------------------------------------------------- */
import type { Dispatch, ReactElement, SetStateAction } from 'react';
import type { OfferExtra } from '../api';
import type { View } from '../client/shared';
import { initialExtraQty } from './logic';
import { Section } from './Section';

import { Stepper } from '../client/shared';

/* -------------------------------------------------------------------------- */
/*                                  COMPONENT                                 */
/* -------------------------------------------------------------------------- */

/** The stay's extras: a box each, a stepper once ticked when it takes more than one. */
export function ExtrasStep({
  view,
  n,
  request,
  offerExtras,
  extras,
  setExtras,
  party,
  money,
}: {
  view: View;
  n: number;
  /** A stay on request offers none: a line says so. */
  request: boolean;
  offerExtras: readonly OfferExtra[];
  /** The extras ticked, each with its number. */
  extras: Record<string, number>;
  setExtras: Dispatch<SetStateAction<Record<string, number>>>;
  /** The stay's guests: a per-person extra starts there. */
  party: number;
  money: (minor: number) => string;
}): ReactElement {
  const { messages: m } = view;
  return (
    <Section n={n} title={m.stepExtras}>
      {request ? <p className="hl-jr-soft">{m.extrasOnRequest}</p> : null}
      {offerExtras.map((extra) => {
        const qty = extras[extra.id] ?? 0;
        const on = qty > 0;
        const max = extra.maxQty ?? 1;
        return (
          <div key={extra.id} className="hl-jr-extra">
            <label className="hl-jr-check">
              <input
                type="checkbox"
                checked={on}
                onChange={(event) =>
                  setExtras((current) => {
                    const next = { ...current };
                    if (event.target.checked) next[extra.id] = initialExtraQty(extra, party);
                    else delete next[extra.id];
                    return next;
                  })
                }
              />
              <span>
                <b>{extra.name}</b>
                {extra.description ? <small>{extra.description}</small> : null}
              </span>
            </label>
            {on && max > 1 ? (
              <Stepper
                view={view}
                label={extra.name}
                value={qty}
                min={1}
                max={max}
                onChange={(value) => setExtras((current) => ({ ...current, [extra.id]: value }))}
              />
            ) : (
              <span />
            )}
            <span className="hl-jr-num">{money(extra.priceMinor)}</span>
          </div>
        );
      })}
    </Section>
  );
}
