import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useLiveKitVoice } from '../lib/useLiveKitVoice';
import {
  ROLE_META,
  ROOM_THEMES,
  ROOM_TYPES,
  awardRoomXp,
  createVoiceRoom,
  deleteRoomMessage,
  fetchRoomBundle,
  handleMicRequest,
  hasClientPermission,
  listActiveRooms,
  requestMic,
  resolveAvatar,
  resolveProfileName,
  seatAction,
  sendRoomMessage,
  subscribeToRoom,
  toggleFavouriteRoom,
  toggleFollowRoom,
  togglePinMessage,
} from '../lib/roomEngine';
import RoomManagementHub from '../components/RoomManagementHub';

const QUICK_EMOJIS = ['🔥', '👏', '😂', '❤️', '👑', '🎤', '🎉', '💯'];

export default function VoiceRoom({ roomId: propRoomId, room: propRoom, onBack, onLeave }) {
  const [user, setUser] = useState(null);
  const [activeRoomId, setActiveRoomId] = useState(() => {
    if (propRoomId) return propRoomId;
    if (propRoom?.id) return propRoom.id;
    const qp = new URLSearchParams(window.location.search).get('room');
    if (qp) return qp;
    const parts = window.location.pathname.split('/').filter(Boolean);
    const maybeUuid = parts[parts.length - 1];
    return maybeUuid && maybeUuid.length >= 32 ? maybeUuid : null;
  });

  // Lobby fallback if opened without a roomId
  const [lobbyRooms, setLobbyRooms] = useState([]);
  const [creatingRoom, setCreatingRoom] = useState(false);
  const [newRoomForm, setNewRoomForm] = useState({
    name: '',
    room_type: 'public',
    seat_count: 8,
    background_theme: 'midnight',
  });

  // Live room state
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [bundle, setBundle] = useState(null);
  const [selectedSeat, setSelectedSeat] = useState(null);
  const [showHub, setShowHub] = useState(false);
  const [showRequests, setShowRequests] = useState(false);
  const [showMembers, setShowMembers] = useState(false);
  const [speakerMuted, setSpeakerMutedState] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [replyTarget, setReplyTarget] = useState(null);
  const [lastSentAt, setLastSentAt] = useState(0);
  const [toast, setToast] = useState(null);
  const [levelUpBanner, setLevelUpBanner] = useState(null);

  const prevLevelRef = useRef(null);
  const wasMicActiveRef = useRef(false);
  const chatEndRef = useRef(null);

  const showToast = useCallback((text, isError = false) => {
    setToast({ text, isError });
    setTimeout(() => setToast(null), 3200);
  }, []);

  const handleVoiceToast = useCallback(
    (msg) => showToast(msg, true),
    [showToast]
  );

  // Load signed-in user
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      setUser(data?.user || null);
    });
  }, []);

  const loadRoom = useCallback(async () => {
    if (!activeRoomId) {
      setLoading(true);
      try {
        const list = await listActiveRooms();
        setLobbyRooms(list);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
      return;
    }

    try {
      const data = await fetchRoomBundle(activeRoomId, user?.id);
      if (prevLevelRef.current && data.room.room_level > prevLevelRef.current) {
        setLevelUpBanner({
          prev: prevLevelRef.current,
          next: data.room.room_level,
        });
        setTimeout(() => setLevelUpBanner(null), 5000);
      }
      prevLevelRef.current = data.room.room_level;
      setBundle(data);
      setError('');
    } catch (err) {
      setError(err.message || 'Could not load room');
    } finally {
      setLoading(false);
    }
  }, [activeRoomId, user?.id]);

  useEffect(() => {
    loadRoom();
  }, [loadRoom]);

  // Realtime sync
  useEffect(() => {
    if (!activeRoomId) return undefined;
    const unsub = subscribeToRoom(activeRoomId, () => {
      loadRoom();
    });
    return unsub;
  }, [activeRoomId, loadRoom]);

  // Award daily visit XP once per day per user
  useEffect(() => {
    if (!activeRoomId || !user?.id) return;
    const today = new Date().toISOString().slice(0, 10);
    awardRoomXp(activeRoomId, 'daily_visit', 25, `visit_${user.id}_${today}`);
  }, [activeRoomId, user?.id]);

  // Auto-scroll chat
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [bundle?.messages?.length]);

  const myMember = useMemo(() => {
    if (!bundle || !user) return null;
    return bundle.members.find((m) => m.user_id === user.id) || null;
  }, [bundle, user]);

  const mySeat = useMemo(() => {
    if (!bundle || !user) return null;
    return bundle.seats.find((s) => s.user_id === user.id) || null;
  }, [bundle, user]);

  // LiveKit profile & connection (only connects once room loads and user isn't banned)
  const voiceRoomKey = bundle?.room?.id && !myMember?.is_banned ? bundle.room.id : null;
  const myVoiceProfile = useMemo(() => {
    if (!user?.id || !bundle?.room?.id) return null;
    const p = bundle.profilesMap?.[user.id];
    return {
      id: user.id,
      display_name:
        p?.display_name ||
        p?.full_name ||
        p?.username ||
        user.email?.split('@')[0] ||
        'LUNA Player',
      username: p?.username || '',
    };
  }, [user?.id, user?.email, bundle?.room?.id, bundle?.profilesMap]);

  const {
    isConnected: voiceConnected,
    activeSpeakerIds,
    setMicEnabled,
    setSpeakerMuted,
  } = useLiveKitVoice(voiceRoomKey, myVoiceProfile, handleVoiceToast);

  // Automatically sync hardware microphone with seat & host mute/kick state
  const shouldMicBeLive = Boolean(mySeat && !mySeat.is_muted && !myMember?.is_banned);

  useEffect(() => {
    if (!voiceConnected) return;
    if (shouldMicBeLive && !wasMicActiveRef.current) {
      wasMicActiveRef.current = true;
      setMicEnabled(true);
    } else if (!shouldMicBeLive && wasMicActiveRef.current) {
      wasMicActiveRef.current = false;
      setMicEnabled(false);
    }
  }, [voiceConnected, shouldMicBeLive, setMicEnabled]);

  const handleToggleSpeaker = () => {
    const next = !speakerMuted;
    setSpeakerMutedState(next);
    setSpeakerMuted(next);
    showToast(next ? 'Room audio muted' : 'Room audio on');
  };

  const handleCreateRoom = async (e) => {
    e.preventDefault();
    if (!user) return showToast('Please sign in first', true);
    setCreatingRoom(true);
    try {
      const created = await createVoiceRoom(user.id, newRoomForm);
      setActiveRoomId(created.id);
      showToast('Room created!');
    } catch (err) {
      showToast(err.message || 'Failed to create room', true);
    } finally {
      setCreatingRoom(false);
    }
  };

  const runSeatAction = async (seatNumber, action, targetUserId = null) => {
    try {
      await seatAction(activeRoomId, seatNumber, action, targetUserId);
      // Trigger mic immediately inside the user's tap gesture for mobile browsers
      if (action === 'take' || (action === 'unmute' && mySeat?.seat_number === seatNumber)) {
        wasMicActiveRef.current = true;
        setMicEnabled(true);
      } else if (action === 'leave' || (action === 'mute' && mySeat?.seat_number === seatNumber)) {
        wasMicActiveRef.current = false;
        setMicEnabled(false);
      }

      if (action === 'take') {
        awardRoomXp(activeRoomId, 'voice_seat', 15, `seat_${user?.id}_${Date.now().toString().slice(0, 8)}`);
      }
      setSelectedSeat(null);
      await loadRoom();
    } catch (err) {
      showToast(err.message || 'Seat action failed', true);
    }
  };

  const handleRequestMic = async (preferredSeat = null) => {
    if (!user) return showToast('Sign in to request mic', true);
    try {
      await requestMic(activeRoomId, user.id, preferredSeat, Boolean(myMember?.is_vip));
      showToast('Mic request sent to room staff');
      setSelectedSeat(null);
    } catch (err) {
      showToast(err.message || 'Could not send mic request', true);
    }
  };

  const handleSendChat = async (e, overrideText = null) => {
    if (e) e.preventDefault();
    const text = (overrideText ?? chatInput).trim();
    if (!text || !user || !bundle) return;

    const room = bundle.room;
    if (myMember?.is_banned) return showToast('You are banned from this room', true);
    if (myMember?.is_muted_chat) return showToast('You are muted in chat', true);
    if (room.chat_lockdown && !hasClientPermission(myMember, room, 'manage_chat')) {
      return showToast('Chat lockdown is active', true);
    }

    const slowSec = Number(room.slow_mode_seconds || 0);
    if (slowSec > 0 && !hasClientPermission(myMember, room, 'manage_chat')) {
      const elapsed = (Date.now() - lastSentAt) / 1000;
      if (elapsed < slowSec) {
        return showToast(`Slow mode: wait ${Math.ceil(slowSec - elapsed)}s`, true);
      }
    }

    try {
      await sendRoomMessage(activeRoomId, user.id, text, {
        replyTo: replyTarget?.id || null,
        metadata: replyTarget ? { replyPreview: replyTarget.content.slice(0, 50) } : {},
      });
      setChatInput('');
      setReplyTarget(null);
      setLastSentAt(Date.now());
      const minuteBucket = Math.floor(Date.now() / 60000);
      awardRoomXp(activeRoomId, 'valid_chat', 5, `chat_${user.id}_${minuteBucket}`);
    } catch (err) {
      showToast(err.message || 'Could not send message', true);
    }
  };

  const handleShare = () => {
    const shareUrl = `${window.location.origin}/?room=${activeRoomId}`;
    navigator.clipboard?.writeText(shareUrl);
    showToast(`Room link copied! ID: ${bundle?.room?.room_code}`);
  };

  const handleLeaveRoom = async () => {
    if (wasMicActiveRef.current) {
      wasMicActiveRef.current = false;
      setMicEnabled(false);
    }
    if (mySeat) {
      try {
        await seatAction(activeRoomId, mySeat.seat_number, 'leave');
      } catch {
        // ignore on exit
      }
    }
    if (onLeave) return onLeave();
    if (onBack) return onBack();
    setActiveRoomId(null);
    setBundle(null);
  };

  // LOBBY VIEW (if no roomId passed)
  if (!activeRoomId) {
    return (
      <div className="lvr-shell" style={{ background: ROOM_THEMES.midnight.bg, padding: 16 }}>
        <style>{SCOPED_CSS}</style>
        <div className="lvr-lobby">
          <h2 style={{ margin: '0 0 12px' }}>Luna Voice Party Rooms</h2>
          <form onSubmit={handleCreateRoom} className="lvr-card lvr-form" style={{ marginBottom: 16 }}>
            <h4 style={{ margin: 0 }}>Create New Room</h4>
            <input
              placeholder="Room name (e.g., Late Night Chill)"
              value={newRoomForm.name}
              onChange={(e) => setNewRoomForm({ ...newRoomForm, name: e.target.value })}
              required
            />
            <div className="lvr-grid-2">
              <select
                value={newRoomForm.room_type}
                onChange={(e) => setNewRoomForm({ ...newRoomForm, room_type: e.target.value })}
              >
                {ROOM_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
              <select
                value={newRoomForm.seat_count}
                onChange={(e) => setNewRoomForm({ ...newRoomForm, seat_count: Number(e.target.value) })}
              >
                {[4, 6, 8, 10, 12].map((n) => <option key={n} value={n}>{n} Mic Seats</option>)}
              </select>
            </div>
            <button type="submit" className="lvr-btn-primary" disabled={creatingRoom}>
              {creatingRoom ? 'Creating...' : 'Create & Enter Room'}
            </button>
          </form>

          <h4 style={{ margin: '0 0 8px', color: '#cbd5e1' }}>Active Rooms</h4>
          {loading && <div className="lvr-note">Loading rooms...</div>}
          <div className="lvr-list">
            {lobbyRooms.map((r) => (
              <div key={r.id} className="lvr-member-row" style={{ cursor: 'pointer' }} onClick={() => setActiveRoomId(r.id)}>
                <div>
                  <strong>{r.name}</strong>
                  <div style={{ fontSize: 12, color: '#94a3b8' }}>
                    ID: {r.room_code} · Lv.{r.room_level} · {r.room_type} · {r.seat_count} seats
                  </div>
                </div>
                <button className="lvr-btn-sm">Join</button>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (loading && !bundle) {
    return (
      <div className="lvr-shell" style={{ background: ROOM_THEMES.midnight.bg, alignItems: 'center', justifyContent: 'center' }}>
        <style>{SCOPED_CSS}</style>
        <div>Loading Voice Room...</div>
      </div>
    );
  }

  if (error || !bundle) {
    return (
      <div className="lvr-shell" style={{ background: ROOM_THEMES.midnight.bg, alignItems: 'center', justifyContent: 'center', padding: 20 }}>
        <style>{SCOPED_CSS}</style>
        <div className="lvr-card" style={{ maxWidth: 420, textAlign: 'center' }}>
          <div style={{ color: '#fca5a5', marginBottom: 10 }}>{error || 'Room unavailable'}</div>
          <button className="lvr-btn-primary" onClick={loadRoom}>Retry</button>
        </div>
      </div>
    );
  }

  const { room, seats, members, micRequests, messages, levels, auditLogs, profilesMap, isFollowing, isFavourite } = bundle;
  const theme = ROOM_THEMES[room.background_theme] || ROOM_THEMES.midnight;
  const canApproveMic = hasClientPermission(myMember, room, 'approve_mic');
  const canLockSeats = hasClientPermission(myMember, room, 'lock_seats');
  const canMute = hasClientPermission(myMember, room, 'mute_members');
  const canKickSeat = hasClientPermission(myMember, room, 'remove_members');
  const canManageChat = hasClientPermission(myMember, room, 'manage_chat');

  const pinnedMsg = messages.find((m) => m.is_pinned);
  const currentLvl = levels.find((l) => l.level === room.room_level) || { xp_required: 0 };
  const nextLvl = levels.find((l) => l.level === room.room_level + 1);
  const xpPct = nextLvl
    ? Math.min(100, Math.round(((room.room_xp - currentLvl.xp_required) / Math.max(1, nextLvl.xp_required - currentLvl.xp_required)) * 100))
    : 100;

  return (
    <div className="lvr-shell" style={{ background: theme.bg }}>
      <style>{SCOPED_CSS}</style>

      {/* TOAST & LEVEL-UP CELEBRATION */}
      {toast && (
        <div className={`lvr-toast ${toast.isError ? 'err' : ''}`}>{toast.text}</div>
      )}
      {levelUpBanner && (
        <div className="lvr-levelup-banner">
          🎉 ROOM LEVEL UP! Lv.{levelUpBanner.prev} → Lv.{levelUpBanner.next}
        </div>
      )}

      {/* TOP BAR */}
      <header className="lvr-topbar">
        <div className="lvr-room-id-block">
          <div className="lvr-room-avatar" style={{ borderColor: theme.accent }}>
            {room.name.slice(0, 2).toUpperCase()}
          </div>
          <div style={{ minWidth: 0 }}>
            <div className="lvr-room-title">
              <span>{room.name}</span>
              <span className="lvr-badge" style={{ background: theme.accent }}>Lv.{room.room_level}</span>
              <span
                className="lvr-voice-pill"
                style={{
                  background: voiceConnected ? 'rgba(16,185,129,0.2)' : 'rgba(245,158,11,0.2)',
                  color: voiceConnected ? '#34d399' : '#fbbf24',
                }}
              >
                {voiceConnected ? '● Live' : '○ Audio...'}
              </span>
            </div>
            <div className="lvr-room-sub">
              <span>ID: {room.room_code}</span>
              <span>· {members.filter((m) => !m.is_banned).length} members</span>
              <div className="lvr-mini-xp"><div style={{ width: `${xpPct}%`, background: theme.accent }} /></div>
            </div>
          </div>
        </div>

        <div className="lvr-top-actions">
          <button
            className={`lvr-icon-btn ${speakerMuted ? 'lvr-danger' : ''}`}
            title={speakerMuted ? 'Unmute Room Audio' : 'Mute Room Audio'}
            onClick={handleToggleSpeaker}
          >
            {speakerMuted ? '🔇' : '🔊'}
          </button>
          <button
            className={`lvr-icon-btn ${isFollowing ? 'active' : ''}`}
            title="Follow Room"
            onClick={async () => {
              if (!user) return;
              const next = await toggleFollowRoom(room.id, user.id, isFollowing);
              showToast(next ? 'Following room' : 'Unfollowed room');
              loadRoom();
            }}
          >
            {isFollowing ? '★' : '☆'}
          </button>
          <button
            className={`lvr-icon-btn ${isFavourite ? 'active' : ''}`}
            title="Favourite Room"
            onClick={async () => {
              if (!user) return;
              const next = await toggleFavouriteRoom(room.id, user.id, isFavourite);
              showToast(next ? 'Added to favourites' : 'Removed from favourites');
              loadRoom();
            }}
          >
            {isFavourite ? '♥' : '♡'}
          </button>
          <button className="lvr-icon-btn" title="Share Room Link" onClick={handleShare}>⤴</button>
          <button className="lvr-icon-btn" title="Room Management Hub" onClick={() => setShowHub(true)}>⚙</button>
          <button className="lvr-icon-btn lvr-danger" title="Leave Room" onClick={handleLeaveRoom}>✕</button>
        </div>
      </header>

      {/* ANNOUNCEMENT & LOCKDOWN BANNERS */}
      <div className="lvr-banners">
        {room.announcement && (
          <div className="lvr-announcement">📢 {room.announcement}</div>
        )}
        {(room.is_locked || room.mic_lockdown || room.chat_lockdown) && (
          <div className="lvr-lock-banner">
            🔒 Active Lockdowns:{' '}
            {[room.is_locked && 'Entry', room.mic_lockdown && 'Mic Stage', room.chat_lockdown && 'Chat']
              .filter(Boolean)
              .join(' · ')}
          </div>
        )}
        {pinnedMsg && (
          <div className="lvr-pinned">
            📌 <strong>{resolveProfileName(profilesMap[pinnedMsg.user_id], pinnedMsg.user_id)}:</strong> {pinnedMsg.content}
          </div>
        )}
      </div>

      {/* MICROPHONE STAGE */}
      <section className="lvr-stage">
        {seats.map((seat) => {
          const occupantName = seat.user_id ? resolveProfileName(profilesMap[seat.user_id], seat.user_id) : null;
          const occupantAvatar = seat.user_id ? resolveAvatar(profilesMap[seat.user_id]) : '';
          const occupantMember = seat.user_id ? members.find((m) => m.user_id === seat.user_id) : null;
          const roleColor = ROLE_META[occupantMember?.role]?.color || '#64748b';
          const isUnmutedOnSeat = Boolean(seat.user_id && !seat.is_muted);
          const isTalkingNow = Boolean(
            isUnmutedOnSeat && activeSpeakerIds.includes(String(seat.user_id))
          );

          return (
            <button
              key={seat.seat_number}
              className={`lvr-seat ${isUnmutedOnSeat ? 'speaking' : ''} ${isTalkingNow ? 'talking' : ''} ${seat.is_locked ? 'locked' : ''}`}
              onClick={() => setSelectedSeat(seat)}
            >
              <div className="lvr-seat-circle" style={{ borderColor: seat.user_id ? roleColor : 'rgba(255,255,255,0.16)' }}>
                {seat.user_id ? (
                  occupantAvatar ? (
                    <img src={occupantAvatar} alt={occupantName} className="lvr-avatar-img" />
                  ) : (
                    <span>{occupantName.slice(0, 2).toUpperCase()}</span>
                  )
                ) : seat.is_locked ? (
                  <span>🔒</span>
                ) : (
                  <span style={{ opacity: 0.65 }}>+</span>
                )}
                {seat.user_id && seat.is_muted && <span className="lvr-mute-dot">🔇</span>}
              </div>
              <div className="lvr-seat-label">
                {occupantName || (seat.is_locked ? `Locked #${seat.seat_number}` : `Seat ${seat.seat_number}`)}
              </div>
            </button>
          );
        })}
      </section>

      {/* LIVE CHAT FEED */}
      <section className="lvr-chat">
        {messages.length === 0 && (
          <div className="lvr-sys-msg">{room.welcome_message || 'Welcome to the room! Say hello.'}</div>
        )}
        {messages.map((msg) => {
          if (msg.message_type === 'level_up' || msg.message_type === 'system') {
            return (
              <div key={msg.id} className="lvr-sys-msg">
                ✨ {msg.content}
              </div>
            );
          }

          const senderMember = members.find((m) => m.user_id === msg.user_id);
          const roleMeta = ROLE_META[senderMember?.role] || ROLE_META.member;
          const senderName = resolveProfileName(profilesMap[msg.user_id], msg.user_id);

          return (
            <div key={msg.id} className="lvr-msg">
              <div className="lvr-msg-head">
                <span className="lvr-badge" style={{ background: roleMeta.color }}>{roleMeta.label}</span>
                {senderMember?.is_vip && <span className="lvr-badge" style={{ background: '#eab308', color: '#000' }}>VIP</span>}
                <strong>{senderName}</strong>
                <div className="lvr-msg-tools">
                  <button onClick={() => setReplyTarget(msg)}>Reply</button>
                  {canManageChat && (
                    <>
                      <button onClick={() => togglePinMessage(room.id, msg.id, msg.is_pinned)}>
                        {msg.is_pinned ? 'Unpin' : 'Pin'}
                      </button>
                      <button onClick={() => deleteRoomMessage(msg.id)}>Del</button>
                    </>
                  )}
                </div>
              </div>
              {msg.metadata?.replyPreview && (
                <div className="lvr-reply-quote">↪ {msg.metadata.replyPreview}</div>
              )}
              <div className="lvr-msg-body">{msg.content}</div>
            </div>
          );
        })}
        <div ref={chatEndRef} />
      </section>

      {/* QUICK EMOJIS & BOTTOM NAVIGATION */}
      <footer className="lvr-footer">
        <div className="lvr-emoji-bar">
          {QUICK_EMOJIS.map((em) => (
            <button key={em} onClick={() => handleSendChat(null, em)}>{em}</button>
          ))}
          <span className="lvr-next-pill" title="Coming in Phase 2">🎁 Gifts · Phase 2</span>
          <span className="lvr-next-pill" title="Coming in Phase 3">🎲 Games · Phase 3</span>
        </div>

        {replyTarget && (
          <div className="lvr-reply-bar">
            <span>Replying to: {replyTarget.content.slice(0, 40)}</span>
            <button onClick={() => setReplyTarget(null)}>✕</button>
          </div>
        )}

        <form className="lvr-input-row" onSubmit={handleSendChat}>
          <input
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            placeholder={room.chat_lockdown ? 'Chat lockdown active...' : 'Send a message...'}
          />
          <button type="submit" className="lvr-btn-primary">Send</button>

          {mySeat ? (
            <button
              type="button"
              className={`lvr-icon-btn ${mySeat.is_muted ? 'lvr-danger' : 'active'}`}
              title={mySeat.is_muted ? 'Unmute Mic' : 'Mute Mic'}
              onClick={() => runSeatAction(mySeat.seat_number, mySeat.is_muted ? 'unmute' : 'mute')}
            >
              {mySeat.is_muted ? '🔇' : '🎤'}
            </button>
          ) : (
            <button
              type="button"
              className="lvr-icon-btn"
              title="Request Mic"
              onClick={() => handleRequestMic(null)}
            >
              ✋
            </button>
          )}

          {canApproveMic && (
            <button
              type="button"
              className="lvr-icon-btn"
              title="Mic Requests Queue"
              onClick={() => setShowRequests(true)}
            >
              📋{micRequests.length > 0 ? ` ${micRequests.length}` : ''}
            </button>
          )}

          <button
            type="button"
            className="lvr-icon-btn"
            title="Members"
            onClick={() => setShowMembers(true)}
          >
            👥
          </button>
        </form>
      </footer>

      {/* SEAT ACTION SHEET */}
      {selectedSeat && (
        <div className="lvr-modal-backdrop" onClick={() => setSelectedSeat(null)}>
          <div className="lvr-sheet" onClick={(e) => e.stopPropagation()}>
            <h4 style={{ margin: '0 0 10px' }}>
              Seat #{selectedSeat.seat_number}{' '}
              {selectedSeat.user_id
                ? `— ${resolveProfileName(profilesMap[selectedSeat.user_id], selectedSeat.user_id)}`
                : selectedSeat.is_locked
                  ? '(Locked)'
                  : '(Empty)'}
            </h4>
            <div className="lvr-list">
              {!selectedSeat.user_id && !selectedSeat.is_locked && (
                <button className="lvr-btn-primary" onClick={() => runSeatAction(selectedSeat.seat_number, 'take')}>
                  Take Seat #{selectedSeat.seat_number}
                </button>
              )}
              {!selectedSeat.user_id && selectedSeat.is_locked && (
                <button className="lvr-btn-primary" onClick={() => handleRequestMic(selectedSeat.seat_number)}>
                  Request Mic for Seat #{selectedSeat.seat_number}
                </button>
              )}
              {selectedSeat.user_id === user?.id && (
                <>
                  <button
                    className="lvr-btn-sm"
                    onClick={() => runSeatAction(selectedSeat.seat_number, selectedSeat.is_muted ? 'unmute' : 'mute')}
                  >
                    {selectedSeat.is_muted ? 'Unmute My Mic' : 'Mute My Mic'}
                  </button>
                  <button className="lvr-btn-sm lvr-danger" onClick={() => runSeatAction(selectedSeat.seat_number, 'leave')}>
                    Leave Microphone
                  </button>
                </>
              )}
              {selectedSeat.user_id && selectedSeat.user_id !== user?.id && canMute && (
                <button
                  className="lvr-btn-sm"
                  onClick={() => runSeatAction(selectedSeat.seat_number, selectedSeat.is_muted ? 'unmute' : 'mute')}
                >
                  {selectedSeat.is_muted ? 'Unmute Speaker' : 'Mute Speaker'}
                </button>
              )}
              {selectedSeat.user_id && selectedSeat.user_id !== user?.id && canKickSeat && (
                <button className="lvr-btn-sm lvr-danger" onClick={() => runSeatAction(selectedSeat.seat_number, 'kick')}>
                  Remove Speaker From Seat
                </button>
              )}
              {canLockSeats && (
                <button
                  className="lvr-btn-sm"
                  onClick={() => runSeatAction(selectedSeat.seat_number, selectedSeat.is_locked ? 'unlock' : 'lock')}
                >
                  {selectedSeat.is_locked ? 'Unlock Seat' : 'Lock Seat'}
                </button>
              )}
              <button className="lvr-btn-sm" onClick={() => setSelectedSeat(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* MIC REQUEST QUEUE DRAWER */}
      {showRequests && (
        <div className="lvr-modal-backdrop" onClick={() => setShowRequests(false)}>
          <div className="lvr-sheet" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
              <h4 style={{ margin: 0 }}>Mic Request Queue ({micRequests.length})</h4>
              <button className="lvr-icon-btn" onClick={() => setShowRequests(false)}>✕</button>
            </div>
            {micRequests.length === 0 && <div className="lvr-note">No pending mic requests.</div>}
            <div className="lvr-list">
              {micRequests.map((req) => (
                <div key={req.id} className="lvr-member-row">
                  <div>
                    <strong>{resolveProfileName(profilesMap[req.user_id], req.user_id)}</strong>
                    {req.is_priority && <span className="lvr-badge" style={{ background: '#eab308', color: '#000', marginLeft: 6 }}>VIP Priority</span>}
                    {req.preferred_seat && <div style={{ fontSize: 11, color: '#94a3b8' }}>Requested Seat #{req.preferred_seat}</div>}
                  </div>
                  <div className="lvr-row-actions">
                    <button
                      className="lvr-btn-sm"
                      onClick={async () => {
                        try {
                          await handleMicRequest(req.id, 'approved');
                          showToast('Approved & placed on seat');
                          loadRoom();
                        } catch (err) {
                          showToast(err.message, true);
                        }
                      }}
                    >
                      Accept
                    </button>
                    <button
                      className="lvr-btn-sm lvr-danger"
                      onClick={async () => {
                        await handleMicRequest(req.id, 'rejected');
                        showToast('Request rejected');
                        loadRoom();
                      }}
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MEMBERS QUICK DRAWER */}
      {showMembers && (
        <div className="lvr-modal-backdrop" onClick={() => setShowMembers(false)}>
          <div className="lvr-sheet" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
              <h4 style={{ margin: 0 }}>Room Members ({members.length})</h4>
              <button className="lvr-icon-btn" onClick={() => setShowMembers(false)}>✕</button>
            </div>
            <div className="lvr-list" style={{ maxHeight: 340, overflowY: 'auto' }}>
              {members.map((m) => (
                <div key={m.user_id} className="lvr-member-row">
                  <div>
                    <strong>{resolveProfileName(profilesMap[m.user_id], m.user_id)}</strong>{' '}
                    <span className="lvr-badge" style={{ background: ROLE_META[m.role]?.color || '#64748b' }}>
                      {ROLE_META[m.role]?.label || 'Member'}
                    </span>
                  </div>
                  {canApproveMic && (
                    <button className="lvr-btn-sm" onClick={() => { setShowMembers(false); setShowHub(true); }}>
                      Manage
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* FULL ROOM MANAGEMENT HUB */}
      {showHub && (
        <RoomManagementHub
          room={room}
          members={members}
          myMember={myMember}
          levels={levels}
          auditLogs={auditLogs}
          profilesMap={profilesMap}
          onClose={() => setShowHub(false)}
          onRefresh={loadRoom}
          onToast={showToast}
        />
      )}
    </div>
  );
}

const SCOPED_CSS = `
.lvr-shell { min-height: 100vh; display: flex; flex-direction: column; color: #f8fafc; font-family: system-ui, -apple-system, sans-serif; position: relative; }
.lvr-lobby { max-width: 560px; margin: 0 auto; width: 100%; }
.lvr-topbar { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 12px 14px; background: rgba(15,23,42,0.7); backdrop-filter: blur(12px); border-bottom: 1px solid rgba(255,255,255,0.08); }
.lvr-room-id-block { display: flex; align-items: center; gap: 10px; min-width: 0; }
.lvr-room-avatar { width: 42px; height: 42px; border-radius: 14px; border: 2px solid #8b5cf6; background: rgba(255,255,255,0.08); display: grid; place-items: center; font-weight: 700; flex-shrink: 0; }
.lvr-room-title { display: flex; align-items: center; gap: 6px; font-weight: 700; font-size: 15px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lvr-voice-pill { font-size: 10px; font-weight: 700; padding: 2px 6px; border-radius: 99px; flex-shrink: 0; }
.lvr-room-sub { display: flex; align-items: center; gap: 6px; font-size: 11px; color: #94a3b8; margin-top: 2px; }
.lvr-mini-xp { width: 54px; height: 5px; background: rgba(255,255,255,0.12); border-radius: 99px; overflow: hidden; }
.lvr-mini-xp > div { height: 100%; transition: width 0.3s ease; }
.lvr-top-actions { display: flex; gap: 6px; flex-shrink: 0; }
.lvr-icon-btn { background: rgba(255,255,255,0.08); color: #f8fafc; border: 1px solid rgba(255,255,255,0.12); border-radius: 10px; padding: 7px 10px; cursor: pointer; font-size: 13px; }
.lvr-icon-btn.active { background: #8b5cf6; border-color: #a78bfa; }
.lvr-banners { padding: 6px 14px 0; display: flex; flex-direction: column; gap: 5px; }
.lvr-announcement { background: rgba(139,92,246,0.18); border: 1px solid rgba(139,92,246,0.35); padding: 6px 10px; border-radius: 10px; font-size: 12px; }
.lvr-lock-banner { background: rgba(239,68,68,0.2); border: 1px solid rgba(239,68,68,0.45); padding: 6px 10px; border-radius: 10px; font-size: 12px; color: #fecaca; }
.lvr-pinned { background: rgba(245,158,11,0.16); border: 1px solid rgba(245,158,11,0.35); padding: 6px 10px; border-radius: 10px; font-size: 12px; }
.lvr-stage { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; padding: 14px; max-width: 720px; width: 100%; margin: 0 auto; box-sizing: border-box; }
.lvr-seat { background: transparent; border: none; color: inherit; display: flex; flex-direction: column; align-items: center; gap: 6px; cursor: pointer; padding: 4px; }
.lvr-seat-circle { width: 64px; height: 64px; border-radius: 50%; border: 2px solid rgba(255,255,255,0.18); background: rgba(15,23,42,0.65); display: grid; place-items: center; font-weight: 700; font-size: 18px; position: relative; overflow: visible; transition: transform 0.15s ease, box-shadow 0.2s ease; }
.lvr-seat.speaking .lvr-seat-circle { box-shadow: 0 0 0 3px rgba(139,92,246,0.28); }
.lvr-seat.talking .lvr-seat-circle { box-shadow: 0 0 0 4px rgba(52,211,153,0.75), 0 0 18px rgba(52,211,153,0.6); animation: lvrPulse 1s ease-in-out infinite; }
@keyframes lvrPulse { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.06); } }
.lvr-seat:hover .lvr-seat-circle { transform: translateY(-2px); }
.lvr-avatar-img { width: 100%; height: 100%; object-fit: cover; border-radius: 50%; }
.lvr-mute-dot { position: absolute; bottom: -2px; right: -2px; background: #ef4444; border-radius: 50%; font-size: 11px; padding: 2px 4px; }
.lvr-seat-label { font-size: 11px; color: #e2e8f0; max-width: 78px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.lvr-chat { flex: 1; overflow-y: auto; padding: 10px 14px; display: flex; flex-direction: column; gap: 8px; max-width: 720px; width: 100%; margin: 0 auto; box-sizing: border-box; }
.lvr-msg { background: rgba(15,23,42,0.58); border: 1px solid rgba(255,255,255,0.06); border-radius: 12px; padding: 8px 10px; }
.lvr-msg-head { display: flex; align-items: center; gap: 6px; font-size: 12px; margin-bottom: 3px; flex-wrap: wrap; }
.lvr-msg-tools { margin-left: auto; display: flex; gap: 6px; }
.lvr-msg-tools button { background: none; border: none; color: #94a3b8; font-size: 11px; cursor: pointer; padding: 0; }
.lvr-msg-body { font-size: 13px; color: #f1f5f9; word-break: break-word; }
.lvr-reply-quote { font-size: 11px; color: #94a3b8; border-left: 2px solid #8b5cf6; padding-left: 6px; margin-bottom: 4px; }
.lvr-sys-msg { text-align: center; font-size: 12px; color: #cbd5e1; background: rgba(255,255,255,0.06); padding: 6px 10px; border-radius: 99px; align-self: center; }
.lvr-footer { background: rgba(15,23,42,0.86); backdrop-filter: blur(12px); border-top: 1px solid rgba(255,255,255,0.08); padding: 8px 12px 12px; }
.lvr-emoji-bar { display: flex; gap: 6px; align-items: center; overflow-x: auto; padding-bottom: 8px; max-width: 720px; margin: 0 auto; }
.lvr-emoji-bar button { background: rgba(255,255,255,0.08); border: none; border-radius: 8px; padding: 4px 8px; cursor: pointer; font-size: 14px; }
.lvr-next-pill { margin-left: 4px; font-size: 11px; color: #94a3b8; background: rgba(255,255,255,0.05); border: 1px dashed rgba(255,255,255,0.16); padding: 3px 8px; border-radius: 99px; white-space: nowrap; }
.lvr-reply-bar { display: flex; justify-content: space-between; font-size: 12px; color: #cbd5e1; background: rgba(139,92,246,0.2); padding: 4px 10px; border-radius: 8px; max-width: 720px; margin: 0 auto 6px; }
.lvr-reply-bar button { background: none; border: none; color: #fff; cursor: pointer; }
.lvr-input-row { display: flex; gap: 6px; max-width: 720px; margin: 0 auto; }
.lvr-input-row input { flex: 1; background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.14); color: #fff; border-radius: 10px; padding: 9px 12px; font-size: 14px; min-width: 0; }
.lvr-badge { font-size: 10px; font-weight: 700; padding: 2px 6px; border-radius: 99px; color: #fff; text-transform: uppercase; letter-spacing: 0.03em; }
.lvr-btn-primary { background: linear-gradient(135deg, #8b5cf6, #6366f1); color: #fff; border: none; border-radius: 10px; padding: 9px 14px; font-weight: 600; cursor: pointer; }
.lvr-btn-sm { background: rgba(255,255,255,0.1); color: #f8fafc; border: 1px solid rgba(255,255,255,0.14); border-radius: 8px; padding: 6px 10px; font-size: 12px; cursor: pointer; }
.lvr-danger { background: rgba(239,68,68,0.25) !important; border-color: rgba(239,68,68,0.5) !important; color: #fecaca !important; }
.lvr-modal-backdrop { position: fixed; inset: 0; background: rgba(2,6,23,0.72); display: flex; align-items: flex-end; justify-content: center; z-index: 60; padding: 12px; }
.lvr-modal, .lvr-sheet { background: #0f172a; border: 1px solid rgba(255,255,255,0.12); border-radius: 18px; width: 100%; max-width: 560px; max-height: 86vh; display: flex; flex-direction: column; overflow: hidden; }
.lvr-sheet { padding: 16px; }
.lvr-modal-header { display: flex; align-items: center; justify-content: space-between; padding: 14px 16px; border-bottom: 1px solid rgba(255,255,255,0.08); }
.lvr-tabs { display: flex; gap: 6px; overflow-x: auto; padding: 10px 16px; border-bottom: 1px solid rgba(255,255,255,0.08); }
.lvr-tabs button { background: rgba(255,255,255,0.06); color: #cbd5e1; border: none; border-radius: 8px; padding: 6px 11px; font-size: 12px; cursor: pointer; white-space: nowrap; }
.lvr-tabs button.active { background: #8b5cf6; color: #fff; font-weight: 600; }
.lvr-modal-body { padding: 16px; overflow-y: auto; }
.lvr-form { display: flex; flex-direction: column; gap: 10px; }
.lvr-form label { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: #cbd5e1; }
.lvr-form input, .lvr-form select, .lvr-form textarea, .lvr-member-row select { background: #1e293b; border: 1px solid rgba(255,255,255,0.14); color: #f8fafc; border-radius: 8px; padding: 8px 10px; font-size: 13px; }
.lvr-grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.lvr-list { display: flex; flex-direction: column; gap: 8px; }
.lvr-card { background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.1); border-radius: 12px; padding: 12px; }
.lvr-member-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); border-radius: 10px; padding: 9px 10px; flex-wrap: wrap; }
.lvr-row-actions { display: flex; gap: 6px; align-items: center; }
.lvr-perm-grid { display: grid; grid-template-columns: 1fr; gap: 6px; max-height: 220px; overflow-y: auto; }
.lvr-checkbox-row { display: flex !important; flex-direction: row !important; align-items: center; gap: 8px; font-size: 13px; color: #e2e8f0; cursor: pointer; }
.lvr-xp-bar { height: 8px; background: rgba(255,255,255,0.12); border-radius: 99px; overflow: hidden; }
.lvr-xp-fill { height: 100%; background: linear-gradient(90deg, #8b5cf6, #ec4899); }
.lvr-level-list { display: flex; flex-direction: column; gap: 6px; max-height: 300px; overflow-y: auto; }
.lvr-level-row { display: flex; align-items: center; gap: 10px; padding: 7px 10px; border-radius: 8px; background: rgba(255,255,255,0.03); font-size: 13px; opacity: 0.7; }
.lvr-level-row.unlocked { opacity: 1; background: rgba(139,92,246,0.14); border: 1px solid rgba(139,92,246,0.3); }
.lvr-audit-row { background: rgba(255,255,255,0.04); border-radius: 8px; padding: 8px 10px; font-size: 12px; }
.lvr-note { font-size: 12px; color: #94a3b8; background: rgba(255,255,255,0.05); padding: 10px; border-radius: 10px; }
.lvr-toast { position: fixed; top: 14px; left: 50%; transform: translateX(-50%); background: #10b981; color: #052e16; font-weight: 700; padding: 8px 14px; border-radius: 99px; font-size: 13px; z-index: 90; box-shadow: 0 8px 24px rgba(0,0,0,0.4); }
.lvr-toast.err { background: #ef4444; color: #fff; }
.lvr-levelup-banner { position: fixed; top: 56px; left: 50%; transform: translateX(-50%); background: linear-gradient(90deg, #f59e0b, #ec4899); color: #fff; font-weight: 800; padding: 10px 18px; border-radius: 99px; z-index: 90; box-shadow: 0 10px 30px rgba(0,0,0,0.45); }
@media (min-width: 640px) { .lvr-modal-backdrop { align-items: center; } }
`;
