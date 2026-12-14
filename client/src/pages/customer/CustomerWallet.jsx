import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  HiOutlineWallet,
  HiOutlineArrowUpCircle,
  HiOutlineArrowDownCircle,
  HiOutlinePlusCircle,
  HiOutlineGift,
  HiOutlineBanknotes,
  HiOutlineSparkles,
  HiOutlineExclamationTriangle,
} from 'react-icons/hi2';
import {
  fetchMyWallet,
  redeemWalletPoints,
  settleWalletDue,
  topupMyWallet,
} from '../../utils/bookingApi';
import { AlertBanner, ProgressRing, StatusPill } from '../../components/ui';
import '../Dashboard.css';
import './CustomerPages.css';

const typeConfig = {
  TOPUP: { icon: <HiOutlineArrowUpCircle />, color: 'var(--blue)', label: 'Top-up' },
  BOOKING_PAYMENT: { icon: <HiOutlineArrowDownCircle />, color: 'var(--status-danger-text)', label: 'Booking Payment' },
  VISITING_FEE: { icon: <HiOutlineExclamationTriangle />, color: 'var(--status-danger-text)', label: 'Visiting Fee (₹199)' },
  TIP: { icon: <HiOutlineSparkles />, color: 'var(--blue)', label: 'Specialist Tip' },
  BONUS: { icon: <HiOutlineGift />, color: 'var(--accent-violet-text)', label: 'Bonus' },
  REFUND: { icon: <HiOutlineBanknotes />, color: 'var(--blue)', label: 'Refund' },
  POINTS_REDEEM: { icon: <HiOutlineSparkles />, color: 'var(--status-warning-text)', label: 'Points Redeemed' },
  CASHBACK_EARNED: { icon: <HiOutlineSparkles />, color: '#16a34a', label: 'ServePoints Cashback' },
};

