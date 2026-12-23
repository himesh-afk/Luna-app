import React, { useState } from 'react';
import {
  ALL_PERMISSIONS,
  ROLE_META,
  ROOM_THEMES,
  ROOM_TYPES,
  hasClientPermission,
  manageMember,
  resolveProfileName,
  updateRoomSettings,
} from '../lib/roomEngine';

export default function RoomManagementHub({
  room,
  members,
  myMember,
  levels,
  auditLogs,
  profilesMap,
  onClose,
  onRefresh,
  onToast,
}) {
  const [tab, setTab] = useState('settings');
  const [saving, setSaving] = useState(false);

  // Room settings form
  const [form, setForm] = useState({
    name: room.name || '',
    description: room.description || '',
    announcement: room.announcement || '',
    category: room.category || 'Social',
    language: room.language || 'English',
    room_type: room.room_type || 'public',
    seat_count: room.seat_count || 8,
    background_theme: room.background_theme || 'midnight',
    welcome_message: room.welcome_message || '',
    rules: room.rules || '',
    slow_mode_seconds: room.slow_mode_seconds || 0,
  });

  // Owner absence delegation form
  const [absence, setAbsence] = useState({
    enabled: Boolean(room.owner_absence_enabled),
    deputy_owner_id: room.deputy_owner_id || '',
    hours: 24,
    permissions: room.absence_permissions || {
      manage_members: true,
      approve_mic: true,
      lock_seats: true,
      manage_chat: true,
      emergency_controls: true,
    },
  });

  // Custom permission editor target
  const [editingMemberId, setEditingMemberId] = useState(null);
  const [permDraft, setPermDraft] = useState({});

  const isOwner = myMember && (room.owner_id === myMember.user_id || myMember.role === 'owner');
  const canEditRoom = hasClientPermission(myMember, room, 'edit_room');
  const canManageStaff = hasClientPermission(myMember, room, 'appoint_moderators');
  const canEmergency = hasClientPermission(myMember, room, 'emergency_controls');
  const canViewLogs = hasClientPermission(myMember, room, 'view_analytics');

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateRoomSettings(room.id, {
        ...form,
        seat_count: Number(form.seat_count),
        slow_mode_seconds: Number(form.slow_mode_seconds) || 0,
      });
      onToast('Room settings saved');
      await onRefresh();
    } catch (err) {
      onToast(err.message || 'Failed to save settings', true);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAbsence = async () => {
    setSaving(true);
    try {
      const expiresAt = absence.enabled
        ? new Date(Date.now() + Number(absence.hours || 24) * 3600 * 1000).toISOString()
        : null;
      await updateRoomSettings(room.id, {
        owner_absence_enabled: absence.enabled,
        deputy_owner_id: absence.enabled ? absence.deputy_owner_id || null : null,
        absence_expires_at: expiresAt,
        absence_permissions: absence.permissions,
      });
      onToast(absence.enabled ? 'Owner Absence Mode activated' : 'Owner Absence Mode disabled');
      await onRefresh();
    } catch (err) {
      onToast(err.message || 'Failed to update Absence Mode', true);
    } finally {
      setSaving(false);
    }
  };

  const handleEmergencyToggle = async (field, label) => {
    const nextVal = !room[field];
    const ok = window.confirm(`${nextVal ? 'ENABLE' : 'DISABLE'} ${label}?`);
    if (!ok) return;
    setSaving(true);
    try {
      await updateRoomSettings(room.id, { [field]: nextVal });
      onToast(`${label} ${nextVal ? 'enabled' : 'disabled'}`);
      await onRefresh();
    } catch (err) {
      onToast(err.message || 'Failed to toggle lockdown', true);
    } finally {
      setSaving(false);
    }
  };

  const handleMemberAction = async (targetId, action, payload = {}) => {
    setSaving(true);
    try {
      await manageMember(room.id, targetId, action, payload);
      onToast(`Action "${action}" applied`);
      await onRefresh();
    } catch (err) {
      onToast(err.message || 'Action denied', true);
    } finally {
      setSaving(false);
    }
  };

  const openPermEditor = (member) => {
    setEditingMemberId(member.user_id);
    setPermDraft(member.custom_permissions || {});
  };

  const saveCustomPerms = async () => {
    if (!editingMemberId) return;
    await handleMemberAction(editingMemberId, 'set_permissions', {
      permissions: permDraft,
      reason: 'Updated custom permission matrix',
    });
    setEditingMemberId(null);
  };

  const currentLvl = levels.find((l) => l.level === room.room_level) || { level: 1, xp_required: 0 };
  const nextLvl = levels.find((l) => l.level === room.room_level + 1);
  const progressPct = nextLvl
    ? Math.min(100, Math.round(((room.room_xp - currentLvl.xp_required) / Math.max(1, nextLvl.xp_required - currentLvl.xp_required)) * 100))
    : 100;

  return (
    <div className="lvr-modal-backdrop" onClick={onClose}>
      <div className="lvr-modal" onClick={(e) => e.stopPropagation()}>
        <div className="lvr-modal-header">
          <div>
            <h3 style={{ margin: 0, fontSize: 16 }}>Room Management Hub</h3>
            <div style={{ fontSize: 12, color: '#94a3b8' }}>
              {room.name} · ID: {room.room_code} · Lv.{room.room_level}
            </div>
          </div>
          <button className="lvr-icon-btn" onClick={onClose}>✕</button>
        </div>

        <div className="lvr-tabs">
          <button className={tab === 'settings' ? 'active' : ''} onClick={() => setTab('settings')}>Settings</button>
          <button className={tab === 'staff' ? 'active' : ''} onClick={() => setTab('staff')}>Members & Roles</button>
          <button className={tab === 'levels' ? 'active' : ''} onClick={() => setTab('levels')}>Levels (1–100)</button>
          {isOwner && (
            <button className={tab === 'absence' ? 'active' : ''} onClick={() => setTab('absence')}>Absence Mode</button>
          )}
          {canEmergency && (
            <button className={tab === 'security' ? 'active' : ''} onClick={() => setTab('security')}>Security</button>
          )}
          {canViewLogs && (
            <button className={tab === 'audit' ? 'active' : ''} onClick={() => setTab('audit')}>Audit Log</button>
          )}
        </div>

        <div className="lvr-modal-body">
          {/* TAB 1: ROOM SETTINGS */}
          {tab === 'settings' && (
            <form onSubmit={handleSaveSettings} className="lvr-form">
              <label>
                Room Name
                <input
                  value={form.name}
                  disabled={!canEditRoom}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                />
              </label>

              <div className="lvr-grid-2">
                <label>
                  Room Type
                  <select
                    value={form.room_type}
                    disabled={!canEditRoom}
                    onChange={(e) => setForm({ ...form, room_type: e.target.value })}
                  >
                    {ROOM_TYPES.map((rt) => (
                      <option key={rt.id} value={rt.id}>{rt.label}</option>
                    ))}
                  </select>
                </label>

                <label>
                  Mic Seat Capacity
                  <select
                    value={form.seat_count}
                    disabled={!canEditRoom}
                    onChange={(e) => setForm({ ...form, seat_count: Number(e.target.value) })}
                  >
                    {[4, 6, 8, 10, 12, 16].map((n) => (
                      <option key={n} value={n}>{n} Seats</option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="lvr-grid-2">
                <label>
                  Theme Background
                  <select
                    value={form.background_theme}
                    disabled={!canEditRoom}
                    onChange={(e) => setForm({ ...form, background_theme: e.target.value })}
                  >
                    {Object.entries(ROOM_THEMES).map(([k, v]) => (
                      <option key={k} value={k}>{v.name}</option>
                    ))}
                  </select>
                </label>

                <label>
                  Chat Slow Mode (seconds)
                  <input
                    type="number"
                    min="0"
                    max="120"
                    disabled={!canEditRoom}
                    value={form.slow_mode_seconds}
                    onChange={(e) => setForm({ ...form, slow_mode_seconds: e.target.value })}
                  />
                </label>
              </div>

              <label>
                Room Announcement
                <input
                  value={form.announcement}
                  disabled={!canEditRoom}
                  onChange={(e) => setForm({ ...form, announcement: e.target.value })}
                />
              </label>

              <label>
                Welcome Message
                <input
                  value={form.welcome_message}
                  disabled={!canEditRoom}
                  onChange={(e) => setForm({ ...form, welcome_message: e.target.value })}
                />
              </label>

              <label>
                Room Rules
                <textarea
                  rows={3}
                  value={form.rules}
                  disabled={!canEditRoom}
                  onChange={(e) => setForm({ ...form, rules: e.target.value })}
                />
              </label>

              {canEditRoom ? (
                <button type="submit" className="lvr-btn-primary" disabled={saving}>
                  {saving ? 'Saving...' : 'Save Room Settings'}
                </button>
              ) : (
                <div className="lvr-note">Only Owner or authorized staff can modify room settings.</div>
              )}
            </form>
          )}

          {/* TAB 2: MEMBERS, STAFF & CUSTOM PERMISSIONS */}
          {tab === 'staff' && (
            <div className="lvr-list">
              {editingMemberId ? (
                <div className="lvr-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                    <strong>Custom Permissions — {resolveProfileName(profilesMap[editingMemberId], editingMemberId)}</strong>
                    <button className="lvr-btn-sm" onClick={() => setEditingMemberId(null)}>Back</button>
                  </div>
                  <div className="lvr-perm-grid">
                    {ALL_PERMISSIONS.map((p) => (
                      <label key={p.key} className="lvr-checkbox-row">
                        <input
                          type="checkbox"
                          checked={Boolean(permDraft[p.key])}
                          onChange={(e) =>
                            setPermDraft({ ...permDraft, [p.key]: e.target.checked })
                          }
                        />
                        <span>{p.label}</span>
                      </label>
                    ))}
                  </div>
                  <button className="lvr-btn-primary" style={{ marginTop: 12 }} onClick={saveCustomPerms} disabled={saving}>
                    Save Custom Permissions
                  </button>
                </div>
              ) : (
                members.map((m) => {
                  const name = resolveProfileName(profilesMap[m.user_id], m.user_id);
                  const meta = ROLE_META[m.role] || ROLE_META.member;
                  const targetIsOwner = m.user_id === room.owner_id || m.role === 'owner';

                  return (
                    <div key={m.user_id} className="lvr-member-row">
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <strong>{name}</strong>
                          <span className="lvr-badge" style={{ background: meta.color }}>{meta.label}</span>
                          {m.is_vip && <span className="lvr-badge" style={{ background: '#eab308', color: '#000' }}>VIP</span>}
                          {m.is_banned && <span className="lvr-badge" style={{ background: '#ef4444' }}>BANNED</span>}
                          {m.is_muted_chat && <span className="lvr-badge" style={{ background: '#64748b' }}>Chat Muted</span>}
                          {m.is_muted_mic && <span className="lvr-badge" style={{ background: '#64748b' }}>Mic Restricted</span>}
                        </div>
                      </div>

                      {!targetIsOwner && (canManageStaff || hasClientPermission(myMember, room, 'mute_members')) && (
                        <div className="lvr-row-actions">
                          {canManageStaff && (
                            <select
                              value={m.role}
                              disabled={saving}
                              onChange={(e) =>
                                handleMemberAction(m.user_id, 'set_role', {
                                  value: e.target.value,
                                  reason: 'Staff role updated',
                                })
                              }
                            >
                              {isOwner && <option value="co_owner">Co-Owner</option>}
                              <option value="admin">Admin</option>
                              <option value="moderator">Moderator</option>
                              <option value="member">Member</option>
                            </select>
                          )}

                          {isOwner && (
                            <button className="lvr-btn-sm" onClick={() => openPermEditor(m)}>Perms</button>
                          )}

                          <button
                            className="lvr-btn-sm"
                            onClick={() =>
                              handleMemberAction(m.user_id, m.is_muted_chat ? 'unmute_chat' : 'mute_chat', {
                                reason: 'Moderation action',
                              })
                            }
                          >
                            {m.is_muted_chat ? 'Unmute Chat' : 'Mute Chat'}
                          </button>

                          {hasClientPermission(myMember, room, 'ban_members') && (
                            <button
                              className="lvr-btn-sm lvr-danger"
                              onClick={() => {
                                const reason = m.is_banned ? 'Unbanned by staff' : window.prompt('Ban reason:', 'Rule violation');
                                if (reason !== null) {
                                  handleMemberAction(m.user_id, m.is_banned ? 'unban' : 'ban', { reason });
                                }
                              }}
                            >
                              {m.is_banned ? 'Unban' : 'Ban'}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* TAB 3: ROOM LEVELS 1–100 */}
          {tab === 'levels' && (
            <div>
              <div className="lvr-card" style={{ marginBottom: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                  <strong>Room Level {room.room_level}</strong>
                  <span>{room.room_xp} {nextLvl ? `/ ${nextLvl.xp_required} XP` : 'XP (MAX)'}</span>
                </div>
                <div className="lvr-xp-bar">
                  <div className="lvr-xp-fill" style={{ width: `${progressPct}%` }} />
                </div>
                <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 6 }}>
                  Room Level belongs to this room and stays intact even if ownership is transferred.
                </div>
              </div>

              <div className="lvr-level-list">
                {levels.map((lvl) => {
                  const unlocked = room.room_level >= lvl.level;
                  return (
                    <div key={lvl.level} className={`lvr-level-row ${unlocked ? 'unlocked' : ''}`}>
                      <span className="lvr-badge" style={{ background: unlocked ? '#8b5cf6' : '#334155' }}>
                        Lv.{lvl.level}
                      </span>
                      <span style={{ flex: 1 }}>{lvl.reward_title}</span>
                      <span style={{ fontSize: 12, color: '#94a3b8' }}>{lvl.xp_required.toLocaleString()} XP</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 4: OWNER ABSENCE MODE */}
          {tab === 'absence' && isOwner && (
            <div className="lvr-form">
              <div className="lvr-note">
                Temporarily delegate selected room controls to a trusted deputy while you are away. Ownership never transfers automatically.
              </div>
              <label className="lvr-checkbox-row">
                <input
                  type="checkbox"
                  checked={absence.enabled}
                  onChange={(e) => setAbsence({ ...absence, enabled: e.target.checked })}
                />
                <span>Enable Owner Absence Mode</span>
              </label>

              <label>
                Trusted Deputy
                <select
                  value={absence.deputy_owner_id}
                  onChange={(e) => setAbsence({ ...absence, deputy_owner_id: e.target.value })}
                >
                  <option value="">-- Select Member --</option>
                  {members
                    .filter((m) => m.user_id !== room.owner_id && !m.is_banned)
                    .map((m) => (
                      <option key={m.user_id} value={m.user_id}>
                        {resolveProfileName(profilesMap[m.user_id], m.user_id)} ({m.role})
                      </option>
                    ))}
                </select>
              </label>

              <label>
                Auto-Expire After (Hours)
                <input
                  type="number"
                  min="1"
                  max="720"
                  value={absence.hours}
                  onChange={(e) => setAbsence({ ...absence, hours: e.target.value })}
                />
              </label>

              <div className="lvr-perm-grid">
                {ALL_PERMISSIONS.map((p) => (
                  <label key={p.key} className="lvr-checkbox-row">
                    <input
                      type="checkbox"
                      checked={Boolean(absence.permissions[p.key])}
                      onChange={(e) =>
                        setAbsence({
                          ...absence,
                          permissions: { ...absence.permissions, [p.key]: e.target.checked },
                        })
                      }
                    />
                    <span>{p.label}</span>
                  </label>
                ))}
              </div>

              <button className="lvr-btn-primary" onClick={handleSaveAbsence} disabled={saving}>
                Save Absence Mode
              </button>
            </div>
          )}

          {/* TAB 5: SECURITY & EMERGENCY LOCKDOWNS */}
          {tab === 'security' && canEmergency && (
            <div className="lvr-list">
              <div className="lvr-card">
                <h4 style={{ margin: '0 0 10px' }}>Emergency Lockdowns</h4>
                <div className="lvr-row-actions" style={{ flexWrap: 'wrap' }}>
                  <button
                    className={`lvr-btn-sm ${room.is_locked ? 'lvr-danger' : ''}`}
                    onClick={() => handleEmergencyToggle('is_locked', 'Room Entry Lockdown')}
                  >
                    Room Entry: {room.is_locked ? 'LOCKED' : 'Open'}
                  </button>
                  <button
                    className={`lvr-btn-sm ${room.mic_lockdown ? 'lvr-danger' : ''}`}
                    onClick={() => handleEmergencyToggle('mic_lockdown', 'Microphone Lockdown')}
                  >
                    Mic Stage: {room.mic_lockdown ? 'LOCKED' : 'Open'}
                  </button>
                  <button
                    className={`lvr-btn-sm ${room.chat_lockdown ? 'lvr-danger' : ''}`}
                    onClick={() => handleEmergencyToggle('chat_lockdown', 'Chat Lockdown')}
                  >
                    Room Chat: {room.chat_lockdown ? 'LOCKED' : 'Open'}
                  </button>
                </div>
              </div>

              {isOwner && (
                <div className="lvr-card" style={{ borderColor: '#7f1d1d' }}>
                  <h4 style={{ margin: '0 0 8px', color: '#fca5a5' }}>Owner Danger Zone</h4>
                  <p style={{ fontSize: 12, color: '#94a3b8', marginTop: 0 }}>
                    Transferring ownership keeps Room Level ({room.room_level}) and Room EXP ({room.room_xp}) on this room.
                  </p>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <select
                      id="luna-transfer-target"
                      defaultValue=""
                      style={{ flex: 1, minWidth: 160 }}
                    >
                      <option value="">Select new owner...</option>
                      {members
                        .filter((m) => m.user_id !== room.owner_id && !m.is_banned)
                        .map((m) => (
                          <option key={m.user_id} value={m.user_id}>
                            {resolveProfileName(profilesMap[m.user_id], m.user_id)}
                          </option>
                        ))}
                    </select>
                    <button
                      className="lvr-btn-sm lvr-danger"
                      onClick={() => {
                        const sel = document.getElementById('luna-transfer-target');
                        if (!sel?.value) return onToast('Pick a member first', true);
                        if (!window.confirm('Transfer full room ownership to this member? You will become Co-Owner.')) return;
                        handleMemberAction(sel.value, 'transfer_ownership', { reason: 'Owner transferred room' });
                      }}
                    >
                      Transfer Ownership
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 6: AUDIT LOG */}
          {tab === 'audit' && canViewLogs && (
            <div className="lvr-list">
              {auditLogs.length === 0 && <div className="lvr-note">No moderation or staff actions recorded yet.</div>}
              {auditLogs.map((log) => (
                <div key={log.id} className="lvr-audit-row">
                  <div>
                    <strong>{resolveProfileName(profilesMap[log.actor_id], log.actor_id)}</strong>{' '}
                    <span className="lvr-badge" style={{ background: '#334155' }}>{log.action}</span>
                    {log.target_user_id && (
                      <span> → {resolveProfileName(profilesMap[log.target_user_id], log.target_user_id)}</span>
                    )}
                  </div>
                  {log.reason && <div style={{ fontSize: 12, color: '#cbd5e1' }}>Reason: {log.reason}</div>}
                  <div style={{ fontSize: 11, color: '#64748b' }}>
                    {new Date(log.created_at).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
