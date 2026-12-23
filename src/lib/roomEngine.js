import { supabase } from './supabase';

export const ROOM_TYPES = [
  { id: 'public', label: 'Public Room' },
  { id: 'private', label: 'Private Room' },
  { id: 'password', label: 'Password-Protected' },
  { id: 'invite_only', label: 'Invitation-Only' },
  { id: 'friends_only', label: 'Friends-Only' },
  { id: 'event', label: 'Event Room' },
  { id: 'game', label: 'Game Room' },
  { id: 'music', label: 'Music & Singing' },
  { id: 'competition', label: 'Competition Room' },
  { id: 'temporary', label: 'Temporary Room' },
  { id: 'official', label: 'Official / Featured' },
];

export const ROOM_THEMES = {
  midnight: {
    name: 'Midnight Nebula',
    bg: 'radial-gradient(circle at 20% 0%, #2b1d52 0%, #101325 55%, #090b14 100%)',
    accent: '#8b5cf6',
  },
  royal: {
    name: 'Royal Gold',
    bg: 'radial-gradient(circle at 80% 0%, #432b12 0%, #18141c 55%, #0c0a0f 100%)',
    accent: '#f59e0b',
  },
  ocean: {
    name: 'Deep Aurora',
    bg: 'radial-gradient(circle at 50% 0%, #0e3a4c 0%, #0d1829 58%, #070c16 100%)',
    accent: '#06b6d4',
  },
  crimson: {
    name: 'Crimson Stage',
    bg: 'radial-gradient(circle at 30% 0%, #4a1428 0%, #190e1c 55%, #0b0710 100%)',
    accent: '#f43f5e',
  },
};

// Paste your 6-second 1080x1920 Cloudflare R2 / Supabase Storage video URL into videoUrl anytime!
export const GIFT_CATALOG = [
  { id: 'rose', name: 'Rose', emoji: '🌹', cost: 500, fullscreen: false, videoUrl: '', defaultMsg: 'A rose for your vibe!' },
  { id: 'heart', name: 'Fire Heart', emoji: '❤️‍🔥', cost: 2000, fullscreen: false, videoUrl: '', defaultMsg: 'Pure heat on stage!' },
  { id: 'mic_star', name: 'Golden Mic', emoji: '🎤', cost: 5000, fullscreen: false, videoUrl: '', defaultMsg: 'Own the stage tonight!' },
  { id: 'crown', name: 'Royal Crown', emoji: '👑', cost: 15000, fullscreen: true, videoUrl: '', defaultMsg: 'All hail the room royalty!' },
  { id: 'supercar', name: 'Neon Bike', emoji: '🏍️', cost: 50000, fullscreen: true, videoUrl: '', defaultMsg: 'Zero-limit neon arrival!' },
  { id: 'phoenix', name: 'Aura Phoenix', emoji: '🔥', cost: 100000, fullscreen: true, videoUrl: '', defaultMsg: 'Unmatched aura awakening!' },
  { id: 'dragon', name: 'Void Dragon', emoji: '🐉', cost: 250000, fullscreen: true, videoUrl: '', defaultMsg: 'The whole room bows!' },
  { id: 'palace', name: 'Dream Palace', emoji: '🏰', cost: 300000, fullscreen: true, videoUrl: '', defaultMsg: 'A palace built for legends!' },
];

export const ROLE_META = {
  owner: { label: 'Owner', color: '#f59e0b', rank: 5 },
  co_owner: { label: 'Co-Owner', color: '#ec4899', rank: 4 },
  admin: { label: 'Admin', color: '#8b5cf6', rank: 3 },
  moderator: { label: 'Mod', color: '#06b6d4', rank: 2 },
  member: { label: 'Member', color: '#94a3b8', rank: 1 },
  guest: { label: 'Guest', color: '#64748b', rank: 0 },
};

export const ALL_PERMISSIONS = [
  { key: 'edit_room', label: 'Edit Room Info & Settings' },
  { key: 'approve_mic', label: 'Approve / Reject Mic Requests' },
  { key: 'lock_seats', label: 'Lock / Unlock Mic Seats' },
  { key: 'mute_members', label: 'Mute / Unmute Members' },
  { key: 'remove_members', label: 'Kick From Mic Seats' },
  { key: 'ban_members', label: 'Ban / Unban Members' },
  { key: 'manage_chat', label: 'Delete & Pin Chat Messages' },
  { key: 'send_announcements', label: 'Send Staff Announcements' },
  { key: 'appoint_moderators', label: 'Promote / Demote Staff' },
  { key: 'manage_games', label: 'Manage Room Games & PK' },
  { key: 'manage_events', label: 'Manage Room Events' },
  { key: 'view_analytics', label: 'View Room Analytics & Logs' },
  { key: 'emergency_controls', label: 'Emergency Lockdowns' },
];

