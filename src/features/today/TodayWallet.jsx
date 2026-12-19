import { ChevronRight, CreditCard, Landmark, Wallet } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Card } from '../../components/ui';
import { WalletPrivacy } from '../advanced/WalletPrivacy';
import { walletMoney, walletTotals } from '../advanced/wallet';

function Amount({ icon: Icon, label, value, detail, hint, show }) {
  return (
    <div className="wallet-metric">
      <span><Icon size={16} />{label}</span>
      {show ? <strong>{walletMoney(value)}</strong> : <strong className="wallet-mask" aria-label="Hidden">••••••</strong>}
      <small>{show ? detail : hint}</small>
    </div>
  );
}

export function TodayWallet({ accounts, cards }) {
  const totals = walletTotals(accounts.records, cards.records);
  const unavailable = accounts.error || cards.error || accounts.loading || cards.loading;
  return (
    <WalletPrivacy hideByDefault>
      {({ visible, eye, privacyButton }) => (
        <Card className="today-wallet">
          <div className="wallet-row">
            <div className="wallet-actions"><h2>My wallet</h2>{eye}{privacyButton}</div>
            <Link to="/finance-tools">Accounts &amp; goals <ChevronRight size={15} /></Link>
          </div>
          {visible && unavailable ? <p className="hint-text">{accounts.error || cards.error ? 'Balances unavailable' : 'Loading balances…'}</p> : (
            <div className="wallet-metrics">
              <Amount icon={Landmark} label="Debit left to spend" value={totals.available} show={visible}
                detail={walletMoney(totals.bank) + ' total · ' + walletMoney(totals.reserved) + ' reserved'} hint="After goal savings" />
              <Amount icon={CreditCard} label="Credit left" value={totals.credit} show={visible}
                detail={walletMoney(totals.limit) + ' limit · ' + walletMoney(totals.owed) + ' owed'} hint="Unused card limit" />
              <Amount icon={Wallet} label="Tracked net worth" value={totals.net} show={visible}
                detail={walletMoney(totals.bank) + ' in bank − ' + walletMoney(totals.owed) + ' owed'} hint="Bank balance minus card debt" />
            </div>
          )}
          {visible && !unavailable && totals.excluded > 0 && <p className="hint-text">Only confirmed INR debit accounts and INR credit cards are included.</p>}
        </Card>
      )}
    </WalletPrivacy>
  );
}
