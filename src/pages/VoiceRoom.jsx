import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  ArrowLeft,
  Crown,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Gift,
  Send,
  Lock,
  Unlock,
  Plus,
  Users,
  Trophy,
  Sparkles,
  X,
  ChevronDown,
  Shield,
  UserPlus,
  UserCheck,
  Coins,
  Flame,
  LogOut,
  Radio,
} from 'lucide-react';
import { supabase } from '../lib/supabase';

/**
 * Adjust these 3 keys ONLY if your Phase 1 SQL used different column names.
 * - seatCol: column storing seat index (0 = Host, 1..8 = Speaker pods)
 * - msgCol: text column in room_messages ('content' or 'message')
 * - msgUserCol: author UUID column in room_messages ('user_id' or 'sender_id')
 */
const SCHEMA = {
  seatCol: 'seat_number',
  msgCol: 'content',
  msgUserCol: 'user_id',
};

const TOTAL_SPEAKER_SEATS = 8; // Seats 1..8 (Seat 0 is the Host Throne)
const GIFT_QUANTITIES = [1, 5, 10, 99];
const GIFT_CATEGORIES = ['all', 'classic', 'lucky', 'luxury', 'limited'];

const getFrameClass = (frameId) => {
  switch (frameId) {
    case 'frame_violet':
      return 'frame-violet';
    case 'frame_gold':
      return 'frame-gold';
    case 'frame_celestial':
      return 'frame-celestial';
    default:
      return 'frame-none';
  }
};

const formatCompact = (num = 0) => {
  if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
  return String(num);
};

