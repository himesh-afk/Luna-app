import React, { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { GIFT_CATALOG, resolveProfileName } from '../lib/roomEngine';
import {
  fetchConversations,
  fetchDmThread,
  fetchFamilyMessages,
  guardProtect,
  searchUsers,
  sendDirectMessage,
  sendDmGift,
  sendFamilyMessage,
} from '../lib/socialEngine';

export default function ChatsPage({
  user,
  initialPeerId = null,
  initialOpenFamily = false,
  onClearInitial,
  onUnreadChange,
  onEnterRoom,
  onOpenShop,
  onToast,
}) {
  const [threads, setThreads] = useState([]);
  const [profilesMap, setProfilesMap] = useState({});
  const [userActiveRoom, setUserActiveRoom] = useState({});
  const [myFamily, setMyFamily] = useState(null);

  const [activePeerId, setActivePeerId] = useState(initialPeerId);
  const [openFamilyChat, setOpenFamilyChat] = useState(initialOpenFamily);

  // 1-on-1 DM state
  const [messages, setMessages] = useState([]);
  const [guardBond, setGuardBond] = useState({ guard_points: 0, is_bff: false });
  const [dmInput, setDmInput] = useState('');
  const [showGuardSheet, setShowGuardSheet] = useState(false);
  const [showDmGiftSheet, setShowDmGiftSheet] = useState(false);

  // Family Chat state
  const [famMessages, setFamMessages] = useState([]);
  const [famProfiles, setFamProfiles] = useState({});
  const [famInput, setFamInput] = useState('');

  // Official & New Chat search
  const [showOfficial, setShowOfficial] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [showSearch, setShowSearch] = useState(false);
  const [busy, setBusy] = useState(false);

  const scrollRef = useRef(null);

  const loadThreads = useCallback(async () => {
    if (!user?.id) return;
    try {
      const res = await fetchConversations(user.id);
      setThreads(res.threads || []);
      setProfilesMap((prev) => ({ ...prev, ...(res.profilesMap || {}) }));
      setUserActiveRoom(res.userActiveRoom || {});
      setMyFamily(res.myFamily || null);
      onUnreadChange?.(res.totalUnread || 0);
    } catch (err) {
      onToast?.(err.message || 'Could not load chats', true);
    }
  }, [user?.id, onUnreadChange, onToast]);

  const loadThread = useCallback(async (peerId) => {
    if (!user?.id || !peerId) return;
    try {
      const res = await fetchDmThread(user.id, peerId);
      setMessages(res.messages || []);
      setGuardBond(res.guardBond || { guard_points: 0, is_bff: false });
      await loadThreads();
    } catch (err) {
      onToast?.(err.message, true);
    }
  }, [user?.id, loadThreads, onToast]);

  const loadFamilyChat = useCallback(async (familyId) => {
    if (!familyId) return;
    try {
      const res = await fetchFamilyMessages(familyId);
      setFamMessages(res.messages || []);
      setFamProfiles(res.profilesMap || {});
    } catch (err) {
      onToast?.(err.message, true);
    }
  }, [onToast]);

  useEffect(() => {
    if (initialPeerId) {
      setOpenFamilyChat(false);
      setActivePeerId(initialPeerId);
      onClearInitial?.();
    } else if (initialOpenFamily) {
      setActivePeerId(null);
      setOpenFamilyChat(true);
      onClearInitial?.();
    }
  }, [initialPeerId, initialOpenFamily, onClearInitial]);

  useEffect(() => {
    loadThreads();
    if (!user?.id) return undefined;

    const ch = supabase
      .channel(`luna-chats-${user.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'direct_messages' }, (payload) => {
        const m = payload.new;
        if (m.sender_id === user.id || m.receiver_id === user.id) {
          loadThreads();
          if (activePeerId && (m.sender_id === activePeerId || m.receiver_id === activePeerId)) {
            loadThread(activePeerId);
          }
        }
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'family_messages' }, (payload) => {
        if (myFamily?.id && payload.new.family_id === myFamily.id) {
          loadFamilyChat(myFamily.id);
        }
      })
      .subscribe();

    return () => supabase.removeChannel(ch);
  }, [user?.id, activePeerId, myFamily?.id, loadThreads, loadThread, loadFamilyChat]);

  useEffect(() => {
    if (activePeerId) loadThread(activePeerId);
  }, [activePeerId, loadThread]);

  useEffect(() => {
    if (openFamilyChat && myFamily?.id) loadFamilyChat(myFamily.id);
  }, [openFamilyChat, myFamily?.id, loadFamilyChat]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages.length, famMessages.length]);

  useEffect(() => {
    if (!showSearch || !user?.id) return;
    searchUsers(searchQuery, user.id).then(setSearchResults).catch(() => {});
  }, [showSearch, searchQuery, user?.id]);

  const handleSendDm = async (e) => {
    e.preventDefault();
    if (!dmInput.trim() || !activePeerId || !user?.id) return;
    try {
      await sendDirectMessage(user.id, activePeerId, dmInput);
      setDmInput('');
      await loadThread(activePeerId);
    } catch (err) {
      onToast?.(err.message, true);
    }
  };

  const handleSendFamily = async (e) => {
    e.preventDefault();
    if (!famInput.trim() || !myFamily?.id || !user?.id) return;
    try {
      await sendFamilyMessage(myFamily.id, user.id, famInput);
      setFamInput('');
      await loadFamilyChat(myFamily.id);
    } catch (err) {
      onToast?.(err.message, true);
    }
  };

  const handleFreeProtect = async () => {
    if (!activePeerId) return;
    setBusy(true);
    try {
      const res = await guardProtect(activePeerId);
      onToast?.(
        res.is_bff
          ? `💖 +50 Guard! Total ${res.guard_points} pts — BFF Unlocked!`
          : `🛡️ +50 Guard Points sent! (${res.guard_points}/500 to BFF)`
      );
      await loadThread(activePeerId);
    } catch (err) {
      onToast?.(err.message, true);
    } finally {
      setBusy(false);
    }
  };

  const handleDmGift = async (gift) => {
    if (!activePeerId) return;
    setBusy(true);
    try {
      const res = await sendDmGift(activePeerId, gift);
      setShowDmGiftSheet(false);
      onToast?.(`🎁 Sent ${gift.emoji} ${gift.name}! (+${res.guard_added} Guard)`);
      await loadThread(activePeerId);
    } catch (err) {
      onToast?.(err.message, true);
    } finally {
      setBusy(false);
    }
  };

  // ACTIVE FAMILY GROUP CHAT
  if (openFamilyChat && myFamily) {
    return (
      <div className="lp-page" style={{ display: 'flex', flexDirection: 'column', height: 'calc(100dvh - 68px)', paddingBottom: 10 }}>
        <div className="lp-header" style={{ flexShrink: 0 }}>
          <button className="lvr-icon-btn" onClick={() => setOpenFamilyChat(false)}>←</button>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <strong className="lvr-truncate">{myFamily.badge_emoji} {myFamily.name}</strong>
              <span className="lvr-badge" style={{ background: '#f59e0b', color: '#000' }}>FAMILY</span>
            </div>
            <div style={{ fontSize: 10, color: '#94a3b8' }}>Lv.{myFamily.family_level} · {myFamily.family_xp} XP</div>
          </div>
          <span className="lvr-badge" style={{ background: '#8b5cf6' }}>{myFamily.tag}</span>
        </div>

        {myFamily.description && (
          <div className="lvr-note" style={{ marginBottom: 8, padding: '6px 10px', fontSize: 11, borderLeft: '3px solid #f59e0b' }}>
            📌 {myFamily.description}
          </div>
        )}

        <div ref={scrollRef} style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8, padding: '6px 0' }}>
          {famMessages.length === 0 && (
            <div className="lvr-note" style={{ textAlign: 'center' }}>Welcome to {myFamily.name} Family Chat! Say hello.</div>
          )}
          {famMessages.map((m) => {
            const mine = m.user_id === user.id;
            const senderName = resolveProfileName(famProfiles[m.user_id], m.user_id);
            return (
              <div key={m.id} style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '80%' }}>
                {!mine && <div style={{ fontSize: 10, color: '#fbbf24', marginBottom: 2 }}>{senderName}</div>}
                <div
                  style={{
                    background: mine ? 'linear-gradient(135deg,#8b5cf6,#6366f1)' : 'rgba(255,255,255,0.08)',
                    borderRadius: 13,
                    padding: '8px 12px',
                    fontSize: 13,
                  }}
                >
                  {m.content}
                </div>
              </div>
            );
          })}
        </div>

        <form onSubmit={handleSendFamily} style={{ display: 'flex', gap: 6, flexShrink: 0, marginTop: 6 }}>
          <input
            value={famInput}
            onChange={(e) => setFamInput(e.target.value)}
            placeholder={`Message ${myFamily.name}...`}
            style={{ flex: 1, background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.14)', color: '#fff', borderRadius: 10, padding: '9px 12px', fontSize: 13 }}
          />
          <button type="submit" className="lvr-btn-primary">Send</button>
        </form>
      </div>
    );
  }

  // ACTIVE 1-ON-1 DM THREAD
  if (activePeerId) {
    const peer = profilesMap[activePeerId];
    const peerName = resolveProfileName(peer, activePeerId);
    const peerRoomId = userActiveRoom[activePeerId];
    const gPts = Number(guardBond?.guard_points || 0);
    const gPct = Math.min(100, Math.round((gPts / 500) * 100));

    return (
      <div className="lp-page" style={{ display: 'flex', flexDirection: 'column', height: 'calc(100dvh - 68px)', paddingBottom: 10 }}>
        <div className="lp-header" style={{ flexShrink: 0 }}>
          <button className="lvr-icon-btn" onClick={() => setActivePeerId(null)}>←</button>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <strong className="lvr-truncate">{peerName}</strong>
              {guardBond?.is_bff && <span className="lvr-badge" style={{ background: '#ec4899' }}>BFF</span>}
            </div>
            <div style={{ fontSize: 10, color: peerRoomId ? '#34d399' : '#94a3b8' }}>
              {peerRoomId ? '● In Voice Room right now' : `🛡️ Guard ${gPts}/500`}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 5 }}>
            {peerRoomId && (
              <button className="lvr-btn-sm" style={{ background: '#10b981', color: '#052e16', fontWeight: 800 }} onClick={() => onEnterRoom?.(peerRoomId)}>
                🎤 Join
              </button>
            )}
            <button className="lvr-icon-btn" title="Guard / BFF Progress" onClick={() => setShowGuardSheet(true)}>🛡️</button>
            <button className="lvr-icon-btn" title="Send Gift" style={{ background: 'linear-gradient(135deg,#ec4899,#f59e0b)', border: 'none' }} onClick={() => setShowDmGiftSheet(true)}>🎁</button>
          </div>
        </div>

        <div ref={scrollRef} style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8, padding: '8px 0' }}>
          {messages.length === 0 && (
            <div className="lvr-note" style={{ textAlign: 'center' }}>Say hi to {peerName} or tap 🛡️ to send Daily Free Protect!</div>
          )}
          {messages.map((m) => {
            const mine = m.sender_id === user.id;
            const isGiftMsg = String(m.content || '').startsWith('🎁');
            return (
              <div
                key={m.id}
                style={{
                  alignSelf: mine ? 'flex-end' : 'flex-start',
                  maxWidth: '78%',
                  background: isGiftMsg
                    ? 'linear-gradient(135deg, rgba(236,72,153,0.34), rgba(245,158,11,0.28))'
                    : mine
                      ? 'linear-gradient(135deg,#8b5cf6,#6366f1)'
                      : 'rgba(255,255,255,0.08)',
                  border: isGiftMsg ? '1px solid rgba(245,158,11,0.5)' : 'none',
                  borderRadius: 14,
                  padding: '8px 12px',
                  fontSize: 13,
                }}
              >
                <div>{m.content}</div>
                {m.room_invite_id && (
                  <button className="lvr-btn-sm" style={{ marginTop: 6 }} onClick={() => onEnterRoom?.(m.room_invite_id)}>
                    🎤 Join Voice Room
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <form onSubmit={handleSendDm} style={{ display: 'flex', gap: 6, flexShrink: 0, marginTop: 6 }}>
          <input
            value={dmInput}
            onChange={(e) => setDmInput(e.target.value)}
            placeholder={`Message ${peerName}...`}
            style={{ flex: 1, background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.14)', color: '#fff', borderRadius: 10, padding: '9px 12px', fontSize: 13 }}
          />
          <button type="submit" className="lvr-btn-primary">Send</button>
        </form>

        {/* GUARD / BFF PROGRESS SHEET */}
        {showGuardSheet && (
          <div className="lvr-modal-backdrop" onClick={() => setShowGuardSheet(false)}>
            <div className="lvr-sheet" onClick={(e) => e.stopPropagation()}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                <h4 style={{ margin: 0 }}>🛡️ Guard &amp; BFF Progress</h4>
                <button className="lvr-icon-btn" onClick={() => setShowGuardSheet(false)}>✕</button>
              </div>
              <div className="lvr-card" style={{ marginBottom: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
                  <strong>You &amp; {peerName}</strong>
                  <span style={{ color: '#fbbf24', fontWeight: 800 }}>
                    {gPts} / 500 pts {guardBond?.is_bff ? '· 💖 BFF!' : ''}
                  </span>
                </div>
                <div className="lvr-xp-bar"><div className="lvr-xp-fill" style={{ width: `${gPct}%` }} /></div>
                <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 6 }}>
                  Reach 500 Guard Points via Daily Free Protect or Gifts to unlock a permanent BFF badge!
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="lvr-btn-primary" style={{ flex: 1 }} disabled={busy} onClick={handleFreeProtect}>
                  🛡️ Daily Free Protect (+50)
                </button>
                <button
                  className="lvr-btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => { setShowGuardSheet(false); setShowDmGiftSheet(true); }}
                >
                  🎁 Send Gift
                </button>
              </div>
            </div>
          </div>
        )}

        {/* IN-CHAT GIFT SHEET */}
        {showDmGiftSheet && (
          <div className="lvr-modal-backdrop" onClick={() => setShowDmGiftSheet(false)}>
            <div className="lvr-sheet" onClick={(e) => e.stopPropagation()}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                <h4 style={{ margin: 0 }}>🎁 Send Gift to {peerName}</h4>
                <button className="lvr-icon-btn" onClick={() => setShowDmGiftSheet(false)}>✕</button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8 }}>
                {GIFT_CATALOG.map((g) => (
                  <button
                    key={g.id}
                    disabled={busy}
                    onClick={() => handleDmGift(g)}
                    style={{
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.12)',
                      borderRadius: 12,
                      padding: '8px 4px',
                      color: '#fff',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 3,
                      cursor: 'pointer',
                    }}
                  >
                    <span style={{ fontSize: 26 }}>{g.emoji}</span>
                    <span style={{ fontSize: 10, fontWeight: 700 }}>{g.name}</span>
                    <span style={{ fontSize: 10, color: '#fbbf24' }}>🪙 {g.cost.toLocaleString()}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // CHATS INBOX
  return (
    <div className="lp-page" style={{ paddingBottom: 94 }}>
      <div className="lp-header">
        <h2 style={{ margin: 0, fontSize: 21 }}>Chats</h2>
        <button className="lvr-btn-sm" onClick={() => setShowSearch(!showSearch)}>
          {showSearch ? 'Close' : '+ New Chat'}
        </button>
      </div>

      {showSearch && (
        <div className="lvr-card" style={{ marginBottom: 12 }}>
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search players by name or Lucky ID (LN-...)..."
            style={{ width: '100%', background: '#1e293b', border: '1px solid rgba(255,255,255,0.14)', color: '#fff', borderRadius: 8, padding: '8px 10px', fontSize: 13, marginBottom: 8 }}
          />
          <div className="lvr-list">
            {searchResults.map((p) => (
              <div key={p.id} className="lvr-member-row">
                <div>
                  <strong>{resolveProfileName(p, p.id)}</strong>
                  {p.lucky_id && <span style={{ fontSize: 10, color: '#94a3b8', marginLeft: 6 }}>{p.lucky_id}</span>}
                </div>
                <button
                  className="lvr-btn-sm"
                  onClick={() => {
                    setProfilesMap((prev) => ({ ...prev, [p.id]: p }));
                    setActivePeerId(p.id);
                    setShowSearch(false);
                  }}
                >
                  Message
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* PINNED UNMUTABLE OFFICIAL CHANNELS + FAMILY CHAT */}
      <div className="lvr-list" style={{ marginBottom: 12 }}>
        <div
          className="lvr-card"
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', borderColor: 'rgba(245,158,11,0.38)' }}
          onClick={() => setShowOfficial('events')}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="lp-mini-avatar" style={{ background: 'linear-gradient(135deg,#f59e0b,#ec4899)' }}>📣</div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <strong style={{ fontSize: 13 }}>Luna Official / Events</strong>
                <span className="lvr-badge" style={{ background: '#f59e0b', color: '#000' }}>OFFICIAL</span>
              </div>
              <div style={{ fontSize: 11, color: '#94a3b8' }}>Founders Beta 1M drops, PK nights &amp; VIP perks</div>
            </div>
          </div>
          <span style={{ fontSize: 10, color: '#fbbf24' }}>Pinned</span>
        </div>

        <div
          className="lvr-card"
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}
          onClick={() => setShowOfficial('alerts')}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="lp-mini-avatar" style={{ background: 'rgba(139,92,246,0.35)' }}>🎤</div>
            <div>
              <strong style={{ fontSize: 13 }}>Room Alerts</strong>
              <div style={{ fontSize: 11, color: '#94a3b8' }}>Live alerts when friends open Voice Rooms</div>
            </div>
          </div>
          <span style={{ fontSize: 10, color: '#94a3b8' }}>Pinned</span>
        </div>

        {myFamily && (
          <div
            className="lvr-card"
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              cursor: 'pointer',
              background: 'linear-gradient(135deg, rgba(139,92,246,0.2), rgba(245,158,11,0.12))',
              borderColor: 'rgba(139,92,246,0.45)',
            }}
            onClick={() => setOpenFamilyChat(true)}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div className="lp-mini-avatar">{myFamily.badge_emoji}</div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <strong style={{ fontSize: 13 }}>{myFamily.name}</strong>
                  <span className="lvr-badge" style={{ background: '#8b5cf6' }}>FAMILY</span>
                </div>
                <div style={{ fontSize: 11, color: '#cbd5e1' }}>Tap to open Family Group Chat</div>
              </div>
            </div>
            <span style={{ fontSize: 12, color: '#fbbf24' }}>›</span>
          </div>
        )}
      </div>

      {/* DIRECT MESSAGE THREADS */}
      <div className="lvr-list">
        {threads.length === 0 && (
          <div className="lvr-note">No direct messages yet — tap + New Chat or say Hi in Discover → Nearby.</div>
        )}
        {threads.map((t) => {
          const peer = profilesMap[t.peerId];
          const peerName = resolveProfileName(peer, t.peerId);
          const inRoomId = userActiveRoom[t.peerId];
          return (
            <div key={t.peerId} className="lvr-member-row" style={{ cursor: 'pointer' }} onClick={() => setActivePeerId(t.peerId)}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
                <div className="lp-mini-avatar">{peerName.slice(0, 2).toUpperCase()}</div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <strong className="lvr-truncate" style={{ fontSize: 13 }}>{peerName}</strong>
                    {inRoomId && (
                      <span
                        className="lvr-badge"
                        style={{ background: '#10b981', cursor: 'pointer' }}
                        onClick={(e) => { e.stopPropagation(); onEnterRoom?.(inRoomId); }}
                      >
                        In Voice Room
                      </span>
                    )}
                  </div>
                  <div className="lvr-truncate" style={{ fontSize: 11, color: '#94a3b8' }}>{t.lastMessage?.content}</div>
                </div>
              </div>
              {t.unreadCount > 0 && <span className="lvr-badge" style={{ background: '#ef4444' }}>{t.unreadCount}</span>}
            </div>
          );
        })}
      </div>

      {showOfficial && (
        <div className="lvr-modal-backdrop" onClick={() => setShowOfficial(null)}>
          <div className="lvr-sheet" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
              <h4 style={{ margin: 0 }}>{showOfficial === 'events' ? '📣 Luna Official & Events' : '🎤 Room Alerts'}</h4>
              <button className="lvr-icon-btn" onClick={() => setShowOfficial(null)}>✕</button>
            </div>
            <div className="lvr-note" style={{ marginBottom: 12 }}>
              Official announcements cannot be muted so you always get Red Packet rain drops, PK tournaments, and VIP bonus reminders on time.
            </div>
            <button className="lvr-btn-primary" onClick={() => { setShowOfficial(null); onOpenShop?.('gold'); }}>
              Open Luna Shop &amp; Daily Coins
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
