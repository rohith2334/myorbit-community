import { useEffect, useMemo, useRef, useState } from 'react';
import { format, addDays, addMonths, endOfMonth } from 'date-fns';
import {  Download, FileUp } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useFirestoreCollections } from '../../hooks/useFirestoreCollections';
import { BACKUP_COLLECTIONS, createBackup, validateBackup, recordsToCsv } from './financeUtils';
import { downloadFile, readBackupFile } from './exportUtils';
import { importBackupRecords } from './advancedService';
import { Card, PageHeader } from '../../components/ui';
import { getCalendarDateKey, getCalendarToday } from '../shared/dateUtils';

const preferenceKey = 'myorbit-notification-preferences';

function getPreferences() {
  try {
    return JSON.parse(localStorage.getItem(preferenceKey) || '{"inApp":true,"browser":false}');
  } catch {
    return { inApp: true, browser: false };
  }
}

export function DataSettingsPage() {
  const { user } = useAuth();
  const data = useFirestoreCollections(BACKUP_COLLECTIONS);
  const fileRef = useRef(null);
  const [backup, setBackup] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [preferences, setPreferences] = useState(getPreferences);

  const notifiedRef = useRef(new Set());
  const collections = data.records;

  useEffect(() => {
    const handler = (event) => {
      event.preventDefault();
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const notifications = useMemo(() => {
    const today = getCalendarDateKey();
    const until = format(addDays(getCalendarToday(), 7), 'yyyy-MM-dd');
    const renewals = (collections.subscriptions || []).filter((item) => item.status === 'active' && item.renewalDate >= today && item.renewalDate <= until);
    const due = (collections.recurringOccurrences || []).filter((item) => item.status === 'scheduled' && item.date >= today && item.date <= until);
    const cardDue = (collections.creditCards || []).flatMap((item) => {
      if (item.status !== 'active' || !item.dueDate) return [];
      const currentDue = getCalendarToday();
      currentDue.setDate(Math.min(Number(item.dueDate), endOfMonth(currentDue).getDate()));
      if (format(currentDue, 'yyyy-MM-dd') < today) {
        const nextMonth = addMonths(getCalendarToday(), 1);
        nextMonth.setDate(Math.min(Number(item.dueDate), endOfMonth(nextMonth).getDate()));
        currentDue.setTime(nextMonth.getTime());
      }
      const dueDate = format(currentDue, 'yyyy-MM-dd');
      return dueDate <= until ? [{ ...item, reminderDate: dueDate }] : [];
    });
    const budgetWarnings = (collections.budgets || []).filter((budget) => {
      const month = format(getCalendarToday(), 'yyyy-MM');
      if (budget.month !== month) return false;
      const spent = (collections.expenses || []).filter((item) => item.date?.startsWith(month) && (!budget.categoryId || item.categoryId === budget.categoryId)).reduce((sum, item) => sum + (Number(item.amountPaise) || 0), 0);
      return spent >= budget.amountPaise * 0.8;
    });
    return [
      ...renewals.map((item) => ({ id: item.id, title: `${item.name} renews ${item.renewalDate}`, kind: 'Subscription' })),
      ...due.map((item) => ({ id: item.id, title: `Recurring payment due ${item.date}`, kind: 'Payment' })),
      ...cardDue.map((item) => ({ id: item.id, title: `${item.nickname} payment due ${item.reminderDate}`, kind: 'Credit card' })),
      ...budgetWarnings.map((item) => ({ id: item.id, title: `${item.name} reached its budget threshold`, kind: 'Budget' })),
    ];
  }, [collections]);

  useEffect(() => {
    if (!preferences.browser || !('Notification' in window) || Notification.permission !== 'granted') return;
    for (const reminder of notifications) {
      const key = `${getCalendarDateKey()}-${reminder.kind}-${reminder.id}`;
      if (notifiedRef.current.has(key)) continue;
      notifiedRef.current.add(key);
      new Notification('myorbit reminder', {
        body: reminder.title,
        tag: key,
      });
    }
  }, [notifications, preferences.browser]);

  function exportJson() {
    downloadFile(`myorbit-backup-${getCalendarDateKey()}.json`, JSON.stringify(createBackup(collections, new Date(), preferences), null, 2), 'application/json');
  }

  function exportCsv() {
    const rows = [...(collections.expenses || []), ...(collections.income || [])].map((item) => ({
      ...item,
      recordType: collections.income?.some((income) => income.id === item.id) ? 'income' : 'expense',
      amount: ((Number(item.amountPaise) || 0) / 100).toFixed(2),
    }));
    downloadFile(`myorbit-transactions-${getCalendarDateKey()}.csv`, recordsToCsv(rows, [
      { key: 'id', label: 'Record ID' }, { key: 'recordType', label: 'Type' },
      { key: 'date', label: 'Date' }, { key: 'title', label: 'Title' },
      { key: 'amount', label: 'Amount' }, { key: 'categoryId', label: 'Category' },
      { key: 'accountId', label: 'Account ID' }, { key: 'paidByPersonId', label: 'Payer ID' },
    ]), 'text/csv;charset=utf-8');
  }

  async function selectBackup(event) {
    setError('');
    setMessage('');
    setBackup(null);
    try {
      const parsed = await readBackupFile(event.target.files?.[0]);
      setBackup({ ...validateBackup(parsed, collections), exportedAt: parsed.exportedAt });
    } catch (validationError) {
      setError(validationError.message);
    } finally {
      event.target.value = '';
    }
  }

  async function confirmImport() {
    if (!backup) return;
    setError('');
    try {
      const count = await importBackupRecords(user.uid, backup.collections);
      if (backup.preferences) updatePreferences({ ...preferences, ...backup.preferences });
      setMessage(`Imported ${count} new records. ${backup.conflicts.length} existing ID conflict(s) were left unchanged.`);
      setBackup(null);
    } catch (importError) {
      setError(`Import stopped without overwriting existing records: ${importError.message}`);
    }
  }

  function updatePreferences(next) {
    setPreferences(next);
    localStorage.setItem(preferenceKey, JSON.stringify(next));
  }

  
  return <>
    <PageHeader description="Export or restore your records, review reminders, and configure installation preferences." title="Data & settings" />
    {error && <p className="inline-error" role="alert">{error}</p>}
    {message && <p className="hint-text" role="status">{message}</p>}
    {data.loading ? <Card className="feature-empty-card"><div className="loading-inline">Loading your data…</div></Card> : <>
      <Card className="data-card">
        <h2>Data backup and restore</h2>
        <p>JSON backups include schema version, export time, record IDs, and all supported collections. Import only adds new IDs; conflicts are skipped, never overwritten.</p>
        <div className="toolbar-actions"><button className="button button--primary" onClick={exportJson} type="button"><Download size={15} /> Export JSON backup</button><button className="button button--secondary" onClick={exportCsv} type="button"><Download size={15} /> Export financial CSV</button><button className="button button--secondary" onClick={() => fileRef.current?.click()} type="button"><FileUp size={15} /> Select backup to import</button><input accept="application/json,.json" className="sr-only" onChange={selectBackup} ref={fileRef} type="file" /></div>
        {backup && <div className="import-preview"><h3>Import preview</h3><p>Backup from {backup.exportedAt || 'unknown time'} · schema version {backup.schemaVersion}</p><p>{Object.entries(backup.collections).map(([name, records]) => `${name}: ${records.length}`).join(' · ')}</p><p>{backup.conflicts.length} matching record ID(s) will be skipped. No existing records will be replaced.</p><div className="toolbar-actions"><button className="button button--primary" onClick={confirmImport} type="button">Confirm merge import</button><button className="button button--secondary" onClick={() => setBackup(null)} type="button">Cancel</button></div></div>}
      </Card>
      
    </>}
  </>;
}