const CustomerWallet = () => {
  const { t } = useTranslation();

  const [showTopup, setShowTopup] = useState(false);
  const [topupAmount, setTopupAmount] = useState('');
  const [walletBalance, setWalletBalance] = useState(0);
  const [pendingDue, setPendingDue] = useState(0);
  const [servePoints, setServePoints] = useState(0);
  const [transactions, setTransactions] = useState([]);
  const [isLiveSource, setIsLiveSource] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 5000);
  };

  const applyWalletResponse = (data) => {
    setWalletBalance(data.balance ?? 0);
    setPendingDue(data.pendingDue ?? 0);
    setServePoints(data.servePoints ?? 0);
    setTransactions(data.transactions || []);
    setIsLiveSource(true);
  };

  const loadWallet = async () => {
    try {
      const data = await fetchMyWallet();
      applyWalletResponse(data);
    } catch (err) {
      showToast(err.message || 'Could not load wallet from server');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWallet();
  }, []);

  const totalSpent = transactions
    .filter((tx) => tx.amount < 0)
    .reduce((s, tx) => s + Math.abs(tx.amount), 0);
  const totalEarned = transactions
    .filter((tx) => tx.amount > 0)
    .reduce((s, tx) => s + tx.amount, 0);

  const quickAmounts = [500, 1000, 2000, 5000];

  const handleTopup = async (e) => {
    e.preventDefault();
    const amt = parseInt(topupAmount, 10);
    if (isNaN(amt) || amt < 10) return;
    setBusy(true);
    try {
      const data = await topupMyWallet(amt, 'UPI');
      applyWalletResponse(data);
      setTopupAmount('');
      setShowTopup(false);
      showToast(
        data.dueSettled > 0
          ? `Added ₹${amt} and auto-settled ₹${data.dueSettled} pending visiting fee.`
          : `Added ₹${amt} to your ServeCircle Wallet.`
      );
    } catch (err) {
      showToast(err.message || 'Top-up failed');
    } finally {
      setBusy(false);
    }
  };

  const handleRedeemPoints = async (pointsToRedeem) => {
    if (pointsToRedeem > servePoints || pointsToRedeem <= 0) return;
    setBusy(true);
    try {
      const data = await redeemWalletPoints(pointsToRedeem);
      applyWalletResponse(data);
      showToast(`Redeemed ${pointsToRedeem} ServePoints into ₹${pointsToRedeem} wallet balance.`);
    } catch (err) {
      showToast(err.message || 'Redemption failed');
    } finally {
      setBusy(false);
    }
  };

  const handleSettleDue = async (method) => {
    setBusy(true);
    try {
      const data = await settleWalletDue(method);
      applyWalletResponse(data);
      showToast(`Settled ₹${data.settledAmount} Platform Visiting Fee via ${method.replace('_DEMO', '')}.`);
    } catch (err) {
      showToast(err.message || 'Settlement failed');
    } finally {
      setBusy(false);
    }
  };

  const getTierDetails = (points) => {
    if (points >= 1000) return { name: 'Diamond Pro', color: 'var(--blue-hi)', bg: 'rgba(96, 165, 250, 0.1)', nextTier: 'Max Tier Achieved' };
    if (points >= 500) return { name: 'Gold Tier', color: 'var(--status-warning-text)', bg: 'rgba(245, 158, 11, 0.1)', nextTier: `${1000 - points} points to Diamond Pro` };
    if (points >= 200) return { name: 'Silver Tier', color: '#94A3B8', bg: 'rgba(148, 163, 184, 0.15)', nextTier: `${500 - points} points to Gold` };
    return { name: 'Bronze Tier', color: 'var(--status-warning-text)', bg: 'rgba(180, 83, 9, 0.1)', nextTier: `${200 - points} points to Silver` };
  };

  const tier = getTierDetails(servePoints);

  return (
    <div className="page-content" style={{ minHeight: '92vh' }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('customer.wallet')}</h1>
          <p className="page-subtitle">Manage your live wallet balance, ₹199 visiting-fee settlements, transaction ledger, and ServePoints.</p>
        </div>
      </div>

      {toast && (
        <div className="tc" style={{ top: '24px' }}>
          <div className="gl ts show" role="status">
            <span className="dt inf" />
            <span>{toast}</span>
          </div>
        </div>
      )}

      {pendingDue > 0 && (
        <div style={{ marginBottom: '24px' }}>
          <AlertBanner
            tone="er"
            title={`Unpaid Platform Visiting Fee Due: ₹${pendingDue}`}
            message="Required from declined quotation. Settle now via UPI or Card to unlock new bookings."
            action={
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button type="button" disabled={busy} onClick={() => handleSettleDue('UPI_DEMO')} className="pb sz-s">
                  Pay ₹{pendingDue} via UPI
                </button>
                <button type="button" disabled={busy} onClick={() => handleSettleDue('CARD_DEMO')} className="sb gl sm sz-s">
                  Pay via Card
                </button>
              </div>
            }
          />
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(310px, 100%), 1fr))', gap: '20px', marginBottom: '28px' }}>
        {/* Wallet Balance Card */}
        <div className="wallet-hero" style={{ height: '100%', margin: 0 }}>
          <div className="wallet-balance-card" style={{ height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <div className="wallet-balance-top" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <HiOutlineWallet className="wallet-icon" />
                <span className="wallet-label">Available Balance</span>
              </div>
              <StatusPill
                tone={isLiveSource ? 'ok' : 'wn'}
                label={loading ? 'Syncing...' : isLiveSource ? 'Live Balance' : 'Offline'}
              />
            </div>
            <div className="wallet-amount">₹{walletBalance.toLocaleString()}</div>
            <div className="wallet-stats-row" style={{ margin: '14px 0' }}>
              <div className="wallet-stat">
                <span className="wallet-stat-label">Total Added</span>
                <span className="wallet-stat-value plus">+₹{totalEarned.toLocaleString()}</span>
              </div>
              <div className="wallet-stat">
                <span className="wallet-stat-label">Total Spent</span>
                <span className="wallet-stat-value minus">-₹{totalSpent.toLocaleString()}</span>
              </div>
            </div>
            <button type="button" className="pb wallet-topup-btn" style={{ width: '100%' }} onClick={() => setShowTopup(!showTopup)}>
              <HiOutlinePlusCircle /> Add Money
            </button>
          </div>
        </div>

        {/* ServePoints Loyalty Ledger (.gl + <ProgressRing>) */}
        <div
          className="gl gl-static"
          style={{
            borderRadius: '30px',
            padding: '26px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: '16px',
          }}
        >
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '8px' }}>
              <span style={{ fontSize: '0.82rem', fontWeight: 800, color: 'var(--navy, #0B1E4F)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <HiOutlineSparkles style={{ color: 'var(--primary, #1646D6)' }} /> Loyalty Rewards
              </span>
              <StatusPill tone="wn" label={tier.name} />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '18px', marginBottom: '14px', flexWrap: 'wrap' }}>
              <ProgressRing
                percent={Math.min(100, Math.round((servePoints / 1000) * 100))}
                size={88}
                value={`${servePoints}`}
                label="pts"
              />
              <div>
                <div style={{ fontSize: '1.65rem', fontWeight: 900, color: 'var(--navy, #0B1E4F)', lineHeight: 1.1 }}>
                  {servePoints} ServePoints
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--ink-2, #4E5F85)', marginTop: '4px', fontWeight: 600 }}>
                  {tier.nextTier}
                </div>
              </div>
            </div>

            <div className="sk" style={{ borderRadius: '16px', padding: '12px 14px', fontSize: '0.8rem', color: 'var(--navy, #0B1E4F)', lineHeight: 1.4 }}>
              <strong>1 Point = ₹1</strong> directly into your Wallet balance.
            </div>
          </div>

          <button
            type="button"
            onClick={() => handleRedeemPoints(100)}
            disabled={busy || servePoints < 100}
            className="pb am"
            style={{ width: '100%' }}
          >
            Redeem 100 Points for ₹100 Cashback
          </button>
        </div>
      </div>

      {/* Top-up Section */}
      {showTopup && (
        <form onSubmit={handleTopup} className="dash-section gl gl-static" style={{ borderRadius: '26px', padding: '24px', marginBottom: '28px' }}>
          <h3 className="dash-section-title" style={{ fontSize: '1.15rem', color: 'var(--navy, #0B1E4F)', fontWeight: 800, marginBottom: '16px' }}>Add Money to Wallet</h3>
          <div className="quick-amounts" style={{ display: 'flex', gap: '8px', marginBottom: '16px', flexWrap: 'wrap' }}>
            {quickAmounts.map((amt) => (
              <button
                key={amt}
                type="button"
                className={`chip gl sm ${topupAmount === String(amt) ? 'active' : ''}`}
                onClick={() => setTopupAmount(String(amt))}
                style={{ flex: '1 1 80px', justifyContent: 'center' }}
              >
                ₹{amt}
              </button>
            ))}
          </div>
          <div className="topup-input-row" style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
            <div className="fw sk" style={{ flex: '1 1 200px' }}>
              <span className="ti" style={{ fontWeight: 800, color: 'var(--navy, #0B1E4F)' }}>₹</span>
              <input
                type="number"
                min={10}
                max={100000}
                className="fld"
                placeholder="Enter amount (min ₹10)"
                value={topupAmount}
                onChange={(e) => setTopupAmount(e.target.value)}
              />
            </div>
            <button type="submit" className="pb" disabled={busy || !topupAmount || parseInt(topupAmount, 10) < 10}>
              Add ₹{topupAmount || '0'}
            </button>
          </div>
        </form>
      )}

      {/* Transaction History */}
      <div className="dash-section gl gl-static" style={{ borderRadius: '26px', padding: '24px' }}>
        <h3 className="dash-section-title" style={{ fontSize: '1.15rem', color: 'var(--navy, #0B1E4F)', fontWeight: 800, marginBottom: '16px' }}>
          Transaction History ({transactions.length})
        </h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          {transactions.length === 0 ? (
            <div style={{ color: 'var(--ink-2, #4E5F85)', fontSize: '0.9rem', padding: '8px 0' }}>No wallet transactions yet.</div>
          ) : (
            transactions.map((txn) => {
              const config = typeConfig[txn.type] || { icon: <HiOutlineGift />, color: '#6D28D9', label: txn.type };
              return (
                <div key={txn.id} className="rw" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 6px', gap: '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                    <div className="txn-icon" style={{ width: '42px', height: '42px', borderRadius: '14px', background: 'rgba(22, 70, 214, 0.08)', color: config.color, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.25rem', flexShrink: 0 }}>
                      {config.icon}
                    </div>
                    <div className="txn-info" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                      <span className="txn-desc" style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--navy, #0B1E4F)' }}>{txn.description}</span>
                      <span className="txn-date" style={{ fontSize: '0.72rem', color: 'var(--ink-2, #4E5F85)', marginTop: '2px' }}>
                        {new Date(txn.createdAt).toLocaleString('en-IN')} · {txn.method}
                      </span>
                    </div>
                  </div>
                  <div className="txn-amount-col" style={{ textAlign: 'right', display: 'flex', flexDirection: 'column', flexShrink: 0 }}>
                    {txn.type === 'CASHBACK_EARNED' ? (
                      <span className="txn-amount plus" style={{ fontSize: '1rem', fontWeight: 900, color: '#1F6A4A' }}>
                        +{txn.pointsDelta || 0} pts
                      </span>
                    ) : (
                      <span className={`txn-amount ${txn.amount >= 0 ? 'plus' : 'minus'}`} style={{ fontSize: '1rem', fontWeight: 900, color: txn.amount >= 0 ? 'var(--primary, #1646D6)' : '#C2423D' }}>
                        {txn.amount >= 0 ? '+' : '-'}₹{Math.abs(txn.amount)}
                      </span>
                    )}
                    <span className="txn-balance" style={{ fontSize: '0.72rem', color: 'var(--ink-2, #4E5F85)', marginTop: '2px' }}>Bal: ₹{txn.balanceAfter}</span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

export default CustomerWallet;
