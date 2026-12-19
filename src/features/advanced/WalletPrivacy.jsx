import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, LockKeyhole, LockKeyholeOpen } from 'lucide-react';
import { Button, IconButton, Modal } from '../../components/ui';
import { useAuth } from '../../hooks/useAuth';
import { useFirestoreCollection } from '../../hooks/useFirestoreCollection';
import { applyWalletPin } from './walletPin';
import './wallet.css';

const titles = { setup: 'Set wallet PIN', unlock: 'Enter wallet PIN', disable: 'Turn off wallet PIN' };

function PinDialog({ user, mode, hash, onClose, onSuccess }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const setup = mode === 'setup';
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const pin = form.get('pin');
    if (setup && pin !== form.get('confirm')) {
      setError('The two PINs must match.');
      return;
    }
    setBusy(true);
    try {
      await applyWalletPin(user.uid, mode, pin, hash);
      if (mounted.current) onSuccess();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  return (
    <Modal open title={titles[mode]} onClose={onClose}>
      <form className="form-stack" onSubmit={submit}>
        <p className="hint-text">{setup
          ? 'Choose a separate four-digit PIN for Today and Accounts & goals. This hides balances on screen. Other reports and backups stay accessible.'
          : mode === 'disable' ? 'Enter your current PIN to remove the wallet lock.' : 'Enter your four-digit PIN to reveal your balances.'}</p>
        {(setup ? ['pin', 'confirm'] : ['pin']).map((name) => (
          <label className="field" key={name}>
            <span className="field__label">{name === 'confirm' ? 'Confirm PIN' : 'Wallet PIN'}</span>
            <input className="input wallet-pin-input" name={name} required inputMode="numeric" pattern="[0-9]{4}" maxLength={4} type="password" autoComplete="off" />
          </label>
        ))}
        {error && <p role="alert" className="inline-error">{error}</p>}
        <Button disabled={busy} type="submit">{busy ? 'Checking…' : mode === 'unlock' ? 'Reveal balances' : titles[mode]}</Button>
      </form>
    </Modal>
  );
}

export function WalletPrivacy({ children, hideByDefault = false }) {
  const { user } = useAuth();
  const settings = useFirestoreCollection('walletSettings', null, { requireServer: true });
  const pin = settings.records.find((record) => record.id === 'privacy');
  const [revealed, setRevealed] = useState(null);
  const [dialog, setDialog] = useState(null);
  const key = user.uid + ':' + (pin?.hash || 'off');
  const ready = !settings.loading && !settings.error && !settings.fromCache;
  const visible = ready && ((!hideByDefault && !pin) || revealed === key);

  useEffect(() => {
    function hide() {
      setRevealed(null);
      setDialog(null);
    }
    function hideWhenAway() {
      if (document.hidden) hide();
    }
    window.addEventListener('pagehide', hide);
    document.addEventListener('visibilitychange', hideWhenAway);
    return () => {
      window.removeEventListener('pagehide', hide);
      document.removeEventListener('visibilitychange', hideWhenAway);
    };
  }, []);

  function toggle() {
    if (visible) setRevealed(null);
    else if (pin) setDialog({ mode: 'unlock', key });
    else setRevealed(key);
  }

  const privacyButton = (
    <Button variant="secondary" className="wallet-pin" disabled={!ready}
      title={pin ? 'Turn off wallet PIN' : 'Set wallet PIN'}
      onClick={() => setDialog({ mode: pin ? 'disable' : 'setup', key })}>
      {pin ? <LockKeyhole size={15} /> : <LockKeyholeOpen size={15} />}
      {ready ? (pin ? 'PIN on' : 'PIN off') : 'PIN'}
    </Button>
  );

  const eye = (
    <IconButton className="wallet-eye" label={visible ? 'Hide balances' : 'Reveal balances'} disabled={!ready} onClick={toggle}>
      {visible ? <EyeOff size={18} /> : <Eye size={18} />}
    </IconButton>
  );

  return (
    <>
      {settings.fromCache && <p className="hint-text" role="status">Waiting for a connection to check wallet privacy…</p>}
      {settings.error && <p role="alert" className="inline-error">Could not load wallet privacy. Balances are hidden.</p>}
      {children({ visible, ready, eye, toggle, privacyButton, protectedByPin: Boolean(pin) })}
      {ready && dialog?.key === key && (
        <PinDialog user={user} mode={dialog.mode} hash={pin?.hash} onClose={() => setDialog(null)}
          onSuccess={() => {
            setRevealed(dialog.mode === 'unlock' && !document.hidden ? key : null);
            setDialog(null);
          }} />
      )}
    </>
  );
}
