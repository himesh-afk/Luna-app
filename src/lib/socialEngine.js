import { supabase } from './supabase';

async function hydrateProfiles(ids) {
  const unique = Array.from(new Set(ids.filter(Boolean)));
  const map = {};
  if (unique.length === 0) return map;
  const { data } = await supabase.from('profiles').select('*').in('id', unique);
  (data || []).forEach((p) => {
    map[p.id] = p;
  });
  return map;
}

// ============================================================================
// HOME & VOICE ROOMS HUB QUERIES
// ============================================================================

export async function fetchHomeV3Bundle(userId) {
  const [roomsRes, seatsRes, profilesRes, bondsRes, familiesRes, activityRes] = await Promise.all([
    supabase.from('rooms').select('*').eq('is_closed', false).order('room_level', { ascending: false }).limit(24),
    supabase.from('room_seats').select('room_id, user_id').not('user_id', 'is', null),
    supabase.from('profiles').select('*').order('user_xp', { ascending: false }).limit(20),
    supabase.from('room_bonds').select('*').order('bond_xp', { ascending: false }).limit(12),
    supabase.from('families').select('*').order('family_xp', { ascending: false }).limit(12),
    userId ? supabase.rpc('luna_get_daily_activity') : Promise.resolve({ data: null }),
  ]);

  const occupancy = {};
  const userActiveRoom = {};
  (seatsRes.data || []).forEach((s) => {
    occupancy[s.room_id] = (occupancy[s.room_id] || 0) + 1;
    if (s.user_id) userActiveRoom[s.user_id] = s.room_id;
  });

  const rooms = (roomsRes.data || []).map((r) => ({
    ...r,
    active_speakers: occupancy[r.id] || 0,
  }));

  const bondUserIds = [];
  (bondsRes.data || []).forEach((b) => {
    bondUserIds.push(b.user_a, b.user_b);
  });
  const bondProfiles = await hydrateProfiles(bondUserIds);

  return {
    rooms,
    leaders: profilesRes.data || [],
    bonds: bondsRes.data || [],
    bondProfiles,
    families: familiesRes.data || [],
    userActiveRoom,
    activity: activityRes.data || { score: 10, claimed_milestones: [], tasks: [] },
  };
}

export async function fetchRoomsWithOccupancy() {
  const [roomsRes, seatsRes] = await Promise.all([
    supabase.from('rooms').select('*').eq('is_closed', false).order('created_at', { ascending: false }).limit(40),
    supabase.from('room_seats').select('room_id, user_id').not('user_id', 'is', null),
  ]);
  if (roomsRes.error) throw roomsRes.error;

  const occupancy = {};
  (seatsRes.data || []).forEach((s) => {
    occupancy[s.room_id] = (occupancy[s.room_id] || 0) + 1;
  });

  return (roomsRes.data || []).map((r) => ({
    ...r,
    active_speakers: occupancy[r.id] || 0,
  }));
}

export async function claimActivityChest(milestone) {
  const { data, error } = await supabase.rpc('luna_claim_activity_chest', { p_milestone: milestone });
  if (error) throw error;
  return data;
}

// ============================================================================
// DISCOVER (MOMENTS + POLLS, BROADCASTS, CHURCH, FAMILY, NEARBY)
// ============================================================================

