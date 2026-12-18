import { useState } from 'react';
import { format } from 'date-fns';
import { HABIT_CATEGORIES, HABIT_COLORS } from './habitUtils';
import { habitSchema, parseForm } from '../shared/validation';

const WEEKDAYS = [
  ['mon', 'Mon'],
  ['tue', 'Tue'],
  ['wed', 'Wed'],
  ['thu', 'Thu'],
  ['fri', 'Fri'],
  ['sat', 'Sat'],
  ['sun', 'Sun'],
];

export function HabitForm({ initialHabit, onSave, onCancel }) {
  const [values, setValues] = useState(() => ({
    name: initialHabit?.name || '',
    description: initialHabit?.description || '',
    category: initialHabit?.category || HABIT_CATEGORIES[0],
    color: initialHabit?.color || HABIT_COLORS[0].value,
    monthlyGoal: initialHabit?.monthlyGoal || 20,
    startDate: initialHabit?.startDate || format(new Date(), 'yyyy-MM-dd'),
    scheduleType: initialHabit?.scheduleType || 'daily',
    weekdays: initialHabit?.weekdays || ['mon', 'tue', 'wed', 'thu', 'fri'],
    status: initialHabit?.status || 'active',
  }));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  function update(field, value) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  function toggleWeekday(day) {
    const weekdays = values.weekdays.includes(day)
      ? values.weekdays.filter((item) => item !== day)
      : [...values.weekdays, day];
    update('weekdays', weekdays);
  }

  async function submit(event) {
    event.preventDefault();
    const result = parseForm(habitSchema, values);
    setErrors(result.errors);
    if (!result.data) return;
    setSaving(true);
    setFormError('');
    try {
      await onSave(result.data);
    } catch (error) {
      setFormError(`Could not save habit: ${error.message}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="form-stack" onSubmit={submit}>
      {formError && <p className="inline-error inline-error--local" role="alert">{formError}</p>}
      <label className="field">
        <span className="field__label">Habit name</span>
        <input
          autoFocus
          className="input"
          onChange={(event) => update('name', event.target.value)}
          value={values.name}
        />
        {errors.name && <span className="field-error">{errors.name}</span>}
      </label>
      <label className="field">
        <span className="field__label">Description</span>
        <textarea
          className="input textarea"
          onChange={(event) => update('description', event.target.value)}
          value={values.description}
        />
        {errors.description && <span className="field-error">{errors.description}</span>}
      </label>
      <div className="form-row">
        <label className="field">
          <span className="field__label">Category</span>
          <select
            className="input"
            onChange={(event) => update('category', event.target.value)}
            value={values.category}
          >
            {HABIT_CATEGORIES.map((category) => <option key={category}>{category}</option>)}
          </select>
        </label>
        <label className="field">
          <span className="field__label">Monthly goal</span>
          <input
            className="input"
            max="31"
            min="1"
            onChange={(event) => update('monthlyGoal', event.target.value)}
            type="number"
            value={values.monthlyGoal}
          />
          {errors.monthlyGoal && <span className="field-error">{errors.monthlyGoal}</span>}
        </label>
      </div>
      <label className="field">
        <span className="field__label">Start date</span>
        <input
          className="input"
          onChange={(event) => update('startDate', event.target.value)}
          type="date"
          value={values.startDate}
        />
        {errors.startDate && <span className="field-error">{errors.startDate}</span>}
      </label>
      <fieldset className="form-fieldset">
        <legend className="field__label">Schedule</legend>
        <div className="choice-row">
          <label className="check-choice">
            <input
              checked={values.scheduleType === 'daily'}
              onChange={() => update('scheduleType', 'daily')}
              type="radio"
            />
            Every day
          </label>
          <label className="check-choice">
            <input
              checked={values.scheduleType === 'weekdays'}
              onChange={() => update('scheduleType', 'weekdays')}
              type="radio"
            />
            Selected weekdays
          </label>
        </div>
        {values.scheduleType === 'weekdays' && (
          <div className="weekday-choices">
            {WEEKDAYS.map(([day, label]) => (
              <label className="check-choice" key={day}>
                <input
                  checked={values.weekdays.includes(day)}
                  onChange={() => toggleWeekday(day)}
                  type="checkbox"
                />
                {label}
              </label>
            ))}
          </div>
        )}
        {errors.weekdays && <span className="field-error">{errors.weekdays}</span>}
      </fieldset>
      <fieldset className="form-fieldset">
        <legend className="field__label">Habit color</legend>
        <div className="color-choices">
          {HABIT_COLORS.map((color) => (
            <button
              aria-label={color.name}
              aria-pressed={values.color === color.value}
              className={`color-choice${values.color === color.value ? ' is-selected' : ''}`}
              key={color.value}
              onClick={() => update('color', color.value)}
              style={{ '--choice-color': color.value }}
              type="button"
            />
          ))}
        </div>
      </fieldset>
      <div className="modal__actions">
        <button className="button button--secondary" onClick={onCancel} type="button">Cancel</button>
        <button className="button button--primary" disabled={saving} type="submit">
          {saving ? 'Saving…' : initialHabit ? 'Save changes' : 'Add habit'}
        </button>
      </div>
    </form>
  );
}
