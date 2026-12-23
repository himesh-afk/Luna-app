import React, { useCallback, useEffect, useState } from 'react';
import {
  GOLD_PACKS,
  LUNA_UPI_ID,
  RED_PACKET_PACKS,
  RING_CATALOG,
  VIP_PASSES,
  buildUpiLink,
  buyCoinItem,
  claimDailyCoins,
  claimVipDaily,
  fetchWalletBundle,
  resolveUpiOrder,
  submitUpiOrder,
} from '../lib/economyEngine';

export default function LunaShopModal({
  userId,
  initialTab = 'gold',
  onClose,
  onToast,
  onWalletUpdated,
  onUsePackageItem,
}) {
  const [tab, setTab] = useState(initialTab); // gold, red_packets, vip, rings, package, history, admin
  const [wallet, setWallet] = useState({ profile: {}, inventory: [], transactions: [], orders: [] });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [rpQty, setRpQty] = useState({ rp_500k: 1, rp_1m: 1, rp_5m: 1 });

  // UPI Checkout popup state
  const [upiModal, setUpiModal] = useState(null);
  const [utrInput, setUtrInput] = useState('');

  const loadWallet = useCallback(async () => {
    if (!userId) return;
    try {
      const data = await fetchWalletBundle(userId);
      setWallet(data);
    } catch (err) {
      onToast?.(err.message || 'Could not load shop', true);
    } finally {
      setLoading(false);
    }
  }, [userId, onToast]);

  useEffect(() => {
    loadWallet();
  }, [loadWallet]);

  const { profile, inventory, transactions, orders } = wallet;
  const isVipActive = Boolean(profile.vip_expires_at && new Date(profile.vip_expires_at) > new Date());
  const isAdmin = Boolean(profile.is_admin);
  const pendingOrders = orders.filter((o) => o.status === 'pending');

  const handleDailyClaim = async () => {
    setBusy(true);
    try {
      const res = await claimDailyCoins();
      onToast?.(`🎉 +${Number(res.coins_added).toLocaleString()} coins! (${res.label})`);
      await loadWallet();
      onWalletUpdated?.();
    } catch (err) {
      onToast?.(err.message, true);
    } finally {
      setBusy(false);
    }
  };

  const handleVipDailyClaim = async () => {
    setBusy(true);
    try {
      const res = await claimVipDaily();
      onToast?.(`👑 +${Number(res.coins_added).toLocaleString()} VIP coins claimed!`);
      await loadWallet();
      onWalletUpdated?.();
    } catch (err) {
      onToast?.(err.message, true);
    } finally {
      setBusy(false);
    }
  };

  const handleBuyRing = async (ring) => {
    setBusy(true);
    try {
      await buyCoinItem('ring', ring.key, ring.name, ring.emoji, ring.cost, 1, {
        cost: ring.cost,
        tier: ring.tier,
      });
      onToast?.(`💍 ${ring.name} added to My Package! Propose from any Voice Room.`);
      await loadWallet();
      onWalletUpdated?.();
    } catch (err) {
      onToast?.(err.message, true);
    } finally {
      setBusy(false);
    }
  };

  const handleBuyRedPacketWithCoins = async (pack) => {
    const qty = rpQty[pack.key] || 1;
    setBusy(true);
    try {
      await buyCoinItem('red_packet', pack.key, pack.title, '🧧', pack.coinBuyPrice, qty, {
        coins: pack.coins,
        slots: pack.slots,
      });
      onToast?.(`🧧 ${qty}x ${pack.title} added to My Package!`);
      await loadWallet();
      onWalletUpdated?.();
    } catch (err) {
      onToast?.(err.message, true);
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitUpi = async (e) => {
    e.preventDefault();
    if (!upiModal) return;
    setBusy(true);
    try {
      await submitUpiOrder(
        upiModal.category,
        upiModal.packKey,
        upiModal.packTitle,
        upiModal.amountInr,
        utrInput,
        upiModal.rewardPayload
      );
      onToast?.('UPI order submitted! Will credit once verified.');
      setUpiModal(null);
      setUtrInput('');
      await loadWallet();
    } catch (err) {
      onToast?.(err.message, true);
    } finally {
      setBusy(false);
    }
  };

  const handleResolveOrder = async (orderId, decision) => {
    setBusy(true);
    try {
      await resolveUpiOrder(orderId, decision);
      onToast?.(`Order ${decision}!`);
      await loadWallet();
      onWalletUpdated?.();
    } catch (err) {
      onToast?.(err.message, true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="lvr-modal-backdrop" onClick={onClose}>
      <div className="lvr-modal" style={{ maxHeight: '90dvh' }} onClick={(e) => e.stopPropagation()}>
        {/* HEADER */}
        <div className="lvr-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <h3 style={{ margin: 0, fontSize: 17 }}>Luna Shop</h3>
            <button className="lvr-btn-sm" onClick={() => setTab('history')}>🕒 History</button>
            <button className="lvr-btn-sm" onClick={() => setTab('package')}>
              🎒 Package ({inventory.reduce((sum, i) => sum + i.quantity, 0)})
            </button>
            {isAdmin && (
              <button
                className="lvr-btn-sm"
                style={{ background: pendingOrders.length ? '#f59e0b' : undefined, color: pendingOrders.length ? '#000' : undefined }}
                onClick={() => setTab('admin')}
              >
                🛡️ Admin {pendingOrders.length > 0 ? `(${pendingOrders.length})` : ''}
              </button>
            )}
          </div>
          <button className="lvr-icon-btn" onClick={onClose}>✕</button>
        </div>

        {/* GOLD BALANCE BANNER + FOUNDERS BETA DAILY COIN DROP */}
        <div style={{ padding: '10px 14px 4px' }}>
          <div
            style={{
              background: 'linear-gradient(135deg, #f59e0b, #d97706)',
              color: '#1c1917',
              borderRadius: 14,
              padding: '12px 14px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
            }}
          >
            <div>
              <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', opacity: 0.8 }}>
                YOUR BALANCE
              </div>
              <div style={{ fontSize: 22, fontWeight: 900 }}>
                🪙 {Number(profile.coins || 0).toLocaleString()}
              </div>
            </div>
            <button
              disabled={busy}
              onClick={handleDailyClaim}
              style={{
                background: '#1e1b4b',
                color: '#fde68a',
                border: 'none',
                borderRadius: 12,
                padding: '9px 12px',
                fontWeight: 800,
                fontSize: 12,
                cursor: 'pointer',
              }}
            >
              {!profile.welcome_bonus_claimed ? '🎁 Claim 1M FREE' : '🎁 Daily Drop'}
            </button>
          </div>
          <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 5 }}>
            Founders Beta: 1M Day-1 · 250K Sun/Mon · 150K Tue–Sat {isVipActive ? '· VIP +50% Active!' : ''}
          </div>
        </div>

        {/* 4 MAIN TABS */}
        <div className="lvr-tabs">
          <button className={tab === 'gold' ? 'active' : ''} onClick={() => setTab('gold')}>Gold</button>
          <button className={tab === 'red_packets' ? 'active' : ''} onClick={() => setTab('red_packets')}>Red Packets</button>
          <button className={tab === 'vip' ? 'active' : ''} onClick={() => setTab('vip')}>VIP</button>
          <button className={tab === 'rings' ? 'active' : ''} onClick={() => setTab('rings')}>Rings</button>
        </div>

        {/* BODY */}
        <div className="lvr-modal-body">
          {loading && <div className="lvr-note">Loading wallet...</div>}

          {/* TAB 1: GOLD PACKS */}
          {!loading && tab === 'gold' && (
            <div className="lvr-list">
              {GOLD_PACKS.map((p) => (
                <div key={p.key} className="lvr-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 14 }}>{p.title}</strong>
                      <span className="lvr-badge" style={{ background: '#ec4899' }}>{p.badge}</span>
                    </div>
                    <div style={{ fontSize: 17, fontWeight: 800, color: '#fbbf24', marginTop: 3 }}>
                      🪙 {p.coins.toLocaleString()}
                    </div>
                    <div style={{ fontSize: 11, color: '#34d399' }}>+{p.bonusPct}% bonus coins</div>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 5 }}>
                      {p.perks.map((perk) => (
                        <span key={perk} className="lvr-badge" style={{ background: '#334155', textTransform: 'none' }}>{perk}</span>
                      ))}
                    </div>
                  </div>
                  <button
                    className="lvr-btn-primary"
                    style={{ minWidth: 78, textAlign: 'center' }}
                    onClick={() =>
                      setUpiModal({
                        category: 'gold',
                        packKey: p.key,
                        packTitle: p.title,
                        amountInr: p.priceInr,
                        rewardPayload: { coins: p.coins, vip_days: p.vipDays || 0 },
                      })
                    }
                  >
                    ₹{p.priceInr}
                  </button>
                </div>
              ))}
              <div className="lvr-note">
                Beta coins &amp; pricing are promotional for Founders Beta and may be adjusted at full launch.
              </div>
            </div>
          )}

          {/* TAB 2: RED PACKETS */}
          {!loading && tab === 'red_packets' && (
            <div className="lvr-list">
              <div className="lvr-note">
                Drop a Red Packet in any Voice Room: envelopes rain on everyone, and every tap grabs lucky coins!
              </div>
              <div className="lvr-grid-2">
                {RED_PACKET_PACKS.map((p) => {
                  const qty = rpQty[p.key] || 1;
                  return (
                    <div key={p.key} className="lvr-card" style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div style={{ fontSize: 40 }}>🧧</div>
                      <strong style={{ fontSize: 13 }}>{p.title}</strong>
                      <div style={{ fontSize: 12, color: '#fbbf24' }}>🪙 {p.coins.toLocaleString()}</div>
                      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 10 }}>
                        <button
                          className="lvr-btn-sm"
                          onClick={() => setRpQty({ ...rpQty, [p.key]: Math.max(1, qty - 1) })}
                        >
                          −
                        </button>
                        <strong>{qty}</strong>
                        <button
                          className="lvr-btn-sm"
                          onClick={() => setRpQty({ ...rpQty, [p.key]: Math.min(20, qty + 1) })}
                        >
                          +
                        </button>
                      </div>
                      <button
                        className="lvr-btn-primary"
                        onClick={() =>
                          setUpiModal({
                            category: 'red_packet',
                            packKey: p.key,
                            packTitle: `${qty}x ${p.title}`,
                            amountInr: p.priceInr * qty,
                            rewardPayload: { red_packet_coins: p.coins, qty },
                          })
                        }
                      >
                        Pay ₹{p.priceInr * qty}
                      </button>
                      <button
                        className="lvr-btn-sm"
                        disabled={busy}
                        onClick={() => handleBuyRedPacketWithCoins(p)}
                      >
                        Buy w/ 🪙 {(p.coinBuyPrice * qty).toLocaleString()}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 3: VIP PASSES */}
          {!loading && tab === 'vip' && (
            <div className="lvr-list">
              <div
                className="lvr-card"
                style={{
                  background: 'linear-gradient(135deg, rgba(245,158,11,0.22), rgba(15,23,42,0.9))',
                  borderColor: 'rgba(245,158,11,0.45)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                }}
              >
                <div>
                  <strong style={{ fontSize: 16, color: '#fbbf24' }}>
                    👑 VIP {profile.vip_level || 0}
                  </strong>
                  <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 2 }}>
                    {isVipActive
                      ? `Active until ${new Date(profile.vip_expires_at).toLocaleDateString()}`
                      : 'Not active yet — unlock +50% daily coins & VIP badge'}
                  </div>
                </div>
                {isVipActive && (
                  <button className="lvr-btn-primary" disabled={busy} onClick={handleVipDailyClaim}>
                    Claim VIP Coins
                  </button>
                )}
              </div>

              {VIP_PASSES.map((v) => (
                <div
                  key={v.key}
                  className="lvr-card"
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    borderColor: v.badge === 'BEST VALUE' ? '#f59e0b' : undefined,
                  }}
                >
                  <div>
                    <span className="lvr-badge" style={{ background: v.badge === 'BEST VALUE' ? '#f59e0b' : '#8b5cf6', color: v.badge === 'BEST VALUE' ? '#000' : '#fff' }}>
                      {v.badge}
                    </span>
                    <div style={{ fontWeight: 800, fontSize: 15, marginTop: 4 }}>{v.title}</div>
                    <div style={{ fontSize: 11, color: '#94a3b8' }}>
                      {v.perDay} · +{v.bonusCoins.toLocaleString()} instant coins
                    </div>
                  </div>
                  <button
                    className="lvr-btn-primary"
                    onClick={() =>
                      setUpiModal({
                        category: 'vip',
                        packKey: v.key,
                        packTitle: v.title,
                        amountInr: v.priceInr,
                        rewardPayload: { vip_days: v.days, coins: v.bonusCoins },
                      })
                    }
                  >
                    ₹{v.priceInr}
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* TAB 4: PROPOSAL RINGS */}
          {!loading && tab === 'rings' && (
            <div className="lvr-list">
              <div className="lvr-note">
                Buy a ring with coins, then propose live in a Voice Room! It stays in your Package until they say Yes.
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
                {RING_CATALOG.map((ring) => (
                  <button
                    key={ring.key}
                    className="lvr-gift-card"
                    disabled={busy}
                    onClick={() => handleBuyRing(ring)}
                    style={{ padding: '10px 6px' }}
                  >
                    <div style={{ fontSize: 30 }}>{ring.emoji}</div>
                    <div style={{ fontWeight: 700, fontSize: 11 }}>{ring.name}</div>
                    <span className="lvr-badge" style={{ background: '#334155', fontSize: 8 }}>{ring.tier}</span>
                    <div style={{ fontSize: 11, color: '#fbbf24', fontWeight: 700 }}>🪙 {ring.cost.toLocaleString()}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* TAB 5: MY PACKAGE (INVENTORY) */}
          {!loading && tab === 'package' && (
            <div className="lvr-list">
              {inventory.length === 0 && (
                <div className="lvr-note">Your Package is empty. Buy a Ring or Red Packet to use live in rooms!</div>
              )}
              {inventory.map((item) => (
                <div key={item.id} className="lvr-member-row">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ fontSize: 28 }}>{item.item_emoji}</span>
                    <div>
                      <strong>{item.item_name}</strong>
                      <div style={{ fontSize: 11, color: '#94a3b8' }}>
                        Type: {item.item_type} · Owned: x{item.quantity}
                      </div>
                    </div>
                  </div>
                  {onUsePackageItem && (
                    <button
                      className="lvr-btn-primary"
                      onClick={() => {
                        onClose();
                        onUsePackageItem(item);
                      }}
                    >
                      {item.item_type === 'ring' ? 'Propose 💍' : 'Drop in Room 🧧'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* TAB 6: COIN & ORDER HISTORY */}
          {!loading && tab === 'history' && (
            <div className="lvr-list">
              {transactions.length === 0 && <div className="lvr-note">No coin activity yet.</div>}
              {transactions.map((tx) => (
                <div key={tx.id} className="lvr-member-row">
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 600 }}>{tx.description || tx.tx_type}</div>
                    <div style={{ fontSize: 10, color: '#64748b' }}>
                      {new Date(tx.created_at).toLocaleString()}
                    </div>
                  </div>
                  <strong style={{ color: tx.amount >= 0 ? '#34d399' : '#f87171', fontSize: 13 }}>
                    {tx.amount >= 0 ? '+' : ''}{Number(tx.amount).toLocaleString()} 🪙
                  </strong>
                </div>
              ))}
            </div>
          )}

          {/* TAB 7: ADMIN UPI APPROVAL PANEL */}
          {!loading && tab === 'admin' && isAdmin && (
            <div className="lvr-list">
              <div className="lvr-note">
                Verify UPI UTR numbers from your bank/UPI app and tap Approve to credit instantly.
              </div>
              {orders.length === 0 && <div className="lvr-note">No UPI orders yet.</div>}
              {orders.map((ord) => (
                <div key={ord.id} className="lvr-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong>{ord.pack_title} · ₹{ord.amount_inr}</strong>
                    <span
                      className="lvr-badge"
                      style={{
                        background: ord.status === 'approved' ? '#10b981' : ord.status === 'rejected' ? '#ef4444' : '#f59e0b',
                      }}
                    >
                      {ord.status}
                    </span>
                  </div>
                  <div style={{ fontSize: 11, color: '#cbd5e1', margin: '4px 0' }}>
                    UTR: <code>{ord.utr_number}</code> · User: {String(ord.user_id).slice(0, 8)}
                  </div>
                  {ord.status === 'pending' && (
                    <div className="lvr-row-actions" style={{ marginTop: 6 }}>
                      <button
                        className="lvr-btn-primary"
                        disabled={busy}
                        onClick={() => handleResolveOrder(ord.id, 'approved')}
                      >
                        Approve &amp; Credit
                      </button>
                      <button
                        className="lvr-btn-sm lvr-danger"
                        disabled={busy}
                        onClick={() => handleResolveOrder(ord.id, 'rejected')}
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* UPI CHECKOUT MODAL */}
      {upiModal && (
        <div className="lvr-modal-backdrop" style={{ zIndex: 90 }} onClick={() => setUpiModal(null)}>
          <div className="lvr-sheet" onClick={(e) => e.stopPropagation()}>
            <h4 style={{ margin: '0 0 8px' }}>Pay ₹{upiModal.amountInr} via UPI</h4>
            <div className="lvr-note" style={{ marginBottom: 10 }}>
              <div><strong>Pack:</strong> {upiModal.packTitle}</div>
              <div style={{ marginTop: 4 }}>
                <strong>UPI ID:</strong> <code>{LUNA_UPI_ID}</code>
              </div>
            </div>
            <a
              href={buildUpiLink(upiModal.amountInr, upiModal.packTitle)}
              className="lvr-btn-primary"
              style={{ display: 'block', textAlign: 'center', textDecoration: 'none', marginBottom: 10 }}
            >
              Open UPI App (GPay / PhonePe / Paytm)
            </a>
            <form onSubmit={handleSubmitUpi} className="lvr-form">
              <label>
                Enter 12-Digit UPI UTR / Reference Number
                <input
                  value={utrInput}
                  onChange={(e) => setUtrInput(e.target.value)}
                  placeholder="e.g. 435912345678"
                  required
                />
              </label>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="submit" className="lvr-btn-primary" style={{ flex: 1 }} disabled={busy}>
                  {busy ? 'Submitting...' : 'Submit Payment Proof'}
                </button>
                <button type="button" className="lvr-btn-sm" onClick={() => setUpiModal(null)}>Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
