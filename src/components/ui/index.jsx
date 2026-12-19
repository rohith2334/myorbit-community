import { useEffect, useId, useRef, useState } from 'react';
import { addMonths, format } from 'date-fns';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';

export function Button({
  children,
  variant = 'primary',
  className = '',
  type = 'button',
  ...props
}) {
  return (
    <button
      className={`button button--${variant} ${className}`.trim()}
      type={type}
      {...props}
    >
      {children}
    </button>
  );
}

export function IconButton({ label, className = '', children, ...props }) {
  return (
    <button
      aria-label={label}
      className={`icon-button ${className}`.trim()}
      type="button"
      {...props}
    >
      {children}
    </button>
  );
}

export function Card({ children, className = '', ...props }) {
  return (
    <section className={`card ${className}`.trim()} {...props}>
      {children}
    </section>
  );
}

export function MetricCard({ icon: Icon, label, value = '—', note, tone = 'blue' }) {
  return (
    <Card className={`metric-card metric-card--${tone}`}>
      <span className="metric-card__icon">{Icon && <Icon size={18} />}</span>
      <div>
        <p className="metric-card__label">{label}</p>
        <p className="metric-card__value">{value}</p>
        {note && <p className="metric-card__note">{note}</p>}
      </div>
    </Card>
  );
}

function useDialogBehavior(open, onClose) {
  const dialogRef = useRef(null);
  const closeRef = useRef(onClose);
  const titleId = useId();

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return undefined;
    const previousFocus = document.activeElement;
    const dialog = dialogRef.current;
    const focusable = () => [...dialog.querySelectorAll(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
    )];
    focusable()[0]?.focus();
    function handleKeyDown(event) {
      const openDialogs = [...document.querySelectorAll('[aria-modal="true"]')];
      if (openDialogs.at(-1) !== dialog) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        closeRef.current?.();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusable();
      if (!items.length) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      if (event.shiftKey && document.activeElement === items[0]) {
        event.preventDefault();
        items.at(-1).focus();
      } else if (!event.shiftKey && document.activeElement === items.at(-1)) {
        event.preventDefault();
        items[0].focus();
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, [open]);
  return { dialogRef, titleId };
}

export function Modal({ open, title, onClose, children, actions }) {
  const { dialogRef, titleId } = useDialogBehavior(open, onClose);
  if (!open) return null;
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section aria-labelledby={titleId} aria-modal="true" className="modal" ref={dialogRef} role="dialog" tabIndex={-1}>
        <header className="modal__header">
          <h2 id={titleId}>{title}</h2>
          <IconButton label="Close dialog" onClick={onClose}>
            <X size={18} />
          </IconButton>
        </header>
        <div className="modal__body">{children}</div>
        {actions && <footer className="modal__actions">{actions}</footer>}
      </section>
    </div>
  );
}

export function Drawer({ open, title, onClose, children }) {
  const { dialogRef, titleId } = useDialogBehavior(open, onClose);
  if (!open) return null;
  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <aside aria-labelledby={titleId} aria-modal="true" className="drawer" ref={dialogRef} role="dialog" tabIndex={-1}>
        <header className="modal__header">
          <h2 id={titleId}>{title}</h2>
          <IconButton label="Close panel" onClick={onClose}>
            <X size={18} />
          </IconButton>
        </header>
        {children}
      </aside>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Delete',
  busy = false,
  onConfirm,
  onClose,
}) {
  return (
    <Modal
      actions={
        <>
          <button className="button button--secondary" disabled={busy} onClick={onClose} type="button">Cancel</button>
          <button className="button button--danger" disabled={busy} onClick={onConfirm} type="button">{busy ? 'Working…' : confirmLabel}</button>
        </>
      }
      onClose={onClose}
      open={open}
      title={title}
    >
      <p>{description}</p>
    </Modal>
  );
}

export function Dropdown({ label, children, align = 'left' }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="dropdown">
      <Button
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((current) => !current)}
        variant="secondary"
      >
        {label}
      </Button>
      {open && (
        <div
          className={`dropdown__menu dropdown__menu--${align}`}
          onClick={() => setOpen(false)}
          role="menu"
        >
          {children}
        </div>
      )}
    </div>
  );
}

