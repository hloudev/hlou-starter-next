'use client';

/* -------------------------------------------------------------------------- */
/*                                DEPENDENCIES                                */
/* -------------------------------------------------------------------------- */
import type { ReactElement, ReactNode } from 'react';

/* -------------------------------------------------------------------------- */
/*                                  COMPONENT                                 */
/* -------------------------------------------------------------------------- */

/** A numbered section of the one-page checkout (« 01 Le séjour »). */
export function Section({
  n,
  title,
  children,
}: {
  n: number;
  title: string;
  children: ReactNode;
}): ReactElement {
  return (
    <section className="hl-jr-sec">
      <h2 className="hl-jr-sec__title">
        <i>{String(n).padStart(2, '0')}</i>
        {title}
      </h2>
      {children}
    </section>
  );
}
