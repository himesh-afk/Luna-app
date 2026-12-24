import React, { useCallback, useEffect, useState } from 'react';
import { resolveProfileName } from '../lib/roomEngine';
import { claimDailyCoins } from '../lib/economyEngine';
import { claimActivityChest, fetchHomeV3Bundle } from '../lib/socialEngine';
import HomeEconomyBar from '../components/HomeEconomyBar';

const RANK_TABS = ['Popularity', 'VIP', 'Couple', 'Room', 'BFF', 'Family'];
const GAME_CARDS = [
  { id: 'spy', title: "Who's the Spy", tag: 'HOT', emoji: '🕵️', desc: 'Secret words & voice voting', grad: 'linear-gradient(135deg, rgba(139,92,246,0.35), rgba(30,27,75,0.85))' },
  { id: 'mic_grab', title: 'Mic Grab', tag: 'SING', emoji: '🎤', desc: 'Buzz fast & sing for +10 pts', grad: 'linear-gradient(135deg, rgba(236,72,153,0.35), rgba(49,17,44,0.85))' },
  { id: 'tod', title: 'Truth or Dare', tag: 'SPIN', emoji: '🎯', desc: 'Random player wheel & dares', grad: 'linear-gradient(135deg, rgba(245,158,11,0.32), rgba(46,27,12,0.85))' },
  { id: 'pk', title: 'Stage PK', tag: 'LIVE', emoji: '⚔️', desc: 'Red vs Blue gift tug-of-war', grad: 'linear-gradient(135deg, rgba(14,165,233,0.35), rgba(12,35,56,0.85))' },
];
const CHEST_MILESTONES = [
  { pts: 10, label: '15k 🪙' },
  { pts: 40, label: '35k 🪙' },
  { pts: 70, label: '60k 🪙' },
  { pts: 100, label: '100k + VIP' },
];