const DEFAULT_ROLE_PERMS = {
  co_owner: [
    'edit_room', 'manage_members', 'approve_mic', 'lock_seats',
    'mute_members', 'remove_members', 'ban_members', 'manage_chat',
    'send_announcements', 'manage_games', 'manage_events',
    'appoint_moderators', 'view_analytics', 'emergency_controls',
  ],
  admin: [
    'manage_members', 'approve_mic', 'lock_seats', 'mute_members',
    'remove_members', 'manage_chat', 'send_announcements', 'manage_games',
  ],
  moderator: ['approve_mic', 'mute_members', 'remove_members', 'manage_chat'],
  member: [],
  guest: [],
};

export function hasClientPermission(member, room, perm) {
  if (!room || !member) return false;
  if (room.owner_id === member.user_id || member.role === 'owner') return true;

  if (
    room.owner_absence_enabled &&
    room.deputy_owner_id === member.user_id &&
    (!room.absence_expires_at || new Date(room.absence_expires_at) > new Date()) &&
    !['delete_room', 'transfer_ownership'].includes(perm) &&
    room.absence_permissions?.[perm] === true
  ) {
    return true;
  }

  if (member.is_banned) return false;

  const expired = member.role_expires_at && new Date(member.role_expires_at) <= new Date();
  const effectiveRole = expired ? 'member' : member.role;

  if (
    member.custom_permissions &&
    Object.prototype.hasOwnProperty.call(member.custom_permissions, perm) &&
    !['delete_room', 'transfer_ownership'].includes(perm)
  ) {
    return Boolean(member.custom_permissions[perm]);
  }

  return (DEFAULT_ROLE_PERMS[effectiveRole] || []).includes(perm);
}

export function resolveProfileName(profile, userId) {
  if (!profile) return `User-${String(userId || '').slice(0, 5)}`;
  return (
    profile.display_name ||
    profile.username ||
    profile.full_name ||
    profile.name ||
    `User-${String(userId || '').slice(0, 5)}`
  );
}

export function resolveAvatar(profile) {
  return profile?.avatar_url || profile?.photo_url || profile?.avatar || '';
}

export async function createVoiceRoom(userId, payload) {
  const { data: room, error } = await supabase
    .from('rooms')
    .insert({
      name: payload.name?.trim() || 'Luna Voice Room',
      description: payload.description || '',
      category: payload.category || 'Social',
      language: payload.language || 'English',
      room_type: payload.room_type || 'public',
      visibility: ['private', 'password', 'invite_only', 'friends_only'].includes(payload.room_type)
        ? 'private'
        : 'public',
      password_hash: payload.password || null,
      seat_count: Number(payload.seat_count) || 8,
      background_theme: payload.background_theme || 'midnight',
      welcome_message: payload.welcome_message || 'Welcome to the room!',
      owner_id: userId,
    })
    .select('*')
    .single();

  if (error) throw error;

  await supabase.from('room_members').upsert(
    { room_id: room.id, user_id: userId, role: 'owner' },
    { onConflict: 'room_id,user_id' }
  );

  await supabase.rpc('luna_init_room_seats', { p_room_id: room.id, p_count: room.seat_count });
  return room;
}

export async function listActiveRooms() {
  const { data, error } = await supabase
    .from('rooms')
    .select('*')
    .eq('is_closed', false)
    .order('created_at', { ascending: false })
    .limit(30);
  if (error) throw error;
  return data || [];
}

export async function initRoomSession(roomId, userId) {
  const { data: room, error } = await supabase
    .from('rooms')
    .select('id, owner_id, seat_count')
    .eq('id', roomId)
    .single();
  if (error) throw error;

  await supabase.rpc('luna_init_room_seats', {
    p_room_id: roomId,
    p_count: room.seat_count || 8,
  });

  if (userId) {
    const initialRole = room.owner_id === userId ? 'owner' : 'member';
    const { error: memErr } = await supabase
      .from('room_members')
      .upsert(
        { room_id: roomId, user_id: userId, role: initialRole, last_active_at: new Date().toISOString() },
        { onConflict: 'room_id,user_id', ignoreDuplicates: true }
      );
    if (memErr && memErr.code !== '23505') {
      console.warn('Membership init warning:', memErr.message);
    }
  }

  const { data: levels } = await supabase
    .from('room_levels')
    .select('*')
    .order('level', { ascending: true });

  return levels || [];
}

