import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { createVoiceRoom, resolveAvatar, resolveProfileName } from '../lib/roomEngine';
import {
  claimReferralCode,
  fetchProfileDashboard,
  updateMyProfile,
} from '../lib/socialEngine';

const VIP_TIERS = [
  { lv: 1, name: 'VIP 1 · Bronze Aura', perks: '+50% Daily Coins, VIP Badge, Priority Mic Queue' },
  { lv: 3, name: 'VIP 3 · Neon Bubble', perks: 'Custom Chat Bubbles, Entrance Effect, +50 Friends Cap' },
  { lv: 5, name: 'VIP 5 · Royal Sovereign', perks: 'Gold Broadcasts, Incognito Visits, Exclusive Gifts' },
  { lv: 8, name: 'VIP 8 · Celestial Host', perks: 'Custom Title Showroom, Anti-Kick Shield, Bullet Screen' },
  { lv: 10, name: 'VIP 10 · Luna Legend', perks: 'Custom Red Packet Cover, All Frames & Permanent Honor' },
];

const TITLES = [
  'Founders Pioneer',
  'Voice Stage Star',
  'PK Challenger',
  'Red Packet Legend',
  'Karaoke Ace',
  'Luna Royalty',
];

export default function ProfilePage({ user, onOpenShop, onEnterRoom, onOpenChat, onToast }) {
  const [data, setData] = useState({
    profile: {},
    visitors: [],
    visitorProfiles: {},
    myMoments: [],
    myBonds: [],
    myRooms: [],
    myFamilyLink: null,
    giftWall: [],
    guards: [],
  });
  const [activeSheet, setActiveSheet] = useState(null);
  const [levelTab, setLevelTab] = useState('charm'); // charm | active
  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [editForm, setEditForm] = useState({
    display_name: '',
    bio: '',
    city: 'India',
    gender: 'Prefer not to say',
    birthday: '',
    active_title: 'Founders Pioneer',
    price_tag: 0,
  });
  const [busy, setBusy] = useState(false);

  const loadMe = useCallback(async () => {
    if (!user?.id) return;
    try {
      const res = await fetchProfileDashboard(user.id);
      setData(res);
      setEditForm({
        display_name: res.profile.display_name || res.profile.username || '',
        bio: res.profile.bio || '',
        city: res.profile.city || 'India',
        gender: res.profile.gender || 'Prefer not to say',
        birthday: res.profile.birthday || '',
        active_title: res.profile.active_title || 'Founders Pioneer',
        price_tag: Number(res.profile.price_tag || 0),
      });
    } catch (err) {
      onToast?.(err.message || 'Could not load profile', true);
    }
  }, [user?.id, onToast]);

  useEffect(() => {
    loadMe();
  }, [loadMe]);

  const { profile, visitors, visitorProfiles, myMoments, myBonds, myRooms, myFamilyLink, giftWall, guards } = data;
  const displayName = resolveProfileName(profile, user?.id);
  const avatarUrl = resolveAvatar(profile);
  const userLevel = profile.user_level || 1;
  const userXp = Number(profile.user_xp || 0);
  const charmLevel = profile.charm_level || 1;
  const charmXp = Number(profile.charm_xp || 0);
  const nextLvlXp = userLevel * userLevel * 100;
  const xpPct = Math.min(100, Math.round((userXp / Math.max(1, nextLvlXp)) * 100));
  const isVipActive = Boolean(profile.vip_expires_at && new Date(profile.vip_expires_at) > new Date());
  const totalGiftCount = giftWall.reduce((sum, g) => sum + Number(g.count || 0), 0);

  const handleOpenMyRoom = async () => {
    if (myRooms.length > 0) return onEnterRoom?.(myRooms[0].id);
    setBusy(true);
    try {
      const created = await createVoiceRoom(user.id, {
        name: `${displayName}'s Room`,
        room_type: 'public',
        seat_count: 8,
        background_theme: 'midnight',
      });
      onToast?.('🏠 Your personal Voice Room is ready!');
      onEnterRoom?.(created.id);
    } catch (err) {
      onToast?.(err.message, true);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await updateMyProfile(user.id, {
        ...editForm,
        birthday: editForm.birthday || null,
        price_tag: Number(editForm.price_tag) || 0,
      });
      onToast?.('Profile updated!');
      setActiveSheet(null);
      await loadMe();
    } catch (err) {
      onToast?.(err.message, true);
    } finally {
      setBusy(false);
    }
  };

  const handleClaimInvite = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await claimReferralCode(inviteCodeInput);
      onToast?.(`🎉 +${Number(res.bonus).toLocaleString()} coins credited to both of you!`);
      setInviteCodeInput('');
      await loadMe();
    } catch (err) {
      onToast?.(err.message, true);
    } finally {
      setBusy(false);
    }
  };

  const badges = [
    { icon: '🚀', title: 'Founders Pioneer', pts: 50, unlocked: true },
    { icon: '👑', title: `VIP Lv.${profile.vip_level || 1}`, pts: 100, unlocked: isVipActive || (profile.vip_level || 0) > 0 },
    { icon: '🎤', title: 'Stage Host', pts: 40, unlocked: myRooms.length > 0 },
    { icon: '💍', title: 'CP Soulmate', pts: 80, unlocked: myBonds.length > 0 },
    { icon: '🛡️', title: 'Family Clan', pts: 40, unlocked: Boolean(myFamilyLink) },
    { icon: '🎁', title: 'Gift Magnet', pts: 60, unlocked: totalGiftCount >= 1 },
    { icon: '💖', title: 'True BFF', pts: 70, unlocked: guards.some((g) => g.is_bff) },
    { icon: '⭐', title: 'Rising Star Lv.5', pts: 90, unlocked: userLevel >= 5 },
  ];
  const badgePoints = badges.filter((b) => b.unlocked).reduce((s, b) => s + b.pts, 0);

  return (
    <div className="lp-page" style={{ paddingBottom: 96 }}>
      {/* HERO PROFILE CARD */}
      <div
        className="lvr-card"
        style={{
          background: 'linear-gradient(135deg, rgba(139,92,246,0.32), rgba(15,23,42,0.94))',
          borderColor: 'rgba(245,158,11,0.38)',
          marginBottom: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div
            style={{
              width: 62,
              height: 62,
              borderRadius: 18,
              border: '2px solid #f59e0b',
              background: 'rgba(255,255,255,0.1)',
              display: 'grid',
              placeItems: 'center',
              fontSize: 22,
              fontWeight: 900,
              overflow: 'hidden',
              flexShrink: 0,
            }}
          >
            {avatarUrl ? (
              <img src={avatarUrl} alt={displayName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : (
              displayName.slice(0, 2).toUpperCase()
            )}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <strong style={{ fontSize: 17 }} className="lvr-truncate">{displayName}</strong>
              {isVipActive && <span className="lvr-badge" style={{ background: '#f59e0b', color: '#000' }}>VIP {profile.vip_level || 1}</span>}
              <span className="lvr-badge" style={{ background: '#ec4899' }}>✨ Charm Lv.{charmLevel}</span>
            </div>
            <div style={{ fontSize: 11, color: '#fde68a', marginTop: 2 }}>
              🏅 {profile.active_title || 'Founders Pioneer'}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 5 }}>
              <span style={{ fontSize: 11, fontWeight: 800, color: '#fbbf24' }}>Lv.{userLevel}</span>
              <div className="lvr-xp-bar" style={{ flex: 1 }}>
                <div className="lvr-xp-fill" style={{ width: `${xpPct}%` }} />
              </div>
              <span style={{ fontSize: 10, color: '#94a3b8' }}>{userXp} XP</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11, color: '#cbd5e1', marginTop: 4 }}>
              <span>🪙 {Number(profile.coins || 0).toLocaleString()}</span>
              <button
                style={{ background: 'none', border: 'none', color: '#94a3b8', fontSize: 11, cursor: 'pointer', padding: 0 }}
                onClick={() => {
                  navigator.clipboard?.writeText(profile.lucky_id || profile.referral_code || '');
                  onToast?.(`Copied ID: ${profile.lucky_id || profile.referral_code}`);
                }}
              >
                ID: {profile.lucky_id || profile.referral_code} 📋
              </button>
            </div>
          </div>
          <button className="lvr-icon-btn" title="Edit Profile" onClick={() => setActiveSheet('settings')}>✎</button>
        </div>

        {/* 4 QUICK ACTION TILES */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8, marginTop: 14 }}>
          <button className="lp-quick-btn" onClick={() => setActiveSheet('vip_center')}>
            <span style={{ fontSize: 22 }}>💎</span>
            <span>VIP Center</span>
          </button>
          <button className="lp-quick-btn" onClick={() => onOpenShop?.('gold')}>
            <span style={{ fontSize: 22 }}>🛍️</span>
            <span>Shop</span>
          </button>
          <button className="lp-quick-btn" onClick={() => onOpenShop?.('package')}>
            <span style={{ fontSize: 22 }}>🎒</span>
            <span>My Items</span>
          </button>
          <button className="lp-quick-btn" disabled={busy} onClick={handleOpenMyRoom}>
            <span style={{ fontSize: 22 }}>🏠</span>
            <span>My Room</span>
          </button>
        </div>
      </div>

      {/* GIFT WALL PREVIEW STRIP */}
      <div className="lvr-card" style={{ marginBottom: 10, cursor: 'pointer' }} onClick={() => setActiveSheet('gift_wall')}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: giftWall.length ? 8 : 0 }}>
          <strong style={{ fontSize: 13 }}>🎁 Gift Wall ({totalGiftCount} Collected)</strong>
          <span style={{ fontSize: 11, color: '#fbbf24' }}>View All ›</span>
        </div>
        {giftWall.length === 0 ? (
          <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 4 }}>Receive gifts in Voice Rooms or Chats to light up your Gift Wall!</div>
        ) : (
          <div style={{ display: 'flex', gap: 8, overflowX: 'auto' }}>
            {giftWall.slice(0, 6).map((g) => (
              <div key={g.gift_id} style={{ background: 'rgba(255,255,255,0.06)', borderRadius: 10, padding: '6px 10px', textAlign: 'center', flexShrink: 0 }}>
                <div style={{ fontSize: 20 }}>{g.gift_emoji}</div>
                <div style={{ fontSize: 10, fontWeight: 700, color: '#fde68a' }}>x{g.count}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* MENU LIST SECTION 1 */}
      <div className="lvr-card" style={{ padding: 0, overflow: 'hidden', marginBottom: 10 }}>
        <button className="lp-menu-row" onClick={() => setActiveSheet('moments')}>
          <span>🖼️ Moments</span>
          <span className="lp-row-right">{myMoments.length} ›</span>
        </button>
        <button className="lp-menu-row" onClick={() => setActiveSheet('levels')}>
          <span>✨ Charm &amp; Active Levels</span>
          <span className="lp-row-right">Lv.{charmLevel} / Lv.{userLevel} ›</span>
        </button>
        <button className="lp-menu-row" onClick={() => setActiveSheet('stats')}>
          <span>🏆 Stats &amp; BFF Guards</span>
          <span className="lp-row-right">{guards.filter((g) => g.is_bff).length} BFF ›</span>
        </button>
        <button className="lp-menu-row" onClick={() => setActiveSheet('visitors')}>
          <span>👁️ Visitors</span>
          <span className="lp-row-right" style={{ color: '#fbbf24' }}>{visitors.length} Visitors ›</span>
        </button>
        <button className="lp-menu-row" onClick={() => setActiveSheet('invite')}>
          <span>👥 Invite Friends</span>
          <span className="lp-row-right" style={{ color: '#34d399' }}>+500K 🪙 ›</span>
        </button>
        <button className="lp-menu-row" onClick={() => setActiveSheet('badge')}>
          <span>⭐ Badges &amp; Titles</span>
          <span className="lp-row-right">{badgePoints} pts ›</span>
        </button>
        <button className="lp-menu-row" onClick={() => onOpenShop?.('history')}>
          <span>📝 Contributions &amp; History</span>
          <span className="lp-row-right">›</span>
        </button>
      </div>

      {/* MENU LIST SECTION 2 */}
      <div className="lvr-card" style={{ padding: 0, overflow: 'hidden' }}>
        <button className="lp-menu-row" onClick={() => setActiveSheet('qr')}>
          <span>📲 QR Contact Card</span>
          <span className="lp-row-right">{profile.lucky_id || 'Share'} ›</span>
        </button>
        <button className="lp-menu-row" onClick={() => setActiveSheet('language')}>
          <span>🌐 Language</span>
          <span className="lp-row-right">{profile.language || 'English'} ›</span>
        </button>
        <button className="lp-menu-row" onClick={() => setActiveSheet('parental')}>
          <span>🌱 Parental Control Mode</span>
          <span className="lp-row-right">{profile.parental_lock ? 'ON' : 'OFF'} ›</span>
        </button>
        <button className="lp-menu-row" onClick={() => setActiveSheet('help')}>
          <span>💬 Help Center</span>
          <span className="lp-row-right">›</span>
        </button>
        <button className="lp-menu-row" onClick={() => setActiveSheet('security')}>
          <span>🛡️ Security Center</span>
          <span className="lp-row-right">›</span>
        </button>
        <button className="lp-menu-row" onClick={() => setActiveSheet('settings')}>
          <span>⚙️ Edit Profile &amp; Settings</span>
          <span className="lp-row-right">›</span>
        </button>
      </div>

      {/* FLOATING VIP PASS BADGE */}
      <button
        onClick={() => onOpenShop?.('vip')}
        style={{
          position: 'fixed',
          right: 12,
          bottom: 76,
          background: 'linear-gradient(135deg, #f59e0b, #ec4899)',
          color: '#fff',
          border: '2px solid #fde68a',
          borderRadius: 16,
          padding: '7px 11px',
          fontSize: 11,
          fontWeight: 800,
          boxShadow: '0 8px 22px rgba(0,0,0,0.45)',
          cursor: 'pointer',
          zIndex: 35,
        }}
      >
        👑 VIP Pass<br />₹49 / 7d
      </button>

      {/* MODAL SHEETS */}
      {activeSheet && (
        <div className="lvr-modal-backdrop" onClick={() => setActiveSheet(null)}>
          <div className="lvr-sheet" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
              <h4 style={{ margin: 0, textTransform: 'capitalize' }}>{activeSheet.replace('_', ' ')}</h4>
              <button className="lvr-icon-btn" onClick={() => setActiveSheet(null)}>✕</button>
            </div>

            {activeSheet === 'vip_center' && (
              <div className="lvr-list">
                <div className="lvr-card" style={{ borderColor: '#f59e0b', background: 'rgba(245,158,11,0.14)' }}>
                  <strong style={{ color: '#fbbf24', fontSize: 16 }}>👑 Current Tier: VIP {profile.vip_level || 0}</strong>
                  <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                    {isVipActive ? `Active until ${new Date(profile.vip_expires_at).toLocaleDateString()}` : 'Activate a ₹49 / 7d pass to start climbing VIP 1–10!'}
                  </div>
                </div>
                {VIP_TIERS.map((tier) => (
                  <div key={tier.lv} className="lvr-card" style={{ opacity: (profile.vip_level || 0) >= tier.lv ? 1 : 0.72 }}>
                    <strong style={{ fontSize: 13, color: '#fde68a' }}>{tier.name}</strong>
                    <div style={{ fontSize: 11, color: '#cbd5e1', marginTop: 3 }}>{tier.perks}</div>
                  </div>
                ))}
                <button className="lvr-btn-primary" onClick={() => { setActiveSheet(null); onOpenShop?.('vip'); }}>
                  Upgrade VIP in Shop 👑
                </button>
              </div>
            )}

            {activeSheet === 'gift_wall' && (
              <div className="lvr-list">
                {giftWall.length === 0 && <div className="lvr-note">No gifts collected yet.</div>}
                <div className="lvr-grid-2">
                  {giftWall.map((g) => (
                    <div key={g.gift_id} className="lvr-card" style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: 30 }}>{g.gift_emoji}</div>
                      <strong style={{ fontSize: 12 }}>{g.gift_name}</strong>
                      <div style={{ fontSize: 11, color: '#fbbf24' }}>x{g.count} · 🪙 {Number(g.total_value).toLocaleString()}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeSheet === 'levels' && (
              <div className="lvr-list">
                <div className="lvr-tabs" style={{ padding: 0 }}>
                  <button className={levelTab === 'charm' ? 'active' : ''} onClick={() => setLevelTab('charm')}>✨ Charm Level</button>
                  <button className={levelTab === 'active' ? 'active' : ''} onClick={() => setLevelTab('active')}>⚡ Active Level</button>
                </div>
                {levelTab === 'charm' ? (
                  <div className="lvr-card">
                    <strong style={{ fontSize: 18, color: '#f472b6' }}>Charm Lv.{charmLevel}</strong>
                    <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>{charmXp.toLocaleString()} Charm XP</div>
                    <div className="lvr-note" style={{ marginTop: 8 }}>
                      Earn Charm XP whenever friends send you Gifts in Voice Rooms or Direct Messages!
                    </div>
                  </div>
                ) : (
                  <div className="lvr-card">
                    <strong style={{ fontSize: 18, color: '#fbbf24' }}>Active Lv.{userLevel}</strong>
                    <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>{userXp.toLocaleString()} Active XP</div>
                    <div className="lvr-xp-bar" style={{ marginTop: 8 }}><div className="lvr-xp-fill" style={{ width: `${xpPct}%` }} /></div>
                    <div className="lvr-note" style={{ marginTop: 8 }}>
                      Earn Active XP daily from Activity Chests, posting Moments, Guard Protects, and hosting Party Games.
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeSheet === 'moments' && (
              <div className="lvr-list">
                {myMoments.length === 0 && <div className="lvr-note">No Moments posted yet.</div>}
                {myMoments.map((m) => (
                  <div key={m.id} className="lvr-card">
                    <div style={{ fontSize: 13 }}>{m.content}</div>
                    <div style={{ fontSize: 10, color: '#64748b', marginTop: 4 }}>{new Date(m.created_at).toLocaleString()}</div>
                  </div>
                ))}
              </div>
            )}

            {activeSheet === 'stats' && (
              <div className="lvr-list">
                <div className="lvr-grid-2">
                  <div className="lvr-card"><strong>Active Level</strong><div style={{ fontSize: 19, color: '#fbbf24' }}>Lv.{userLevel}</div></div>
                  <div className="lvr-card"><strong>Charm Level</strong><div style={{ fontSize: 19, color: '#f472b6' }}>Lv.{charmLevel}</div></div>
                  <div className="lvr-card"><strong>Rooms Owned</strong><div style={{ fontSize: 19 }}>{myRooms.length}</div></div>
                  <div className="lvr-card"><strong>CP Bonds</strong><div style={{ fontSize: 19, color: '#ec4899' }}>💍 {myBonds.length}</div></div>
                </div>
                <strong style={{ fontSize: 13, marginTop: 6 }}>🛡️ Guard &amp; BFF List</strong>
                {guards.length === 0 ? (
                  <div className="lvr-note">Send Daily Free Protect inside any Chat to build Guard &amp; BFF bonds!</div>
                ) : (
                  guards.map((g) => {
                    const otherId = g.user_a === user.id ? g.user_b : g.user_a;
                    return (
                      <div key={g.id} className="lvr-member-row">
                        <div>
                          <strong>{resolveProfileName(visitorProfiles[otherId], otherId)}</strong>
                          {g.is_bff && <span className="lvr-badge" style={{ background: '#ec4899', marginLeft: 6 }}>BFF</span>}
                        </div>
                        <span style={{ fontSize: 12, color: '#fbbf24' }}>🛡️ {g.guard_points} pts</span>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {activeSheet === 'visitors' && (
              <div className="lvr-list">
                {visitors.length === 0 && <div className="lvr-note">No recent profile visitors yet.</div>}
                {visitors.map((v) => (
                  <div key={v.id} className="lvr-member-row">
                    <div>
                      <strong>{resolveProfileName(visitorProfiles[v.visitor_id], v.visitor_id)}</strong>
                      <div style={{ fontSize: 10, color: '#94a3b8' }}>Visited {new Date(v.visited_at).toLocaleString()}</div>
                    </div>
                    <button className="lvr-btn-sm" onClick={() => { setActiveSheet(null); onOpenChat?.(v.visitor_id); }}>Chat</button>
                  </div>
                ))}
              </div>
            )}

            {activeSheet === 'invite' && (
              <div className="lvr-list">
                <div className="lvr-card" style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: 11, color: '#94a3b8' }}>YOUR FOUNDERS INVITE CODE</div>
                  <div style={{ fontSize: 24, fontWeight: 900, letterSpacing: '0.12em', color: '#fbbf24', margin: '6px 0' }}>
                    {profile.referral_code || 'LUNA01'}
                  </div>
                  <button
                    className="lvr-btn-primary"
                    onClick={() => {
                      const text = `Join me on LUNA Voice Party! Claim 1,000,000 FREE coins + 500K bonus with code ${profile.referral_code}: ${window.location.origin}`;
                      navigator.clipboard?.writeText(text);
                      onToast?.('Invite message copied!');
                    }}
                  >
                    Copy Invite Link (+500K Each)
                  </button>
                </div>
                {!profile.referred_by ? (
                  <form onSubmit={handleClaimInvite} className="lvr-form">
                    <label>
                      Enter a Friend&apos;s Invite Code (+500,000 Coins!)
                      <input value={inviteCodeInput} onChange={(e) => setInviteCodeInput(e.target.value)} placeholder="6-char code" required />
                    </label>
                    <button type="submit" className="lvr-btn-primary" disabled={busy}>Claim +500,000 Coins</button>
                  </form>
                ) : (
                  <div className="lvr-note">✓ You already claimed your friend invite bonus!</div>
                )}
              </div>
            )}

            {activeSheet === 'badge' && (
              <div className="lvr-list">
                <div className="lvr-note">Total Badge Points: <strong>{badgePoints} pts</strong></div>
                <div className="lvr-grid-2">
                  {badges.map((b) => (
                    <div key={b.title} className="lvr-card" style={{ opacity: b.unlocked ? 1 : 0.4, textAlign: 'center' }}>
                      <div style={{ fontSize: 26 }}>{b.icon}</div>
                      <div style={{ fontSize: 11, fontWeight: 700, marginTop: 3 }}>{b.title}</div>
                      <div style={{ fontSize: 10, color: '#fbbf24' }}>+{b.pts} pts</div>
                    </div>
                  ))}
                </div>
                <strong style={{ fontSize: 12, marginTop: 6 }}>🏅 Title Showroom (Tap to Equip)</strong>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {TITLES.map((t) => (
                    <button
                      key={t}
                      className={`lvr-btn-sm ${profile.active_title === t ? 'lvr-btn-primary' : ''}`}
                      onClick={async () => {
                        await updateMyProfile(user.id, { active_title: t });
                        onToast?.(`Equipped title: ${t}`);
                        loadMe();
                      }}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {activeSheet === 'qr' && (
              <div className="lvr-card" style={{ textAlign: 'center' }}>
                <div style={{ fontSize: 36, marginBottom: 4 }}>📲</div>
                <strong style={{ fontSize: 17 }}>{displayName}</strong>
                <div style={{ fontSize: 13, color: '#fbbf24', margin: '4px 0 10px' }}>
                  Lucky ID: {profile.lucky_id || profile.referral_code}
                </div>
                <div className="lvr-note" style={{ marginBottom: 12 }}>
                  Share your Lucky ID or Invite Link so friends can find you instantly in Chats → + New Chat!
                </div>
                <button
                  className="lvr-btn-primary"
                  onClick={() => {
                    navigator.clipboard?.writeText(`Find me on LUNA! ID: ${profile.lucky_id} · ${window.location.origin}`);
                    onToast?.('Profile card link copied!');
                  }}
                >
                  Copy Profile Card Link
                </button>
              </div>
            )}

            {activeSheet === 'language' && (
              <div className="lvr-list">
                {['English', 'Hindi', 'Marathi', 'Telugu', 'Tamil'].map((lang) => (
                  <button
                    key={lang}
                    className={`lvr-btn-sm ${profile.language === lang ? 'lvr-btn-primary' : ''}`}
                    onClick={async () => {
                      await updateMyProfile(user.id, { language: lang });
                      onToast?.(`Language set to ${lang}`);
                      setActiveSheet(null);
                      loadMe();
                    }}
                  >
                    {lang}
                  </button>
                ))}
              </div>
            )}

            {activeSheet === 'parental' && (
              <div className="lvr-list">
                <div className="lvr-note">Parental Control Mode enables safer room filtering and spending reminders.</div>
                <button
                  className="lvr-btn-primary"
                  onClick={async () => {
                    const next = !profile.parental_lock;
                    await updateMyProfile(user.id, { parental_lock: next });
                    onToast?.(`Parental Control ${next ? 'ENABLED' : 'DISABLED'}`);
                    setActiveSheet(null);
                    loadMe();
                  }}
                >
                  {profile.parental_lock ? 'Turn OFF Parental Control' : 'Turn ON Parental Control'}
                </button>
              </div>
            )}

            {activeSheet === 'help' && (
              <div className="lvr-note">
                <strong>Voice Mic?</strong> Tap any open seat &amp; allow browser mic access.<br /><br />
                <strong>Daily Coins?</strong> Claim 1M Day-1, 250K Sun/Mon, 150K Tue–Sat + 4 Daily Activity Chests on the Home tab.<br /><br />
                <strong>UPI Orders?</strong> Enter your 12-digit UTR in Shop → credits immediately once verified.
              </div>
            )}

            {activeSheet === 'security' && (
              <div className="lvr-list">
                <div className="lvr-note">
                  <strong>Email:</strong> {user?.email || 'Authenticated Session'}<br />
                  <strong>Security:</strong> Row-Level Security &amp; Server-Authoritative Coin Ledger enabled.
                </div>
                <button
                  className="lvr-btn-sm"
                  onClick={async () => {
                    if (!user?.email) return;
                    await supabase.auth.resetPasswordForEmail(user.email);
                    onToast?.('Password reset link sent to your email');
                  }}
                >
                  Send Password Reset Email
                </button>
              </div>
            )}

            {activeSheet === 'settings' && (
              <form onSubmit={handleSaveProfile} className="lvr-form">
                <label>
                  Nickname
                  <input value={editForm.display_name} onChange={(e) => setEditForm({ ...editForm, display_name: e.target.value })} required />
                </label>
                <label>
                  Signature / Bio
                  <input value={editForm.bio} onChange={(e) => setEditForm({ ...editForm, bio: e.target.value })} />
                </label>
                <div className="lvr-grid-2">
                  <label>
                    Gender
                    <select value={editForm.gender} onChange={(e) => setEditForm({ ...editForm, gender: e.target.value })}>
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                      <option value="Prefer not to say">Prefer not to say</option>
                    </select>
                  </label>
                  <label>
                    Birthday
                    <input type="date" value={editForm.birthday || ''} onChange={(e) => setEditForm({ ...editForm, birthday: e.target.value })} />
                  </label>
                </div>
                <div className="lvr-grid-2">
                  <label>
                    Region / City
                    <input value={editForm.city} onChange={(e) => setEditForm({ ...editForm, city: e.target.value })} />
                  </label>
                  <label>
                    Friend Price Tag (Coins)
                    <input type="number" min="0" step="100" value={editForm.price_tag} onChange={(e) => setEditForm({ ...editForm, price_tag: e.target.value })} />
                  </label>
                </div>
                <button type="submit" className="lvr-btn-primary" disabled={busy}>Save Profile</button>
                <button
                  type="button"
                  className="lvr-btn-sm lvr-danger"
                  onClick={async () => {
                    await supabase.auth.signOut();
                    window.location.reload();
                  }}
                >
                  Sign Out
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