export default function VoiceRoom({
  room,
  currentUser,
  profile,
  onLeave,
  onMinimize,
  onProfileUpdated,
  onOpenFullProfile,
  // Phase 2B LiveKit adapter hook (leave null until LiveKit is connected)
  voiceAdapter = null,
}) {
  const myId = currentUser?.id || profile?.id;
  const roomId = room?.id;
  const roomTitle = room?.title || room?.name || 'LUNA Voice Lounge';
  const hostId = room?.host_id || room?.owner_id || room?.created_by;
  const isHost = Boolean(myId && hostId && myId === hostId);

  // Room state
  const [seats, setSeats] = useState([]);
  const [profilesMap, setProfilesMap] = useState({});
  const [messages, setMessages] = useState([]);
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [toast, setToast] = useState(null);

  // Gifting & Leaderboard state
  const [gifts, setGifts] = useState([]);
  const [giftCategory, setGiftCategory] = useState('all');
  const [selectedGift, setSelectedGift] = useState(null);
  const [giftRecipientId, setGiftRecipientId] = useState(null);
  const [giftQty, setGiftQty] = useState(1);
  const [sendingGift, setSendingGift] = useState(false);
  const [showGiftDrawer, setShowGiftDrawer] = useState(false);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [leaderboardRows, setLeaderboardRows] = useState([]);

  // Modals & Animation Queue
  const [selectedSeatModal, setSelectedSeatModal] = useState(null);
  const [selectedUserCharms, setSelectedUserCharms] = useState([]);
  const [followingMap, setFollowingMap] = useState({});
  const [comboToasts, setComboToasts] = useState([]);
  const [fullscreenQueue, setFullscreenQueue] = useState([]);
  const [activeFullscreenGift, setActiveFullscreenGift] = useState(null);

  const chatEndRef = useRef(null);
  const fxChannelRef = useRef(null);

  const showToast = useCallback((text, type = 'info') => {
    setToast({ text, type, id: Date.now() });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  // Helper: fetch profiles by IDs without requiring specific PostgREST FK names
  const hydrateProfiles = useCallback(async (userIds) => {
    const cleanIds = [...new Set(userIds.filter(Boolean))];
    if (!cleanIds.length) return;
    const { data, error } = await supabase
      .from('profiles')
      .select('id, username, display_name, user_code, avatar_url, bio, level, charm, coins, active_frame_id')
      .in('id', cleanIds);

    if (!error && data) {
      setProfilesMap((prev) => {
        const next = { ...prev };
        data.forEach((p) => {
          next[p.id] = p;
        });
        return next;
      });
    }
  }, []);

  // Load seats
  const fetchSeats = useCallback(async () => {
    if (!roomId) return;
    const { data, error } = await supabase
      .from('room_seats')
      .select('*')
      .eq('room_id', roomId)
      .order(SCHEMA.seatCol, { ascending: true });

    if (!error && data) {
      setSeats(data);
      const ids = data.map((s) => s.user_id).filter(Boolean);
      if (hostId) ids.push(hostId);
      hydrateProfiles(ids);
    }
  }, [roomId, hostId, hydrateProfiles]);

  // Load recent room messages
  const fetchMessages = useCallback(async () => {
    if (!roomId) return;
    const { data, error } = await supabase
      .from('room_messages')
      .select('*')
      .eq('room_id', roomId)
      .order('created_at', { ascending: false })
      .limit(40);

    if (!error && data) {
      const chronological = [...data].reverse();
      setMessages(chronological);
      hydrateProfiles(chronological.map((m) => m[SCHEMA.msgUserCol]));
    }
  }, [roomId, hydrateProfiles]);

  // Load gift catalog
  const fetchGifts = useCallback(async () => {
    const { data, error } = await supabase
      .from('gifts')
      .select('*')
      .order('sort_order', { ascending: true });

    if (!error && data?.length) {
      setGifts(data);
      setSelectedGift((prev) => prev || data[0]);
    }
  }, []);

  // Load room gift leaderboard
  const fetchLeaderboard = useCallback(async () => {
    if (!roomId) return;
    const { data, error } = await supabase
      .from('gift_transactions')
      .select('sender_id, total_cost')
      .eq('room_id', roomId);

    if (!error && data) {
      const totals = {};
      data.forEach((tx) => {
        totals[tx.sender_id] = (totals[tx.sender_id] || 0) + (tx.total_cost || 0);
      });
      const ranked = Object.entries(totals)
        .map(([userId, totalCoins]) => ({ userId, totalCoins }))
        .sort((a, b) => b.totalCoins - a.totalCoins)
        .slice(0, 10);

      setLeaderboardRows(ranked);
      hydrateProfiles(ranked.map((r) => r.userId));
    }
  }, [roomId, hydrateProfiles]);

  // Enqueue incoming gift visuals
  const pushGiftEffect = useCallback((payload) => {
    const item = { ...payload, key: `${Date.now()}-${Math.random()}` };

    // Always push a combo toast banner
    setComboToasts((prev) => [...prev.slice(-2), item]);
    setTimeout(() => {
      setComboToasts((prev) => prev.filter((x) => x.key !== item.key));
    }, 3800);

    // Queue fullscreen celebration for luxury/limited/fullscreen gifts
    if (payload.effectType === 'fullscreen' || payload.animationUrl) {
      setFullscreenQueue((prev) => [...prev, item]);
    }
  }, []);

  // Sequentially play fullscreen gift effects so two luxury gifts never clash
  useEffect(() => {
    if (activeFullscreenGift || fullscreenQueue.length === 0) return;
    const [nextGift, ...rest] = fullscreenQueue;
    setActiveFullscreenGift(nextGift);
    setFullscreenQueue(rest);

    const duration = nextGift.durationMs || 5200;
    const timer = setTimeout(() => {
      setActiveFullscreenGift(null);
    }, duration);
    return () => clearTimeout(timer);
  }, [activeFullscreenGift, fullscreenQueue]);

  // Initial load & Supabase Realtime subscriptions (Seats, Chat, Presence, Gift FX)
  useEffect(() => {
    if (!roomId || !myId) return;
    fetchSeats();
    fetchMessages();
    fetchGifts();
    fetchLeaderboard();

    // Load who current user follows
    supabase
      .from('follows')
      .select('following_id')
      .eq('follower_id', myId)
      .then(({ data }) => {
        if (data) {
          const map = {};
          data.forEach((f) => {
            map[f.following_id] = true;
          });
          setFollowingMap(map);
        }
      });

    const channel = supabase.channel(`luna-room:${roomId}`, {
      config: { presence: { key: myId } },
    });

    channel
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'room_seats', filter: `room_id=eq.${roomId}` },
        () => fetchSeats()
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'room_messages', filter: `room_id=eq.${roomId}` },
        (payload) => {
          const newMsg = payload.new;
          setMessages((prev) => {
            if (prev.some((m) => m.id === newMsg.id)) return prev;
            return [...prev.slice(-49), newMsg];
          });
          hydrateProfiles([newMsg[SCHEMA.msgUserCol]]);
        }
      )
      .on('broadcast', { event: 'gift_effect' }, ({ payload }) => {
        pushGiftEffect(payload);
        fetchLeaderboard();
      })
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState();
        const list = Object.values(state)
          .flat()
          .filter(Boolean);
        setOnlineUsers(list);
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track({
            user_id: myId,
            display_name: profile?.display_name || 'Guest',
            avatar_url: profile?.avatar_url || null,
          });
        }
      });

    fxChannelRef.current = channel;
    return () => {
      supabase.removeChannel(channel);
      fxChannelRef.current = null;
    };
  }, [
    roomId,
    myId,
    profile?.display_name,
    profile?.avatar_url,
    fetchSeats,
    fetchMessages,
    fetchGifts,
    fetchLeaderboard,
    hydrateProfiles,
    pushGiftEffect,
  ]);

  // Auto-scroll chat feed
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  // Map seats by seat number (0 = Host, 1..8 = Speakers)
  const seatsByNumber = useMemo(() => {
    const map = {};
    seats.forEach((s) => {
      map[Number(s[SCHEMA.seatCol])] = s;
    });
    return map;
  }, [seats]);

  const mySeat = useMemo(
    () => seats.find((s) => s.user_id === myId) || null,
    [seats, myId]
  );

  // Active speaker IDs from LiveKit (Phase 2B) or fallback visual indicator for unmuted local test
  const activeSpeakers = useMemo(() => {
    if (voiceAdapter?.activeSpeakerIds) {
      return new Set(voiceAdapter.activeSpeakerIds);
    }
    return new Set();
  }, [voiceAdapter]);

  // Seated users eligible to receive gifts (everyone seated except current user)
  const giftRecipients = useMemo(() => {
    const list = [];
    const seen = new Set();
    seats.forEach((s) => {
      if (s.user_id && s.user_id !== myId && !seen.has(s.user_id)) {
        seen.add(s.user_id);
        list.push({
          seatNum: Number(s[SCHEMA.seatCol]),
          userId: s.user_id,
          profile: profilesMap[s.user_id],
        });
      }
    });
    // Also allow gifting the Host if host is not me and not already listed
    if (hostId && hostId !== myId && !seen.has(hostId)) {
      list.unshift({
        seatNum: 0,
        userId: hostId,
        profile: profilesMap[hostId],
      });
    }
    return list;
  }, [seats, myId, hostId, profilesMap]);

  // Default recipient when opening Gift Drawer
  useEffect(() => {
    if (showGiftDrawer && !giftRecipientId && giftRecipients.length > 0) {
      setGiftRecipientId(giftRecipients[0].userId);
    }
  }, [showGiftDrawer, giftRecipientId, giftRecipients]);

  // Claim or switch to a seat
  const handleSeatClick = async (seatNum) => {
    const existing = seatsByNumber[seatNum];

    // If occupied, open the Seat Profile / Action Sheet
    if (existing?.user_id) {
      const targetProfile = profilesMap[existing.user_id] || { id: existing.user_id, display_name: 'LUNA User' };
      setSelectedSeatModal({ seat: existing, seatNum, profile: targetProfile });

      // Fetch their unlocked charms for the popup preview
      const { data: userCharms } = await supabase
        .from('user_charms')
        .select('charm_id')
        .eq('user_id', existing.user_id);

      if (userCharms?.length) {
        const { data: charmDefs } = await supabase
          .from('charms')
          .select('*')
          .in('id', userCharms.map((c) => c.charm_id));
        setSelectedUserCharms(charmDefs || []);
      } else {
        setSelectedUserCharms([]);
      }
      return;
    }

    // If locked, only Host can unlock
    if (existing?.is_locked) {
      if (isHost) {
        await supabase
          .from('room_seats')
          .update({ is_locked: false })
          .eq('room_id', roomId)
          .eq(SCHEMA.seatCol, seatNum);
        showToast(`Seat ${seatNum} unlocked`, 'success');
      } else {
        showToast('This seat is locked by the Host', 'warn');
      }
      return;
    }

    // Seat 0 is reserved for the Host
    if (seatNum === 0 && !isHost) {
      showToast('Only the Room Host can take the Host Throne', 'warn');
      return;
    }

    // Vacate previous seat first if already seated elsewhere
    if (mySeat) {
      await supabase
        .from('room_seats')
        .update({ user_id: null, is_muted: true })
        .eq('id', mySeat.id);
    }

    // Claim target seat (update existing seat row or insert if missing)
    if (existing) {
      const { error } = await supabase
        .from('room_seats')
        .update({ user_id: myId, is_muted: false })
        .eq('id', existing.id);
      if (error) showToast(error.message, 'error');
    } else {
      const { error } = await supabase.from('room_seats').insert({
        room_id: roomId,
        [SCHEMA.seatCol]: seatNum,
        user_id: myId,
        is_muted: false,
        is_locked: false,
      });
      if (error) showToast(error.message, 'error');
    }

    if (voiceAdapter?.setMicEnabled) {
      await voiceAdapter.setMicEnabled(true);
    }
    fetchSeats();
  };

  // Step down to listener audience
  const handleLeaveSeat = async () => {
    if (!mySeat) return;
    await supabase
      .from('room_seats')
      .update({ user_id: null, is_muted: true })
      .eq('id', mySeat.id);
    if (voiceAdapter?.setMicEnabled) {
      await voiceAdapter.setMicEnabled(false);
    }
    showToast('Moved to listener audience');
    fetchSeats();
  };

  // Toggle microphone mute state
  const handleToggleMic = async () => {
    if (!mySeat) {
      // Auto-claim first open speaker seat
      const firstOpen = Array.from({ length: TOTAL_SPEAKER_SEATS }, (_, i) => i + 1).find(
        (num) => !seatsByNumber[num]?.user_id && !seatsByNumber[num]?.is_locked
      );
      if (firstOpen) {
        await handleSeatClick(firstOpen);
      } else {
        showToast('All speaker seats are full or locked', 'warn');
      }
      return;
    }

    const nextMuted = !mySeat.is_muted;
    const { error } = await supabase
      .from('room_seats')
      .update({ is_muted: nextMuted })
      .eq('id', mySeat.id);

    if (error) {
      showToast(error.message, 'error');
      return;
    }

    if (voiceAdapter?.setMicEnabled) {
      await voiceAdapter.setMicEnabled(!nextMuted);
    } else if (!nextMuted) {
      showToast('Mic status synced — live voice audio activates in Phase 2B (LiveKit)', 'info');
    }
    fetchSeats();
  };

  // Toggle room audio playback
  const handleToggleSpeaker = () => {
    const next = !speakerMuted;
    setSpeakerMuted(next);
    if (voiceAdapter?.setSpeakerMuted) {
      voiceAdapter.setSpeakerMuted(next);
    }
  };

  // Host moderation: lock, mute, or kick seated user
  const handleHostSeatAction = async (action, seatObj) => {
    if (!isHost || !seatObj) return;
    if (action === 'mute') {
      await supabase
        .from('room_seats')
        .update({ is_muted: !seatObj.is_muted })
        .eq('id', seatObj.id);
      showToast(seatObj.is_muted ? 'User unmuted' : 'User muted by Host');
    } else if (action === 'kick') {
      await supabase
        .from('room_seats')
        .update({ user_id: null, is_muted: true })
        .eq('id', seatObj.id);
      showToast('User moved to audience');
    } else if (action === 'lock') {
      await supabase
        .from('room_seats')
        .update({ user_id: null, is_muted: true, is_locked: !seatObj.is_locked })
        .eq('id', seatObj.id);
      showToast(seatObj.is_locked ? 'Seat unlocked' : 'Seat locked');
    }
    setSelectedSeatModal(null);
    fetchSeats();
  };

  // Follow / Unfollow from Seat Popup
  const handleToggleFollow = async (targetUserId) => {
    if (!targetUserId || targetUserId === myId) return;
    const isFollowing = Boolean(followingMap[targetUserId]);

    if (isFollowing) {
      await supabase
        .from('follows')
        .delete()
        .eq('follower_id', myId)
        .eq('following_id', targetUserId);
      setFollowingMap((prev) => ({ ...prev, [targetUserId]: false }));
      showToast('Unfollowed user');
    } else {
      const { error } = await supabase
        .from('follows')
        .insert({ follower_id: myId, following_id: targetUserId });
      if (!error) {
        setFollowingMap((prev) => ({ ...prev, [targetUserId]: true }));
        showToast('Following user!', 'success');
      }
    }
  };

  // Send room chat message
  const handleSendChat = async (e) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text || !roomId || !myId) return;
    setChatInput('');

    const { error } = await supabase.from('room_messages').insert({
      room_id: roomId,
      [SCHEMA.msgUserCol]: myId,
      [SCHEMA.msgCol]: text,
    });

    if (error) {
      showToast(`Message failed: ${error.message}`, 'error');
      setChatInput(text);
    }
  };

  // Send server-validated gift via Phase 2A RPC
  const handleSendGift = async () => {
    if (!selectedGift || !giftRecipientId || sendingGift) return;
    setSendingGift(true);

    try {
      const { data, error } = await supabase.rpc('send_gift', {
        p_room_id: roomId,
        p_receiver_id: giftRecipientId,
        p_gift_id: selectedGift.id,
        p_quantity: giftQty,
      });

      if (error) {
        showToast(error.message, 'error');
        return;
      }

      const receiverProfile = profilesMap[giftRecipientId];
      const receiverName = receiverProfile?.display_name || 'Member';
      const senderName = profile?.display_name || 'Someone';

      const effectPayload = {
        senderName,
        senderAvatar: profile?.avatar_url,
        receiverName,
        giftName: selectedGift.name,
        giftEmoji: selectedGift.icon_emoji,
        badgeColor: selectedGift.badge_color,
        quantity: giftQty,
        effectType: selectedGift.effect_type,
        animationUrl: selectedGift.animation_url,
        durationMs: selectedGift.duration_ms,
      };

      // Broadcast real-time animation to all connected users in this room
      if (fxChannelRef.current) {
        await fxChannelRef.current.send({
          type: 'broadcast',
          event: 'gift_effect',
          payload: effectPayload,
        });
      }
      pushGiftEffect(effectPayload);

      // Post gift announcement into live room chat
      await supabase.from('room_messages').insert({
        room_id: roomId,
        [SCHEMA.msgUserCol]: myId,
        [SCHEMA.msgCol]: `🎁 sent ${giftQty}× ${selectedGift.icon_emoji} ${selectedGift.name} to ${receiverName}!`,
      });

      // Sync updated coin balance & level back up to App state
      if (onProfileUpdated && data) {
        onProfileUpdated({
          coins: data.sender_coins,
          level: data.sender_level,
        });
      }

      fetchLeaderboard();
      hydrateProfiles([giftRecipientId, myId]);
      setShowGiftDrawer(false);
      showToast(`Sent ${giftQty}× ${selectedGift.name}!`, 'success');
    } finally {
      setSendingGift(false);
    }
  };

  const filteredGifts = useMemo(() => {
    if (giftCategory === 'all') return gifts;
    return gifts.filter((g) => g.category === giftCategory);
  }, [gifts, giftCategory]);

  const totalGiftCost = (selectedGift?.coin_cost || 0) * giftQty;
  const hostSeat = seatsByNumber[0];
  const hostProfile = hostSeat?.user_id
    ? profilesMap[hostSeat.user_id]
    : profilesMap[hostId];
  const hostSeated = Boolean(hostSeat?.user_id);
  const hostSpeaking = hostSeated && !hostSeat?.is_muted && (activeSpeakers.has(hostSeat.user_id) || !voiceAdapter);

  return (
    <div className="vr-shell">
      {/* Ambient Celestial Background */}
      <div className="vr-backdrop" aria-hidden="true">
        <div className="vr-orb vr-orb-1" />
        <div className="vr-orb vr-orb-2" />
        <div className="vr-orb vr-orb-3" />
      </div>

      {/* Status Toast */}
      {toast && (
        <div className={`vr-toast vr-toast-${toast.type}`}>
          <span>{toast.text}</span>
        </div>
      )}

      {/* Top Compact Glass Header */}
      <header className="vr-header">
        <div className="vr-room-pill">
          <div className="vr-room-emblem">
            <Radio size={16} />
          </div>
          <div className="vr-room-meta">
            <h2 className="vr-room-title">{roomTitle}</h2>
            <div className="vr-room-sub">
              <span className="vr-live-dot" />
              <span>{Math.max(onlineUsers.length, seats.filter((s) => s.user_id).length, 1)} online</span>
              <span className="vr-dot-sep">•</span>
              <span className="vr-phase-chip">
                {voiceAdapter?.isConnected ? 'Voice Live' : 'Stage Sync'}
              </span>
            </div>
          </div>
        </div>

        <div className="vr-header-actions">
          <button
            className="vr-icon-btn vr-trophy-btn"
            onClick={() => {
              fetchLeaderboard();
              setShowLeaderboard(true);
            }}
            title="Room Gift Leaderboard"
          >
            <Trophy size={17} />
          </button>

          {onMinimize && (
            <button
              className="vr-icon-btn"
              onClick={onMinimize}
              title="Minimize Room"
            >
              <ChevronDown size={19} />
            </button>
          )}

          <button
            className="vr-icon-btn vr-leave-btn"
            onClick={async () => {
              if (mySeat) await handleLeaveSeat();
              onLeave?.();
            }}
            title="Leave Room"
          >
            <LogOut size={17} />
          </button>
        </div>
      </header>

      {/* Elevated Host Throne + 2×4 Speaker Mic Grid */}
      <section className="vr-stage">
        {/* Host Throne (Seat 0) */}
        <div className="vr-host-row">
          <button
            className={`vr-seat-card vr-host-card ${hostSeated ? 'is-occupied' : 'is-open'}`}
            onClick={() => handleSeatClick(0)}
          >
            <div className={`vr-avatar-ring vr-host-ring ${getFrameClass(hostProfile?.active_frame_id)} ${hostSpeaking ? 'is-speaking' : ''}`}>
              <span className="vr-crown-badge">
                <Crown size={13} />
              </span>
              {hostSeated ? (
                hostProfile?.avatar_url ? (
                  <img src={hostProfile.avatar_url} alt={hostProfile.display_name} className="vr-avatar-img" />
                ) : (
                  <div className="vr-avatar-fallback vr-host-fallback">
                    {(hostProfile?.display_name || 'H').slice(0, 1).toUpperCase()}
                  </div>
                )
              ) : (
                <div className="vr-empty-core">
                  <Crown size={20} />
                </div>
              )}

              {hostSeated && (
                <span className={`vr-mic-dot ${hostSeat?.is_muted ? 'muted' : 'live'}`}>
                  {hostSeat?.is_muted ? <MicOff size={10} /> : <Mic size={10} />}
                </span>
              )}
            </div>

            <div className="vr-seat-name">
              <span className="vr-host-tag">HOST</span>
              <span className="vr-name-text">
                {hostSeated ? hostProfile?.display_name || 'Host' : 'Host Seat'}
              </span>
            </div>

            <div className="vr-charm-pill">
              <Flame size={10} />
              <span>{formatCompact(hostProfile?.charm || 0)}</span>
            </div>
          </button>
        </div>

        {/* 2×4 Speaker Mic Pods (Seats 1–8) */}
        <div className="vr-mic-grid">
          {Array.from({ length: TOTAL_SPEAKER_SEATS }, (_, idx) => {
            const seatNum = idx + 1;
            const seat = seatsByNumber[seatNum];
            const occupant = seat?.user_id ? profilesMap[seat.user_id] : null;
            const isOccupied = Boolean(seat?.user_id);
            const isLocked = Boolean(seat?.is_locked);
            const isMuted = Boolean(seat?.is_muted);
            const isSpeaking =
              isOccupied &&
              !isMuted &&
              (voiceAdapter ? activeSpeakers.has(seat.user_id) : seat.user_id === myId);

            return (
              <button
                key={seatNum}
                className={`vr-seat-card ${isOccupied ? 'is-occupied' : isLocked ? 'is-locked' : 'is-open'}`}
                onClick={() => handleSeatClick(seatNum)}
              >
                <div className={`vr-avatar-ring ${getFrameClass(occupant?.active_frame_id)} ${isSpeaking ? 'is-speaking' : ''}`}>
                  {isOccupied ? (
                    occupant?.avatar_url ? (
                      <img src={occupant.avatar_url} alt={occupant.display_name} className="vr-avatar-img" />
                    ) : (
                      <div className="vr-avatar-fallback">
                        {(occupant?.display_name || 'U').slice(0, 1).toUpperCase()}
                      </div>
                    )
                  ) : (
                    <div className="vr-empty-core">
                      {isLocked ? <Lock size={16} /> : <Plus size={18} />}
                    </div>
                  )}

                  {isOccupied ? (
                    <span className={`vr-mic-dot ${isMuted ? 'muted' : 'live'}`}>
                      {isMuted ? <MicOff size={10} /> : <Mic size={10} />}
                    </span>
                  ) : (
                    <span className="vr-seat-index">{seatNum}</span>
                  )}
                </div>

                <div className="vr-seat-name">
                  <span className="vr-name-text">
                    {isOccupied
                      ? occupant?.display_name || `User ${seatNum}`
                      : isLocked
                      ? 'Locked'
                      : `Seat ${seatNum}`}
                  </span>
                </div>

                {isOccupied && (
                  <div className="vr-charm-pill">
                    <Flame size={10} />
                    <span>{formatCompact(occupant?.charm || 0)}</span>
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Gift Combo Toast Stack (Floating Left) */}
      {comboToasts.length > 0 && (
        <div className="vr-combo-stack" aria-live="polite">
          {comboToasts.map((item) => (
            <div
              key={item.key}
              className="vr-combo-toast"
              style={{ '--gift-accent': item.badgeColor || '#8B5CF6' }}
            >
              <span className="vr-combo-emoji">{item.giftEmoji}</span>
              <div className="vr-combo-copy">
                <div className="vr-combo-sender">{item.senderName}</div>
                <div className="vr-combo-sub">
                  sent <strong>{item.giftName}</strong> to {item.receiverName}
                </div>
              </div>
              <span className="vr-combo-qty">×{item.quantity}</span>
            </div>
          ))}
        </div>
      )}

      {/* Live Translucent Room Chat Feed */}
      <section className="vr-chat-area">
        <div className="vr-chat-scroll">
          <div className="vr-welcome-pill">
            <Sparkles size={13} />
            <span>Welcome to {roomTitle}. Tap any open mic pod to join the stage or send a gift!</span>
          </div>

          {messages.map((msg) => {
            const authorId = msg[SCHEMA.msgUserCol];
            const author = profilesMap[authorId];
            const text = msg[SCHEMA.msgCol] || '';
            const isGiftMsg = text.startsWith('🎁');

            return (
              <div key={msg.id} className={`vr-chat-row ${isGiftMsg ? 'is-gift-msg' : ''}`}>
                <button
                  className="vr-chat-author"
                  onClick={() => {
                    if (author) {
                      setSelectedSeatModal({ seat: null, seatNum: null, profile: author });
                    }
                  }}
                >
                  <span className="vr-lvl-chip">Lv.{author?.level || 1}</span>
                  <span className="vr-author-name">{author?.display_name || 'Member'}</span>
                </button>
                <span className="vr-chat-text">{text}</span>
              </div>
            );
          })}
          <div ref={chatEndRef} />
        </div>
      </section>

      {/* Bottom Tactile Control Dock */}
      <footer className="vr-dock">
        <form className="vr-chat-form" onSubmit={handleSendChat}>
          <input
            type="text"
            className="vr-chat-input"
            placeholder="Say something..."
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            maxLength={240}
          />
          {chatInput.trim() && (
            <button type="submit" className="vr-send-btn" aria-label="Send message">
              <Send size={15} />
            </button>
          )}
        </form>

        <div className="vr-dock-controls">
          {/* Mic Button */}
          <button
            className={`vr-dock-btn ${mySeat ? (mySeat.is_muted ? 'is-muted' : 'is-mic-live') : ''}`}
            onClick={handleToggleMic}
            title={mySeat ? (mySeat.is_muted ? 'Unmute Mic' : 'Mute Mic') : 'Take an Open Mic'}
          >
            {mySeat && !mySeat.is_muted ? <Mic size={19} /> : <MicOff size={19} />}
          </button>

          {/* Leave Seat Button (when seated) */}
          {mySeat && (
            <button
              className="vr-dock-btn"
              onClick={handleLeaveSeat}
              title="Step Down to Audience"
            >
              <ArrowLeft size={18} />
            </button>
          )}

          {/* Room Audio Toggle */}
          <button
            className={`vr-dock-btn ${speakerMuted ? 'is-muted' : ''}`}
            onClick={handleToggleSpeaker}
            title={speakerMuted ? 'Unmute Room Audio' : 'Mute Room Audio'}
          >
            {speakerMuted ? <VolumeX size={19} /> : <Volume2 size={19} />}
          </button>

          {/* Glowing Gift Store Trigger */}
          <button
            className="vr-dock-btn vr-gift-trigger"
            onClick={() => setShowGiftDrawer(true)}
            title="Send a Gift"
          >
            <Gift size={20} />
          </button>
        </div>
      </footer>

      {/* Fullscreen Luxury Gift Celebration Overlay */}
      {activeFullscreenGift && (
        <div className="vr-luxury-stage" onClick={() => setActiveFullscreenGift(null)}>
          {activeFullscreenGift.animationUrl ? (
            <video
              src={activeFullscreenGift.animationUrl}
              autoPlay
              playsInline
              muted={speakerMuted}
              className="vr-luxury-video"
            />
          ) : (
            <div className="vr-luxury-card">
              <div className="vr-luxury-aura" />
              <div className="vr-luxury-emoji">{activeFullscreenGift.giftEmoji}</div>
              <div className="vr-luxury-title">{activeFullscreenGift.giftName}</div>
              <div className="vr-luxury-subtitle">
                <strong>{activeFullscreenGift.senderName}</strong> gifted{' '}
                <strong>{activeFullscreenGift.receiverName}</strong> ×{activeFullscreenGift.quantity}
              </div>
            </div>
          )}
        </div>
      )}

      {/* In-Room Gift Store Bottom Sheet */}
      {showGiftDrawer && (
        <div className="vr-sheet-backdrop" onClick={() => setShowGiftDrawer(false)}>
          <div className="vr-sheet vr-gift-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="vr-sheet-head">
              <div className="vr-sheet-title">
                <Gift size={18} />
                <span>LUNA Gift Store</span>
              </div>
              <div className="vr-wallet-pill">
                <Coins size={14} />
                <span>{(profile?.coins ?? 0).toLocaleString()}</span>
              </div>
              <button className="vr-close-btn" onClick={() => setShowGiftDrawer(false)}>
                <X size={18} />
              </button>
            </div>

            {/* Recipient Selector */}
            <div className="vr-recipient-bar">
              <span className="vr-recipient-label">Send to:</span>
              {giftRecipients.length === 0 ? (
                <span className="vr-empty-recipient">
                  Wait for another player to join a seat to send gifts
                </span>
              ) : (
                <div className="vr-recipient-list">
                  {giftRecipients.map((r) => (
                    <button
                      key={r.userId}
                      className={`vr-recipient-chip ${giftRecipientId === r.userId ? 'active' : ''}`}
                      onClick={() => setGiftRecipientId(r.userId)}
                    >
                      <span className="vr-recipient-seat">
                        {r.seatNum === 0 ? 'HOST' : `#${r.seatNum}`}
                      </span>
                      <span>{r.profile?.display_name || 'Member'}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Gift Categories */}
            <div className="vr-category-tabs">
              {GIFT_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  className={`vr-cat-tab ${giftCategory === cat ? 'active' : ''}`}
                  onClick={() => setGiftCategory(cat)}
                >
                  {cat.charAt(0).toUpperCase() + cat.slice(1)}
                </button>
              ))}
            </div>

            {/* Gift Grid */}
            <div className="vr-gift-grid">
              {filteredGifts.map((g) => (
                <button
                  key={g.id}
                  className={`vr-gift-tile ${selectedGift?.id === g.id ? 'selected' : ''}`}
                  onClick={() => setSelectedGift(g)}
                >
                  {g.effect_type === 'fullscreen' && <span className="vr-fx-tag">FX</span>}
                  <div className="vr-gift-icon">{g.icon_emoji}</div>
                  <div className="vr-gift-name">{g.name}</div>
                  <div className="vr-gift-price">
                    <Coins size={11} />
                    <span>{g.coin_cost.toLocaleString()}</span>
                  </div>
                </button>
              ))}
            </div>

            {/* Quantity & Send Bar */}
            <div className="vr-gift-footer">
              <div className="vr-qty-group">
                {GIFT_QUANTITIES.map((q) => (
                  <button
                    key={q}
                    className={`vr-qty-btn ${giftQty === q ? 'active' : ''}`}
                    onClick={() => setGiftQty(q)}
                  >
                    ×{q}
                  </button>
                ))}
              </div>

              <button
                className="vr-send-gift-btn"
                disabled={!selectedGift || !giftRecipientId || sendingGift || (profile?.coins ?? 0) < totalGiftCost}
                onClick={handleSendGift}
              >
                {sendingGift
                  ? 'Sending...'
                  : `Send (${totalGiftCost.toLocaleString()} 🪙)`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Room Gift Leaderboard Modal */}
      {showLeaderboard && (
        <div className="vr-sheet-backdrop" onClick={() => setShowLeaderboard(false)}>
          <div className="vr-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="vr-sheet-head">
              <div className="vr-sheet-title">
                <Trophy size={18} />
                <span>Room Top Supporters</span>
              </div>
              <button className="vr-close-btn" onClick={() => setShowLeaderboard(false)}>
                <X size={18} />
              </button>
            </div>

            <div className="vr-lb-list">
              {leaderboardRows.length === 0 ? (
                <div className="vr-lb-empty">
                  <Sparkles size={24} />
                  <p>No gifts sent in this room yet. Be the first MVP!</p>
                </div>
              ) : (
                leaderboardRows.map((row, i) => {
                  const p = profilesMap[row.userId];
                  return (
                    <div key={row.userId} className="vr-lb-row">
                      <span className={`vr-lb-rank rank-${i + 1}`}>#{i + 1}</span>
                      <div className="vr-lb-user">
                        <strong>{p?.display_name || 'Member'}</strong>
                        <span>@{p?.username || 'luna'} • Lv.{p?.level || 1}</span>
                      </div>
                      <span className="vr-lb-score">
                        <Coins size={13} />
                        {row.totalCoins.toLocaleString()}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Universal Seat Profile & Host Moderation Sheet */}
      {selectedSeatModal && (
        <div className="vr-sheet-backdrop" onClick={() => setSelectedSeatModal(null)}>
          <div className="vr-sheet vr-profile-sheet" onClick={(e) => e.stopPropagation()}>
            <button className="vr-close-btn vr-float-close" onClick={() => setSelectedSeatModal(null)}>
              <X size={18} />
            </button>

            <div className="vr-pop-header">
              <div className={`vr-avatar-ring vr-pop-ring ${getFrameClass(selectedSeatModal.profile?.active_frame_id)}`}>
                {selectedSeatModal.profile?.avatar_url ? (
                  <img
                    src={selectedSeatModal.profile.avatar_url}
                    alt={selectedSeatModal.profile.display_name}
                    className="vr-avatar-img"
                  />
                ) : (
                  <div className="vr-avatar-fallback">
                    {(selectedSeatModal.profile?.display_name || 'U').slice(0, 1).toUpperCase()}
                  </div>
                )}
              </div>

              <h3 className="vr-pop-name">{selectedSeatModal.profile?.display_name || 'LUNA Member'}</h3>
              <p className="vr-pop-sub">
                @{selectedSeatModal.profile?.username || 'user'} • ID: {selectedSeatModal.profile?.user_code || 'LUNA'} • Lv.{selectedSeatModal.profile?.level || 1}
              </p>
              {selectedSeatModal.profile?.bio && (
                <p className="vr-pop-bio">{selectedSeatModal.profile.bio}</p>
              )}

              <div className="vr-pop-stats">
                <div className="vr-stat-pill">
                  <Flame size={13} />
                  <span>{formatCompact(selectedSeatModal.profile?.charm || 0)} Charm</span>
                </div>
                <div className="vr-stat-pill">
                  <Users size={13} />
                  <span>{selectedSeatModal.seatNum === 0 ? 'Host' : selectedSeatModal.seatNum ? `Seat #${selectedSeatModal.seatNum}` : 'In Room'}</span>
                </div>
              </div>

              {selectedUserCharms.length > 0 && (
                <div className="vr-pop-charms">
                  {selectedUserCharms.slice(0, 5).map((c) => (
                    <span key={c.id} className="vr-charm-badge" title={c.name}>
                      {c.icon_emoji} {c.name}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {selectedSeatModal.profile?.id !== myId && (
              <div className="vr-pop-actions">
                <button
                  className="vr-action-primary"
                  onClick={() => {
                    setGiftRecipientId(selectedSeatModal.profile.id);
                    setSelectedSeatModal(null);
                    setShowGiftDrawer(true);
                  }}
                >
                  <Gift size={16} />
                  <span>Send Gift</span>
                </button>

                <button
                  className="vr-action-secondary"
                  onClick={() => handleToggleFollow(selectedSeatModal.profile.id)}
                >
                  {followingMap[selectedSeatModal.profile.id] ? (
                    <>
                      <UserCheck size={16} />
                      <span>Following</span>
                    </>
                  ) : (
                    <>
                      <UserPlus size={16} />
                      <span>Follow</span>
                    </>
                  )}
                </button>

                {onOpenFullProfile && (
                  <button
                    className="vr-action-secondary"
                    onClick={() => {
                      const target = selectedSeatModal.profile;
                      setSelectedSeatModal(null);
                      onOpenFullProfile(target);
                    }}
                  >
                    <span>Profile</span>
                  </button>
                )}
              </div>
            )}

            {/* Host Controls */}
            {isHost && selectedSeatModal.seat && selectedSeatModal.profile?.id !== myId && (
              <div className="vr-host-controls">
                <div className="vr-host-label">
                  <Shield size={13} />
                  <span>Host Controls</span>
                </div>
                <div className="vr-host-btns">
                  <button onClick={() => handleHostSeatAction('mute', selectedSeatModal.seat)}>
                    {selectedSeatModal.seat.is_muted ? <Mic size={14} /> : <MicOff size={14} />}
                    <span>{selectedSeatModal.seat.is_muted ? 'Unmute' : 'Mute'}</span>
                  </button>
                  <button onClick={() => handleHostSeatAction('kick', selectedSeatModal.seat)}>
                    <LogOut size={14} />
                    <span>Move Off Mic</span>
                  </button>
                  <button onClick={() => handleHostSeatAction('lock', selectedSeatModal.seat)}>
                    {selectedSeatModal.seat.is_locked ? <Unlock size={14} /> : <Lock size={14} />}
                    <span>{selectedSeatModal.seat.is_locked ? 'Unlock' : 'Lock Seat'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
