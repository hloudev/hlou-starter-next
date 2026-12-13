'use client';

/* -------------------------------------------------------------------------- */
/*                                DEPENDENCIES                                */
/* -------------------------------------------------------------------------- */
import type { ReactElement } from 'react';
import type { View } from '../client/shared';
import type { Guest } from './logic';
import { DIETARY_MAX } from './logic';
import { Section } from './Section';

/* -------------------------------------------------------------------------- */
/*                                 COMPONENTS                                 */
/* -------------------------------------------------------------------------- */

/** A text field drawn like the form's other inputs: the label above, the error under. */
function Field({
  id,
  label,
  value,
  onChange,
  error,
  type = 'text',
  autoComplete,
  wide,
  multiline,
  hint,
  maxLength,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
  type?: string;
  autoComplete?: string;
  wide?: boolean;
  multiline?: boolean;
  /** A line under the field, read with it. */
  hint?: string;
  maxLength?: number;
}): ReactElement {
  const described = [error ? `${id}-error` : null, hint ? `${id}-hint` : null].filter(Boolean);
  const props = {
    id,
    value,
    maxLength,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': described.length ? described.join(' ') : undefined,
    onChange: (event: { target: { value: string } }) => onChange(event.target.value),
  };
  return (
    <div className={wide ? 'hl-jr-input hl-jr-input--wide' : 'hl-jr-input'}>
      <label className="hl-jr-label" htmlFor={id}>
        {label}
      </label>
      {multiline ? (
        <textarea rows={2} {...props} />
      ) : (
        <input type={type} autoComplete={autoComplete} {...props} />
      )}
      {hint ? (
        <p id={`${id}-hint`} className="hl-jr-soft">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="hl-jr-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/**
 * The guest's details: the names and the email (needed), the phone, when a stay
 * arrives, the nationality when the property asks it, what the guests eat once a
 * board extra is in the booking, and a message.
 */
export function GuestForm({
  view,
  n,
  guest,
  set,
  errors,
  stay,
  countries,
  withBoard,
}: {
  view: View;
  n: number;
  guest: Guest;
  set: (key: keyof Guest) => (value: string) => void;
  errors: Record<string, string>;
  /** A stay asks when the guest arrives; an outing does not. */
  stay: boolean;
  /** The nationality's choices; `null`: the property does not ask it. */
  countries: ReadonlyArray<{ code: string; label: string }> | null;
  withBoard: boolean;
}): ReactElement {
  const { messages: m } = view;
  const fieldId = (key: string) => `${view.id}-${key}`;
  return (
    <Section n={n} title={m.stepDetails}>
      <div className="hl-jr-grid2">
        <Field
          id={fieldId('firstName')}
          label={m.firstName}
          value={guest.firstName}
          onChange={set('firstName')}
          error={errors.firstName}
          autoComplete="given-name"
        />
        <Field
          id={fieldId('lastName')}
          label={m.lastName}
          value={guest.lastName}
          onChange={set('lastName')}
          error={errors.lastName}
          autoComplete="family-name"
        />
        <Field
          id={fieldId('email')}
          label={m.email}
          value={guest.email}
          onChange={set('email')}
          error={errors.email}
          type="email"
          autoComplete="email"
        />
        <Field
          id={fieldId('phone')}
          label={m.phone}
          value={guest.phone}
          onChange={set('phone')}
          type="tel"
          autoComplete="tel"
        />
        {stay ? (
          <Field
            id={fieldId('arrivalTime')}
            label={m.arrivalTime}
            value={guest.arrivalTime}
            onChange={set('arrivalTime')}
            type="time"
          />
        ) : null}
        {countries ? (
          <div className="hl-jr-input">
            <label className="hl-jr-label" htmlFor={fieldId('nationality')}>
              {m.nationality}
            </label>
            <select
              id={fieldId('nationality')}
              value={guest.nationality}
              autoComplete="country"
              aria-describedby={`${fieldId('nationality')}-hint`}
              onChange={(event) => set('nationality')(event.target.value)}
            >
              <option value="" />
              {countries.map((country) => (
                <option key={country.code} value={country.code}>
                  {country.label}
                </option>
              ))}
            </select>
            <p id={`${fieldId('nationality')}-hint`} className="hl-jr-soft">
              {m.nationalityHint}
            </p>
          </div>
        ) : null}
        {withBoard ? (
          <Field
            id={fieldId('dietary')}
            label={m.dietary}
            hint={m.dietaryHint}
            value={guest.dietary}
            onChange={set('dietary')}
            maxLength={DIETARY_MAX}
            wide
            multiline
          />
        ) : null}
        <Field
          id={fieldId('message')}
          label={m.message}
          value={guest.message}
          onChange={set('message')}
          wide
          multiline
        />
      </div>
    </Section>
  );
}
