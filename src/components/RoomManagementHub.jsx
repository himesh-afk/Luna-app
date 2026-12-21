import React, { useEffect, useState, useCallback } from 'react';
import {
  X,
  Trophy,
  Shield,
  BarChart3,
  ListChecks,
  Bookmark,
  Lock,
  History,
  Settings,
  UserCog,
  Accessibility,
  Plus,
  RotateCcw,
  Save,
  AlertTriangle,
} from 'lucide-react';
import { supabase } from '../lib/supabase.js';
import {
  CUSTOM_PERMISSION_KEYS,
  fetchRoomHubData,
  createPoll,
  castPollVote,
  createActivityQueue,
  joinActivityQueue,
  leaveActivityQueue,
  saveRoomMemory,
} from '../lib/roomEngine.js';

const TABS = [
  { id: 'level', label: 'Level & EXP', icon: Trophy },
  { id: 'polls', label: 'Polls & Queue', icon: ListChecks },
  { id: 'memories', label: 'Memory Board', icon: Bookmark },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'staff', label: 'Staff & Roles', icon: UserCog },
  { id: 'security', label: 'Security & Backup', icon: Shield },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'a11y', label: 'Accessibility', icon: Accessibility },
];

export default function RoomManagementHub({
  roomId,
  myId,
  isOwner,
  onClose,
  onRoomUpdated,
  onToast,
  a11y,
  onUpdateA11y,
}) {
  const [tab, setTab] = useState('level');
  const [loading, setLoading] = useState(true);
  const [hub, setHub] = useState(null);

  // Settings form
  const [form, setForm] = useState({
    name: '',
    description: '',
    announcement: '',
    welcome_message: '',
    rules: '',
    category: 'Casual Chat',
    language: 'English',
    background_theme: 'celestial',
    slow_mode_seconds: 0,
    allow_links: false,
    require_mic_approval: false,
    passcode: '',
  });

  // Poll & Queue creation
  const [pollQ, setPollQ] = useState('');
  const [pollOpts, setPollOpts] = useState(['', '']);
  const [queueTitle, setQueueTitle] = useState('Singing & Mic Queue');
  const [queueType, setQueueType] = useState('speaking');

  // Memory Board
  const [memTitle, setMemTitle] = useState('');
  const [memBody, setMemBody] = useState('');
  const [memCat, setMemCat] = useState('highlight');

  // Staff & Ownership Transfer
  const [staffSearch, setStaffSearch] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [selectedUser, setSelectedUser] = useState(null);
  const [assignRole, setAssignRole] = useState('moderator');
  const [tempHours, setTempHours] = useState('');
  const [customPerms, setCustomPerms] = useState({});
  const [absenceDeputyId, setAbsenceDeputyId] = useState('');
  const [absenceHours, setAbsenceHours] = useState('24');

  // Security & Backup
  const [lockReason, setLockReason] = useState('');
  const [backupLabel, setBackupLabel] = useState('');

  const loadHub = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchRoomHubData(roomId);
      setHub(data);
      if (data.room) {
        setForm({
          name: data.room.name || '',
          description: data.room.description || '',
          announcement: data.room.announcement || '',
          welcome_message: data.room.welcome_message || '',
          rules: data.room.rules || '',
          category: data.room.category || 'Casual Chat',
          language: data.room.language || 'English',
          background_theme: data.room.background_theme || 'celestial',
          slow_mode_seconds: data.room.slow_mode_seconds || 0,
          allow_links: Boolean(data.room.allow_links),
          require_mic_approval: Boolean(data.room.require_mic_approval),
          passcode: '',
        });
        setAbsenceDeputyId(data.room.absence_deputy_id || '');
      }
    } finally {
      setLoading(false);
    }
  }, [roomId]);

  useEffect(() => {
    loadHub();
  }, [loadHub]);

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    if (!isOwner) {
      onToast?.('Only the Room Owner can update core room settings', 'warn');
      return;
    }
    const { error } = await supabase
      .from('rooms')
      .update({
        name: form.name.trim() || hub.room.name,
        description: form.description,
        announcement: form.announcement,
        welcome_message: form.welcome_message,
        rules: form.rules,
        category: form.category,
        language: form.language,
        background_theme: form.background_theme,
        slow_mode_seconds: Number(form.slow_mode_seconds) || 0,
        allow_links: form.allow_links,
        require_mic_approval: form.require_mic_approval,
      })
      .eq('id', roomId);

    if (error) {
      onToast?.(error.message, 'error');
      return;
    }

    if (form.passcode.trim()) {
      const { error: pErr } = await supabase.rpc('set_room_passcode', {
        p_room_id: roomId,
        p_passcode: form.passcode.trim(),
      });
      if (pErr) onToast?.(pErr.message, 'error');
    }

    onToast?.('Room settings saved!', 'success');
    await loadHub();
    onRoomUpdated?.();
  };

  const handleSearchUsers = async (q) => {
    setStaffSearch(q);
    if (q.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    const { data } = await supabase
      .from('profiles')
      .select('id, display_name, username, user_code')
      .or(`display_name.ilike.%${q.trim()}%,username.ilike.%${q.trim()}%`)
      .neq('id', myId)
      .limit(6);
    setSearchResults(data || []);
  };

  const handleAssignStaff = async () => {
    if (!selectedUser) return;
    const { error } = await supabase.rpc('assign_room_staff', {
      p_room_id: roomId,
      p_target_user_id: selectedUser.id,
      p_role: assignRole,
      p_custom_permissions: customPerms,
      p_expires_hours: tempHours ? Number(tempHours) : null,
    });
    if (error) onToast?.(error.message, 'error');
    else {
      onToast?.(`Updated ${selectedUser.display_name} to ${assignRole.toUpperCase()}`, 'success');
      setSelectedUser(null);
      setStaffSearch('');
      setSearchResults([]);
      loadHub();
    }
  };

  const handleTransferOwnership = async (targetUser) => {
    const ok = window.confirm(
      `Transfer permanent ownership of "${hub.room.name}" to ${targetUser.display_name}? Room Level & EXP stay with the room. This cannot be undone.`
    );
    if (!ok) return;
    const { error } = await supabase.rpc('transfer_room_ownership', {
      p_room_id: roomId,
      p_new_owner_id: targetUser.id,
    });
    if (error) onToast?.(error.message, 'error');
    else {
      onToast?.('Room ownership transferred!', 'success');
      onRoomUpdated?.();
      onClose?.();
    }
  };

  const handleToggleAbsenceMode = async () => {
    const nextEnabled = !hub.room.absence_mode_enabled;
    if (nextEnabled && !absenceDeputyId) {
      onToast?.('Pick a Co-Owner or staff deputy first', 'warn');
      return;
    }
    const exp = nextEnabled
      ? new Date(Date.now() + Math.max(1, Number(absenceHours) || 24) * 3600000).toISOString()
      : null;

    const { error } = await supabase
      .from('rooms')
      .update({
        absence_mode_enabled: nextEnabled,
        absence_deputy_id: nextEnabled ? absenceDeputyId : null,
        absence_permissions: nextEnabled
          ? ['manage_members', 'manage_mic', 'lock_seats', 'mute_members', 'remove_members', 'manage_chat', 'send_announcement', 'emergency_controls']
          : [],
        absence_expires_at: exp,
      })
      .eq('id', roomId);

    if (error) onToast?.(error.message, 'error');
    else {
      onToast?.(nextEnabled ? 'Owner Absence Mode activated' : 'Owner Absence Mode disabled', 'success');
      loadHub();
    }
  };

  const handleClaimLevelReward = async (level) => {
    const { data, error } = await supabase.rpc('claim_room_level_reward', {
      p_room_id: roomId,
      p_level: level,
    });
    if (error) onToast?.(error.message, 'error');
    else {
      onToast?.(`Unlocked Lv.${data.level}: ${data.reward}!`, 'success');
      loadHub();
      onRoomUpdated?.();
    }
  };

  const handleLockdown = async (lockType, enabled) => {
    const ok = window.confirm(
      `${enabled ? 'Enable' : 'Disable'} ${lockType.toUpperCase()} lockdown? This action is recorded in the room security audit log.`
    );
    if (!ok) return;
    const { error } = await supabase.rpc('toggle_room_lockdown', {
      p_room_id: roomId,
      p_lock_type: lockType,
      p_enabled: enabled,
      p_reason: lockReason || 'Host security action',
    });
    if (error) onToast?.(error.message, 'error');
    else {
      onToast?.(`${lockType.toUpperCase()} lockdown ${enabled ? 'ON' : 'OFF'}`, 'success');
      loadHub();
      onRoomUpdated?.();
    }
  };

  const currentLevel = hub?.room?.room_level || 1;
  const currentExp = Number(hub?.room?.room_exp || 0);
  const currCfg = hub?.levels?.find((l) => l.level === currentLevel);
  const nextCfg = hub?.levels?.find((l) => l.level === currentLevel + 1);
  const expFloor = Number(currCfg?.exp_required || 0);
  const expCeil = Number(nextCfg?.exp_required || expFloor + 500);
  const pct = Math.min(100, Math.max(0, Math.round(((currentExp - expFloor) / Math.max(1, expCeil - expFloor)) * 100)));

  return (
    <div className="wp-backdrop" onClick={onClose}>
      <div className="wp-sheet rmh-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="wp-sheet-head">
          <div className="wp-sheet-title">
            <Shield size={18} color="#A78BFA" />
            <span>Room Hub & Controls</span>
          </div>
          <button className="wp-close-x" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        {/* Scrollable Panel Navigation */}
        <div className="rmh-tabs">
          {TABS.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                className={`rmh-tab ${tab === t.id ? 'active' : ''}`}
                onClick={() => setTab(t.id)}
              >
                <Icon size={14} />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {loading || !hub ? (
          <div className="rmh-empty">Loading room systems...</div>
        ) : (
          <div className="rmh-body">
            {/* 1. LEVEL & EXP PROGRESSION */}
            {tab === 'level' && (
              <div className="rmh-stack">
                <div className="rmh-level-card">
                  <div className="rmh-level-top">
                    <div>
                      <span className="rmh-lv-badge">ROOM LV.{currentLevel}</span>
                      <div className="rmh-rep">Reputation: {hub.room.reputation_score || 100} ★</div>
                    </div>
                    <div className="rmh-exp-num">
                      {currentExp.toLocaleString()} / {expCeil.toLocaleString()} EXP
                    </div>
                  </div>
                  <div className="rmh-bar-track">
                    <div className="rmh-bar-fill" style={{ width: `${pct}%` }} />
                  </div>
                  <div className="rmh-sub">
                    Next Unlock (Lv.{currentLevel + 1}): <strong>{nextCfg?.reward_title || 'Prestige Tier'}</strong> •
                    Seasonal EXP: {Number(hub.room.seasonal_exp || 0).toLocaleString()}
                  </div>
                </div>

                <div className="rmh-sec-title">Milestone Unlocks (Levels 1–100)</div>
                <div className="rmh-list">
                  {hub.levels
                    .filter((l) => l.level <= currentLevel + 5 || [10, 15, 20, 30, 50, 75, 100].includes(l.level))
                    .slice(0, 12)
                    .map((lv) => {
                      const reached = currentLevel >= lv.level;
                      const claimed = hub.claimedLevels.has(lv.level);
                      return (
                        <div key={lv.level} className="rmh-row">
                          <div>
                            <strong>Lv.{lv.level} — {lv.reward_title}</strong>
                            <div className="rmh-sub">{Number(lv.exp_required).toLocaleString()} EXP • Up to {lv.max_seats_unlock} seats</div>
                          </div>
                          {claimed ? (
                            <span className="rmh-chip-done">Claimed</span>
                          ) : reached && isOwner ? (
                            <button className="rmh-mini-cta" onClick={() => handleClaimLevelReward(lv.level)}>
                              Claim
                            </button>
                          ) : (
                            <span className="rmh-chip-lock">{reached ? 'Unlocked' : 'Locked'}</span>
                          )}
                        </div>
                      );
                    })}
                </div>

                <div className="rmh-sec-title">Room Missions & Achievements</div>
                <div className="rmh-list">
                  {hub.missions.map((m) => (
                    <div key={m.id} className="rmh-row">
                      <div>
                        <strong>{m.title}</strong> <span className="rmh-tag">{m.cadence}</span>
                        <div className="rmh-sub">{m.description}</div>
                      </div>
                      <span className="rmh-chip-exp">+{m.exp_reward} EXP</span>
                    </div>
                  ))}
                  {hub.achievements.map((a) => (
                    <div key={a.id} className="rmh-row">
                      <div>
                        <strong>{a.icon_emoji} {a.title}</strong>
                        <div className="rmh-sub">{a.description}</div>
                      </div>
                      <span className={hub.unlockedAchievements.has(a.id) ? 'rmh-chip-done' : 'rmh-chip-lock'}>
                        {hub.unlockedAchievements.has(a.id) ? 'Earned' : a.rarity}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 2. POLLS & ACTIVITY QUEUE */}
            {tab === 'polls' && (
              <div className="rmh-stack">
                {isOwner && (
                  <div className="rmh-box">
                    <div className="rmh-sec-title">Create Room Poll</div>
                    <input
                      className="rmh-input"
                      placeholder="Ask the room (e.g. Next game to play?)"
                      value={pollQ}
                      onChange={(e) => setPollQ(e.target.value)}
                    />
                    {pollOpts.map((opt, idx) => (
                      <input
                        key={idx}
                        className="rmh-input"
                        placeholder={`Option ${idx + 1}`}
                        value={opt}
                        onChange={(e) => {
                          const copy = [...pollOpts];
                          copy[idx] = e.target.value;
                          setPollOpts(copy);
                        }}
                      />
                    ))}
                    <div className="rmh-btn-row">
                      <button className="rmh-btn-sec" onClick={() => setPollOpts([...pollOpts, ''])}>
                        <Plus size={14} /> Option
                      </button>
                      <button
                        className="rmh-btn-pri"
                        onClick={async () => {
                          const { error } = await createPoll(roomId, myId, pollQ, pollOpts);
                          if (error) onToast?.(error.message, 'error');
                          else {
                            setPollQ('');
                            setPollOpts(['', '']);
                            onToast?.('Poll published (+40 Room EXP)!', 'success');
                            loadHub();
                          }
                        }}
                      >
                        Publish Poll
                      </button>
                    </div>
                  </div>
                )}

                <div className="rmh-sec-title">Live Polls</div>
                {hub.polls.length === 0 ? (
                  <div className="rmh-empty">No polls yet.</div>
                ) : (
                  hub.polls.map((poll) => {
                    const votes = poll.room_poll_votes || [];
                    const myVote = votes.find((v) => v.user_id === myId)?.option_id;
                    return (
                      <div key={poll.id} className="rmh-box">
                        <strong>{poll.question}</strong>
                        <div className="rmh-sub">{votes.length} total votes</div>
                        {(poll.room_poll_options || []).map((opt) => {
                          const count = votes.filter((v) => v.option_id === opt.id).length;
                          const share = votes.length ? Math.round((count / votes.length) * 100) : 0;
                          return (
                            <button
                              key={opt.id}
                              className={`rmh-poll-opt ${myVote === opt.id ? 'voted' : ''}`}
                              onClick={async () => {
                                await castPollVote(poll.id, opt.id, myId);
                                loadHub();
                              }}
                            >
                              <span>{opt.label}</span>
                              <span>{share}% ({count})</span>
                            </button>
                          );
                        })}
                      </div>
                    );
                  })
                )}

                <div className="rmh-sec-title">Stage Activity Queue</div>
                {isOwner && (
                  <div className="rmh-btn-row">
                    <select className="rmh-input" value={queueType} onChange={(e) => setQueueType(e.target.value)}>
                      <option value="speaking">Speaking Queue</option>
                      <option value="singing">Singing Queue</option>
                      <option value="game">Game Queue</option>
                      <option value="performance">Performance Queue</option>
                    </select>
                    <button
                      className="rmh-btn-pri"
                      onClick={async () => {
                        await createActivityQueue(roomId, myId, queueType, queueTitle);
                        onToast?.('Activity queue opened!', 'success');
                        loadHub();
                      }}
                    >
                      Open Queue
                    </button>
                  </div>
                )}

                {hub.queues.map((q) => {
                  const entries = (q.room_activity_queue_entries || []).filter((e) => e.status === 'waiting');
                  const amIn = entries.some((e) => e.user_id === myId);
                  return (
                    <div key={q.id} className="rmh-box">
                      <div className="rmh-row">
                        <div>
                          <strong>{q.title}</strong> <span className="rmh-tag">{q.queue_type}</span>
                          <div className="rmh-sub">{entries.length} waiting • Est. wait ~{entries.length * 2}m</div>
                        </div>
                        <button
                          className={amIn ? 'rmh-btn-sec' : 'rmh-mini-cta'}
                          onClick={async () => {
                            if (amIn) await leaveActivityQueue(q.id, myId);
                            else await joinActivityQueue(q.id, myId);
                            loadHub();
                          }}
                        >
                          {amIn ? 'Leave' : 'Join Queue'}
                        </button>
                      </div>
                      {entries.map((e, i) => (
                        <div key={e.id} className="rmh-sub">
                          #{i + 1} {hub.profilesMap[e.user_id]?.display_name || 'Member'}
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            )}

            {/* 3. MEMORY BOARD */}
            {tab === 'memories' && (
              <div className="rmh-stack">
                {isOwner && (
                  <div className="rmh-box">
                    <div className="rmh-sec-title">Save Room Memory</div>
                    <select className="rmh-input" value={memCat} onChange={(e) => setMemCat(e.target.value)}>
                      <option value="highlight">Highlight</option>
                      <option value="milestone">Milestone</option>
                      <option value="event">Event</option>
                      <option value="celebration">Celebration</option>
                      <option value="announcement">Announcement</option>
                    </select>
                    <input
                      className="rmh-input"
                      placeholder="Memory title"
                      value={memTitle}
                      onChange={(e) => setMemTitle(e.target.value)}
                    />
                    <textarea
                      className="rmh-input"
                      rows={2}
                      placeholder="Describe this moment..."
                      value={memBody}
                      onChange={(e) => setMemBody(e.target.value)}
                    />
                    <button
                      className="rmh-btn-pri"
                      onClick={async () => {
                        if (!memTitle.trim() || !memBody.trim()) return;
                        const { error } = await saveRoomMemory(roomId, myId, memCat, memTitle, memBody);
                        if (error) onToast?.(error.message, 'error');
                        else {
                          setMemTitle('');
                          setMemBody('');
                          onToast?.('Saved to Memory Board!', 'success');
                          loadHub();
                        }
                      }}
                    >
                      Save Memory
                    </button>
                  </div>
                )}

                {hub.memories.length === 0 ? (
                  <div className="rmh-empty">No room memories pinned yet.</div>
                ) : (
                  hub.memories.map((m) => (
                    <div key={m.id} className="rmh-box">
                      <span className="rmh-tag">{m.category}</span>
                      <strong style={{ display: 'block', marginTop: 4 }}>{m.title}</strong>
                      <p className="rmh-sub" style={{ margin: '4px 0 0' }}>{m.body}</p>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* 4. ROOM SETTINGS & WELCOME AUTOMATION */}
            {tab === 'settings' && (
              <form className="rmh-stack" onSubmit={handleSaveSettings}>
                <label className="rmh-field">
                  <span>Room Name</span>
                  <input className="rmh-input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} disabled={!isOwner} />
                </label>
                <label className="rmh-field">
                  <span>Category & Language</span>
                  <div className="rmh-btn-row">
                    <select className="rmh-input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} disabled={!isOwner}>
                      {['Casual Chat', 'Music Discussions', 'Gaming', 'Friendship', 'Study Rooms', 'Quiz Rooms', 'Language Exchange', 'Community Hangouts'].map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                    <input className="rmh-input" value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value })} disabled={!isOwner} />
                  </div>
                </label>
                <label className="rmh-field">
                  <span>Room Announcement</span>
                  <textarea className="rmh-input" rows={2} value={form.announcement} onChange={(e) => setForm({ ...form, announcement: e.target.value })} disabled={!isOwner} />
                </label>
                <label className="rmh-field">
                  <span>Welcome Automation Message</span>
                  <textarea className="rmh-input" rows={2} value={form.welcome_message} onChange={(e) => setForm({ ...form, welcome_message: e.target.value })} disabled={!isOwner} />
                </label>
                <label className="rmh-field">
                  <span>Room Rules</span>
                  <textarea className="rmh-input" rows={2} value={form.rules} onChange={(e) => setForm({ ...form, rules: e.target.value })} disabled={!isOwner} />
                </label>
                <label className="rmh-field">
                  <span>Slow Mode (seconds between messages)</span>
                  <input type="number" min={0} max={120} className="rmh-input" value={form.slow_mode_seconds} onChange={(e) => setForm({ ...form, slow_mode_seconds: e.target.value })} disabled={!isOwner} />
                </label>
                <label className="rmh-check">
                  <input type="checkbox" checked={form.require_mic_approval} onChange={(e) => setForm({ ...form, require_mic_approval: e.target.checked })} disabled={!isOwner} />
                  <span>Require Host/Staff approval for mic requests</span>
                </label>
                <label className="rmh-check">
                  <input type="checkbox" checked={form.allow_links} onChange={(e) => setForm({ ...form, allow_links: e.target.checked })} disabled={!isOwner} />
                  <span>Allow clickable links in chat</span>
                </label>
                {isOwner && (
                  <>
                    <label className="rmh-field">
                      <span>Set / Change Room Passcode (leave blank to keep current)</span>
                      <input type="password" className="rmh-input" placeholder="Optional 4–12 char passcode" value={form.passcode} onChange={(e) => setForm({ ...form, passcode: e.target.value })} />
                    </label>
                    <button type="submit" className="rmh-btn-pri">
                      <Save size={15} /> Save Room Configuration
                    </button>
                  </>
                )}
              </form>
            )}

            {/* 5. STAFF, CUSTOM PERMISSIONS, ABSENCE MODE & TRANSFER */}
            {tab === 'staff' && (
              <div className="rmh-stack">
                {isOwner && (
                  <div className="rmh-box">
                    <div className="rmh-sec-title">Appoint Staff / Custom Permissions</div>
                    <input
                      className="rmh-input"
                      placeholder="Search username to appoint or transfer..."
                      value={staffSearch}
                      onChange={(e) => handleSearchUsers(e.target.value)}
                    />
                    {searchResults.map((u) => (
                      <button key={u.id} className="rmh-row" onClick={() => setSelectedUser(u)}>
                        <span>{u.display_name} (@{u.username})</span>
                        <span className="rmh-tag">Select</span>
                      </button>
                    ))}

                    {selectedUser && (
                      <div className="rmh-stack" style={{ marginTop: 8 }}>
                        <div className="rmh-sub">Selected: <strong>{selectedUser.display_name}</strong></div>
                        <div className="rmh-btn-row">
                          <select className="rmh-input" value={assignRole} onChange={(e) => setAssignRole(e.target.value)}>
                            <option value="co_owner">Co-Owner / Deputy</option>
                            <option value="admin">Admin</option>
                            <option value="moderator">Moderator</option>
                            <option value="vip">VIP Entitlement</option>
                            <option value="custom">Custom Role</option>
                          </select>
                          <input
                            type="number"
                            className="rmh-input"
                            placeholder="Expiry hrs (optional)"
                            value={tempHours}
                            onChange={(e) => setTempHours(e.target.value)}
                          />
                        </div>

                        <div className="rmh-perm-grid">
                          {CUSTOM_PERMISSION_KEYS.slice(0, 8).map((p) => (
                            <label key={p.key} className="rmh-check">
                              <input
                                type="checkbox"
                                checked={Boolean(customPerms[p.key])}
                                onChange={(e) => setCustomPerms({ ...customPerms, [p.key]: e.target.checked })}
                              />
                              <span>{p.label}</span>
                            </label>
                          ))}
                        </div>

                        <div className="rmh-btn-row">
                          <button className="rmh-btn-pri" onClick={handleAssignStaff}>Save Staff Role</button>
                          <button className="rmh-btn-danger" onClick={() => handleTransferOwnership(selectedUser)}>
                            Transfer Ownership
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="rmh-sec-title">Current Staff ({hub.staff.length})</div>
                {hub.staff.length === 0 ? (
                  <div className="rmh-empty">No Co-Owners, Admins, or Moderators assigned yet.</div>
                ) : (
                  hub.staff.map((s) => (
                    <div key={s.id} className="rmh-row">
                      <div>
                        <strong>{hub.profilesMap[s.user_id]?.display_name || 'Staff Member'}</strong>
                        <div className="rmh-sub">
                          {s.role.toUpperCase()} {s.expires_at ? `• Expires ${new Date(s.expires_at).toLocaleString()}` : ''}
                        </div>
                      </div>
                      {isOwner && (
                        <button
                          className="rmh-btn-danger-sm"
                          onClick={async () => {
                            await supabase.rpc('assign_room_staff', {
                              p_room_id: roomId,
                              p_target_user_id: s.user_id,
                              p_role: 'remove',
                            });
                            loadHub();
                          }}
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  ))
                )}

                {isOwner && (
                  <div className="rmh-box">
                    <div className="rmh-sec-title">Owner Absence Mode (Temporary Delegation)</div>
                    <p className="rmh-sub">
                      Delegate room moderation temporarily while away. Ownership never transfers automatically.
                    </p>
                    <div className="rmh-btn-row">
                      <select className="rmh-input" value={absenceDeputyId} onChange={(e) => setAbsenceDeputyId(e.target.value)}>
                        <option value="">Select deputy from staff...</option>
                        {hub.staff.map((s) => (
                          <option key={s.user_id} value={s.user_id}>
                            {hub.profilesMap[s.user_id]?.display_name || s.role}
                          </option>
                        ))}
                      </select>
                      <input type="number" className="rmh-input" style={{ maxWidth: 90 }} value={absenceHours} onChange={(e) => setAbsenceHours(e.target.value)} placeholder="Hrs" />
                    </div>
                    <button className="rmh-btn-sec" style={{ marginTop: 8, width: '100%' }} onClick={handleToggleAbsenceMode}>
                      {hub.room.absence_mode_enabled ? 'Disable Absence Mode' : 'Activate Absence Mode'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* 6. EMERGENCY LOCKDOWN, BACKUPS & AUDIT LOGS */}
            {tab === 'security' && (
              <div className="rmh-stack">
                <div className="rmh-box">
                  <div className="rmh-sec-title"><AlertTriangle size={14} /> Emergency Controls</div>
                  <input
                    className="rmh-input"
                    placeholder="Reason for lockdown (saved to audit log)..."
                    value={lockReason}
                    onChange={(e) => setLockReason(e.target.value)}
                  />
                  <div className="rmh-lock-grid">
                    <button
                      className={hub.room.chat_locked ? 'rmh-btn-danger' : 'rmh-btn-sec'}
                      onClick={() => handleLockdown('chat', !hub.room.chat_locked)}
                    >
                      <Lock size={13} /> {hub.room.chat_locked ? 'Unlock Chat' : 'Lock Chat'}
                    </button>
                    <button
                      className={hub.room.mic_locked ? 'rmh-btn-danger' : 'rmh-btn-sec'}
                      onClick={() => handleLockdown('mic', !hub.room.mic_locked)}
                    >
                      <Lock size={13} /> {hub.room.mic_locked ? 'Unlock Mics' : 'Lock Mics'}
                    </button>
                    <button
                      className={hub.room.entry_locked ? 'rmh-btn-danger' : 'rmh-btn-sec'}
                      onClick={() => handleLockdown('entry', !hub.room.entry_locked)}
                    >
                      <Lock size={13} /> {hub.room.entry_locked ? 'Open Entry' : 'Lock Entry'}
                    </button>
                  </div>
                </div>

                {isOwner && (
                  <div className="rmh-box">
                    <div className="rmh-sec-title">Room Backup & Recovery</div>
                    <div className="rmh-btn-row">
                      <input
                        className="rmh-input"
                        placeholder="Snapshot label (e.g. Before Event)"
                        value={backupLabel}
                        onChange={(e) => setBackupLabel(e.target.value)}
                      />
                      <button
                        className="rmh-btn-pri"
                        onClick={async () => {
                          const { error } = await supabase.rpc('create_room_backup', {
                            p_room_id: roomId,
                            p_label: backupLabel || 'Manual Snapshot',
                          });
                          if (error) onToast?.(error.message, 'error');
                          else {
                            setBackupLabel('');
                            onToast?.('Backup snapshot saved!', 'success');
                            loadHub();
                          }
                        }}
                      >
                        Snapshot
                      </button>
                    </div>
                    {hub.backups.map((b) => (
                      <div key={b.id} className="rmh-row" style={{ marginTop: 6 }}>
                        <div>
                          <strong>{b.label}</strong>
                          <div className="rmh-sub">{new Date(b.created_at).toLocaleString()}</div>
                        </div>
                        <button
                          className="rmh-btn-sec"
                          onClick={async () => {
                            if (!window.confirm('Restore room settings from this snapshot?')) return;
                            const { error } = await supabase.rpc('restore_room_backup', { p_backup_id: b.id });
                            if (error) onToast?.(error.message, 'error');
                            else {
                              onToast?.('Room restored from backup!', 'success');
                              loadHub();
                              onRoomUpdated?.();
                            }
                          }}
                        >
                          <RotateCcw size={13} /> Restore
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="rmh-sec-title"><History size={14} /> Security Audit Log</div>
                <div className="rmh-list">
                  {hub.auditLogs.length === 0 ? (
                    <div className="rmh-empty">No audit events recorded yet.</div>
                  ) : (
                    hub.auditLogs.map((log) => (
                      <div key={log.id} className="rmh-row">
                        <div>
                          <strong>{log.action.replaceAll('_', ' ')}</strong>
                          <div className="rmh-sub">{log.reason || JSON.stringify(log.metadata)}</div>
                        </div>
                        <span className="rmh-sub">{new Date(log.created_at).toLocaleDateString()}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* 7. ANALYTICS */}
            {tab === 'analytics' && (
              <div className="rmh-stack">
                <div className="rmh-kpi-grid">
                  <div className="rmh-kpi">
                    <span>Room Level</span>
                    <strong>Lv.{currentLevel}</strong>
                  </div>
                  <div className="rmh-kpi">
                    <span>Total EXP</span>
                    <strong>{currentExp.toLocaleString()}</strong>
                  </div>
                  <div className="rmh-kpi">
                    <span>Reputation</span>
                    <strong>{hub.room.reputation_score || 100}</strong>
                  </div>
                  <div className="rmh-kpi">
                    <span>14d EXP Earned</span>
                    <strong>
                      {hub.analytics.reduce((sum, r) => sum + (r.exp_earned || 0), 0).toLocaleString()}
                    </strong>
                  </div>
                </div>
                <div className="rmh-sec-title">Daily Activity Breakdown</div>
                {hub.analytics.length === 0 ? (
                  <div className="rmh-empty">Analytics populate automatically as members visit, chat, and earn EXP.</div>
                ) : (
                  hub.analytics.map((d) => (
                    <div key={d.day} className="rmh-row">
                      <strong>{d.day}</strong>
                      <span className="rmh-sub">
                        +{d.exp_earned} EXP • {d.total_visits} visits • {d.messages_count} msgs
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* 8. ACCESSIBILITY */}
            {tab === 'a11y' && (
              <div className="rmh-stack">
                <div className="rmh-box">
                  <div className="rmh-sec-title">Accessibility Preferences</div>
                  <label className="rmh-check">
                    <input
                      type="checkbox"
                      checked={Boolean(a11y?.largeText)}
                      onChange={(e) => onUpdateA11y?.({ ...a11y, largeText: e.target.checked })}
                    />
                    <span>Large readable chat & UI text</span>
                  </label>
                  <label className="rmh-check">
                    <input
                      type="checkbox"
                      checked={Boolean(a11y?.reducedMotion)}
                      onChange={(e) => onUpdateA11y?.({ ...a11y, reducedMotion: e.target.checked })}
                    />
                    <span>Reduced motion (disable pulsing rings & banners)</span>
                  </label>
                  <label className="rmh-check">
                    <input
                      type="checkbox"
                      checked={Boolean(a11y?.highContrast)}
                      onChange={(e) => onUpdateA11y?.({ ...a11y, highContrast: e.target.checked })}
                    />
                    <span>High-contrast room borders & badges</span>
                  </label>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