// Pure READ-ONLY fetch — zero Realtime loops
export async function fetchRoomBundle(roomId, currentUserId, cachedLevels = null) {
  const [
    roomRes,
    seatsRes,
    membersRes,
    requestsRes,
    messagesRes,
    levelsRes,
    auditRes,
    followRes,
    favRes,
    packetsRes,
    proposalsRes,
    pkRes,
    invRes,
  ] = await Promise.all([
    supabase.from('rooms').select('*').eq('id', roomId).single(),
    supabase.from('room_seats').select('*').eq('room_id', roomId).order('seat_number', { ascending: true }),
    supabase.from('room_members').select('*').eq('room_id', roomId).order('joined_at', { ascending: true }),
    supabase.from('mic_requests').select('*').eq('room_id', roomId).eq('status', 'pending').order('is_priority', { ascending: false }).order('created_at', { ascending: true }),
    supabase.from('room_messages').select('*').eq('room_id', roomId).eq('is_deleted', false).order('created_at', { ascending: false }).limit(60),
    cachedLevels ? Promise.resolve({ data: cachedLevels }) : supabase.from('room_levels').select('*').order('level', { ascending: true }),
    supabase.from('room_audit_logs').select('*').eq('room_id', roomId).order('created_at', { ascending: false }).limit(30),
    currentUserId
      ? supabase.from('room_followers').select('room_id').eq('room_id', roomId).eq('user_id', currentUserId).maybeSingle()
      : Promise.resolve({ data: null }),
    currentUserId
      ? supabase.from('room_favourites').select('room_id').eq('room_id', roomId).eq('user_id', currentUserId).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from('room_red_packets').select('*').eq('room_id', roomId).eq('status', 'active').gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(5),
    supabase.from('room_proposals').select('*').eq('room_id', roomId).eq('status', 'pending').order('created_at', { ascending: false }).limit(5),
    supabase.from('room_pk_matches').select('*').eq('room_id', roomId).eq('status', 'active').order('created_at', { ascending: false }).limit(1).maybeSingle(),
    currentUserId
      ? supabase.from('user_inventory').select('*').eq('user_id', currentUserId).gt('quantity', 0)
      : Promise.resolve({ data: [] }),
  ]);

  if (roomRes.error) throw roomRes.error;
  const room = roomRes.data;

  const userIds = new Set();
  if (currentUserId) userIds.add(currentUserId);
  if (room.owner_id) userIds.add(room.owner_id);
  (membersRes.data || []).forEach((m) => userIds.add(m.user_id));
  (seatsRes.data || []).forEach((s) => s.user_id && userIds.add(s.user_id));
  (requestsRes.data || []).forEach((r) => userIds.add(r.user_id));
  (messagesRes.data || []).forEach((m) => m.user_id && userIds.add(m.user_id));
  (packetsRes.data || []).forEach((p) => userIds.add(p.sender_id));
  (proposalsRes.data || []).forEach((p) => {
    userIds.add(p.proposer_id);
    userIds.add(p.target_id);
  });
  (auditRes.data || []).forEach((a) => {
    if (a.actor_id) userIds.add(a.actor_id);
    if (a.target_user_id) userIds.add(a.target_user_id);
  });

  const profilesMap = {};
  if (userIds.size > 0) {
    const { data: profiles } = await supabase
      .from('profiles')
      .select('*')
      .in('id', Array.from(userIds));
    (profiles || []).forEach((p) => {
      profilesMap[p.id] = p;
    });
  }

  return {
    room,
    seats: seatsRes.data || [],
    members: membersRes.data || [],
    micRequests: requestsRes.data || [],
    messages: (messagesRes.data || []).reverse(),
    levels: levelsRes.data || [],
    auditLogs: auditRes.data || [],
    redPackets: packetsRes.data || [],
    proposals: proposalsRes.data || [],
    activePk: pkRes.data || null,
    myInventory: invRes.data || [],
    profilesMap,
    isFollowing: Boolean(followRes.data),
    isFavourite: Boolean(favRes.data),
  };
}

export async function seatAction(roomId, seatNumber, action, targetUserId = null, reason = null) {
  const { data, error } = await supabase.rpc('luna_seat_action', {
    p_room_id: roomId,
    p_seat_number: seatNumber,
    p_action: action,
    p_target_user_id: targetUserId,
    p_reason: reason,
  });
  if (error) throw error;
  return data;
}

export async function sendRoomGift(roomId, receiverId, gift, qty = 1, receiverMessage = '') {
  const { data, error } = await supabase.rpc('luna_send_gift', {
    p_room_id: roomId,
    p_receiver_id: receiverId || null,
    p_gift_id: gift.id,
    p_gift_name: gift.name,
    p_gift_emoji: gift.emoji,
    p_cost: gift.cost,
    p_is_fullscreen: Boolean(gift.fullscreen),
    p_qty: qty,
    p_video_url: gift.videoUrl || null,
    p_receiver_message: receiverMessage || gift.defaultMsg || null,
  });
  if (error) throw error;
  return data;
}

