import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Crown,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Gift,
  Send,
  Lock,
  Plus,
  Trophy,
  Sparkles,
  X,
  ChevronDown,
  UserPlus,
  UserCheck,
  Coins,
  LogOut,
  Radio,
  LayoutGrid,
  Youtube,
  Gamepad2,
  Heart,
  Gavel,
  Link2,
  Check,
  Copy,
  Smile,
  Share2,
  Flag,
  Star,
} from 'lucide-react';
import { supabase } from '../lib/supabase.js';
import RoomManagementHub from '../components/RoomManagementHub.jsx';
import { awardRoomExp } from '../lib/roomEngine.js';

const SCHEMA = {
  seatCol: 'seat_number',
  msgCol: 'content',
  msgUserCol: 'user_id',
};

const ROOM_MODES = [
  { id: 'normal', label: 'Normal', icon: Radio, color: '#38BDF8' },
  { id: 'acquaint', label: 'Acquaint', icon: Heart, color: '#F472B6' },
  { id: 'auction', label: 'Auction', icon: Gavel, color: '#FACC15' },
  { id: 'video', label: 'Video', icon: Youtube, color: '#EF4444' },
  { id: 'games', label: 'Games', icon: Gamepad2, color: '#A78BFA' },
];

const ACQUAINT_STEPS = ['Interact', 'Select', 'Reveal', 'Confess'];
const QUICK_EMOJIS = ['😂', '🔥', '❤️', '👏', '😍', '🎉', '👑', '🌹', '✨', '😎'];
const GIFT_TABS = ['Gift', 'Special', 'Luxury', 'Lucky', 'Package'];
const GIFT_QTYS = [1, 5, 10, 99];

const TREASURE_BOXES = [
  { idx: 1, minutes: 1, vip: false, reward: 85 },
  { idx: 2, minutes: 3, vip: false, reward: 120 },
  { idx: 3, minutes: 6, vip: false, reward: 155 },
  { idx: 4, minutes: 10, vip: true, reward: 190 },
  { idx: 5, minutes: 15, vip: false, reward: 225 },
  { idx: 6, minutes: 20, vip: false, reward: 260 },
  { idx: 7, minutes: 30, vip: false, reward: 295 },
  { idx: 8, minutes: 45, vip: true, reward: 330 },
];

const MINI_GAMES = [
  { id: 'card', name: 'Oh My Card', tag: 'Classic Free', emoji: '🃏' },
  { id: 'spy', name: "Who's the Spy", tag: 'Party Free', emoji: '🕵️' },
  { id: 'spin', name: 'Mic Truth/Dare', tag: 'Party', emoji: '🎯' },
  { id: 'ludo', name: 'Ludo Royale', tag: 'Classic', emoji: '🎲' },
];

function extractYouTubeId(input = '') {
  const raw = input.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(raw)) return raw;
  const patterns = [
    /(?:youtube\.com\/watch\?v=)([a-zA-Z0-9_-]{11})/,
    /(?:youtu\.be\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/live\/)([a-zA-Z0-9_-]{11})/,
  ];
  for (const re of patterns) {
    const m = raw.match(re);
    if (m?.[1]) return m[1];
  }
  return null;
}

