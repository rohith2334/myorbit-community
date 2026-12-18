import { useState } from 'react';
import { format } from 'date-fns';
import { budgetSchema, parseForm } from '../shared/validation';
import { paiseToRupees, rupeesToPaise } from './money';
import { getCalendarToday } from '../shared/dateUtils';

export function BudgetForm({ initialRecord, categories, onSave, onCancel }) {
  const [values, setValues] = useState({
    name: initialRecord?.name || '',
    categoryId: initialRecord?.categoryId || '',
    amount: initialRecord?.amountPaise
      ? paiseToRupees(initialRecord.amountPaise).toFixed(2)
      : '',
    month: initialRecord?.month || format(getCalendarToday(), 'yyyy-MM'),
  });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(event) {
    event.preventDefault();
    let amountPaise;
    try {
      amountPaise = rupeesToPaise(values.amount);
    } catch (error) {
      setFormError(error.message);
      return;
    }
    const result = parseForm(budgetSchema, { ...values, amountPaise });
    setErrors(result.errors);
    if (!result.data) return;
    setSaving(true);
    setFormError('');
    try {
      await onSave(result.data);
    } catch (error) {
      setFormError(`Could not save budget: ${error.message}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="form-stack" onSubmit={submit}>
      {formError && <p className="inline-error inline-error--local" role="alert">{formError}</p>}
      <label className="field">
        <span className="field__label">Budget name</span>
        <input className="input" onChange={(event) => setValues({ ...values, name: event.target.value })} value={values.name} />
        {errors.name && <span className="field-error">{errors.name}</span>}
      </label>
      <label className="field">
        <span className="field__label">Category (leave blank for overall budget)</span>
        <select className="input" onChange={(event) => setValues({ ...values, categoryId: event.target.value })} value={values.categoryId}>
          <option value="">Overall</option>
          {categories.map((category) => <option key={category.id} value={category.id}>{category.emoji ? `${category.emoji} ` : ''}{category.name}</option>)}
        </select>
      </label>
      <label className="field">
        <span className="field__label">Monthly target (INR)</span>
        <input className="input" min="0.01" onChange={(event) => setValues({ ...values, amount: event.target.value })} step="0.01" type="number" value={values.amount} />
        {errors.amountPaise && <span className="field-error">{errors.amountPaise}</span>}
      </label>
      <label className="field">
        <span className="field__label">Budget month</span>
        <input className="input" onChange={(event) => setValues({ ...values, month: event.target.value })} type="month" value={values.month} />
        {errors.month && <span className="field-error">{errors.month}</span>}
      </label>
      <div className="modal__actions">
        <button className="button button--secondary" onClick={onCancel} type="button">Cancel</button>
        <button className="button button--primary" disabled={saving} type="submit">{saving ? 'Saving…' : initialRecord ? 'Save budget' : 'Create budget'}</button>
      </div>
    </form>
  );
}