export async function requestMic(roomId, userId, preferredSeat = null, isVip = false) {
  const { data: existing } = await supabase
    .from('mic_requests')
    .select('id')
    .eq('room_id', roomId)
    .eq('user_id', userId)
    .eq('status', 'pending')
    .maybeSingle();

  if (existing) return existing;

  const { data, error } = await supabase
    .from('mic_requests')
    .insert({
      room_id: roomId,
      user_id: userId,
      preferred_seat: preferredSeat,
      is_priority: isVip,
      status: 'pending',
    })
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function handleMicRequest(requestId, decision, seatNumber = null) {
  const { data, error } = await supabase.rpc('luna_handle_mic_request', {
    p_request_id: requestId,
    p_decision: decision,
    p_seat_number: seatNumber,
  });
  if (error) throw error;
  return data;
}

export async function sendRoomMessage(roomId, userId, content, options = {}) {
  const { data, error } = await supabase
    .from('room_messages')
    .insert({
      room_id: roomId,
      user_id: userId,
      message_type: options.messageType || 'chat',
      content: content.trim(),
      reply_to: options.replyTo || null,
      metadata: options.metadata || {},
    })
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function deleteRoomMessage(messageId) {
  const { error } = await supabase
    .from('room_messages')
    .update({ is_deleted: true })
    .eq('id', messageId);
  if (error) throw error;
}

export async function togglePinMessage(roomId, messageId, currentlyPinned) {
  if (!currentlyPinned) {
    await supabase.from('room_messages').update({ is_pinned: false }).eq('room_id', roomId);
  }
  const { error } = await supabase
    .from('room_messages')
    .update({ is_pinned: !currentlyPinned })
    .eq('id', messageId);
  if (error) throw error;
}

export async function manageMember(roomId, targetUserId, action, payload = {}) {
  const { data, error } = await supabase.rpc('luna_manage_member', {
    p_room_id: roomId,
    p_target_user_id: targetUserId,
    p_action: action,
    p_value: payload.value ?? null,
    p_permissions: payload.permissions ?? null,
    p_duration_minutes: payload.durationMinutes ?? null,
    p_reason: payload.reason ?? null,
  });
  if (error) throw error;
  return data;
}

export async function updateRoomSettings(roomId, updates) {
  const { data, error } = await supabase
    .from('rooms')
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq('id', roomId)
    .select('*')
    .single();
  if (error) throw error;

  if (updates.seat_count) {
    await supabase.rpc('luna_init_room_seats', {
      p_room_id: roomId,
      p_count: Number(updates.seat_count),
    });
  }
  return data;
}

export async function toggleFollowRoom(roomId, userId, currentlyFollowing) {
  if (currentlyFollowing) {
    await supabase.from('room_followers').delete().eq('room_id', roomId).eq('user_id', userId);
    return false;
  }
  await supabase.from('room_followers').upsert({ room_id: roomId, user_id: userId });
  return true;
}

export async function toggleFavouriteRoom(roomId, userId, currentlyFav) {
  if (currentlyFav) {
    await supabase.from('room_favourites').delete().eq('room_id', roomId).eq('user_id', userId);
    return false;
  }
  await supabase.from('room_favourites').upsert({ room_id: roomId, user_id: userId });
  return true;
}

export async function awardRoomXp(roomId, source, amount, activityRef = null) {
  const { data, error } = await supabase.rpc('luna_award_room_xp', {
    p_room_id: roomId,
    p_source: source,
    p_amount: amount,
    p_activity_ref: activityRef,
  });
  if (error) return { ok: false };
  return data;
}

export function subscribeToRoom(roomId, onChange) {
  let timer = null;
  const debounced = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      onChange();
    }, 350);
  };

  const channel = supabase
    .channel(`luna-room-${roomId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'rooms', filter: `id=eq.${roomId}` }, debounced)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'room_seats', filter: `room_id=eq.${roomId}` }, debounced)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'mic_requests', filter: `room_id=eq.${roomId}` }, debounced)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'room_messages', filter: `room_id=eq.${roomId}` }, debounced)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'room_members', filter: `room_id=eq.${roomId}` }, debounced)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'room_red_packets', filter: `room_id=eq.${roomId}` }, debounced)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'room_proposals', filter: `room_id=eq.${roomId}` }, debounced)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'room_pk_matches', filter: `room_id=eq.${roomId}` }, debounced)
    .subscribe();

  return () => {
    if (timer) clearTimeout(timer);
    supabase.removeChannel(channel);
  };
}
