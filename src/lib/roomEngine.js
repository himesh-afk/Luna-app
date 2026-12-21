import { supabase } from './supabase.js';

export const CUSTOM_PERMISSION_KEYS = [
  { key: 'edit_room', label: 'Edit room info & rules' },
  { key: 'manage_mic', label: 'Approve / manage mics' },
  { key: 'lock_seats', label: 'Lock / unlock seats' },
  { key: 'mute_members', label: 'Mute members' },
  { key: 'remove_members', label: 'Remove members' },
  { key: 'ban_members', label: 'Ban / unban members' },
  { key: 'manage_chat', label: 'Delete / pin chat & slow mode' },
  { key: 'send_announcement', label: 'Post announcements' },
  { key: 'manage_polls', label: 'Create & close polls' },
  { key: 'manage_queues', label: 'Manage activity queues' },
  { key: 'manage_memories', label: 'Save to Memory Board' },
  { key: 'manage_games', label: 'Start / stop games' },
  { key: 'manage_events', label: 'Create & host events' },
  { key: 'view_analytics', label: 'View room analytics & audit log' },
  { key: 'emergency_controls', label: 'Emergency room lockdowns' },
];

export async function awardRoomExp(roomId, source, baseExp, idempotencyKey = null) {
  const { data, error } = await supabase.rpc('award_room_exp', {
    p_room_id: roomId,
    p_source: source,
    p_base_exp: baseExp,
    p_idempotency_key: idempotencyKey,
  });
  if (error) return { error };
  return { data };
}

export async function fetchRoomHubData(roomId) {
  const [
    roomRes,
    levelsRes,
    claimsRes,
    missionsRes,
    achRes,
    achClaimsRes,
    staffRes,
    pollsRes,
    queuesRes,
    memoriesRes,
    auditRes,
    backupsRes,
    analyticsRes,
  ] = await Promise.all([
    supabase.from('rooms').select('*').eq('id', roomId).single(),
    supabase.from('room_level_config').select('*').order('level', { ascending: true }).limit(100),
    supabase.from('room_reward_claims').select('level').eq('room_id', roomId),
    supabase.from('room_missions').select('*').eq('is_active', true),
    supabase.from('room_achievements').select('*'),
    supabase.from('room_achievement_claims').select('achievement_id, unlocked_at').eq('room_id', roomId),
    supabase.from('room_staff').select('*').eq('room_id', roomId),
    supabase.from('room_polls').select('*, room_poll_options(*), room_poll_votes(*)').eq('room_id', roomId).order('created_at', { ascending: false }).limit(10),
    supabase.from('room_activity_queues').select('*, room_activity_queue_entries(*)').eq('room_id', roomId).order('created_at', { ascending: false }).limit(5),
    supabase.from('room_memory_board').select('*').eq('room_id', roomId).order('created_at', { ascending: false }).limit(20),
    supabase.from('room_audit_logs').select('*').eq('room_id', roomId).order('created_at', { ascending: false }).limit(30),
    supabase.from('room_backup_records').select('id, label, created_at').eq('room_id', roomId).order('created_at', { ascending: false }).limit(10),
    supabase.from('room_analytics_daily').select('*').eq('room_id', roomId).order('day', { ascending: false }).limit(14),
  ]);

  const userIds = [
    ...(staffRes.data || []).map((s) => s.user_id),
    ...(queuesRes.data || []).flatMap((q) => (q.room_activity_queue_entries || []).map((e) => e.user_id)),
  ].filter(Boolean);

  let profilesMap = {};
  if (userIds.length) {
    const { data: profs } = await supabase
      .from('profiles')
      .select('id, display_name, username, avatar_url, level')
      .in('id', [...new Set(userIds)]);
    (profs || []).forEach((p) => {
      profilesMap[p.id] = p;
    });
  }

  return {
    room: roomRes.data,
    levels: levelsRes.data || [],
    claimedLevels: new Set((claimsRes.data || []).map((c) => c.level)),
    missions: missionsRes.data || [],
    achievements: achRes.data || [],
    unlockedAchievements: new Set((achClaimsRes.data || []).map((a) => a.achievement_id)),
    staff: staffRes.data || [],
    polls: pollsRes.data || [],
    queues: queuesRes.data || [],
    memories: memoriesRes.data || [],
    auditLogs: auditRes.data || [],
    backups: backupsRes.data || [],
    analytics: analyticsRes.data || [],
    profilesMap,
  };
}

export async function createPoll(roomId, userId, question, options) {
  const cleanOptions = options.map((o) => o.trim()).filter(Boolean);
  if (!question.trim() || cleanOptions.length < 2) {
    return { error: { message: 'Enter a question and at least 2 options' } };
  }
  const { data: poll, error } = await supabase
    .from('room_polls')
    .insert({ room_id: roomId, created_by: userId, question: question.trim() })
    .select('*')
    .single();
  if (error) return { error };

  const { error: optErr } = await supabase.from('room_poll_options').insert(
    cleanOptions.map((label, idx) => ({ poll_id: poll.id, label, sort_order: idx }))
  );
  if (optErr) return { error: optErr };

  await awardRoomExp(roomId, 'mission', 40, `poll_${poll.id}`);
  return { data: poll };
}

export async function castPollVote(pollId, optionId, userId) {
  return supabase.from('room_poll_votes').upsert(
    { poll_id: pollId, option_id: optionId, user_id: userId },
    { onConflict: 'poll_id,user_id' }
  );
}

export async function createActivityQueue(roomId, userId, queueType, title) {
  return supabase
    .from('room_activity_queues')
    .insert({ room_id: roomId, created_by: userId, queue_type: queueType, title: title.trim() || 'Stage Queue' })
    .select('*')
    .single();
}

export async function joinActivityQueue(queueId, userId, note = '') {
  return supabase.from('room_activity_queue_entries').upsert(
    { queue_id: queueId, user_id: userId, note: note.trim(), status: 'waiting' },
    { onConflict: 'queue_id,user_id' }
  );
}

export async function leaveActivityQueue(queueId, userId) {
  return supabase
    .from('room_activity_queue_entries')
    .delete()
    .eq('queue_id', queueId)
    .eq('user_id', userId);
}

export async function saveRoomMemory(roomId, userId, category, title, body) {
  return supabase.from('room_memory_board').insert({
    room_id: roomId,
    saved_by: userId,
    category,
    title: title.trim(),
    body: body.trim(),
  });
}