export async function fetchDiscoverBundle(userId) {
  const [
    momentsRes,
    likesRes,
    commentsRes,
    pollVotesRes,
    broadcastsRes,
    bondsRes,
    familiesRes,
    famMembersRes,
    nearbyRes,
    seatsRes,
  ] = await Promise.all([
    supabase.from('moments').select('*').order('created_at', { ascending: false }).limit(35),
    supabase.from('moment_likes').select('*').limit(300),
    supabase.from('moment_comments').select('*').order('created_at', { ascending: true }).limit(200),
    supabase.from('moment_poll_votes').select('*').limit(300),
    supabase.from('global_broadcasts').select('*').order('created_at', { ascending: false }).limit(20),
    supabase.from('room_bonds').select('*').order('created_at', { ascending: false }).limit(30),
    supabase.from('families').select('*').order('family_xp', { ascending: false }).limit(25),
    supabase.from('family_members').select('*'),
    supabase.from('profiles').select('*').order('last_seen_at', { ascending: false }).limit(30),
    supabase.from('room_seats').select('room_id, user_id').not('user_id', 'is', null),
  ]);

  const moments = (momentsRes.data || []).filter(
    (m) => m.visibility !== 'only_me' || m.user_id === userId
  );
  const likes = likesRes.data || [];
  const comments = commentsRes.data || [];
  const pollVotes = pollVotesRes.data || [];
  const broadcasts = broadcastsRes.data || [];
  const bonds = bondsRes.data || [];
  const families = familiesRes.data || [];
  const familyMembers = famMembersRes.data || [];
  const nearby = (nearbyRes.data || []).filter((p) => p.id !== userId);

  const userActiveRoom = {};
  (seatsRes.data || []).forEach((s) => {
    if (s.user_id) userActiveRoom[s.user_id] = s.room_id;
  });

  const ids = [];
  moments.forEach((m) => ids.push(m.user_id));
  likes.forEach((l) => ids.push(l.user_id));
  comments.forEach((c) => ids.push(c.user_id));
  broadcasts.forEach((b) => ids.push(b.user_id));
  bonds.forEach((b) => ids.push(b.user_a, b.user_b));
  families.forEach((f) => ids.push(f.owner_id));
  familyMembers.forEach((fm) => ids.push(fm.user_id));

  const profilesMap = await hydrateProfiles(ids);
  nearby.forEach((p) => {
    profilesMap[p.id] = p;
  });

  const myFamilyLink = familyMembers.find((fm) => fm.user_id === userId) || null;

  return {
    moments,
    likes,
    comments,
    pollVotes,
    broadcasts,
    bonds,
    families,
    familyMembers,
    myFamilyId: myFamilyLink?.family_id || null,
    nearby,
    userActiveRoom,
    profilesMap,
  };
}

export async function createMoment(content, imageUrl = '', visibility = 'public', pollOptions = null) {
  const { data, error } = await supabase.rpc('luna_create_moment', {
    p_content: content,
    p_image_url: imageUrl,
    p_visibility: visibility,
    p_poll_options: pollOptions,
  });
  if (error) throw error;
  return data;
}

export async function toggleMomentLike(momentId) {
  const { data, error } = await supabase.rpc('luna_toggle_moment_like', { p_moment_id: momentId });
  if (error) throw error;
  return data;
}

export async function voteMomentPoll(momentId, optionIndex) {
  const { data, error } = await supabase.rpc('luna_vote_moment_poll', {
    p_moment_id: momentId,
    p_option_index: optionIndex,
  });
  if (error) throw error;
  return data;
}

