import { useState } from 'react';

export function CategoryForm({ onSave, onCancel }) {
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('');
  const [color, setColor] = useState('#A8D5F2');
  const [subcategories, setSubcategories] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setError('Enter a category name.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSave({
        name: cleanName,
        emoji: emoji.trim(),
        color,
        subcategories: subcategories.split(',').map((item) => item.trim()).filter(Boolean),
        isCustom: true,
      });
    } catch (saveError) {
      setError(`Could not add category: ${saveError.message}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="form-stack" onSubmit={submit}>
      {error && <p className="inline-error inline-error--local" role="alert">{error}</p>}
      <label className="field">
        <span className="field__label">Category name</span>
        <input className="input" onChange={(event) => setName(event.target.value)} value={name} />
      </label>
      <label className="field">
        <span className="field__label">Emoji (optional)</span>
        <input aria-label="Category emoji" className="input category-emoji-input" maxLength={8} onChange={(event) => setEmoji(event.target.value)} placeholder="e.g. 🍽️" value={emoji} />
      </label>
      <label className="field">
        <span className="field__label">Subcategories (comma separated)</span>
        <input className="input" onChange={(event) => setSubcategories(event.target.value)} placeholder="Example, Another" value={subcategories} />
      </label>
      <label className="field">
        <span className="field__label">Category color</span>
        <input className="input" onChange={(event) => setColor(event.target.value)} type="color" value={color} />
      </label>
      <div className="modal__actions">
        <button className="button button--secondary" onClick={onCancel} type="button">Cancel</button>
        <button className="button button--primary" disabled={saving} type="submit">{saving ? 'Saving…' : 'Add category'}</button>
      </div>
    </form>
  );
}
