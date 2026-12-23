import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useLiveKitVoice } from '../lib/useLiveKitVoice';
import {
  GIFT_CATALOG,
  ROLE_META,
  ROOM_THEMES,
  ROOM_TYPES,
  awardRoomXp,
  createVoiceRoom,
  deleteRoomMessage,
  fetchRoomBundle,
  handleMicRequest,
  hasClientPermission,
  initRoomSession,
  listActiveRooms,
  requestMic,
  resolveAvatar,
  resolveProfileName,
  seatAction,
  sendRoomGift,
  sendRoomMessage,
  subscribeToRoom,
  toggleFollowRoom,
  togglePinMessage,
} from '../lib/roomEngine';
import {
  claimDailyCoins,
  claimRedPacket,
  dropRedPacket,
  endRoomPk,
  respondRingProposal,
  sendRingProposal,
  startRoomPk,
} from '../lib/economyEngine';
import RoomManagementHub from '../components/RoomManagementHub';
import LunaShopModal from '../components/LunaShopModal';

const QUICK_EMOJIS = ['🔥', '👏', '😂', '❤️', '👑', '🎤', '🎉', '💯'];
const COMBO_QTYS = [1, 10, 66, 99];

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

  const [lobbyRooms, setLobbyRooms] = useState([]);
  const [creatingRoom, setCreatingRoom] = useState(false);
  const [newRoomForm, setNewRoomForm] = useState({
    name: '',
    room_type: 'public',
    seat_count: 8,
    background_theme: 'midnight',
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [bundle, setBundle] = useState(null);
  const [selectedSeat, setSelectedSeat] = useState(null);
  const [showHub, setShowHub] = useState(false);
  const [showRequests, setShowRequests] = useState(false);
  const [showMembers, setShowMembers] = useState(false);
  const [shopTab, setShopTab] = useState(null); // null = closed, or 'gold'|'red_packets'|'vip'|'rings'|'package'
  const [showGifts, setShowGifts] = useState(false);
  const [giftTargetId, setGiftTargetId] = useState('');
  const [giftQty, setGiftQty] = useState(1);
  const [giftMessage, setGiftMessage] = useState('');
  const [sendingGiftId, setSendingGiftId] = useState(null);
  const [activeGiftFx, setActiveGiftFx] = useState(null);

  // Red Packet Drop Modal
  const [showRedPacketDrop, setShowRedPacketDrop] = useState(false);
  const [rpForm, setRpForm] = useState({ inventoryKey: '', totalCoins: 50000, slots: 10, message: 'Grab lucky coins!' });

  // Ring Proposal Modal
  const [showProposalModal, setShowProposalModal] = useState(false);
  const [proposalForm, setProposalForm] = useState({ targetId: '', ringKey: '', message: 'Will you be my CP partner?' });

  // PK Battle Modal & Countdown
  const [showPkModal, setShowPkModal] = useState(false);
  const [pkForm, setPkForm] = useState({ duration: 180, leftLabel: 'Team Red', rightLabel: 'Team Blue', punishment: 'Loser sings a song or does a dare!' });
  const [pkSecondsLeft, setPkSecondsLeft] = useState(0);

  const [speakerMuted, setSpeakerMutedState] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [replyTarget, setReplyTarget] = useState(null);
  const [lastSentAt, setLastSentAt] = useState(0);
  const [toast, setToast] = useState(null);
  const [levelUpBanner, setLevelUpBanner] = useState(null);

  const cachedLevelsRef = useRef(null);
  const prevLevelRef = useRef(null);
  const lastGiftMsgIdRef = useRef(null);
  const initialLoadedRef = useRef(false);
  const wasMicActiveRef = useRef(false);
  const chatScrollRef = useRef(null);

  const showToast = useCallback((text, isError = false) => {
    setToast({ text, isError });
    setTimeout(() => setToast(null), 3200);
  }, []);

  const handleVoiceToast = useCallback((msg) => showToast(msg, true), [showToast]);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      setUser(data?.user || null);
    });
  }, []);

  const refreshRoom = useCallback(async () => {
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
      const data = await fetchRoomBundle(activeRoomId, user?.id, cachedLevelsRef.current);
      if (data.levels?.length) cachedLevelsRef.current = data.levels;

      if (prevLevelRef.current && data.room.room_level > prevLevelRef.current) {
        setLevelUpBanner({ prev: prevLevelRef.current, next: data.room.room_level });
        setTimeout(() => setLevelUpBanner(null), 4500);
      }
      prevLevelRef.current = data.room.room_level;

      // Trigger 6-second cinema/aura gift animation for newly received gift
      const giftMsgs = data.messages.filter((m) => m.message_type === 'gift');
      const newestGift = giftMsgs[giftMsgs.length - 1];
      if (newestGift) {
        if (initialLoadedRef.current && newestGift.id !== lastGiftMsgIdRef.current) {
          const senderName = resolveProfileName(data.profilesMap[newestGift.user_id], newestGift.user_id);
          const isFs = Boolean(newestGift.metadata?.is_fullscreen);
          setActiveGiftFx({
            id: newestGift.id,
            senderName,
            receiverName: newestGift.metadata?.receiver_name || 'Everyone',
            giftName: newestGift.metadata?.gift_name || 'Gift',
            emoji: newestGift.metadata?.gift_emoji || '🎁',
            qty: newestGift.metadata?.qty || 1,
            cost: newestGift.metadata?.cost || 0,
            fullscreen: isFs,
            videoUrl: newestGift.metadata?.video_url || '',
            receiverMessage: newestGift.metadata?.receiver_message || '',
          });
          setTimeout(() => {
            setActiveGiftFx((curr) => (curr?.id === newestGift.id ? null : curr));
          }, isFs ? 6000 : 3000);
        }
        lastGiftMsgIdRef.current = newestGift.id;
      }
      initialLoadedRef.current = true;

      setBundle(data);
      setError('');
    } catch (err) {
      setError(err.message || 'Could not load room');
    } finally {
      setLoading(false);
    }
  }, [activeRoomId, user?.id]);

  useEffect(() => {
    let alive = true;
    initialLoadedRef.current = false;
    lastGiftMsgIdRef.current = null;
    prevLevelRef.current = null;

    if (!activeRoomId) {
      refreshRoom();
      return () => { alive = false; };
    }

    setLoading(true);
    (async () => {
      try {
        const levels = await initRoomSession(activeRoomId, user?.id);
        if (!alive) return;
        cachedLevelsRef.current = levels;
        await refreshRoom();
      } catch (err) {
        if (!alive) return;
        setError(err.message || 'Could not join room');
        setLoading(false);
      }
    })();

    return () => { alive = false; };
  }, [activeRoomId, user?.id, refreshRoom]);

  useEffect(() => {
    if (!activeRoomId) return undefined;
    return subscribeToRoom(activeRoomId, () => {
      refreshRoom();
    });
  }, [activeRoomId, refreshRoom]);

  useEffect(() => {
    if (!activeRoomId || !user?.id) return;
    const today = new Date().toISOString().slice(0, 10);
    awardRoomXp(activeRoomId, 'daily_visit', 25, `visit_${user.id}_${today}`);
  }, [activeRoomId, user?.id]);

  // PK Countdown ticker
  useEffect(() => {
    const pk = bundle?.activePk;
    if (!pk || pk.status !== 'active') {
      setPkSecondsLeft(0);
      return undefined;
    }
    const tick = () => {
      const diff = Math.max(0, Math.floor((new Date(pk.ends_at).getTime() - Date.now()) / 1000));
      setPkSecondsLeft(diff);
      if (diff === 0) {
        endRoomPk(pk.id).then(() => refreshRoom()).catch(() => {});
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [bundle?.activePk?.id, bundle?.activePk?.ends_at, bundle?.activePk?.status, refreshRoom]);

  useEffect(() => {
    const el = chatScrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [bundle?.messages?.length]);

  const myMember = useMemo(() => {
    if (!bundle || !user) return null;
    return bundle.members.find((m) => m.user_id === user.id) || null;
  }, [bundle, user]);

  const mySeat = useMemo(() => {
    if (!bundle || !user) return null;
    return bundle.seats.find((s) => s.user_id === user.id) || null;
  }, [bundle, user]);

  const myProfile = useMemo(() => {
    if (!bundle || !user) return {};
    return bundle.profilesMap?.[user.id] || {};
  }, [bundle, user]);

  const myCoins = Number(myProfile.coins ?? 0);
  const myRings = useMemo(() => (bundle?.myInventory || []).filter((i) => i.item_type === 'ring'), [bundle?.myInventory]);
  const myRedPackets = useMemo(() => (bundle?.myInventory || []).filter((i) => i.item_type === 'red_packet'), [bundle?.myInventory]);

  // Incoming pending proposal directed at current user
  const incomingProposal = useMemo(() => {
    if (!bundle?.proposals || !user) return null;
    return bundle.proposals.find((p) => p.target_id === user.id && p.status === 'pending') || null;
  }, [bundle?.proposals, user]);

  // LiveKit Voice Connection
  const voiceRoomKey = bundle?.room?.id && !myMember?.is_banned ? bundle.room.id : null;
  const myVoiceProfile = useMemo(() => {
    if (!user?.id || !bundle?.room?.id) return null;
    return {
      id: user.id,
      display_name: myProfile.display_name || myProfile.full_name || myProfile.username || user.email?.split('@')[0] || 'LUNA Player',
      username: myProfile.username || '',
    };
  }, [user?.id, user?.email, bundle?.room?.id, myProfile]);

  const {
    isConnected: voiceConnected,
    activeSpeakerIds,
    setMicEnabled,
    setSpeakerMuted,
  } = useLiveKitVoice(voiceRoomKey, myVoiceProfile, handleVoiceToast);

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

  const handleQuickDailyClaim = async () => {
    try {
      const res = await claimDailyCoins();
      showToast(`🎉 +${Number(res.coins_added).toLocaleString()} coins! (${res.label})`);
      await refreshRoom();
    } catch (err) {
      showToast(err.message, true);
    }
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
      await refreshRoom();
    } catch (err) {
      showToast(err.message || 'Seat action failed', true);
    }
  };

  const handleSendGift = async (gift) => {
    if (!user) return showToast('Please sign in first', true);
    setSendingGiftId(gift.id);
    try {
      await sendRoomGift(activeRoomId, giftTargetId || null, gift, giftQty, giftMessage);
      setShowGifts(false);
      setGiftMessage('');
      showToast(`Sent ${giftQty}x ${gift.emoji} ${gift.name}!`);
      await refreshRoom();
    } catch (err) {
      showToast(err.message || 'Could not send gift', true);
    } finally {
      setSendingGiftId(null);
    }
  };

  const handleDropRedPacket = async (e) => {
    e.preventDefault();
    try {
      await dropRedPacket(activeRoomId, rpForm.inventoryKey || null, Number(rpForm.totalCoins), Number(rpForm.slots), rpForm.message);
      setShowRedPacketDrop(false);
      showToast('🧧 Red Packet Coin Rain dropped!');
      await refreshRoom();
    } catch (err) {
      showToast(err.message, true);
    }
  };

  const handleGrabRedPacket = async (packetId) => {
    try {
      const res = await claimRedPacket(packetId);
      showToast(`🧧 Lucky grab! You won +${Number(res.coins_won).toLocaleString()} coins!`);
      await refreshRoom();
    } catch (err) {
      showToast(err.message, true);
    }
  };

  const handleSubmitProposal = async (e) => {
    e.preventDefault();
    if (!proposalForm.targetId || !proposalForm.ringKey) {
      return showToast('Pick a member and a ring from your Package', true);
    }
    try {
      await sendRingProposal(activeRoomId, proposalForm.targetId, proposalForm.ringKey, proposalForm.message);
      setShowProposalModal(false);
      showToast('💍 Proposal sent live to the room!');
      await refreshRoom();
    } catch (err) {
      showToast(err.message, true);
    }
  };

  const handleRespondProposal = async (proposalId, accept) => {
    try {
      await respondRingProposal(proposalId, accept);
      showToast(accept ? '💍 Proposal accepted! CP Bond unlocked!' : 'Proposal declined (ring returned)');
      await refreshRoom();
    } catch (err) {
      showToast(err.message, true);
    }
  };

  const handleStartPk = async (e) => {
    e.preventDefault();
    try {
      await startRoomPk(activeRoomId, Number(pkForm.duration), pkForm.leftLabel, pkForm.rightLabel, pkForm.punishment);
      setShowPkModal(false);
      showToast('⚔️ PK Battle LIVE!');
      await refreshRoom();
    } catch (err) {
      showToast(err.message, true);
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
      await refreshRoom();
    } catch (err) {
      showToast(err.message || 'Could not send message', true);
    }
  };

  const handleShare = () => {
    const shareUrl = `${window.location.origin}/?room=${activeRoomId}`;
    navigator.clipboard?.writeText(shareUrl);
    showToast(`Copied! ID: ${bundle?.room?.room_code}`);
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

  // LOBBY VIEW
  if (!activeRoomId) {
    return (
      <div className="lvr-shell" style={{ background: ROOM_THEMES.midnight.bg, padding: 16, overflowY: 'auto' }}>
        <style>{SCOPED_CSS}</style>
        {toast && <div className={`lvr-toast ${toast.isError ? 'err' : ''}`}>{toast.text}</div>}
        <div className="lvr-lobby">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h2 style={{ margin: 0 }}>Luna Voice Rooms</h2>
            <div style={{ display: 'flex', gap: 6 }}>
              <button className="lvr-btn-sm" onClick={handleQuickDailyClaim}>🎁 Free Coins</button>
              <button className="lvr-btn-primary" onClick={() => setShopTab('gold')}>🛒 Shop</button>
            </div>
          </div>
          <form onSubmit={handleCreateRoom} className="lvr-card lvr-form" style={{ marginBottom: 16 }}>
            <h4 style={{ margin: 0 }}>Create New Room</h4>
            <input
              placeholder="Room name (e.g., Late Night Chill)"
              value={newRoomForm.name}
              onChange={(e) => setNewRoomForm({ ...newRoomForm, name: e.target.value })}
              required
            />
            <div className="lvr-grid-2">
              <select value={newRoomForm.room_type} onChange={(e) => setNewRoomForm({ ...newRoomForm, room_type: e.target.value })}>
                {ROOM_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
              <select value={newRoomForm.seat_count} onChange={(e) => setNewRoomForm({ ...newRoomForm, seat_count: Number(e.target.value) })}>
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
                  <div style={{ fontSize: 12, color: '#94a3b8' }}>ID: {r.room_code} · Lv.{r.room_level} · {r.seat_count} seats</div>
                </div>
                <button className="lvr-btn-sm">Join</button>
              </div>
            ))}
          </div>
        </div>
        {shopTab && user && (
          <LunaShopModal userId={user.id} initialTab={shopTab} onClose={() => setShopTab(null)} onToast={showToast} onWalletUpdated={refreshRoom} />
        )}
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
        <div className="lvr-card" style={{ maxWidth: 360, textAlign: 'center' }}>
          <div style={{ color: '#fca5a5', marginBottom: 10 }}>{error || 'Room unavailable'}</div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
            <button className="lvr-btn-primary" onClick={refreshRoom}>Retry</button>
            <button className="lvr-btn-sm" onClick={handleLeaveRoom}>Back</button>
          </div>
        </div>
      </div>
    );
  }

  const {
    room, seats, members, micRequests, messages, levels, auditLogs,
    redPackets, activePk, profilesMap, isFollowing,
  } = bundle;
  const theme = ROOM_THEMES[room.background_theme] || ROOM_THEMES.midnight;
  const canApproveMic = hasClientPermission(myMember, room, 'approve_mic');
  const canLockSeats = hasClientPermission(myMember, room, 'lock_seats');
  const canMute = hasClientPermission(myMember, room, 'mute_members');
  const canKickSeat = hasClientPermission(myMember, room, 'remove_members');
  const canManageChat = hasClientPermission(myMember, room, 'manage_chat');
  const canManageGames = hasClientPermission(myMember, room, 'manage_games') || hasClientPermission(myMember, room, 'edit_room');
  const seatedUsers = seats.filter((s) => s.user_id);

  const pinnedMsg = messages.find((m) => m.is_pinned);
  const currentLvl = levels.find((l) => l.level === room.room_level) || { xp_required: 0 };
  const nextLvl = levels.find((l) => l.level === room.room_level + 1);
  const xpPct = nextLvl
    ? Math.min(100, Math.round(((room.room_xp - currentLvl.xp_required) / Math.max(1, nextLvl.xp_required - currentLvl.xp_required)) * 100))
    : 100;

  const pkTotal = activePk ? Number(activePk.left_score) + Number(activePk.right_score) : 0;
  const pkLeftPct = pkTotal > 0 ? Math.max(8, Math.min(92, Math.round((Number(activePk.left_score) / pkTotal) * 100))) : 50;
  const pkMins = Math.floor(pkSecondsLeft / 60);
  const pkSecs = String(pkSecondsLeft % 60).padStart(2, '0');

  return (
    <div className="lvr-shell" style={{ background: theme.bg }}>
      <style>{SCOPED_CSS}</style>

      {/* TOAST & LEVEL-UP CELEBRATION */}
      {toast && <div className={`lvr-toast ${toast.isError ? 'err' : ''}`}>{toast.text}</div>}
      {levelUpBanner && (
        <div className="lvr-levelup-banner">🎉 ROOM LEVEL UP! Lv.{levelUpBanner.prev} → Lv.{levelUpBanner.next}</div>
      )}

      {/* 6-SECOND FULL-SCREEN VIDEO / AURA GIFT OVERLAY */}
      {activeGiftFx && (
        <div className={`lvr-gift-fx ${activeGiftFx.fullscreen ? 'fullscreen' : 'banner'}`}>
          {activeGiftFx.fullscreen && activeGiftFx.videoUrl ? (
            <video
              src={activeGiftFx.videoUrl}
              autoPlay
              playsInline
              muted={speakerMuted}
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: 0.92 }}
            />
          ) : (
            <div className="lvr-gift-fx-emoji">{activeGiftFx.emoji}</div>
          )}
          <div style={{ position: 'relative', zIndex: 2, padding: '10px 18px', borderRadius: 16, background: 'rgba(15,23,42,0.72)' }}>
            <div className="lvr-gift-fx-title">
              {activeGiftFx.senderName} → {activeGiftFx.receiverName}
            </div>
            <div className="lvr-gift-fx-sub">
              {activeGiftFx.qty > 1 ? `${activeGiftFx.qty}x ` : ''}{activeGiftFx.giftName} · 🪙 {Number(activeGiftFx.cost).toLocaleString()}
            </div>
            {activeGiftFx.receiverMessage && (
              <div style={{ fontSize: 12, color: '#f8fafc', marginTop: 4, fontStyle: 'italic' }}>
                “{activeGiftFx.receiverMessage}”
              </div>
            )}
          </div>
        </div>
      )}

      {/* INCOMING LIVE RING PROPOSAL MODAL */}
      {incomingProposal && (
        <div className="lvr-modal-backdrop" style={{ zIndex: 92 }}>
          <div className="lvr-sheet" style={{ textAlign: 'center', borderColor: '#ec4899' }}>
            <div style={{ fontSize: 52 }}>{incomingProposal.ring_emoji}</div>
            <h3 style={{ margin: '6px 0 4px' }}>Live Ring Proposal!</h3>
            <p style={{ margin: '0 0 8px', fontSize: 13, color: '#e2e8f0' }}>
              <strong>{resolveProfileName(profilesMap[incomingProposal.proposer_id], incomingProposal.proposer_id)}</strong>{' '}
              is proposing with <strong>{incomingProposal.ring_name}</strong>!
            </p>
            <div className="lvr-note" style={{ marginBottom: 12 }}>“{incomingProposal.message}”</div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button className="lvr-btn-primary" style={{ flex: 1, background: 'linear-gradient(135deg,#ec4899,#f43f5e)' }} onClick={() => handleRespondProposal(incomingProposal.id, true)}>
                💍 Say YES!
              </button>
              <button className="lvr-btn-sm" style={{ flex: 1 }} onClick={() => handleRespondProposal(incomingProposal.id, false)}>
                Decline
              </button>
            </div>
          </div>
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
              <span className="lvr-truncate">{room.name}</span>
              <span className="lvr-badge" style={{ background: theme.accent }}>Lv.{room.room_level}</span>
              <span
                className="lvr-voice-pill"
                style={{
                  background: voiceConnected ? 'rgba(16,185,129,0.22)' : 'rgba(245,158,11,0.2)',
                  color: voiceConnected ? '#34d399' : '#fbbf24',
                }}
              >
                {voiceConnected ? '● Live' : '○ Off'}
              </span>
            </div>
            <div className="lvr-room-sub">
              <span>🪙 {myCoins.toLocaleString()}</span>
              <span>· {members.filter((m) => !m.is_banned).length}</span>
              <div className="lvr-mini-xp"><div style={{ width: `${xpPct}%`, background: theme.accent }} /></div>
            </div>
          </div>
        </div>

        <div className="lvr-top-actions">
          <button className="lvr-icon-btn" title="Claim Free Daily Coins" onClick={handleQuickDailyClaim} style={{ background: 'rgba(245,158,11,0.25)', borderColor: '#f59e0b' }}>
            🪙
          </button>
          <button className="lvr-icon-btn" title="Luna Shop" onClick={() => setShopTab('gold')}>🛒</button>
          <button
            className={`lvr-icon-btn ${speakerMuted ? 'lvr-danger' : ''}`}
            title={speakerMuted ? 'Unmute Audio' : 'Mute Audio'}
            onClick={handleToggleSpeaker}
          >
            {speakerMuted ? '🔇' : '🔊'}
          </button>
          <button className="lvr-icon-btn" title="Room Settings" onClick={() => setShowHub(true)}>⚙</button>
          <button className="lvr-icon-btn lvr-danger" title="Leave Room" onClick={handleLeaveRoom}>✕</button>
        </div>
      </header>

      {/* LIVE BANNERS: PK TUG-OF-WAR, RED PACKET RAIN, ANNOUNCEMENTS */}
      <div className="lvr-banners">
        {activePk && activePk.status === 'active' && (
          <div className={`lvr-pk-hud ${pkSecondsLeft <= 15 ? 'clutch' : ''}`}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, fontWeight: 800, marginBottom: 4 }}>
              <span style={{ color: '#fda4af' }}>🔴 {activePk.left_label}: {Number(activePk.left_score).toLocaleString()}</span>
              <span style={{ color: pkSecondsLeft <= 15 ? '#fde047' : '#fff' }}>
                {pkSecondsLeft <= 15 ? '⚡ CLUTCH ' : '⚔️ '}{pkMins}:{pkSecs}
              </span>
              <span style={{ color: '#7dd3fc' }}>{Number(activePk.right_score).toLocaleString()} :{activePk.right_label} 🔵</span>
            </div>
            <div className="lvr-pk-bar">
              <div className="lvr-pk-left" style={{ width: `${pkLeftPct}%` }} />
              <div className="lvr-pk-right" style={{ width: `${100 - pkLeftPct}%` }} />
            </div>
            {canManageGames && (
              <div style={{ textAlign: 'right', marginTop: 3 }}>
                <button
                  style={{ background: 'none', border: 'none', color: '#cbd5e1', fontSize: 10, cursor: 'pointer', textDecoration: 'underline' }}
                  onClick={() => endRoomPk(activePk.id).then(refreshRoom)}
                >
                  End PK Now
                </button>
              </div>
            )}
          </div>
        )}

        {redPackets.length > 0 && (
          <div className="lvr-rp-strip">
            {redPackets.map((pkt) => (
              <button key={pkt.id} className="lvr-rp-btn" onClick={() => handleGrabRedPacket(pkt.id)}>
                <span>🧧</span>
                <span>
                  <strong>GRAB {Number(pkt.remaining_coins).toLocaleString()} 🪙</strong> ({pkt.remaining_slots} left)
                </span>
              </button>
            ))}
          </div>
        )}

        {room.announcement && !activePk && <div className="lvr-announcement">📢 {room.announcement}</div>}
        {(room.is_locked || room.mic_lockdown || room.chat_lockdown) && (
          <div className="lvr-lock-banner">
            🔒 Lockdowns: {[room.is_locked && 'Entry', room.mic_lockdown && 'Mic', room.chat_lockdown && 'Chat'].filter(Boolean).join(' · ')}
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
          const isLeftPk = ((seat.seat_number - 1) % 4) < 2;
          const roleColor = activePk
            ? (isLeftPk ? '#f43f5e' : '#38bdf8')
            : (ROLE_META[occupantMember?.role]?.color || '#64748b');
          const isUnmutedOnSeat = Boolean(seat.user_id && !seat.is_muted);
          const isTalkingNow = Boolean(isUnmutedOnSeat && activeSpeakerIds.includes(String(seat.user_id)));

          return (
            <button
              key={seat.seat_number}
              className={`lvr-seat ${isUnmutedOnSeat ? 'speaking' : ''} ${isTalkingNow ? 'talking' : ''} ${seat.is_locked ? 'locked' : ''}`}
              onClick={() => setSelectedSeat(seat)}
            >
              <div className="lvr-seat-circle" style={{ borderColor: seat.user_id || activePk ? roleColor : 'rgba(255,255,255,0.18)' }}>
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
                {occupantName || (seat.is_locked ? 'Locked' : `Seat ${seat.seat_number}`)}
              </div>
            </button>
          );
        })}
      </section>

      {/* LIVE CHAT FEED */}
      <section className="lvr-chat" ref={chatScrollRef}>
        {messages.length === 0 && (
          <div className="lvr-sys-msg">{room.welcome_message || 'Welcome to the room! Say hello.'}</div>
        )}
        {messages.map((msg) => {
          if (msg.message_type === 'level_up' || msg.message_type === 'system') {
            return <div key={msg.id} className="lvr-sys-msg">✨ {msg.content}</div>;
          }

          if (msg.message_type === 'gift') {
            const senderName = resolveProfileName(profilesMap[msg.user_id], msg.user_id);
            return (
              <div key={msg.id} className="lvr-gift-msg">
                <span>{msg.metadata?.gift_emoji || '🎁'}</span>
                <span>
                  <strong>{senderName}</strong> {msg.content}{' '}
                  {msg.metadata?.cost ? `(🪙 ${Number(msg.metadata.cost).toLocaleString()})` : ''}
                </span>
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
              {msg.metadata?.replyPreview && <div className="lvr-reply-quote">↪ {msg.metadata.replyPreview}</div>}
              <div className="lvr-msg-body">{msg.content}</div>
            </div>
          );
        })}
      </section>

      {/* BOTTOM ACTION BAR */}
      <footer className="lvr-footer">
        <div className="lvr-emoji-bar">
          {QUICK_EMOJIS.map((em) => (
            <button key={em} onClick={() => handleSendChat(null, em)}>{em}</button>
          ))}
          <button onClick={() => setShowRedPacketDrop(true)} style={{ background: 'rgba(239,68,68,0.28)', color: '#fecaca', fontSize: 11, fontWeight: 700 }}>
            🧧 Rain
          </button>
          <button onClick={() => setShowProposalModal(true)} style={{ background: 'rgba(236,72,153,0.28)', color: '#fbcfe8', fontSize: 11, fontWeight: 700 }}>
            💍 Propose
          </button>
          {canManageGames && (
            <button onClick={() => setShowPkModal(true)} style={{ background: 'rgba(56,189,248,0.25)', color: '#bae6fd', fontSize: 11, fontWeight: 700 }}>
              ⚔️ PK
            </button>
          )}
          <button onClick={handleShare} style={{ fontSize: 11, color: '#cbd5e1' }}>⤴ Share</button>
          <button
            onClick={async () => {
              if (!user) return;
              const next = await toggleFollowRoom(room.id, user.id, isFollowing);
              showToast(next ? 'Following room' : 'Unfollowed');
              refreshRoom();
            }}
            style={{ fontSize: 11, color: '#fde047' }}
          >
            {isFollowing ? '★' : '☆'}
          </button>
        </div>

        {replyTarget && (
          <div className="lvr-reply-bar">
            <span className="lvr-truncate">Replying to: {replyTarget.content.slice(0, 36)}</span>
            <button onClick={() => setReplyTarget(null)}>✕</button>
          </div>
        )}

        <form className="lvr-input-row" onSubmit={handleSendChat}>
          <input
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            placeholder={room.chat_lockdown ? 'Chat locked...' : 'Say something...'}
          />
          <button type="submit" className="lvr-btn-primary">Send</button>

          <button type="button" className="lvr-icon-btn lvr-gift-btn" title="Send Gift" onClick={() => setShowGifts(true)}>
            🎁
          </button>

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
            <button type="button" className="lvr-icon-btn" title="Request Mic" onClick={() => handleRequestMic(null)}>
              ✋
            </button>
          )}

          {canApproveMic && micRequests.length > 0 && (
            <button type="button" className="lvr-icon-btn active" title="Mic Requests" onClick={() => setShowRequests(true)}>
              📋{micRequests.length}
            </button>
          )}

          <button type="button" className="lvr-icon-btn" title="Members" onClick={() => setShowMembers(true)}>
            👥
          </button>
        </form>
      </footer>

      {/* GIFT DRAWER (WITH COMBO MULTIPLIERS & RECEIVER MESSAGE) */}
      {showGifts && (
        <div className="lvr-modal-backdrop" onClick={() => setShowGifts(false)}>
          <div className="lvr-sheet" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <div>
                <h4 style={{ margin: 0 }}>Send Gift</h4>
                <div style={{ fontSize: 12, color: '#fbbf24' }}>🪙 {myCoins.toLocaleString()} coins</div>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button className="lvr-btn-sm" onClick={() => { setShowGifts(false); setShopTab('gold'); }}>+ Top Up</button>
                <button className="lvr-icon-btn" onClick={() => setShowGifts(false)}>✕</button>
              </div>
            </div>

            <div className="lvr-gift-targets">
              <button className={`lvr-pill-btn ${giftTargetId === '' ? 'active' : ''}`} onClick={() => setGiftTargetId('')}>Whole Room</button>
              {seatedUsers.map((s) => (
                <button key={s.seat_number} className={`lvr-pill-btn ${giftTargetId === s.user_id ? 'active' : ''}`} onClick={() => setGiftTargetId(s.user_id)}>
                  #{s.seat_number} {resolveProfileName(profilesMap[s.user_id], s.user_id)}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 6, marginBottom: 8, alignItems: 'center' }}>
              <span style={{ fontSize: 11, color: '#94a3b8' }}>Combo:</span>
              {COMBO_QTYS.map((q) => (
                <button key={q} className={`lvr-pill-btn ${giftQty === q ? 'active' : ''}`} onClick={() => setGiftQty(q)}>x{q}</button>
              ))}
            </div>

            <input
              value={giftMessage}
              onChange={(e) => setGiftMessage(e.target.value)}
              placeholder="Optional Receiver's Message (shown on Aura FX)..."
              style={{ width: '100%', background: '#1e293b', border: '1px solid rgba(255,255,255,0.14)', color: '#fff', borderRadius: 8, padding: '7px 10px', fontSize: 12, marginBottom: 8 }}
            />

            <div className="lvr-gift-grid">
              {GIFT_CATALOG.map((g) => (
                <button key={g.id} className="lvr-gift-card" disabled={sendingGiftId === g.id} onClick={() => handleSendGift(g)}>
                  <div style={{ fontSize: 28 }}>{g.emoji}</div>
                  <div style={{ fontWeight: 700, fontSize: 11 }}>{g.name}</div>
                  <div style={{ fontSize: 10, color: '#fbbf24' }}>🪙 {(g.cost * giftQty).toLocaleString()}</div>
                  {g.fullscreen && <span className="lvr-aura-tag">AURA 6s</span>}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* DROP RED PACKET MODAL */}
      {showRedPacketDrop && (
        <div className="lvr-modal-backdrop" onClick={() => setShowRedPacketDrop(false)}>
          <div className="lvr-sheet" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
              <h4 style={{ margin: 0 }}>🧧 Drop Red Packet Coin Rain</h4>
              <button className="lvr-icon-btn" onClick={() => setShowRedPacketDrop(false)}>✕</button>
            </div>
            <form onSubmit={handleDropRedPacket} className="lvr-form">
              {myRedPackets.length > 0 && (
                <label>
                  Use From My Package (Optional)
                  <select value={rpForm.inventoryKey} onChange={(e) => setRpForm({ ...rpForm, inventoryKey: e.target.value })}>
                    <option value="">-- Spend from my Coin Balance instead --</option>
                    {myRedPackets.map((rp) => (
                      <option key={rp.id} value={rp.item_key}>
                        {rp.item_name} (Owned: x{rp.quantity})
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {!rpForm.inventoryKey && (
                <label>
                  Total Coins to Drop (Balance: 🪙 {myCoins.toLocaleString()})
                  <input type="number" min="5000" step="5000" value={rpForm.totalCoins} onChange={(e) => setRpForm({ ...rpForm, totalCoins: e.target.value })} required />
                </label>
              )}
              <label>
                Number of Grabs (2–50)
                <input type="number" min="2" max="50" value={rpForm.slots} onChange={(e) => setRpForm({ ...rpForm, slots: e.target.value })} required />
              </label>
              <label>
                Rain Message
                <input value={rpForm.message} onChange={(e) => setRpForm({ ...rpForm, message: e.target.value })} />
              </label>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="submit" className="lvr-btn-primary" style={{ flex: 1, background: 'linear-gradient(135deg,#ef4444,#f59e0b)' }}>
                  Drop Coin Rain 🧧
                </button>
                <button type="button" className="lvr-btn-sm" onClick={() => { setShowRedPacketDrop(false); setShopTab('red_packets'); }}>
                  Shop Packs
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* LIVE RING PROPOSAL MODAL */}
      {showProposalModal && (
        <div className="lvr-modal-backdrop" onClick={() => setShowProposalModal(false)}>
          <div className="lvr-sheet" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
              <h4 style={{ margin: 0 }}>💍 Live Room Ring Proposal</h4>
              <button className="lvr-icon-btn" onClick={() => setShowProposalModal(false)}>✕</button>
            </div>
            {myRings.length === 0 ? (
              <div className="lvr-list">
                <div className="lvr-note">You don&apos;t have a Ring in your Package yet. Grab one from the Ring Shop first!</div>
                <button className="lvr-btn-primary" onClick={() => { setShowProposalModal(false); setShopTab('rings'); }}>
                  Open Ring Shop 💍
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitProposal} className="lvr-form">
                <label>
                  Select Ring (From My Package)
                  <select value={proposalForm.ringKey} onChange={(e) => setProposalForm({ ...proposalForm, ringKey: e.target.value })} required>
                    <option value="">-- Choose Ring --</option>
                    {myRings.map((r) => (
                      <option key={r.id} value={r.item_key}>{r.item_emoji} {r.item_name} (x{r.quantity})</option>
                    ))}
                  </select>
                </label>
                <label>
                  Propose To
                  <select value={proposalForm.targetId} onChange={(e) => setProposalForm({ ...proposalForm, targetId: e.target.value })} required>
                    <option value="">-- Choose Room Member --</option>
                    {members.filter((m) => m.user_id !== user?.id && !m.is_banned).map((m) => (
                      <option key={m.user_id} value={m.user_id}>{resolveProfileName(profilesMap[m.user_id], m.user_id)}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Proposal Message
                  <input value={proposalForm.message} onChange={(e) => setProposalForm({ ...proposalForm, message: e.target.value })} />
                </label>
                <button type="submit" className="lvr-btn-primary" style={{ background: 'linear-gradient(135deg,#ec4899,#8b5cf6)' }}>
                  Send Live Proposal 💍
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* START PK BATTLE MODAL */}
      {showPkModal && (
        <div className="lvr-modal-backdrop" onClick={() => setShowPkModal(false)}>
          <div className="lvr-sheet" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
              <h4 style={{ margin: 0 }}>⚔️ Start Live Stage PK Battle</h4>
              <button className="lvr-icon-btn" onClick={() => setShowPkModal(false)}>✕</button>
            </div>
            <div className="lvr-note" style={{ marginBottom: 10 }}>
              Left Seats (#1, #2, #5, #6) are <strong>Team Red</strong> · Right Seats (#3, #4, #7, #8) are <strong>Team Blue</strong>. Sending gifts scores automatically!
            </div>
            <form onSubmit={handleStartPk} className="lvr-form">
              <div className="lvr-grid-2">
                <label>
                  Left Team Name
                  <input value={pkForm.leftLabel} onChange={(e) => setPkForm({ ...pkForm, leftLabel: e.target.value })} required />
                </label>
                <label>
                  Right Team Name
                  <input value={pkForm.rightLabel} onChange={(e) => setPkForm({ ...pkForm, rightLabel: e.target.value })} required />
                </label>
              </div>
              <label>
                Duration
                <select value={pkForm.duration} onChange={(e) => setPkForm({ ...pkForm, duration: Number(e.target.value) })}>
                  <option value={120}>2 Minutes (Fast PK)</option>
                  <option value={180}>3 Minutes (Standard)</option>
                  <option value={300}>5 Minutes (Mega PK)</option>
                </select>
              </label>
              <label>
                Loser Punishment / Dare
                <input value={pkForm.punishment} onChange={(e) => setPkForm({ ...pkForm, punishment: e.target.value })} />
              </label>
              <button type="submit" className="lvr-btn-primary">Start PK Battle ⚔️</button>
            </form>
          </div>
        </div>
      )}

      {/* SEAT ACTION SHEET */}
      {selectedSeat && (
        <div className="lvr-modal-backdrop" onClick={() => setSelectedSeat(null)}>
          <div className="lvr-sheet" onClick={(e) => e.stopPropagation()}>
            <h4 style={{ margin: '0 0 10px' }}>
              Seat #{selectedSeat.seat_number}{' '}
              {selectedSeat.user_id
                ? `— ${resolveProfileName(profilesMap[selectedSeat.user_id], selectedSeat.user_id)}`
                : selectedSeat.is_locked ? '(Locked)' : '(Empty)'}
            </h4>
            <div className="lvr-list">
              {!selectedSeat.user_id && !selectedSeat.is_locked && (
                <button className="lvr-btn-primary" onClick={() => runSeatAction(selectedSeat.seat_number, 'take')}>Take Seat #{selectedSeat.seat_number}</button>
              )}
              {!selectedSeat.user_id && selectedSeat.is_locked && (
                <button className="lvr-btn-primary" onClick={() => handleRequestMic(selectedSeat.seat_number)}>Request Mic for Seat #{selectedSeat.seat_number}</button>
              )}
              {selectedSeat.user_id && selectedSeat.user_id !== user?.id && (
                <>
                  <button className="lvr-btn-primary" onClick={() => { setGiftTargetId(selectedSeat.user_id); setSelectedSeat(null); setShowGifts(true); }}>
                    🎁 Send Gift to {resolveProfileName(profilesMap[selectedSeat.user_id], selectedSeat.user_id)}
                  </button>
                  <button className="lvr-btn-sm" onClick={() => { setProposalForm({ ...proposalForm, targetId: selectedSeat.user_id }); setSelectedSeat(null); setShowProposalModal(true); }}>
                    💍 Propose with Ring
                  </button>
                </>
              )}
              {selectedSeat.user_id === user?.id && (
                <>
                  <button className="lvr-btn-sm" onClick={() => runSeatAction(selectedSeat.seat_number, selectedSeat.is_muted ? 'unmute' : 'mute')}>
                    {selectedSeat.is_muted ? 'Unmute My Mic' : 'Mute My Mic'}
                  </button>
                  <button className="lvr-btn-sm lvr-danger" onClick={() => runSeatAction(selectedSeat.seat_number, 'leave')}>Leave Microphone</button>
                </>
              )}
              {selectedSeat.user_id && selectedSeat.user_id !== user?.id && canMute && (
                <button className="lvr-btn-sm" onClick={() => runSeatAction(selectedSeat.seat_number, selectedSeat.is_muted ? 'unmute' : 'mute')}>
                  {selectedSeat.is_muted ? 'Unmute Speaker' : 'Mute Speaker'}
                </button>
              )}
              {selectedSeat.user_id && selectedSeat.user_id !== user?.id && canKickSeat && (
                <button className="lvr-btn-sm lvr-danger" onClick={() => runSeatAction(selectedSeat.seat_number, 'kick')}>Remove Speaker</button>
              )}
              {canLockSeats && (
                <button className="lvr-btn-sm" onClick={() => runSeatAction(selectedSeat.seat_number, selectedSeat.is_locked ? 'unlock' : 'lock')}>
                  {selectedSeat.is_locked ? 'Unlock Seat' : 'Lock Seat'}
                </button>
              )}
              <button className="lvr-btn-sm" onClick={() => setSelectedSeat(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* MIC REQUESTS DRAWER */}
      {showRequests && (
        <div className="lvr-modal-backdrop" onClick={() => setShowRequests(false)}>
          <div className="lvr-sheet" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
              <h4 style={{ margin: 0 }}>Mic Requests ({micRequests.length})</h4>
              <button className="lvr-icon-btn" onClick={() => setShowRequests(false)}>✕</button>
            </div>
            {micRequests.length === 0 && <div className="lvr-note">No pending requests.</div>}
            <div className="lvr-list">
              {micRequests.map((req) => (
                <div key={req.id} className="lvr-member-row">
                  <div>
                    <strong>{resolveProfileName(profilesMap[req.user_id], req.user_id)}</strong>
                    {req.is_priority && <span className="lvr-badge" style={{ background: '#eab308', color: '#000', marginLeft: 6 }}>VIP</span>}
                  </div>
                  <div className="lvr-row-actions">
                    <button className="lvr-btn-sm" onClick={async () => { try { await handleMicRequest(req.id, 'approved'); showToast('Approved'); refreshRoom(); } catch (err) { showToast(err.message, true); } }}>Accept</button>
                    <button className="lvr-btn-sm lvr-danger" onClick={async () => { await handleMicRequest(req.id, 'rejected'); showToast('Rejected'); refreshRoom(); }}>Reject</button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MEMBERS DRAWER */}
      {showMembers && (
        <div className="lvr-modal-backdrop" onClick={() => setShowMembers(false)}>
          <div className="lvr-sheet" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
              <h4 style={{ margin: 0 }}>Room Members ({members.length})</h4>
              <button className="lvr-icon-btn" onClick={() => setShowMembers(false)}>✕</button>
            </div>
            <div className="lvr-list" style={{ maxHeight: 320, overflowY: 'auto' }}>
              {members.map((m) => (
                <div key={m.user_id} className="lvr-member-row">
                  <div>
                    <strong>{resolveProfileName(profilesMap[m.user_id], m.user_id)}</strong>{' '}
                    <span className="lvr-badge" style={{ background: ROLE_META[m.role]?.color || '#64748b' }}>
                      {ROLE_META[m.role]?.label || 'Member'}
                    </span>
                  </div>
                  {canApproveMic && (
                    <button className="lvr-btn-sm" onClick={() => { setShowMembers(false); setShowHub(true); }}>Manage</button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* LUNA 4-TAB SHOP & MY PACKAGE MODAL */}
      {shopTab && user && (
        <LunaShopModal
          userId={user.id}
          initialTab={shopTab}
          onClose={() => setShopTab(null)}
          onToast={showToast}
          onWalletUpdated={refreshRoom}
          onUsePackageItem={(item) => {
            if (item.item_type === 'ring') {
              setProposalForm({ ...proposalForm, ringKey: item.item_key });
              setShowProposalModal(true);
            } else if (item.item_type === 'red_packet') {
              setRpForm({ ...rpForm, inventoryKey: item.item_key });
              setShowRedPacketDrop(true);
            }
          }}
        />
      )}

      {/* ROOM MANAGEMENT HUB */}
      {showHub && (
        <RoomManagementHub
          room={room}
          members={members}
          myMember={myMember}
          levels={levels}
          auditLogs={auditLogs}
          profilesMap={profilesMap}
          onClose={() => setShowHub(false)}
          onRefresh={refreshRoom}
          onToast={showToast}
        />
      )}
    </div>
  );
}

const SCOPED_CSS = `
.lvr-shell { position: fixed; inset: 0; width: 100%; height: 100dvh; max-height: 100dvh; overflow: hidden; display: flex; flex-direction: column; color: #f8fafc; font-family: system-ui, -apple-system, sans-serif; z-index: 50; box-sizing: border-box; }
.lvr-shell * { box-sizing: border-box; }
.lvr-truncate { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.lvr-lobby { max-width: 560px; margin: 0 auto; width: 100%; }
.lvr-topbar { flex-shrink: 0; display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 9px 10px; background: rgba(15,23,42,0.84); backdrop-filter: blur(12px); border-bottom: 1px solid rgba(255,255,255,0.08); }
.lvr-room-id-block { display: flex; align-items: center; gap: 8px; min-width: 0; flex: 1; }
.lvr-room-avatar { width: 34px; height: 34px; border-radius: 11px; border: 2px solid #8b5cf6; background: rgba(255,255,255,0.08); display: grid; place-items: center; font-weight: 700; font-size: 12px; flex-shrink: 0; }
.lvr-room-title { display: flex; align-items: center; gap: 4px; font-weight: 700; font-size: 13px; min-width: 0; }
.lvr-voice-pill { font-size: 9px; font-weight: 700; padding: 2px 5px; border-radius: 99px; flex-shrink: 0; }
.lvr-room-sub { display: flex; align-items: center; gap: 5px; font-size: 10px; color: #fbbf24; margin-top: 2px; }
.lvr-mini-xp { width: 38px; height: 4px; background: rgba(255,255,255,0.12); border-radius: 99px; overflow: hidden; flex-shrink: 0; }
.lvr-mini-xp > div { height: 100%; transition: width 0.3s ease; }
.lvr-top-actions { display: flex; gap: 4px; flex-shrink: 0; }
.lvr-icon-btn { background: rgba(255,255,255,0.09); color: #f8fafc; border: 1px solid rgba(255,255,255,0.12); border-radius: 10px; padding: 6px 8px; cursor: pointer; font-size: 13px; line-height: 1; flex-shrink: 0; }
.lvr-icon-btn.active { background: #8b5cf6; border-color: #a78bfa; }
.lvr-gift-btn { background: linear-gradient(135deg, #ec4899, #f59e0b) !important; border: none !important; }
.lvr-banners { flex-shrink: 0; padding: 5px 10px 0; display: flex; flex-direction: column; gap: 4px; }
.lvr-pk-hud { background: rgba(15,23,42,0.82); border: 1px solid rgba(255,255,255,0.15); border-radius: 11px; padding: 6px 10px; }
.lvr-pk-hud.clutch { border-color: #facc15; box-shadow: 0 0 14px rgba(250,204,21,0.35); }
.lvr-pk-bar { display: flex; height: 8px; border-radius: 99px; overflow: hidden; background: #1e293b; }
.lvr-pk-left { background: linear-gradient(90deg, #ef4444, #f43f5e); transition: width 0.35s ease; }
.lvr-pk-right { background: linear-gradient(90deg, #0ea5e9, #6366f1); transition: width 0.35s ease; }
.lvr-rp-strip { display: flex; gap: 6px; overflow-x: auto; }
.lvr-rp-btn { display: flex; align-items: center; gap: 6px; background: linear-gradient(90deg, #dc2626, #f59e0b); color: #fff; border: none; border-radius: 10px; padding: 6px 10px; font-size: 11px; cursor: pointer; white-space: nowrap; animation: lvrPulse 1.2s ease-in-out infinite; }
.lvr-announcement { background: rgba(139,92,246,0.18); border: 1px solid rgba(139,92,246,0.35); padding: 4px 9px; border-radius: 9px; font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lvr-lock-banner { background: rgba(239,68,68,0.2); border: 1px solid rgba(239,68,68,0.45); padding: 4px 9px; border-radius: 9px; font-size: 11px; color: #fecaca; }
.lvr-pinned { background: rgba(245,158,11,0.16); border: 1px solid rgba(245,158,11,0.35); padding: 4px 9px; border-radius: 9px; font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lvr-stage { flex-shrink: 0; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px 6px; padding: 8px 10px 4px; max-width: 680px; width: 100%; margin: 0 auto; }
.lvr-seat { background: transparent; border: none; color: inherit; display: flex; flex-direction: column; align-items: center; gap: 4px; cursor: pointer; padding: 2px; min-width: 0; }
.lvr-seat-circle { width: 52px; height: 52px; border-radius: 50%; border: 2px solid rgba(255,255,255,0.18); background: rgba(15,23,42,0.65); display: grid; place-items: center; font-weight: 700; font-size: 15px; position: relative; transition: transform 0.15s ease, box-shadow 0.2s ease; }
.lvr-seat.speaking .lvr-seat-circle { box-shadow: 0 0 0 3px rgba(139,92,246,0.32); }
.lvr-seat.talking .lvr-seat-circle { box-shadow: 0 0 0 4px rgba(52,211,153,0.8), 0 0 16px rgba(52,211,153,0.65); animation: lvrPulse 1s ease-in-out infinite; }
@keyframes lvrPulse { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.04); } }
.lvr-avatar-img { width: 100%; height: 100%; object-fit: cover; border-radius: 50%; }
.lvr-mute-dot { position: absolute; bottom: -2px; right: -2px; background: #ef4444; border-radius: 50%; font-size: 10px; padding: 2px 3px; line-height: 1; }
.lvr-seat-label { font-size: 10px; color: #e2e8f0; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.lvr-chat { flex: 1; min-height: 0; overflow-y: auto; padding: 6px 10px; display: flex; flex-direction: column; gap: 6px; max-width: 680px; width: 100%; margin: 0 auto; -webkit-overflow-scrolling: touch; }
.lvr-msg { background: rgba(15,23,42,0.6); border: 1px solid rgba(255,255,255,0.06); border-radius: 11px; padding: 6px 9px; }
.lvr-msg-head { display: flex; align-items: center; gap: 5px; font-size: 11px; margin-bottom: 2px; flex-wrap: wrap; }
.lvr-msg-tools { margin-left: auto; display: flex; gap: 6px; }
.lvr-msg-tools button { background: none; border: none; color: #94a3b8; font-size: 11px; cursor: pointer; padding: 0; }
.lvr-msg-body { font-size: 13px; color: #f1f5f9; word-break: break-word; }
.lvr-reply-quote { font-size: 11px; color: #94a3b8; border-left: 2px solid #8b5cf6; padding-left: 6px; margin-bottom: 3px; }
.lvr-sys-msg { text-align: center; font-size: 11px; color: #cbd5e1; background: rgba(255,255,255,0.07); padding: 5px 10px; border-radius: 99px; align-self: center; }
.lvr-gift-msg { display: flex; align-items: center; gap: 6px; font-size: 12px; background: linear-gradient(90deg, rgba(236,72,153,0.22), rgba(245,158,11,0.18)); border: 1px solid rgba(245,158,11,0.4); padding: 6px 9px; border-radius: 11px; }
.lvr-gift-fx { position: fixed; left: 50%; transform: translateX(-50%); z-index: 88; pointer-events: none; text-align: center; }
.lvr-gift-fx.banner { top: 64px; background: linear-gradient(135deg, rgba(139,92,246,0.95), rgba(236,72,153,0.95)); padding: 10px 18px; border-radius: 18px; box-shadow: 0 12px 32px rgba(0,0,0,0.55); }
.lvr-gift-fx.fullscreen { inset: 0; left: 0; transform: none; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; background: radial-gradient(circle, rgba(139,92,246,0.88) 0%, rgba(15,23,42,0.84) 70%); backdrop-filter: blur(6px); }
.lvr-gift-fx-emoji { font-size: 76px; line-height: 1.1; filter: drop-shadow(0 0 28px rgba(245,158,11,0.9)); animation: lvrPulse 0.85s ease-in-out infinite; }
.lvr-gift-fx.banner .lvr-gift-fx-emoji { font-size: 34px; }
.lvr-gift-fx-title { font-weight: 800; font-size: 15px; }
.lvr-gift-fx-sub { font-size: 13px; color: #fde68a; font-weight: 700; margin-top: 2px; }
.lvr-footer { flex-shrink: 0; background: rgba(15,23,42,0.92); backdrop-filter: blur(12px); border-top: 1px solid rgba(255,255,255,0.08); padding: 6px 10px calc(10px + env(safe-area-inset-bottom, 0px)); }
.lvr-emoji-bar { display: flex; gap: 5px; align-items: center; overflow-x: auto; padding-bottom: 6px; max-width: 680px; margin: 0 auto; scrollbar-width: none; }
.lvr-emoji-bar button { background: rgba(255,255,255,0.08); border: none; border-radius: 8px; padding: 4px 8px; cursor: pointer; font-size: 13px; flex-shrink: 0; }
.lvr-reply-bar { display: flex; justify-content: space-between; font-size: 11px; color: #cbd5e1; background: rgba(139,92,246,0.22); padding: 4px 9px; border-radius: 8px; max-width: 680px; margin: 0 auto 5px; }
.lvr-reply-bar button { background: none; border: none; color: #fff; cursor: pointer; }
.lvr-input-row { display: flex; gap: 5px; align-items: center; max-width: 680px; margin: 0 auto; }
.lvr-input-row input { flex: 1; background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.14); color: #fff; border-radius: 10px; padding: 8px 10px; font-size: 13px; min-width: 0; }
.lvr-badge { font-size: 9px; font-weight: 700; padding: 2px 5px; border-radius: 99px; color: #fff; text-transform: uppercase; flex-shrink: 0; }
.lvr-btn-primary { background: linear-gradient(135deg, #8b5cf6, #6366f1); color: #fff; border: none; border-radius: 10px; padding: 8px 12px; font-weight: 600; font-size: 12px; cursor: pointer; flex-shrink: 0; }
.lvr-btn-sm { background: rgba(255,255,255,0.1); color: #f8fafc; border: 1px solid rgba(255,255,255,0.14); border-radius: 8px; padding: 7px 10px; font-size: 12px; cursor: pointer; }
.lvr-danger { background: rgba(239,68,68,0.25) !important; border-color: rgba(239,68,68,0.5) !important; color: #fecaca !important; }
.lvr-gift-targets { display: flex; gap: 6px; overflow-x: auto; padding-bottom: 8px; }
.lvr-pill-btn { background: rgba(255,255,255,0.08); color: #cbd5e1; border: 1px solid rgba(255,255,255,0.12); border-radius: 99px; padding: 5px 10px; font-size: 11px; white-space: nowrap; cursor: pointer; }
.lvr-pill-btn.active { background: #8b5cf6; color: #fff; border-color: #a78bfa; font-weight: 700; }
.lvr-gift-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; max-height: 42vh; overflow-y: auto; }
.lvr-gift-card { background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.1); border-radius: 12px; padding: 8px 4px; color: #fff; display: flex; flex-direction: column; align-items: center; gap: 3px; cursor: pointer; }
.lvr-aura-tag { font-size: 8px; font-weight: 800; background: #ec4899; color: #fff; padding: 1px 5px; border-radius: 99px; margin-top: 2px; }
.lvr-modal-backdrop { position: fixed; inset: 0; background: rgba(2,6,23,0.78); display: flex; align-items: flex-end; justify-content: center; z-index: 75; padding: 10px; }
.lvr-modal, .lvr-sheet { background: #0f172a; border: 1px solid rgba(255,255,255,0.12); border-radius: 18px; width: 100%; max-width: 560px; max-height: 86dvh; display: flex; flex-direction: column; overflow: hidden; }
.lvr-sheet { padding: 14px; overflow-y: auto; }
.lvr-modal-header { display: flex; align-items: center; justify-content: space-between; padding: 12px 14px; border-bottom: 1px solid rgba(255,255,255,0.08); }
.lvr-tabs { display: flex; gap: 6px; overflow-x: auto; padding: 8px 14px; border-bottom: 1px solid rgba(255,255,255,0.08); }
.lvr-tabs button { background: rgba(255,255,255,0.06); color: #cbd5e1; border: none; border-radius: 8px; padding: 6px 11px; font-size: 12px; cursor: pointer; white-space: nowrap; }
.lvr-tabs button.active { background: #8b5cf6; color: #fff; font-weight: 600; }
.lvr-modal-body { padding: 14px; overflow-y: auto; }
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
.lvr-level-list { display: flex; flex-direction: column; gap: 6px; max-height: 280px; overflow-y: auto; }
.lvr-level-row { display: flex; align-items: center; gap: 10px; padding: 7px 10px; border-radius: 8px; background: rgba(255,255,255,0.03); font-size: 13px; opacity: 0.7; }
.lvr-level-row.unlocked { opacity: 1; background: rgba(139,92,246,0.14); border: 1px solid rgba(139,92,246,0.3); }
.lvr-audit-row { background: rgba(255,255,255,0.04); border-radius: 8px; padding: 8px 10px; font-size: 12px; }
.lvr-note { font-size: 12px; color: #94a3b8; background: rgba(255,255,255,0.05); padding: 10px; border-radius: 10px; }
.lvr-toast { position: fixed; top: 12px; left: 50%; transform: translateX(-50%); background: #10b981; color: #052e16; font-weight: 700; padding: 7px 14px; border-radius: 99px; font-size: 12px; z-index: 98; box-shadow: 0 8px 24px rgba(0,0,0,0.4); max-width: 90vw; text-align: center; }
.lvr-toast.err { background: #ef4444; color: #fff; }
.lvr-levelup-banner { position: fixed; top: 54px; left: 50%; transform: translateX(-50%); background: linear-gradient(90deg, #f59e0b, #ec4899); color: #fff; font-weight: 800; padding: 9px 16px; border-radius: 99px; font-size: 13px; z-index: 98; }
@media (min-width: 640px) { .lvr-modal-backdrop { align-items: center; } .lvr-seat-circle { width: 60px; height: 60px; } }
`;
