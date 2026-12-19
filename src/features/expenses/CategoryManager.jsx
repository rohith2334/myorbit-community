import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { ConfirmDialog, Modal } from '../../components/ui';
import { CategoryForm } from './CategoryForm';

export function CategoryManager({
  categories,
  onClose,
  onDeleteCategory,
  onSaveCategory,
  open,
  transactionCounts = {},
}) {
  const [editingCategory, setEditingCategory] = useState(null);
  const [addingCategory, setAddingCategory] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);

  function close() {
    setEditingCategory(null);
    setAddingCategory(false);
    setDeleteTarget(null);
    setDeleteError('');
    onClose();
  }

  async function save(values, categoryId) {
    await onSaveCategory(values, categoryId);
    setEditingCategory(null);
    setAddingCategory(false);
  }

  async function confirmDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await onDeleteCategory(deleteTarget);
      setDeleteTarget(null);
    } catch (error) {
      setDeleteError(`Could not delete category: ${error.message}`);
    } finally {
      setDeleting(false);
    }
  }

  const editing = Boolean(editingCategory);
  return (
    <>
      <Modal
        onClose={close}
        open={open}
        title={editing ? 'Edit category' : addingCategory ? 'Add category' : 'Manage categories'}
      >
      {editing || addingCategory ? (
        <CategoryForm
          initialCategory={editingCategory || undefined}
          key={editingCategory?.id || 'new-category'}
          onCancel={() => {
            setEditingCategory(null);
            setAddingCategory(false);
          }}
          onSave={save}
        />
      ) : (
        <div className="category-manager">
          <p>Update category names, icons, colors, and subcategories.</p>
          <div className="category-manager__list">
            {categories.map((category) => (
              <div className="category-manager__item" key={category.id}>
                <span aria-hidden="true" className="category-manager__icon" style={{ backgroundColor: category.color }}>
                  {category.emoji || '🏷️'}
                </span>
                <span className="category-manager__name">{category.name}</span>
                <button
                  aria-label={`Edit ${category.name}`}
                  className="icon-button"
                  onClick={() => setEditingCategory(category)}
                  type="button"
                >
                  <Pencil size={15} />
                </button>
                {category.id !== 'other' && (
                  <button
                    aria-label={`Delete ${category.name}`}
                    className="icon-button icon-button--danger"
                    onClick={() => {
                      setDeleteError('');
                      setDeleteTarget(category);
                    }}
                    type="button"
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            ))}
          </div>
          <button className="button button--secondary" onClick={() => setAddingCategory(true)} type="button">
            <Plus size={15} /> Add category
          </button>
        </div>
      )}
      </Modal>
      <ConfirmDialog
        busy={deleting}
        confirmLabel="Delete category"
        description={deleteError || (transactionCounts[deleteTarget?.id]
          ? `${deleteTarget.name} is used by ${transactionCounts[deleteTarget.id]} ${transactionCounts[deleteTarget.id] === 1 ? 'transaction' : 'transactions'}. If you delete it, ${transactionCounts[deleteTarget.id] === 1 ? 'this transaction will' : 'these transactions will'} be tagged as Other.`
          : `Delete "${deleteTarget?.name}"? This cannot be undone.`)}
        onClose={() => !deleting && setDeleteTarget(null)}
        onConfirm={confirmDelete}
        open={Boolean(deleteTarget)}
        title="Delete category?"
      />
    </>
  );
}
