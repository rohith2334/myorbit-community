import { useId } from 'react';
import { Check, CreditCard, Landmark } from 'lucide-react';
import { paymentFields } from './payment';
import './paymentChips.css';

export function PaymentChips({
  choices, onChange, unlinkedMethods = [], required = false, className = '', error,
}) {
  const group = useId();
  const { sources, selected, unavailable, currency, paymentMethod } = choices;
  const hasEligibleSource = sources.some((item) => !item.reason);

  return (
    <div className={'field payment-chips ' + className}>
      <div className="payment-chips__heading">
        <span className="field__label" id={group}>Pay with</span>
        {!required && selected && (
          <button type="button" aria-label="Clear payment selection" onClick={() => onChange(paymentFields())}>
            Clear
          </button>
        )}
      </div>
      <div className="payment-chips__choices" role="radiogroup" aria-labelledby={group}>
        {sources.map(({ key, name, kind, reason, payment }) => {
          const checked = selected === key && !reason;
          const Icon = checked ? Check : kind === 'Debit' ? Landmark : CreditCard;
          return (
            <label className="payment-chip" key={key} data-kind={kind}>
              <input type="radio" name={group} checked={checked} value={key} disabled={!!reason}
                required={required} onChange={() => onChange(payment)} />
              <span className="payment-chip__body">
                <Icon aria-hidden="true" size={16} strokeWidth={checked ? 3 : 2} />
                <span>{name}</span>
                <small>{kind}{reason && ' · ' + reason}</small>
              </span>
            </label>
          );
        })}
      </div>
      {!hasEligibleSource && required && <span className="hint-text">Add a debit account in {currency} to record a payment.</span>}
      {!sources.length && !required && !unlinkedMethods.length &&
        <span className="hint-text">Add an account in Accounts &amp; goals to link a payment.</span>}
      {unavailable && <span className="field-error">This payment source is unavailable. Choose another option.</span>}
      {error && <span className="field-error">{error}</span>}
      {!selected && unlinkedMethods.length > 0 && (
        <div className="payment-chips__methods">
          {sources.length > 0 && <span className="field__label">Without an account</span>}
          {unlinkedMethods.map((method) => (
            <label className="payment-chip" key={method}>
              <input type="radio" name={group} value={method} checked={paymentMethod === method}
                onChange={() => onChange(paymentFields({ paymentMethod: method }))} />
              <span className="payment-chip__body">{method}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