const getFrameClass = (frameId) => {
  if (frameId === 'frame_violet') return 'frame-violet';
  if (frameId === 'frame_gold') return 'frame-gold';
  if (frameId === 'frame_celestial') return 'frame-celestial';
  return 'frame-none';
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
  voiceAdapter = null,
}) {
  const myId = currentUser?.id || profile?.id;
  const roomId = room?.id;
  const roomTitle = room?.title || room?.name || 'LUNA Club';
  const roomCode = room?.room_code || String(roomId || '').slice(0, 7).toUpperCase();
  const hostId = room?.host_id || room?.owner_id || room?.created_by;
  const isHost = Boolean(myId && hostId && myId === hostId);

  // Room Mode & Activity state
  const [roomMode, setRoomMode] = useState(room?.room_mode || 'normal');
  const [pendingModeSwitch, setPendingModeSwitch] = useState(null);
  const [acquaintStep, setAcquaintStep] = useState(0);
  const [auctionTab, setAuctionTab] = useState('bidding');
  const [activeGame, setActiveGame] = useState(MINI_GAMES[0]);
  const [gameReady, setGameReady] = useState(false);

  // Watch-together YouTube state
  const [videoId, setVideoId] = useState(room?.active_video_id || '');
  const [videoTitle, setVideoTitle] = useState(room?.active_video_title || '');
  const [showVideoPicker, setShowVideoPicker] = useState(false);
  const [videoUrlInput, setVideoUrlInput] = useState('');

  // Seats, chat, profiles & presence
  const [seats, setSeats] = useState([]);
  const [profilesMap, setProfilesMap] = useState({});
  const [messages, setMessages] = useState([]);
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [showEmojiBar, setShowEmojiBar] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [giftSoundsOn, setGiftSoundsOn] = useState(true);
  const [toast, setToast] = useState(null);
  const [copiedId, setCopiedId] = useState(false);

  // Drawers & Modals
  const [showGridMenu, setShowGridMenu] = useState(false);
  const [showGiftDrawer, setShowGiftDrawer] = useState(false);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [showTreasureModal, setShowTreasureModal] = useState(false);
  const [showRoomHub, setShowRoomHub] = useState(false);
  const [a11y, setA11y] = useState({ largeText: false, reducedMotion: false, highContrast: false });
  const [seatActionSheet, setSeatActionSheet] = useState(null);
  const [profilePopup, setProfilePopup] = useState(null);
  const [popupCharms, setPopupCharms] = useState([]);
  const [followingMap, setFollowingMap] = useState({});

  // Gifting & Leaderboard
  const [gifts, setGifts] = useState([]);
  const [giftTab, setGiftTab] = useState('Gift');
  const [selectedGift, setSelectedGift] = useState(null);
  const [giftRecipientId, setGiftRecipientId] = useState(null);
  const [giftQty, setGiftQty] = useState(1);
  const [sendingGift, setSendingGift] = useState(false);
  const [leaderboardRows, setLeaderboardRows] = useState([]);
  const [topTicker, setTopTicker] = useState(null);
  const [fullscreenQueue, setFullscreenQueue] = useState([]);
  const [activeFullscreenGift, setActiveFullscreenGift] = useState(null);

  // Watch-Time Treasure Box timer + Daily Tasks
  const [secondsInRoom, setSecondsInRoom] = useState(0);
  const [claimedBoxes, setClaimedBoxes] = useState({});
  const [claimingBox, setClaimingBox] = useState(null);
  const [taskDone, setTaskDone] = useState({ follow: false, gift: false, msg: false });

  const chatEndRef = useRef(null);
  const channelRef = useRef(null);

  const showToast = useCallback((text, type = 'info') => {
    setToast({ text, type, id: Date.now() });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const iv = setInterval(() => setSecondsInRoom((s) => s + 1), 1000);
    return () => clearInterval(iv);
  }, []);

  const hydrateProfiles = useCallback(async (userIds) => {
    const clean = [...new Set(userIds.filter(Boolean))];
    if (!clean.length) return;
    const { data, error } = await supabase
      .from('profiles')
      .select('id, username, display_name, user_code, avatar_url, bio, level, charm, coins, gender, active_frame_id')
      .in('id', clean);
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

  const fetchMessages = useCallback(async () => {
    if (!roomId) return;
    const { data, error } = await supabase
      .from('room_messages')
      .select('*')
      .eq('room_id', roomId)
      .order('created_at', { ascending: false })
      .limit(45);
    if (!error && data) {
      const list = [...data].reverse();
      setMessages(list);
      hydrateProfiles(list.map((m) => m[SCHEMA.msgUserCol]));
    }
  }, [roomId, hydrateProfiles]);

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

  const fetchTreasureClaims = useCallback(async () => {
    if (!myId) return;
    const today = new Date().toISOString().slice(0, 10);
    const { data } = await supabase
      .from('user_treasure_claims')
      .select('box_index')
      .eq('user_id', myId)
      .eq('claim_date', today);
    if (data) {
      const map = {};
      data.forEach((c) => {
        map[c.box_index] = true;
      });
      setClaimedBoxes(map);
    }
  }, [myId]);

  const triggerGiftFx = useCallback((payload) => {
    setTopTicker({ ...payload, key: Date.now() });
    if (payload.effectType === 'fullscreen' || payload.animationUrl) {
      setFullscreenQueue((prev) => [...prev, { ...payload, key: `${Date.now()}-${Math.random()}` }]);
    }
  }, []);

  useEffect(() => {
    if (!topTicker) return;
    const t = setTimeout(() => setTopTicker(null), 4500);
    return () => clearTimeout(t);
  }, [topTicker]);

  useEffect(() => {
    if (activeFullscreenGift || fullscreenQueue.length === 0) return;
    const [nextGift, ...rest] = fullscreenQueue;
    setActiveFullscreenGift(nextGift);
    setFullscreenQueue(rest);
    const t = setTimeout(() => setActiveFullscreenGift(null), nextGift.durationMs || 5000);
    return () => clearTimeout(t);
  }, [activeFullscreenGift, fullscreenQueue]);

  useEffect(() => {
    if (!roomId || !myId) return;
    fetchSeats();
    fetchMessages();
    fetchGifts();
    fetchLeaderboard();
    fetchTreasureClaims();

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
          const msg = payload.new;
          setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev.slice(-49), msg]));
          hydrateProfiles([msg[SCHEMA.msgUserCol]]);
        }
      )
      .on('broadcast', { event: 'gift_effect' }, ({ payload }) => {
        triggerGiftFx(payload);
        fetchLeaderboard();
      })
      .on('broadcast', { event: 'mode_change' }, ({ payload }) => {
        if (payload?.mode) {
          setRoomMode(payload.mode);
          showToast(`Owner changed the mode to ${payload.mode.toUpperCase()}`);
        }
      })
      .on('broadcast', { event: 'video_sync' }, ({ payload }) => {
        setVideoId(payload?.videoId || '');
        setVideoTitle(payload?.title || '');
        if (payload?.videoId) showToast('Synced YouTube video started!');
      })
      .on('presence', { event: 'sync' }, () => {
        const list = Object.values(channel.presenceState()).flat().filter(Boolean);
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

    channelRef.current = channel;
    return () => {
      supabase.removeChannel(channel);
      channelRef.current = null;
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
    fetchTreasureClaims,
    hydrateProfiles,
    triggerGiftFx,
    showToast,
  ]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const seatsByNumber = useMemo(() => {
    const map = {};
    seats.forEach((s) => {
      map[Number(s[SCHEMA.seatCol])] = s;
    });
    return map;
  }, [seats]);

  const mySeat = useMemo(() => seats.find((s) => s.user_id === myId) || null, [seats, myId]);

  const activeSpeakers = useMemo(() => {
    if (voiceAdapter?.activeSpeakerIds) return new Set(voiceAdapter.activeSpeakerIds);
    return new Set();
  }, [voiceAdapter]);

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
    if (hostId && hostId !== myId && !seen.has(hostId)) {
      list.unshift({ seatNum: 0, userId: hostId, profile: profilesMap[hostId] });
    }
    return list;
  }, [seats, myId, hostId, profilesMap]);

  useEffect(() => {
    if (showGiftDrawer && !giftRecipientId && giftRecipients.length > 0) {
      setGiftRecipientId(giftRecipients[0].userId);
    }
  }, [showGiftDrawer, giftRecipientId, giftRecipients]);

  const postSystemNote = async (text) => {
    if (!roomId || !myId) return;
    await supabase.from('room_messages').insert({
      room_id: roomId,
      [SCHEMA.msgUserCol]: myId,
      [SCHEMA.msgCol]: `🔔 system: ${text}`,
    });
  };

  const openProfileCard = async (targetProfile, seatObj = null, seatNum = null) => {
    if (!targetProfile) return;
    setProfilePopup({ profile: targetProfile, seat: seatObj, seatNum });
    const { data: uc } = await supabase
      .from('user_charms')
      .select('charm_id')
      .eq('user_id', targetProfile.id);
    if (uc?.length) {
      const { data: defs } = await supabase
        .from('charms')
        .select('*')
        .in('id', uc.map((c) => c.charm_id));
      setPopupCharms(defs || []);
    } else {
      setPopupCharms([]);
    }
  };

  const handleSeatTap = async (seatNum) => {
    const existing = seatsByNumber[seatNum];

    if (existing?.user_id) {
      const occupant = profilesMap[existing.user_id] || { id: existing.user_id, display_name: 'Member' };
      openProfileCard(occupant, existing, seatNum);
      return;
    }

    if (isHost && seatNum !== 0) {
      setSeatActionSheet({ seatNum, seat: existing || null });
      return;
    }

    if (seatNum === 0 && !isHost) {
      showToast('Only the Room Host can take the Host seat', 'warn');
      return;
    }

    if (existing?.is_locked) {
      showToast('This seat is closed by the Host', 'warn');
      return;
    }

    await claimSeat(seatNum);
  };

  const claimSeat = async (seatNum) => {
    const existing = seatsByNumber[seatNum];
    if (mySeat) {
      await supabase.from('room_seats').update({ user_id: null, is_muted: true }).eq('id', mySeat.id);
    }

    if (existing) {
      const { error } = await supabase
        .from('room_seats')
        .update({ user_id: myId, is_muted: false, is_locked: false })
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

    if (voiceAdapter?.setMicEnabled) await voiceAdapter.setMicEnabled(true);
    setSeatActionSheet(null);
    fetchSeats();
  };

  const handleLeaveSeat = async () => {
    if (!mySeat) return;
    await supabase.from('room_seats').update({ user_id: null, is_muted: true }).eq('id', mySeat.id);
    if (voiceAdapter?.setMicEnabled) await voiceAdapter.setMicEnabled(false);
    fetchSeats();
  };

  const handleToggleMic = async () => {
    if (!mySeat) {
      const candidateSeats = isHost ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] : [1, 2, 3, 4, 5, 6, 7, 8, 9];
      const firstOpen = candidateSeats.find(
        (n) => !seatsByNumber[n]?.user_id && !seatsByNumber[n]?.is_locked
      );
      if (firstOpen !== undefined) await claimSeat(firstOpen);
      else showToast('All mics are currently occupied', 'warn');
      return;
    }

    const nextMuted = !mySeat.is_muted;
    const { error } = await supabase.from('room_seats').update({ is_muted: nextMuted }).eq('id', mySeat.id);
    if (error) {
      showToast(error.message, 'error');
      return;
    }
    if (voiceAdapter?.setMicEnabled) await voiceAdapter.setMicEnabled(!nextMuted);
    fetchSeats();
  };

  const handleHostSeatOp = async (op, seatObj, seatNum) => {
    if (!isHost) return;
    if (op === 'take') {
      await claimSeat(seatNum);
      return;
    }
    if (op === 'toggle_lock') {
      if (seatObj) {
        await supabase
          .from('room_seats')
          .update({ user_id: null, is_muted: true, is_locked: !seatObj.is_locked })
          .eq('id', seatObj.id);
      } else {
        await supabase.from('room_seats').insert({
          room_id: roomId,
          [SCHEMA.seatCol]: seatNum,
          user_id: null,
          is_muted: true,
          is_locked: true,
        });
      }
      showToast('Operation successful', 'success');
    } else if (op === 'mute' && seatObj) {
      await supabase.from('room_seats').update({ is_muted: !seatObj.is_muted }).eq('id', seatObj.id);
      showToast('Operation successful', 'success');
    } else if (op === 'kick' && seatObj) {
      await supabase.from('room_seats').update({ user_id: null, is_muted: true }).eq('id', seatObj.id);
      showToast('Moved user off mic');
    } else if (op === 'invite') {
      navigator.clipboard?.writeText(window.location.href).catch(() => {});
      showToast('Room invite link copied!');
    }
    setSeatActionSheet(null);
    setProfilePopup(null);
    fetchSeats();
  };

  const confirmModeSwitch = async (nextMode) => {
    setPendingModeSwitch(null);
    setShowGridMenu(false);

    await supabase.from('room_seats').update({ user_id: null, is_muted: true }).eq('room_id', roomId);
    await supabase.from('rooms').update({ room_mode: nextMode }).eq('id', roomId);

    setRoomMode(nextMode);
    if (channelRef.current) {
      await channelRef.current.send({
        type: 'broadcast',
        event: 'mode_change',
        payload: { mode: nextMode },
      });
    }
    await postSystemNote(`Owner changed the mode to ${nextMode.toUpperCase()}`);
    if (nextMode === 'video' && !videoId) setShowVideoPicker(true);
    fetchSeats();
  };

  const handleAddYouTubeVideo = async (e) => {
    e.preventDefault();
    const parsedId = extractYouTubeId(videoUrlInput);
    if (!parsedId) {
      showToast('Paste a valid YouTube link (youtube.com or youtu.be)', 'error');
      return;
    }

    setVideoId(parsedId);
    setVideoTitle('YouTube Watch Party');
    setShowVideoPicker(false);
    setVideoUrlInput('');

    await supabase
      .from('rooms')
      .update({ active_video_id: parsedId, active_video_title: 'YouTube Watch Party' })
      .eq('id', roomId);

    if (channelRef.current) {
      await channelRef.current.send({
        type: 'broadcast',
        event: 'video_sync',
        payload: { videoId: parsedId, title: 'YouTube Watch Party' },
      });
    }
    showToast('Added Successfully!', 'success');
  };

  const handleSendChat = async (e) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text || !roomId || !myId) return;
    setChatInput('');
    setShowEmojiBar(false);
    const { error } = await supabase.from('room_messages').insert({
      room_id: roomId,
      [SCHEMA.msgUserCol]: myId,
      [SCHEMA.msgCol]: text,
    });
    if (error) {
      showToast(error.message, 'error');
      setChatInput(text);
    } else {
      setTaskDone((t) => ({ ...t, msg: true }));
      awardRoomExp(roomId, 'message', 5, `msg_${myId}_${Math.floor(Date.now() / 60000)}`);
    }
  };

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

      const receiver = profilesMap[giftRecipientId];
      const receiverName = receiver?.display_name || 'Member';
      const payload = {
        senderName: profile?.display_name || 'Member',
        receiverName,
        giftName: selectedGift.name,
        giftEmoji: selectedGift.icon_emoji,
        badgeColor: selectedGift.badge_color,
        quantity: giftQty,
        charmAdded: data?.charm_added || selectedGift.charm_value * giftQty,
        effectType: selectedGift.effect_type,
        animationUrl: selectedGift.animation_url,
        durationMs: selectedGift.duration_ms,
      };

      if (channelRef.current) {
        await channelRef.current.send({ type: 'broadcast', event: 'gift_effect', payload });
      }
      triggerGiftFx(payload);

      await supabase.from('room_messages').insert({
        room_id: roomId,
        [SCHEMA.msgUserCol]: myId,
        [SCHEMA.msgCol]: `🎁 ${selectedGift.name} ×${giftQty} ${selectedGift.icon_emoji} to ${receiverName} • Receiver's Charm +${payload.charmAdded}`,
      });

      if (onProfileUpdated && data) {
        onProfileUpdated({ coins: data.sender_coins, level: data.sender_level });
      }
      setTaskDone((t) => ({ ...t, gift: true }));
      fetchLeaderboard();
      hydrateProfiles([giftRecipientId, myId]);
      setShowGiftDrawer(false);
    } finally {
      setSendingGift(false);
    }
  };

  const handleClaimTreasure = async (box) => {
    if (claimingBox || claimedBoxes[box.idx]) return;
    setClaimingBox(box.idx);
    try {
      const { data, error } = await supabase.rpc('claim_treasure_box', { p_box_index: box.idx });
      if (error) {
        showToast(error.message, 'error');
        return;
      }
      setClaimedBoxes((prev) => ({ ...prev, [box.idx]: true }));
      if (onProfileUpdated && data?.new_balance !== undefined) {
        onProfileUpdated({ coins: data.new_balance, level: data.new_level || profile?.level });
      }
      showToast(`Claimed Treasure Box #${box.idx}: +${data.coins_awarded} Coins!`, 'success');
    } finally {
      setClaimingBox(null);
    }
  };

  const handleToggleFollow = async (targetId) => {
    if (!targetId || targetId === myId) return;
    if (followingMap[targetId]) {
      await supabase.from('follows').delete().eq('follower_id', myId).eq('following_id', targetId);
      setFollowingMap((p) => ({ ...p, [targetId]: false }));
      showToast('Unfollowed');
    } else {
      const { error } = await supabase.from('follows').insert({ follower_id: myId, following_id: targetId });
      if (!error) {
        setFollowingMap((p) => ({ ...p, [targetId]: true }));
        setTaskDone((t) => ({ ...t, follow: true }));
        showToast('Following!', 'success');
      }
    }
  };

  const filteredGifts = useMemo(() => {
    if (giftTab === 'Gift') return gifts;
    if (giftTab === 'Luxury') return gifts.filter((g) => g.category === 'luxury' || g.category === 'limited');
    if (giftTab === 'Lucky') return gifts.filter((g) => g.category === 'lucky');
    if (giftTab === 'Special') return gifts.filter((g) => g.effect_type === 'fullscreen' || g.effect_type === 'burst');
    return gifts;
  }, [gifts, giftTab]);

  const renderMicPod = (seatNum, opts = {}) => {
    const { large = false, compact = false, labelOverride = null } = opts;
    const seat = seatsByNumber[seatNum];
    const occupant = seat?.user_id ? profilesMap[seat.user_id] : null;
    const isOccupied = Boolean(seat?.user_id);
    const isLocked = Boolean(seat?.is_locked);
    const isMuted = Boolean(seat?.is_muted);
    const isSpeaking =
      isOccupied && !isMuted && (voiceAdapter ? activeSpeakers.has(seat.user_id) : seat.user_id === myId);

    return (
      <button
        key={seatNum}
        className={`wp-pod ${large ? 'is-large' : ''} ${compact ? 'is-compact' : ''} ${
          isOccupied ? 'is-occupied' : isLocked ? 'is-locked' : ''
        }`}
        onClick={() => handleSeatTap(seatNum)}
      >
        <div className="wp-pod-ring-wrap">
          <div
            className={`wp-pod-circle ${getFrameClass(occupant?.active_frame_id)} ${
              isSpeaking ? 'is-speaking' : ''
            }`}
          >
            {seatNum === 0 && (
              <span className="wp-crown-pin">
                <Crown size={11} />
              </span>
            )}
            {isOccupied ? (
              occupant?.avatar_url ? (
                <img src={occupant.avatar_url} alt={occupant.display_name} className="wp-pod-img" />
              ) : (
                <div className="wp-pod-fallback">
                  {(occupant?.display_name || 'U').slice(0, 1).toUpperCase()}
                </div>
              )
            ) : (
              <div className="wp-pod-empty">
                {isLocked ? <Lock size={compact ? 12 : 16} /> : <Plus size={compact ? 14 : 18} />}
              </div>
            )}

            {isOccupied && (
              <span className={`wp-mic-badge ${isMuted ? 'muted' : 'live'}`}>
                {isMuted ? <MicOff size={9} /> : <Mic size={9} />}
              </span>
            )}
          </div>

          {isSpeaking && !compact && (
            <div className="wp-wave" aria-hidden="true">
              <span />
              <span />
              <span />
            </div>
          )}
        </div>

        {!compact && (
          <div className="wp-pod-name">
            {isOccupied
              ? occupant?.display_name || `User ${seatNum}`
              : labelOverride || (isLocked ? 'Closed' : seatNum === 0 ? 'Host' : `Seat ${seatNum}`)}
          </div>
        )}
      </button>
    );
  };

  const occupiedCount = seats.filter((s) => s.user_id).length;
  const totalGiftCost = (selectedGift?.coin_cost || 0) * giftQty;
  const bonusSeconds = (taskDone.follow ? 60 : 0) + (taskDone.gift ? 60 : 0) + (taskDone.msg ? 60 : 0);
  const effectiveWatchSeconds = secondsInRoom + bonusSeconds;

  return (
    <div className={`wp-room wp-mode-${roomMode}`}>
      <div className="wp-bg" aria-hidden="true">
        <div className="wp-neon-sign">LUNA CLUB</div>
        <div className="wp-glow wp-glow-a" />
        <div className="wp-glow wp-glow-b" />
      </div>

      {toast && <div className={`wp-toast wp-toast-${toast.type}`}>{toast.text}</div>}

      {/* Top Room Header */}
      <header className="wp-header">
        <div className="wp-room-info">
          <div className="wp-room-badge">
            <Radio size={15} />
          </div>
          <div className="wp-room-texts">
            <div className="wp-room-title">{roomTitle}</div>
            <div className="wp-room-sub">
              <span>{roomMode.charAt(0).toUpperCase() + roomMode.slice(1)}</span>
              <span>•</span>
              <span>ID: {roomCode}</span>
            </div>
          </div>
        </div>

        <div className="wp-header-right">
          <button
            className="wp-pill-btn wp-top-btn"
            onClick={() => {
              fetchLeaderboard();
              setShowLeaderboard(true);
            }}
            title="Top Supporters"
          >
            <Trophy size={14} />
            <span>{Math.max(onlineUsers.length, occupiedCount, 1)}</span>
          </button>

          {onMinimize && (
            <button className="wp-circle-btn" onClick={onMinimize} title="Minimize">
              <ChevronDown size={18} />
            </button>
          )}

          <button
            className="wp-circle-btn wp-exit-btn"
            onClick={async () => {
              if (mySeat) await handleLeaveSeat();
              onLeave?.();
            }}
            title="Exit Room"
          >
            <LogOut size={16} />
          </button>
        </div>
      </header>

      {/* Top Floating Gift Ticker */}
      {topTicker && (
        <div className="wp-gift-ticker">
          <span className="wp-ticker-emoji">{topTicker.giftEmoji}</span>
          <span className="wp-ticker-qty">×{topTicker.quantity}</span>
          <span className="wp-ticker-text">
            <strong>{topTicker.senderName}</strong> sent <strong>{topTicker.giftName}</strong> to{' '}
            <strong>{topTicker.receiverName}</strong>
          </span>
        </div>
      )}

      {/* MODE 1: NORMAL */}
      {roomMode === 'normal' && (
        <section className="wp-stage-normal">
          <div className="wp-top-duo">
            {renderMicPod(0, { large: true, labelOverride: 'Host' })}
            {renderMicPod(1, { large: true, labelOverride: 'Co-Host' })}
          </div>
          <div className="wp-grid-4">
            {[2, 3, 4, 5, 6, 7, 8, 9].map((n) => renderMicPod(n))}
          </div>
        </section>
      )}

      {/* MODE 2: ACQUAINT */}
      {roomMode === 'acquaint' && (
        <section className="wp-stage-acquaint">
          <div className="wp-acq-bar">
            <div className="wp-acq-steps">
              {ACQUAINT_STEPS.map((st, idx) => (
                <button
                  key={st}
                  className={`wp-acq-step ${acquaintStep === idx ? 'active' : ''}`}
                  onClick={() => isHost && setAcquaintStep(idx)}
                >
                  {st}
                </button>
              ))}
            </div>
            <button
              className="wp-acq-start"
              onClick={() => {
                if (occupiedCount < 2) {
                  showToast('Less than 2 on mic. Cannot start the game', 'warn');
                } else {
                  const next = (acquaintStep + 1) % ACQUAINT_STEPS.length;
                  setAcquaintStep(next);
                  showToast(`Moved to ${ACQUAINT_STEPS[next]} phase!`, 'success');
                }
              }}
            >
              Start
            </button>
          </div>

          <div className="wp-acq-arena">
            <div className="wp-acq-heart-glow">💜</div>
            <div className="wp-acq-grid">
              {[0, 1, 2, 3, 4, 5].map((n) => renderMicPod(n))}
            </div>
          </div>
        </section>
      )}

      {/* MODE 3: AUCTION */}
      {roomMode === 'auction' && (
        <section className="wp-stage-auction">
          <div className="wp-auc-tabs">
            <button
              className={`wp-auc-tab ${auctionTab === 'bidding' ? 'active' : ''}`}
              onClick={() => {
                setAuctionTab('bidding');
                postSystemNote('Owner switched the game to relationship bidding mode');
              }}
            >
              Bidding
            </button>
            <button
              className={`wp-auc-tab ${auctionTab === 'relationship' ? 'active' : ''}`}
              onClick={() => {
                setAuctionTab('relationship');
                postSystemNote('Owner switched the game to relationship advancement mode');
              }}
            >
              Relationship Advancement
            </button>
          </div>

          <div className="wp-auc-top">
            {renderMicPod(0, { labelOverride: 'Auctioneer' })}
            <div className="wp-auc-spotlight">
              {renderMicPod(1, { large: true, labelOverride: 'Empty' })}
              <span className="wp-auc-note">
                {auctionTab === 'bidding' ? 'Send gifts to bid' : 'Gift to advance bond'}
              </span>
            </div>
            <button
              className="wp-auc-meta-box"
              onClick={() => {
                fetchLeaderboard();
                setShowLeaderboard(true);
              }}
            >
              <Trophy size={15} />
              <span>TOP</span>
            </button>
          </div>

          <div className="wp-vip-capsule">
            <span className="wp-vip-label">👑 VIP</span>
            <div className="wp-vip-row">
              {[2, 3, 4].map((n) => renderMicPod(n))}
            </div>
          </div>

          <div className="wp-grid-5">
            {[5, 6, 7, 8, 9].map((n) => renderMicPod(n, { compact: true }))}
          </div>
        </section>
      )}

      {/* MODE 4: VIDEO WATCH-TOGETHER */}
      {roomMode === 'video' && (
        <section className="wp-stage-video">
          <div className="wp-video-box">
            {videoId ? (
              <>
                <iframe
                  className="wp-yt-iframe"
                  src={`https://www.youtube.com/embed/${videoId}?autoplay=1&rel=0`}
                  title={videoTitle || 'LUNA Watch Party'}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
                <button className="wp-change-video-btn" onClick={() => setShowVideoPicker(true)}>
                  <Youtube size={13} /> Change Video
                </button>
              </>
            ) : (
              <button className="wp-video-empty" onClick={() => setShowVideoPicker(true)}>
                <Youtube size={34} />
                <strong>Watch YouTube Together</strong>
                <span>Tap to paste a YouTube link for everyone in this room</span>
              </button>
            )}
          </div>

          <div className="wp-grid-5">
            {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => renderMicPod(n, { compact: true }))}
          </div>
        </section>
      )}

      {/* MODE 5: GAMES STAGE */}
      {roomMode === 'games' && (
        <section className="wp-stage-games">
          <div className="wp-game-mic-strip">
            {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => renderMicPod(n, { compact: true }))}
          </div>

          <div className="wp-game-board">
            <div className="wp-game-banner">
              <span className="wp-game-icon">{activeGame.emoji}</span>
              <div>
                <div className="wp-game-name">{activeGame.name}</div>
                <div className="wp-game-sub">{activeGame.tag} • Tap seats to join match</div>
              </div>
              <button className="wp-game-switch" onClick={() => setShowGridMenu(true)}>
                Switch
              </button>
            </div>

            <div className="wp-vs-arena">
              <div className="wp-table-slot">
                {seatsByNumber[0]?.user_id ? profilesMap[seatsByNumber[0].user_id]?.display_name : 'Empty'}
              </div>
              <div className="wp-table-slot">
                {seatsByNumber[1]?.user_id ? profilesMap[seatsByNumber[1].user_id]?.display_name : 'Empty'}
              </div>
              <div className="wp-vs-center">VS</div>
              <div className="wp-table-slot">
                {seatsByNumber[2]?.user_id ? profilesMap[seatsByNumber[2].user_id]?.display_name : 'Empty'}
              </div>
              <div className="wp-table-slot">
                {seatsByNumber[3]?.user_id ? profilesMap[seatsByNumber[3].user_id]?.display_name : 'Empty'}
              </div>
            </div>

            <div className="wp-game-ctas">
              <button
                className="wp-btn-cyan"
                onClick={() => {
                  navigator.clipboard?.writeText(window.location.href).catch(() => {});
                  showToast('Game invite link copied!');
                }}
              >
                Invite Friends
              </button>
              <button
                className="wp-btn-gold"
                onClick={async () => {
                  if (!mySeat) await handleToggleMic();
                  setGameReady((r) => !r);
                  showToast(gameReady ? 'Unready' : 'You are Ready!', 'success');
                }}
              >
                {mySeat ? (gameReady ? 'Ready ✓' : 'Ready') : 'Sit Down'}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Floating Daily Treasure Box FAB */}
      <button
        className="wp-treasure-fab"
        onClick={() => setShowTreasureModal(true)}
        title="Daily Watch-Time Treasure Box"
      >
        <span className="wp-treasure-emoji">🎁</span>
        <span className="wp-treasure-timer">
          {effectiveWatchSeconds >= 60 ? 'Claim' : `${60 - effectiveWatchSeconds}s`}
        </span>
      </button>

      {/* Live Translucent Chat Feed */}
      <section className="wp-chat-zone">
        <div className="wp-chat-list">
          <div className="wp-system-note">
            🔔 system: Welcome to {roomTitle}! Be respectful, take a mic pod, watch videos, or send gifts.
          </div>

          {messages.map((msg) => {
            const authorId = msg[SCHEMA.msgUserCol];
            const author = profilesMap[authorId];
            const text = msg[SCHEMA.msgCol] || '';
            const isSystem = text.startsWith('🔔');
            const isGift = text.startsWith('🎁');

            if (isSystem) {
              return (
                <div key={msg.id} className="wp-system-note">
                  {text}
                </div>
              );
            }

            return (
              <div key={msg.id} className={`wp-chat-bubble ${isGift ? 'is-gift' : ''}`}>
                <button className="wp-chat-user" onClick={() => author && openProfileCard(author)}>
                  <span className="wp-chat-lvl">Lv.{author?.level || 1}</span>
                  <span>{author?.display_name || 'Member'}</span>
                </button>
                <span className="wp-chat-body">{text}</span>
              </div>
            );
          })}
          <div ref={chatEndRef} />
        </div>
      </section>

      {showEmojiBar && (
        <div className="wp-emoji-strip">
          {QUICK_EMOJIS.map((em) => (
            <button key={em} onClick={() => setChatInput((prev) => prev + em)}>
              {em}
            </button>
          ))}
        </div>
      )}

      {/* Bottom Dock */}
      <footer className="wp-dock">
        <button
          className={`wp-dock-icon ${speakerMuted ? 'is-off' : ''}`}
          onClick={() => setSpeakerMuted((v) => !v)}
          title="Speaker"
        >
          {speakerMuted ? <VolumeX size={18} /> : <Volume2 size={18} />}
        </button>

        <button
          className={`wp-dock-icon ${mySeat ? (mySeat.is_muted ? 'is-off' : 'is-live') : ''}`}
          onClick={handleToggleMic}
          title={mySeat ? (mySeat.is_muted ? 'Unmute Mic' : 'Mute Mic') : 'Join Mic'}
        >
          {mySeat && !mySeat.is_muted ? <Mic size={18} /> : <MicOff size={18} />}
        </button>

        <form className="wp-input-pill" onSubmit={handleSendChat}>
          <input
            type="text"
            placeholder="Type..."
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            maxLength={240}
          />
          {chatInput.trim() ? (
            <button type="submit" className="wp-send-mini">
              <Send size={14} />
            </button>
          ) : (
            <button
              type="button"
              className="wp-emoji-trigger"
              onClick={() => setShowEmojiBar((v) => !v)}
            >
              <Smile size={18} />
            </button>
          )}
        </form>

        <button className="wp-dock-gift" onClick={() => setShowGiftDrawer(true)} title="Gifts">
          <Gift size={19} />
        </button>

        <button
          className="wp-dock-icon"
          onClick={() => setShowGridMenu(true)}
          title="Room Modes & Tools"
        >
          <LayoutGrid size={18} />
        </button>
      </footer>

      {/* Fullscreen Luxury Gift Stage */}
      {activeFullscreenGift && (
        <div className="wp-fullscreen-fx" onClick={() => setActiveFullscreenGift(null)}>
          {activeFullscreenGift.animationUrl ? (
            <video
              src={activeFullscreenGift.animationUrl}
              autoPlay
              playsInline
              muted={!giftSoundsOn}
              className="wp-fx-video"
            />
          ) : (
            <div className="wp-fx-card">
              <div className="wp-fx-emoji">{activeFullscreenGift.giftEmoji}</div>
              <div className="wp-fx-title">{activeFullscreenGift.giftName}</div>
              <div className="wp-fx-sub">
                {activeFullscreenGift.senderName} → {activeFullscreenGift.receiverName} ×
                {activeFullscreenGift.quantity}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Room Modes & Functions Grid Sheet */}
      {showGridMenu && (
        <div className="wp-backdrop" onClick={() => setShowGridMenu(false)}>
          <div className="wp-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="wp-sheet-bar" />
            <div className="wp-sheet-section-title">Room mode</div>
            <div className="wp-mode-row">
              {ROOM_MODES.map((m) => {
                const Icon = m.icon;
                const isCurrent = roomMode === m.id;
                return (
                  <button
                    key={m.id}
                    className={`wp-mode-tile ${isCurrent ? 'active' : ''}`}
                    onClick={() => {
                      if (!isHost) {
                        showToast('Only the Room Host can switch modes', 'warn');
                        return;
                      }
                      if (isCurrent) {
                        setShowGridMenu(false);
                        return;
                      }
                      setPendingModeSwitch(m.id);
                    }}
                  >
                    <span className="wp-mode-icon" style={{ color: m.color }}>
                      <Icon size={22} />
                    </span>
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>

            {roomMode === 'games' && (
              <>
                <div className="wp-sheet-section-title">Please select a game</div>
                <div className="wp-mini-game-row">
                  {MINI_GAMES.map((g) => (
                    <button
                      key={g.id}
                      className={`wp-mini-game-card ${activeGame.id === g.id ? 'active' : ''}`}
                      onClick={() => {
                        setActiveGame(g);
                        setShowGridMenu(false);
                        showToast(`Selected ${g.name}`);
                      }}
                    >
                      <span className="wp-mini-game-emoji">{g.emoji}</span>
                      <span>{g.name}</span>
                    </button>
                  ))}
                </div>
              </>
            )}

            <div className="wp-sheet-section-title">Room function</div>
            <div className="wp-func-grid">
              <button
                onClick={() => {
                  navigator.clipboard?.writeText(window.location.href).catch(() => {});
              <button 
                onClick={() => { 
                  setShowGridMenu(false);
                  setShowRoomHub(true); }}>
  <Star size={19} />
  <span>Room Hub</span>
</button>    
                  showToast('Invite link copied!');
                  setShowGridMenu(false);
                }}
              >
                <Share2 size={19} />
                <span>Invite Friends</span>
              </button>
              <button
                onClick={() => {
                  setGiftSoundsOn((v) => !v);
                  showToast(giftSoundsOn ? 'Gift sounds muted' : 'Gift sounds on');
                }}
              >
                <Volume2 size={19} />
                <span>{giftSoundsOn ? 'Sounds On' : 'Sounds Off'}</span>
              </button>
              <button
                onClick={() => {
                  setShowGridMenu(false);
                  setShowVideoPicker(true);
                }}
              >
                <Youtube size={19} />
                <span>Watch Video</span>
              </button>
              <button
                onClick={() => {
                  setShowGridMenu(false);
                  setShowTreasureModal(true);
                }}
              >
                <Star size={19} />
                <span>Daily Tasks</span>
              </button>
              {mySeat && (
                <button
                  onClick={async () => {
                    await handleLeaveSeat();
                    setShowGridMenu(false);
                    showToast('Stepped down from mic');
                  }}
                >
                  <MicOff size={19} />
                  <span>Leave Mic</span>
                </button>
              )}
              <button
                onClick={() => {
                  showToast('Room reported to moderators');
                  setShowGridMenu(false);
                }}
              >
                <Flag size={19} />
                <span>Report</span>
              </button>
              <button
                onClick={async () => {
                  if (mySeat) await handleLeaveSeat();
                  onLeave?.();
                }}
              >
                <LogOut size={19} />
                <span>Exit Room</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mode Switch Confirmation Dialog */}
      {pendingModeSwitch && (
        <div className="wp-backdrop wp-center-modal" onClick={() => setPendingModeSwitch(null)}>
          <div className="wp-confirm-box" onClick={(e) => e.stopPropagation()}>
            <p>By switching the mode all the players using the mic will stand up. Switch it anyway?</p>
            <div className="wp-confirm-actions">
              <button className="wp-btn-ghost" onClick={() => setPendingModeSwitch(null)}>
                Cancel
              </button>
              <button className="wp-btn-cyan" onClick={() => confirmModeSwitch(pendingModeSwitch)}>
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}

      {/* YouTube Paste-Link Picker */}
      {showVideoPicker && (
        <div className="wp-backdrop" onClick={() => setShowVideoPicker(false)}>
          <div className="wp-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="wp-sheet-head">
              <div className="wp-sheet-title">
                <Youtube size={18} color="#EF4444" />
                <span>YouTube Watch Party</span>
              </div>
              <button className="wp-close-x" onClick={() => setShowVideoPicker(false)}>
                <X size={17} />
              </button>
            </div>

            <form className="wp-yt-form" onSubmit={handleAddYouTubeVideo}>
              <div className="wp-yt-input-row">
                <Link2 size={16} />
                <input
                  type="text"
                  placeholder="Paste YouTube link (youtube.com / youtu.be)..."
                  value={videoUrlInput}
                  onChange={(e) => setVideoUrlInput(e.target.value)}
                />
              </div>
              <button type="submit" className="wp-btn-pink-full">
                Play for Everyone in Room
              </button>
            </form>
          </div>
        </div>
      )}

      {/* 4-Column Gift Store Drawer */}
      {showGiftDrawer && (
        <div className="wp-backdrop" onClick={() => setShowGiftDrawer(false)}>
          <div className="wp-sheet wp-gift-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="wp-gift-tabs">
              {GIFT_TABS.map((t) => (
                <button
                  key={t}
                  className={`wp-gift-tab ${giftTab === t ? 'active' : ''}`}
                  onClick={() => setGiftTab(t)}
                >
                  {t}
                </button>
              ))}
              <button className="wp-close-x" onClick={() => setShowGiftDrawer(false)}>
                <X size={16} />
              </button>
            </div>

            <div className="wp-recip-strip">
              <span className="wp-recip-lbl">To:</span>
              {giftRecipients.length === 0 ? (
                <span className="wp-recip-warn">Wait for another player to join a seat</span>
              ) : (
                giftRecipients.map((r) => (
                  <button
                    key={r.userId}
                    className={`wp-recip-chip ${giftRecipientId === r.userId ? 'active' : ''}`}
                    onClick={() => setGiftRecipientId(r.userId)}
                  >
                    {r.profile?.display_name || 'Member'}
                  </button>
                ))
              )}
            </div>

            {selectedGift && (
              <div className="wp-gift-perk-line">
                Charm +{selectedGift.charm_value * giftQty} • Receiver Coin Return{' '}
                {Math.round((selectedGift.return_rate || 0.3) * 100)}%
              </div>
            )}

            <div className="wp-gift-grid-4">
              {filteredGifts.map((g) => (
                <button
                  key={g.id}
                  className={`wp-gift-cell ${selectedGift?.id === g.id ? 'selected' : ''}`}
                  onClick={() => setSelectedGift(g)}
                >
                  {g.category !== 'classic' && (
                    <span className={`wp-ribbon wp-ribbon-${g.category}`}>
                      {g.category === 'lucky' ? 'Lucky' : g.category === 'luxury' ? 'Luxury' : 'Limited'}
                    </span>
                  )}
                  <div className="wp-gift-emoji">{g.icon_emoji}</div>
                  <div className="wp-gift-label">{g.name}</div>
                  <div className="wp-gift-cost">
                    <Coins size={10} /> {g.coin_cost.toLocaleString()}
                  </div>
                </button>
              ))}
            </div>

            <div className="wp-gift-bar">
              <div className="wp-wallet-chip">
                <Coins size={14} />
                <span>{(profile?.coins ?? 0).toLocaleString()}</span>
              </div>

              <div className="wp-qty-pills">
                {GIFT_QTYS.map((q) => (
                  <button
                    key={q}
                    className={giftQty === q ? 'active' : ''}
                    onClick={() => setGiftQty(q)}
                  >
                    {q}
                  </button>
                ))}
              </div>

              <button
                className="wp-send-pink"
                disabled={
                  !selectedGift ||
                  !giftRecipientId ||
                  sendingGift ||
                  (profile?.coins ?? 0) < totalGiftCost
                }
                onClick={handleSendGift}
              >
                {sendingGift ? '...' : 'Send'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Daily Task & 8 Treasure Boxes Modal */}
      {showTreasureModal && (
        <div className="wp-backdrop" onClick={() => setShowTreasureModal(false)}>
          <div className="wp-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="wp-sheet-head">
              <div className="wp-sheet-title">
                <Sparkles size={18} color="#FACC15" />
                <span>Daily Task</span>
              </div>
              <button className="wp-close-x" onClick={() => setShowTreasureModal(false)}>
                <X size={16} />
              </button>
            </div>

            <p className="wp-treasure-sub">
              Watching for some time in the Voice Room opens Treasure Boxes. Each task cuts countdown by 1 minute!
            </p>

            <div className="wp-box-grid">
              {TREASURE_BOXES.map((box) => {
                const claimed = Boolean(claimedBoxes[box.idx]);
                const needSec = box.minutes * 60;
                const ready = effectiveWatchSeconds >= needSec;
                const remain = Math.max(0, needSec - effectiveWatchSeconds);
                const mm = String(Math.floor(remain / 60)).padStart(2, '0');
                const ss = String(remain % 60).padStart(2, '0');

                return (
                  <div key={box.idx} className={`wp-box-card ${ready && !claimed ? 'is-ready' : ''}`}>
                    <div className="wp-box-chest">{claimed ? '✅' : box.vip ? '👑' : '🧰'}</div>
                    <div className="wp-box-coins">+{box.reward} 🪙</div>
                    <button
                      className={`wp-box-btn ${claimed ? 'done' : ready ? 'claim' : ''}`}
                      disabled={claimed || !ready || claimingBox === box.idx}
                      onClick={() => handleClaimTreasure(box)}
                    >
                      {claimed ? 'Done' : ready ? 'Claim' : `${mm}:${ss}`}
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="wp-task-list">
              <div className="wp-task-row">
                <span>⭐ Follow a Host or Player</span>
                <button
                  className={taskDone.follow ? 'is-done' : ''}
                  onClick={() => {
                    if (!taskDone.follow && hostId && hostId !== myId) handleToggleFollow(hostId);
                    else setTaskDone((t) => ({ ...t, follow: true }));
                  }}
                >
                  {taskDone.follow ? 'Done' : 'Go'}
                </button>
              </div>
              <div className="wp-task-row">
                <span>🎁 Send Gift for One Time</span>
                <button
                  className={taskDone.gift ? 'is-done' : ''}
                  onClick={() => {
                    setShowTreasureModal(false);
                    setShowGiftDrawer(true);
                  }}
                >
                  {taskDone.gift ? 'Done' : 'Go'}
                </button>
              </div>
              <div className="wp-task-row">
                <span>💬 Send Message for One Time</span>
                <button
                  className={taskDone.msg ? 'is-done' : ''}
                  onClick={() => setShowTreasureModal(false)}
                >
                  {taskDone.msg ? 'Done' : 'Go'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Host Empty Seat Action Sheet */}
      {seatActionSheet && (
        <div className="wp-backdrop" onClick={() => setSeatActionSheet(null)}>
          <div className="wp-action-sheet" onClick={(e) => e.stopPropagation()}>
            <button onClick={() => handleHostSeatOp('take', seatActionSheet.seat, seatActionSheet.seatNum)}>
              Take Seat #{seatActionSheet.seatNum}
            </button>
            <button onClick={() => handleHostSeatOp('toggle_lock', seatActionSheet.seat, seatActionSheet.seatNum)}>
              {seatActionSheet.seat?.is_locked ? 'Open Seat' : 'Close Seat'}
            </button>
            <button onClick={() => handleHostSeatOp('invite', seatActionSheet.seat, seatActionSheet.seatNum)}>
              Invite
            </button>
            <button className="wp-cancel-row" onClick={() => setSeatActionSheet(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Rich Profile Popup Card */}
      {profilePopup && (
        <div className="wp-backdrop wp-center-modal" onClick={() => setProfilePopup(null)}>
          <div className="wp-profile-card" onClick={(e) => e.stopPropagation()}>
            <div className="wp-profile-banner">
              <button className="wp-close-x wp-card-x" onClick={() => setProfilePopup(null)}>
                <X size={16} />
              </button>
              <div className="wp-banner-badges">
                <span>Lv.{profilePopup.profile?.level || 1}</span>
                <span>🔥 {formatCompact(profilePopup.profile?.charm || 0)}</span>
              </div>
            </div>

            <div className="wp-profile-body">
              <div className="wp-profile-row">
                <div className={`wp-pop-avatar ${getFrameClass(profilePopup.profile?.active_frame_id)}`}>
                  {profilePopup.profile?.avatar_url ? (
                    <img src={profilePopup.profile.avatar_url} alt={profilePopup.profile.display_name} />
                  ) : (
                    <span>{(profilePopup.profile?.display_name || 'U').slice(0, 1).toUpperCase()}</span>
                  )}
                </div>

                <div className="wp-pop-meta">
                  <h3>{profilePopup.profile?.display_name || 'LUNA Player'}</h3>
                  <button
                    className="wp-id-copy"
                    onClick={() => {
                      navigator.clipboard?.writeText(profilePopup.profile?.user_code || '').catch(() => {});
                      setCopiedId(true);
                      setTimeout(() => setCopiedId(false), 1500);
                    }}
                  >
                    <span>ID: {profilePopup.profile?.user_code || 'LUNA'}</span>
                    {copiedId ? <Check size={12} /> : <Copy size={12} />}
                  </button>
                </div>
              </div>

              {popupCharms.length > 0 && (
                <div className="wp-pop-charm-row">
                  {popupCharms.slice(0, 4).map((c) => (
                    <span key={c.id} className="wp-charm-pill">
                      {c.icon_emoji} {c.name}
                    </span>
                  ))}
                </div>
              )}

              {profilePopup.profile?.id !== myId && (
                <div className="wp-pop-circle-actions">
                  <button
                    className="wp-pop-btn-blue"
                    onClick={() => handleToggleFollow(profilePopup.profile.id)}
                  >
                    {followingMap[profilePopup.profile.id] ? <UserCheck size={19} /> : <UserPlus size={19} />}
                    <span>{followingMap[profilePopup.profile.id] ? 'Following' : 'Follow'}</span>
                  </button>
                  <button
                    className="wp-pop-btn-pink"
                    onClick={() => {
                      setGiftRecipientId(profilePopup.profile.id);
                      setProfilePopup(null);
                      setShowGiftDrawer(true);
                    }}
                  >
                    <Gift size={19} />
                    <span>Send Gift</span>
                  </button>
                </div>
              )}

              {isHost && profilePopup.seat && profilePopup.profile?.id !== myId && (
                <div className="wp-host-strip">
                  <button onClick={() => handleHostSeatOp('mute', profilePopup.seat, profilePopup.seatNum)}>
                    {profilePopup.seat.is_muted ? 'Unmute' : 'Mute'}
                  </button>
                  <button onClick={() => handleHostSeatOp('kick', profilePopup.seat, profilePopup.seatNum)}>
                    Move Off Mic
                  </button>
                  <button onClick={() => handleHostSeatOp('toggle_lock', profilePopup.seat, profilePopup.seatNum)}>
                    Close Seat
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Room Top Supporters Leaderboard */}
      {showLeaderboard && (
        <div className="wp-backdrop" onClick={() => setShowLeaderboard(false)}>
          <div className="wp-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="wp-sheet-head">
              <div className="wp-sheet-title">
                <Trophy size={18} color="#FACC15" />
                <span>Room Top Supporters</span>
              </div>
              <button className="wp-close-x" onClick={() => setShowLeaderboard(false)}>
                <X size={16} />
              </button>
            </div>

            {leaderboardRows.length === 0 ? (
              <div className="wp-lb-empty">No gifts sent in this room yet. Be the first #1 supporter!</div>
            ) : (
              <div className="wp-lb-list">
                {leaderboardRows.map((row, idx) => {
                  const p = profilesMap[row.userId];
                  return (
                    <div key={row.userId} className="wp-lb-row">
                      <span className={`wp-lb-rank r-${idx + 1}`}>#{idx + 1}</span>
                      <div className="wp-lb-name">{p?.display_name || 'Member'}</div>
                      <div className="wp-lb-coins">🪙 {row.totalCoins.toLocaleString()}</div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
 )}

      {showRoomHub && (
        <RoomManagementHub
          roomId={roomId}
          myId={myId}
          isOwner={isHost}
          onClose={() => setShowRoomHub(false)}
          onRoomUpdated={() => fetchSeats()}
          onToast={showToast}
          a11y={a11y}
          onUpdateA11y={setA11y}
        />
      )}
    </div>
  );
} 
</div>
  );
}
