import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { claimDailyCoins, fetchWalletBundle } from '../lib/economyEngine';
import LunaShopModal from './LunaShopModal';

export default function HomeEconomyBar() {
  const [userId, setUserId] = useState(null);
  const [profile, setProfile] = useState(null);
  const [packageCount, setPackageCount] = useState(0);
  const [shopTab, setShopTab] = useState(null);
  const [claiming, setClaiming] = useState(false);
  const [toast, setToast] = useState(null);

  const showToast = useCallback((text, isError = false) => {
    setToast({ text, isError });
    setTimeout(() => setToast(null), 3200);
  }, []);

  const refreshWallet = useCallback(async (uid) => {
    const targetId = uid || userId;
    if (!targetId) return;
    try {
      const data = await fetchWalletBundle(targetId);
      setProfile(data.profile || {});
      setPackageCount((data.inventory || []).reduce((sum, i) => sum + (i.quantity || 0), 0));
    } catch {
      // ignore if signed out
    }
  }, [userId]);

  useEffect(() => {
    let mounted = true;
    supabase.auth.getUser().then(({ data }) => {
      if (!mounted) return;
      const uid = data?.user?.id || null;
      setUserId(uid);
      if (uid) refreshWallet(uid);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      const uid = session?.user?.id || null;
      setUserId(uid);
      if (uid) refreshWallet(uid);
    });

    return () => {
      mounted = false;
      sub?.subscription?.unsubscribe();
    };
  }, [refreshWallet]);

  if (!userId) return null;

  const isVipActive = Boolean(
    profile?.vip_expires_at && new Date(profile.vip_expires_at) > new Date()
  );

  const handleDailyClaim = async () => {
    setClaiming(true);
    try {
      const res = await claimDailyCoins();
      showToast(`🎉 +${Number(res.coins_added).toLocaleString()} coins! (${res.label})`);
      await refreshWallet(userId);
    } catch (err) {
      showToast(err.message || 'Already claimed today', true);
    } finally {
      setClaiming(false);
    }
  };

  return (
    <div className="lhb-wrap">
      <style>{HOME_ECONOMY_CSS}</style>
      {toast && <div className={`lvr-toast ${toast.isError ? 'err' : ''}`}>{toast.text}</div>}

      <div className="lhb-card">
        <div className="lhb-top">
          <div>
            <div className="lhb-label">
              LUNA WALLET {isVipActive ? `· 👑 VIP ${profile?.vip_level || 1}` : '· FOUNDERS BETA'}
            </div>
            <div className="lhb-balance">
              🪙 {Number(profile?.coins || 0).toLocaleString()}
            </div>
          </div>

          <button className="lhb-claim-btn" disabled={claiming} onClick={handleDailyClaim}>
            {!profile?.welcome_bonus_claimed ? '🎁 Claim 1M FREE' : '🎁 Daily Coins'}
          </button>
        </div>

        <div className="lhb-shortcuts">
          <button onClick={() => setShopTab('gold')}>🪙 Top Up</button>
          <button onClick={() => setShopTab('red_packets')}>🧧 Red Packets</button>
          <button onClick={() => setShopTab('vip')}>👑 VIP</button>
          <button onClick={() => setShopTab('rings')}>💍 Rings</button>
          <button onClick={() => setShopTab('package')}>
            🎒 Package{packageCount > 0 ? ` (${packageCount})` : ''}
          </button>
        </div>
      </div>

      {shopTab && (
        <LunaShopModal
          userId={userId}
          initialTab={shopTab}
          onClose={() => setShopTab(null)}
          onToast={showToast}
          onWalletUpdated={() => refreshWallet(userId)}
        />
      )}
    </div>
  );
}

const HOME_ECONOMY_CSS = `
.lhb-wrap { width: 100%; margin: 10px 0 14px; font-family: system-ui, -apple-system, sans-serif; color: #f8fafc; box-sizing: border-box; }
.lhb-wrap * { box-sizing: border-box; }
.lhb-card { background: linear-gradient(145deg, rgba(30,27,75,0.92), rgba(15,23,42,0.96)); border: 1px solid rgba(245,158,11,0.35); border-radius: 16px; padding: 12px; box-shadow: 0 10px 26px rgba(0,0,0,0.32); }
.lhb-top { display: flex; justify-content: space-between; align-items: center; gap: 10px; background: linear-gradient(135deg, #f59e0b, #d97706); color: #1c1917; border-radius: 12px; padding: 11px 13px; }
.lhb-label { font-size: 10px; font-weight: 800; letter-spacing: 0.05em; opacity: 0.85; }
.lhb-balance { font-size: 21px; font-weight: 900; line-height: 1.15; margin-top: 2px; }
.lhb-claim-btn { background: #1e1b4b; color: #fde68a; border: none; border-radius: 10px; padding: 9px 12px; font-weight: 800; font-size: 12px; cursor: pointer; white-space: nowrap; }
.lhb-shortcuts { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; margin-top: 10px; }
.lhb-shortcuts button { background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.12); color: #f8fafc; border-radius: 10px; padding: 8px 4px; font-size: 11px; font-weight: 700; cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
@media (max-width: 420px) { .lhb-shortcuts { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
`;