export default function HomePage({
  user,
  onEnterRoom,
  onOpenShop,
  onNavigateTab,
  onOpenChat,
  onToast,
}) {
  const [data, setData] = useState({
    rooms: [],
    leaders: [],
    bonds: [],
    bondProfiles: {},
    families: [],
    userActiveRoom: {},
    activity: { score: 10, claimed_milestones: [], tasks: [] },
  });
  const [rankTab, setRankTab] = useState('Popularity');
  const [showTasks, setShowTasks] = useState(false);
  const [showRanking, setShowRanking] = useState(false);
  const [showEvents, setShowEvents] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadHome = useCallback(async () => {
    try {
      const res = await fetchHomeV3Bundle(user?.id);
      setData(res);
    } catch (err) {
      onToast?.(err.message || 'Could not load Home', true);
    }
  }, [user?.id, onToast]);

  useEffect(() => {
    loadHome();
  }, [loadHome]);

  const handleDailyClaim = async () => {
    setBusy(true);
    try {
      const res = await claimDailyCoins();
      onToast?.(`🎉 +${Number(res.coins_added).toLocaleString()} coins! (${res.label})`);
      await loadHome();
    } catch (err) {
      onToast?.(err.message || 'Already claimed today', true);
    } finally {
      setBusy(false);
    }
  };

  const handleOpenChest = async (pts) => {
    setBusy(true);
    try {
      const res = await claimActivityChest(pts);
      onToast?.(
        `🧰 Opened ${pts}-pt Chest! +${Number(res.coins_added).toLocaleString()} coins${res.vip_day ? ' + 1 Day VIP!' : ''}`
      );
      await loadHome();
    } catch (err) {
      onToast?.(err.message, true);
    } finally {
      setBusy(false);
    }
  };

  const { rooms, leaders, bonds, bondProfiles, families, userActiveRoom, activity } = data;
  const activityScore = Number(activity?.score || 10);
  const claimedSet = new Set(activity?.claimed_milestones || []);

  // Build Ranking List for Active Tab
  const rankingRows = (() => {
    if (rankTab === 'Couple') {
      return bonds.map((b) => ({
        id: b.id,
        title: `${resolveProfileName(bondProfiles[b.user_a], b.user_a)} ${b.ring_emoji} ${resolveProfileName(bondProfiles[b.user_b], b.user_b)}`,
        sub: `${b.ring_name} · Lv.${b.bond_level}`,
        metric: `${b.bond_xp} XP`,
        chatId: null,
      }));
    }
    if (rankTab === 'Family') {
      return families.map((f) => ({
        id: f.id,
        title: `${f.badge_emoji} ${f.name} [${f.tag}]`,
        sub: `Family Lv.${f.family_level}`,
        metric: `${f.family_xp} XP`,
        chatId: null,
      }));
    }
    if (rankTab === 'Room') {
      return [...rooms]
        .sort((a, b) => (b.room_level || 1) - (a.room_level || 1))
        .map((r) => ({
          id: r.id,
          title: r.name,
          sub: `ID:${r.room_code} · ${r.active_speakers} on mic`,
          metric: `Lv.${r.room_level}`,
          roomId: r.id,
        }));
    }
    const sorted = [...leaders].sort((a, b) => {
      if (rankTab === 'VIP') return (b.vip_level || 0) - (a.vip_level || 0);
      if (rankTab === 'BFF') return (b.charm_xp || 0) - (a.charm_xp || 0);
      return (b.user_xp || 0) - (a.user_xp || 0);
    });
    return sorted.map((p) => ({
      id: p.id,
      title: resolveProfileName(p, p.id),
      sub: `Lv.${p.user_level || 1} · Charm Lv.${p.charm_level || 1}`,
      metric: rankTab === 'VIP' ? `VIP ${p.vip_level || 0}` : `${p.user_xp || 0} XP`,
      chatId: p.id !== user?.id ? p.id : null,
    }));
  })();

  return (
    <div className="lp-page" style={{ paddingBottom: 94 }}>
      {/* HEADER */}
      <div className="lp-header" style={{ marginBottom: 8 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 21, letterSpacing: '0.02em' }}>
            LUNA <span className="lvr-badge" style={{ background: '#f59e0b', color: '#000', verticalAlign: 'middle' }}>FOUNDERS</span>
          </h2>
          <div style={{ fontSize: 11, color: '#94a3b8' }}>Voice Party · PK · Social Games</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="lvr-btn-sm" onClick={() => setShowEvents(true)}>🎉 Events</button>
          <button className="lvr-btn-primary" onClick={() => onOpenShop?.('gold')}>+ Top Up</button>
        </div>
      </div>

      {/* FOUNDERS BETA WALLET & 1M/250K/150K CLAIM BAR */}
      <HomeEconomyBar />

      {/* 3 MAIN QUICK SHORTCUTS (RANKING, TASKS, FRIENDS) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8, marginBottom: 14 }}>
        <button className="lp-discover-tile" onClick={() => setShowRanking(true)}>
          <div className="lp-tile-icon" style={{ background: 'rgba(245,158,11,0.22)' }}>🏆</div>
          <strong style={{ fontSize: 13 }}>Ranking</strong>
          <span style={{ fontSize: 10, color: '#fde68a' }}>Top 3 Podium</span>
        </button>
        <button className="lp-discover-tile" onClick={() => setShowTasks(true)}>
          <div className="lp-tile-icon" style={{ background: 'rgba(139,92,246,0.24)' }}>🧰</div>
          <strong style={{ fontSize: 13 }}>Tasks</strong>
          <span style={{ fontSize: 10, color: '#c4b5fd' }}>{activityScore}/100 Chests</span>
        </button>
        <button className="lp-discover-tile" onClick={() => onNavigateTab?.('chats')}>
          <div className="lp-tile-icon" style={{ background: 'rgba(16,185,129,0.22)' }}>👥</div>
          <strong style={{ fontSize: 13 }}>Friends</strong>
          <span style={{ fontSize: 10, color: '#6ee7b7' }}>Online &amp; DMs</span>
        </button>
      </div>

      {/* LIVE EVENT PROMO STRIP */}
      <button
        onClick={() => setShowEvents(true)}
        className="lvr-card"
        style={{
          width: '100%',
          marginBottom: 14,
          cursor: 'pointer',
          color: '#fff',
          textAlign: 'left',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          background: 'linear-gradient(135deg, rgba(236,72,153,0.26), rgba(245,158,11,0.22))',
          borderColor: 'rgba(245,158,11,0.45)',
        }}
      >
        <div>
          <span className="lvr-badge" style={{ background: '#ec4899' }}>LIVE EVENT</span>
          <div style={{ fontWeight: 800, fontSize: 14, marginTop: 4 }}>⚔️ PK King vs Queen · Rise of Family</div>
          <div style={{ fontSize: 11, color: '#fde68a' }}>Double Room XP + 100K Daily Activity Chests!</div>
        </div>
        <span style={{ fontSize: 20 }}>›</span>
      </button>

      {/* PARTY GAMES GRID */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <strong style={{ fontSize: 14 }}>Party Games</strong>
        <button
          style={{ background: 'none', border: 'none', color: '#fbbf24', fontSize: 12, cursor: 'pointer' }}
          onClick={() => onNavigateTab?.('rooms')}
        >
          Browse Rooms ›
        </button>
      </div>

      <div className="lvr-grid-2" style={{ marginBottom: 16 }}>
        {GAME_CARDS.map((g) => (
          <button
            key={g.id}
            className="lvr-card"
            style={{ textAlign: 'left', color: '#fff', cursor: 'pointer', background: g.grad }}
            onClick={() => {
              if (rooms[0]) onEnterRoom?.(rooms[0].id);
              else onNavigateTab?.('rooms');
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 24 }}>{g.emoji}</span>
              <span className="lvr-badge" style={{ background: 'rgba(15,23,42,0.7)', border: '1px solid rgba(255,255,255,0.2)' }}>{g.tag}</span>
            </div>
            <div style={{ fontWeight: 800, fontSize: 13, marginTop: 6 }}>{g.title}</div>
            <div style={{ fontSize: 11, color: '#cbd5e1', marginTop: 2 }}>{g.desc}</div>
          </button>
        ))}
      </div>

      {/* EXPLORE: IN VOICE ROOM LIVE FEED */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <strong style={{ fontSize: 14 }}>Explore · In Voice Room</strong>
        <span style={{ fontSize: 11, color: '#34d399' }}>● {rooms.length} Active</span>
      </div>

      <div className="lvr-list">
        {rooms.length === 0 && (
          <div className="lvr-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 12, color: '#94a3b8' }}>No live stages yet — open the first room!</span>
            <button className="lvr-btn-primary" onClick={() => onNavigateTab?.('rooms')}>Host Now</button>
          </div>
        )}
        {rooms.slice(0, 6).map((r) => (
          <div key={r.id} className="lvr-member-row" style={{ cursor: 'pointer' }} onClick={() => onEnterRoom?.(r.id)}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              <div className="lp-mini-avatar">{(r.name || 'LU').slice(0, 2).toUpperCase()}</div>
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <strong className="lvr-truncate" style={{ fontSize: 13 }}>{r.name}</strong>
                  <span className="lvr-badge" style={{ background: '#10b981' }}>
                    ● {r.active_speakers} On Mic
                  </span>
                </div>
                <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>
                  ID:{r.room_code} · Lv.{r.room_level} · {r.category || 'Social'}
                </div>
              </div>
            </div>
            <button className="lvr-btn-primary">Join</button>
          </div>
        ))}
      </div>

      {/* ONLINE PLAYERS IN VOICE ROOMS */}
      {leaders.some((p) => userActiveRoom[p.id] && p.id !== user?.id) && (
        <div style={{ marginTop: 16 }}>
          <strong style={{ fontSize: 14, display: 'block', marginBottom: 8 }}>Players Live Right Now</strong>
          <div className="lvr-list">
            {leaders
              .filter((p) => userActiveRoom[p.id] && p.id !== user?.id)
              .slice(0, 4)
              .map((p) => (
                <div key={p.id} className="lvr-member-row">
                  <div>
                    <strong style={{ fontSize: 13 }}>{resolveProfileName(p, p.id)}</strong>
                    <span className="lvr-badge" style={{ background: '#10b981', marginLeft: 6 }}>In Voice Room</span>
                  </div>
                  <button className="lvr-btn-sm" onClick={() => onEnterRoom?.(userActiveRoom[p.id])}>
                    Follow In
                  </button>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* TASKS & CLAIMABLE 10/40/70/100 CHESTS MODAL */}
      {showTasks && (
        <div className="lvr-modal-backdrop" onClick={() => setShowTasks(false)}>
          <div className="lvr-sheet" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
              <h4 style={{ margin: 0 }}>🧰 Daily Tasks &amp; Activity Chests</h4>
              <button className="lvr-icon-btn" onClick={() => setShowTasks(false)}>✕</button>
            </div>

            <div className="lvr-card" style={{ marginBottom: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 6 }}>
                <strong>Today&apos;s Activity Progress</strong>
                <span style={{ color: '#fbbf24', fontWeight: 800 }}>{activityScore} / 100 pts</span>
              </div>
              <div className="lvr-xp-bar" style={{ marginBottom: 12 }}>
                <div className="lvr-xp-fill" style={{ width: `${activityScore}%` }} />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 6 }}>
                {CHEST_MILESTONES.map((c) => {
                  const claimed = claimedSet.has(c.pts);
                  const ready = activityScore >= c.pts && !claimed;
                  return (
                    <button
                      key={c.pts}
                      disabled={!ready || busy}
                      onClick={() => handleOpenChest(c.pts)}
                      style={{
                        textAlign: 'center',
                        padding: '8px 4px',
                        borderRadius: 11,
                        cursor: ready ? 'pointer' : 'default',
                        color: '#fff',
                        background: claimed
                          ? 'rgba(16,185,129,0.2)'
                          : ready
                            ? 'linear-gradient(135deg, rgba(245,158,11,0.45), rgba(236,72,153,0.35))'
                            : 'rgba(255,255,255,0.04)',
                        border: `1px solid ${claimed ? '#10b981' : ready ? '#f59e0b' : 'rgba(255,255,255,0.1)'}`,
                      }}
                    >
                      <div style={{ fontSize: 20 }}>{claimed ? '✅' : ready ? '🧰' : '🔒'}</div>
                      <div style={{ fontSize: 10, fontWeight: 800 }}>{c.pts} pts</div>
                      <div style={{ fontSize: 9, color: '#fde68a' }}>{claimed ? 'Opened' : c.label}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="lvr-list" style={{ marginBottom: 12 }}>
              {(activity?.tasks || []).map((t) => (
                <div key={t.title} className="lvr-member-row">
                  <div>
                    <strong style={{ fontSize: 12 }}>{t.title}</strong>
                    <div style={{ fontSize: 10, color: '#94a3b8' }}>+{t.points} Activity pts</div>
                  </div>
                  <span className="lvr-badge" style={{ background: t.done ? '#10b981' : '#334155' }}>
                    {t.done ? 'Done ✓' : 'Todo'}
                  </span>
                </div>
              ))}
            </div>

            <button className="lvr-btn-primary" disabled={busy} onClick={handleDailyClaim}>
              🎁 Claim Founders Beta Daily Coins
            </button>
          </div>
        </div>
      )}

      {/* 6-TAB RANKING PODIUM MODAL */}
      {showRanking && (
        <div className="lvr-modal-backdrop" onClick={() => setShowRanking(false)}>
          <div className="lvr-sheet" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
              <h4 style={{ margin: 0 }}>🏆 Luna Global Rankings</h4>
              <button className="lvr-icon-btn" onClick={() => setShowRanking(false)}>✕</button>
            </div>
            <div className="lvr-tabs" style={{ padding: '0 0 10px', marginBottom: 8 }}>
              {RANK_TABS.map((t) => (
                <button key={t} className={rankTab === t ? 'active' : ''} onClick={() => setRankTab(t)}>{t}</button>
              ))}
            </div>

            {/* TOP 3 CROWN PODIUM */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8, marginBottom: 12 }}>
              {[1, 0, 2].map((idx) => {
                const item = rankingRows[idx];
                if (!item) return <div key={idx} className="lvr-card" style={{ textAlign: 'center', opacity: 0.35 }}>—</div>;
                const crown = idx === 0 ? '👑 #1' : idx === 1 ? '🥈 #2' : '🥉 #3';
                return (
                  <div
                    key={item.id}
                    className="lvr-card"
                    style={{
                      textAlign: 'center',
                      borderColor: idx === 0 ? '#f59e0b' : 'rgba(255,255,255,0.14)',
                      background: idx === 0 ? 'linear-gradient(180deg, rgba(245,158,11,0.24), rgba(15,23,42,0.8))' : undefined,
                      marginTop: idx === 0 ? 0 : 10,
                    }}
                  >
                    <div style={{ fontSize: 11, fontWeight: 900, color: '#fbbf24' }}>{crown}</div>
                    <div style={{ fontSize: 12, fontWeight: 800, marginTop: 4 }} className="lvr-truncate">{item.title}</div>
                    <div style={{ fontSize: 10, color: '#94a3b8' }}>{item.metric}</div>
                  </div>
                );
              })}
            </div>

            <div className="lvr-list">
              {rankingRows.length === 0 && <div className="lvr-note">No entries in {rankTab} ranking yet!</div>}
              {rankingRows.slice(3).map((item, i) => (
                <div key={item.id} className="lvr-member-row">
                  <div style={{ minWidth: 0 }}>
                    <strong className="lvr-truncate" style={{ fontSize: 13 }}>#{i + 4} {item.title}</strong>
                    <div style={{ fontSize: 11, color: '#94a3b8' }}>{item.sub} · {item.metric}</div>
                  </div>
                  {item.roomId && (
                    <button className="lvr-btn-sm" onClick={() => { setShowRanking(false); onEnterRoom?.(item.roomId); }}>Join</button>
                  )}
                  {item.chatId && (
                    <button className="lvr-btn-sm" onClick={() => { setShowRanking(false); onOpenChat?.(item.chatId); }}>Chat</button>
                  )}
                </div>
              ))}
            </div>

            {rankTab === 'Couple' && (
              <button
                className="lvr-btn-primary"
                style={{ marginTop: 12, background: 'linear-gradient(135deg,#ec4899,#8b5cf6)' }}
                onClick={() => { setShowRanking(false); onOpenShop?.('rings'); }}
              >
                💍 Go Propose &amp; Climb Couple Rank
              </button>
            )}
          </div>
        </div>
      )}

      {/* EVENT CENTER MODAL */}
      {showEvents && (
        <div className="lvr-modal-backdrop" onClick={() => setShowEvents(false)}>
          <div className="lvr-sheet" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
              <h4 style={{ margin: 0 }}>🎉 Luna Event Center</h4>
              <button className="lvr-icon-btn" onClick={() => setShowEvents(false)}>✕</button>
            </div>
            <div className="lvr-list">
              <div className="lvr-card" style={{ borderColor: '#f59e0b' }}>
                <span className="lvr-badge" style={{ background: '#f59e0b', color: '#000' }}>FOUNDERS BETA</span>
                <h4 style={{ margin: '6px 0 4px' }}>1,000,000 Coin Welcome + Weekly Mega Drops</h4>
                <div style={{ fontSize: 12, color: '#cbd5e1', marginBottom: 8 }}>
                  250K every Sunday &amp; Monday, 150K Tuesday–Saturday, plus +50% boost for VIP passes!
                </div>
                <button className="lvr-btn-primary" onClick={() => { setShowEvents(false); handleDailyClaim(); }}>
                  Claim Now
                </button>
              </div>
              <div className="lvr-card" style={{ borderColor: '#ec4899' }}>
                <span className="lvr-badge" style={{ background: '#ec4899' }}>PK ARENA</span>
                <h4 style={{ margin: '6px 0 4px' }}>⚔️ PK King vs Queen Night</h4>
                <div style={{ fontSize: 12, color: '#cbd5e1', marginBottom: 8 }}>
                  Host a Stage PK inside any Voice Room — final 15-second Clutch hype &amp; +120 Room XP every match.
                </div>
                <button className="lvr-btn-sm" onClick={() => { setShowEvents(false); onNavigateTab?.('rooms'); }}>
                  Enter a Voice Room
                </button>
              </div>
              <div className="lvr-card" style={{ borderColor: '#8b5cf6' }}>
                <span className="lvr-badge" style={{ background: '#8b5cf6' }}>CLAN WARS</span>
                <h4 style={{ margin: '6px 0 4px' }}>🛡️ Rise of Family Gashapon</h4>
                <div style={{ fontSize: 12, color: '#cbd5e1', marginBottom: 8 }}>
                  Join a Family in Discover and spin the daily Gashapon chest for 15K–60K free coins + Family XP.
                </div>
                <button className="lvr-btn-sm" onClick={() => { setShowEvents(false); onNavigateTab?.('discover'); }}>
                  Open Families
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