export async function addMomentComment(momentId, userId, content) {
  const { data, error } = await supabase
    .from('moment_comments')
    .insert({ moment_id: momentId, user_id: userId, content: content.trim() })
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function sendGlobalBroadcast(content, broadcastType = 'normal', scheduledFor = null) {
  const { data, error } = await supabase.rpc('luna_send_broadcast', {
    p_content: content,
    p_broadcast_type: broadcastType,
    p_scheduled_for: scheduledFor || null,
  });
  if (error) throw error;
  return data;
}

export async function createFamily(name, tag, emoji, description) {
  const { data, error } = await supabase.rpc('luna_create_family', {
    p_name: name,
    p_tag: tag,
    p_emoji: emoji,
    p_description: description,
  });
  if (error) throw error;
  return data;
}

export async function joinFamily(familyId) {
  const { data, error } = await supabase.rpc('luna_join_family', { p_family_id: familyId });
  if (error) throw error;
  return data;
}

export async function leaveFamily() {
  const { data, error } = await supabase.rpc('luna_leave_family');
  if (error) throw error;
  return data;
}

export async function claimFamilyGashapon(familyId) {
  const { data, error } = await supabase.rpc('luna_family_gashapon', { p_family_id: familyId });
  if (error) throw error;
  return data;
}

export async function divorceBond(bondId) {
  const { data, error } = await supabase.rpc('luna_divorce_bond', { p_bond_id: bondId });
  if (error) throw error;
  return data;
}

// ============================================================================
// CHATS (DMS, LIVE PRESENCE, FAMILY CHAT, GUARD/BFF & DM GIFTS)
// ============================================================================

export async function fetchConversations(userId) {
  const [msgsRes, seatsRes, famLinkRes] = await Promise.all([
    supabase
      .from('direct_messages')
      .select('*')
      .or(`sender_id.eq.${userId},receiver_id.eq.${userId}`)
      .order('created_at', { ascending: false })
      .limit(200),
    supabase.from('room_seats').select('room_id, user_id').not('user_id', 'is', null),
    supabase.from('family_members').select('family_id, role').eq('user_id', userId).maybeSingle(),
  ]);

  if (msgsRes.error) throw msgsRes.error;

  const userActiveRoom = {};
  (seatsRes.data || []).forEach((s) => {
    if (s.user_id) userActiveRoom[s.user_id] = s.room_id;
  });

  let myFamily = null;
  if (famLinkRes.data?.family_id) {
    const { data: fam } = await supabase
      .from('families')
      .select('*')
      .eq('id', famLinkRes.data.family_id)
      .maybeSingle();
    myFamily = fam || null;
  }

  const threadsMap = new Map();
  let totalUnread = 0;

  (msgsRes.data || []).forEach((m) => {
    const peerId = m.sender_id === userId ? m.receiver_id : m.sender_id;
    const isUnread = m.receiver_id === userId && !m.is_read;
    if (isUnread) totalUnread += 1;

    if (!threadsMap.has(peerId)) {
      threadsMap.set(peerId, { peerId, lastMessage: m, unreadCount: isUnread ? 1 : 0 });
    } else if (isUnread) {
      threadsMap.get(peerId).unreadCount += 1;
    }
  });

  const peerIds = Array.from(threadsMap.keys());
  const profilesMap = await hydrateProfiles(peerIds);

  return {
    threads: Array.from(threadsMap.values()),
    totalUnread,
    profilesMap,
    userActiveRoom,
    myFamily,
  };
}

export async function fetchDmThread(userId, peerId) {
  const [msgsRes, guardRes] = await Promise.all([
    supabase
      .from('direct_messages')
      .select('*')
      .or(
        `and(sender_id.eq.${userId},receiver_id.eq.${peerId}),and(sender_id.eq.${peerId},receiver_id.eq.${userId})`
      )
      .order('created_at', { ascending: true })
      .limit(100),
    supabase
      .from('guard_bonds')
      .select('*')
      .or(`and(user_a.eq.${userId},user_b.eq.${peerId}),and(user_a.eq.${peerId},user_b.eq.${userId})`)
      .maybeSingle(),
  ]);

  if (msgsRes.error) throw msgsRes.error;

  await supabase
    .from('direct_messages')
    .update({ is_read: true })
    .eq('sender_id', peerId)
    .eq('receiver_id', userId)
    .eq('is_read', false);

  return {
    messages: msgsRes.data || [],
    guardBond: guardRes.data || { guard_points: 0, is_bff: false },
  };
}

export async function sendDirectMessage(senderId, receiverId, content, roomInviteId = null) {
  const { data, error } = await supabase
    .from('direct_messages')
    .insert({
      sender_id: senderId,
      receiver_id: receiverId,
      content: content.trim(),
      room_invite_id: roomInviteId || null,
    })
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function guardProtect(targetId) {
  const { data, error } = await supabase.rpc('luna_guard_protect', { p_target_id: targetId });
  if (error) throw error;
  return data;
}

export async function sendDmGift(receiverId, gift) {
  const { data, error } = await supabase.rpc('luna_send_dm_gift', {
    p_receiver_id: receiverId,
    p_gift_id: gift.id,
    p_gift_name: gift.name,
    p_gift_emoji: gift.emoji,
    p_cost: gift.cost,
  });
  if (error) throw error;
  return data;
}

export async function fetchFamilyMessages(familyId) {
  const { data, error } = await supabase
    .from('family_messages')
    .select('*')
    .eq('family_id', familyId)
    .order('created_at', { ascending: true })
    .limit(100);
  if (error) throw error;
  const profilesMap = await hydrateProfiles((data || []).map((m) => m.user_id));
  return { messages: data || [], profilesMap };
}

export async function sendFamilyMessage(familyId, userId, content) {
  const { data, error } = await supabase
    .from('family_messages')
    .insert({ family_id: familyId, user_id: userId, content: content.trim() })
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function searchUsers(query, excludeUserId) {
  let q = supabase.from('profiles').select('*').order('last_seen_at', { ascending: false }).limit(25);
  if (query?.trim()) {
    q = q.or(`display_name.ilike.%${query.trim()}%,username.ilike.%${query.trim()}%,lucky_id.ilike.%${query.trim()}%`);
  }
  const { data } = await q;
  return (data || []).filter((p) => p.id !== excludeUserId);
}

// ============================================================================
// PROFILE, GIFT WALL, PUBLIC PROFILE & VISITORS
// ============================================================================

export async function fetchProfileDashboard(userId) {
  const [profileRes, visitorsRes, momentsRes, bondsRes, roomsRes, famRes, giftWallRes, guardsRes] =
    await Promise.all([
      supabase.from('profiles').select('*').eq('id', userId).single(),
      supabase.from('profile_visitors').select('*').eq('profile_id', userId).order('visited_at', { ascending: false }).limit(30),
      supabase.from('moments').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(20),
      supabase.from('room_bonds').select('*').or(`user_a.eq.${userId},user_b.eq.${userId}`),
      supabase.from('rooms').select('*').eq('owner_id', userId).eq('is_closed', false).order('created_at', { ascending: false }),
      supabase.from('family_members').select('family_id, role').eq('user_id', userId).maybeSingle(),
      supabase.from('user_gift_wall').select('*').eq('user_id', userId).order('total_value', { ascending: false }),
      supabase.from('guard_bonds').select('*').or(`user_a.eq.${userId},user_b.eq.${userId}`).order('guard_points', { ascending: false }).limit(15),
    ]);

  const visitors = visitorsRes.data || [];
  const guards = guardsRes.data || [];
  const relatedIds = [
    ...visitors.map((v) => v.visitor_id),
    ...guards.map((g) => (g.user_a === userId ? g.user_b : g.user_a)),
  ];
  const visitorProfiles = await hydrateProfiles(relatedIds);

  return {
    profile: profileRes.data || {},
    visitors,
    visitorProfiles,
    myMoments: momentsRes.data || [],
    myBonds: bondsRes.data || [],
    myRooms: roomsRes.data || [],
    myFamilyLink: famRes.data || null,
    giftWall: giftWallRes.data || [],
    guards,
  };
}

export async function fetchPublicProfile(targetUserId) {
  const [profileRes, momentsRes, giftWallRes, guardsRes] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', targetUserId).single(),
    supabase.from('moments').select('*').eq('user_id', targetUserId).eq('visibility', 'public').order('created_at', { ascending: false }).limit(6),
    supabase.from('user_gift_wall').select('*').eq('user_id', targetUserId).order('total_value', { ascending: false }).limit(8),
    supabase.from('guard_bonds').select('*').or(`user_a.eq.${targetUserId},user_b.eq.${targetUserId}`).eq('is_bff', true).limit(6),
  ]);
  return {
    profile: profileRes.data || {},
    moments: momentsRes.data || [],
    giftWall: giftWallRes.data || [],
    bffCount: (guardsRes.data || []).length,
  };
}

export async function updateMyProfile(userId, updates) {
  const { data, error } = await supabase
    .from('profiles')
    .update({ ...updates, last_seen_at: new Date().toISOString() })
    .eq('id', userId)
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function recordProfileVisit(targetProfileId) {
  await supabase.rpc('luna_record_visit', { p_profile_id: targetProfileId });
}

export async function claimReferralCode(code) {
  const { data, error } = await supabase.rpc('luna_claim_referral', { p_code: code });
  if (error) throw error;
  return data;
}