export function Select({ label, children, ...props }) {
  const id = useId();
  return (
    <label className="field" htmlFor={id}>
      <span className="field__label">{label}</span>
      <select className="input" id={id} {...props}>
        {children}
      </select>
    </label>
  );
}

export function DatePicker({ label, ...props }) {
  const id = useId();
  return (
    <label className="field" htmlFor={id}>
      <span className="field__label">{label}</span>
      <input className="input" id={id} type="date" {...props} />
    </label>
  );
}

export function Input({ label, id: suppliedId, ...props }) {
  const generatedId = useId();
  const id = suppliedId || generatedId;
  return (
    <label className="field" htmlFor={id}>
      <span className="field__label">{label}</span>
      <input className="input" id={id} {...props} />
    </label>
  );
}

export function Textarea({ label, id: suppliedId, ...props }) {
  const generatedId = useId();
  const id = suppliedId || generatedId;
  return (
    <label className="field" htmlFor={id}>
      <span className="field__label">{label}</span>
      <textarea className="input textarea" id={id} {...props} />
    </label>
  );
}

export function ProgressBar({ value = 0, label }) {
  const boundedValue = Math.min(100, Math.max(0, value));
  return (
    <div
      aria-label={label}
      aria-valuemax="100"
      aria-valuemin="0"
      aria-valuenow={boundedValue}
      className="progress"
      role="progressbar"
    >
      <span style={{ width: `${boundedValue}%` }} />
    </div>
  );
}

export function Badge({ children, tone = 'neutral' }) {
  return <span className={`badge badge--${tone}`}>{children}</span>;
}

export function Tabs({ items, value, onChange, label = 'Sections' }) {
  return (
    <div aria-label={label} className="tabs" role="tablist">
      {items.map((item) => (
        <button
          aria-selected={value === item.value}
          className={`tabs__item${value === item.value ? ' is-active' : ''}`}
          key={item.value}
          onClick={() => onChange(item.value)}
          role="tab"
          type="button"
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

export function Tooltip({ label, children }) {
  return (
    <span className="tooltip" title={label}>
      {children}
    </span>
  );
}

export function Toast({ message, onDismiss }) {
  if (!message) return null;
  return (
    <div aria-live="polite" className="toast" role="status">
      <span>{message}</span>
      <IconButton label="Dismiss notification" onClick={onDismiss}>
        <X size={16} />
      </IconButton>
    </div>
  );
}

export function ConfirmationDialog({ open, title, message, onCancel, onConfirm }) {
  return (
    <Modal
      actions={
        <>
          <Button onClick={onCancel} variant="secondary">Cancel</Button>
          <Button onClick={onConfirm} variant="danger">Confirm</Button>
        </>
      }
      onClose={onCancel}
      open={open}
      title={title}
    >
      <p>{message}</p>
    </Modal>
  );
}

export function LoadingSkeleton({ lines = 3 }) {
  return (
    <div aria-label="Loading content" className="skeleton-stack" role="status">
      {Array.from({ length: lines }, (_, index) => (
        <span className="skeleton" key={index} />
      ))}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="empty-state">
      <span className="empty-state__icon">{Icon && <Icon size={22} />}</span>
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}

export function ErrorState({ title = 'Something went wrong', message, action }) {
  return (
    <div className="error-state" role="alert">
      <h3>{title}</h3>
      <p>{message}</p>
      {action}
    </div>
  );
}

export function PageHeader({ title, description, action }) {
  return (
    <div className="page-heading">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function MonthSelector({ value, onChange }) {
  const selectedMonth = value || new Date();
  return (
    <div aria-label="Select month" className="month-selector">
      <IconButton
        label="Previous month"
        onClick={() => onChange?.(addMonths(selectedMonth, -1))}
      >
        <ChevronLeft size={16} />
      </IconButton>
      <span>{format(selectedMonth, 'MMMM yyyy')}</span>
      <IconButton
        label="Next month"
        onClick={() => onChange?.(addMonths(selectedMonth, 1))}
      >
        <ChevronRight size={16} />
      </IconButton>
    </div>
  );
}
