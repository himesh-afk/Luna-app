import React, { useCallback, useEffect, useState } from 'react';
import { createVoiceRoom, ROOM_THEMES, ROOM_TYPES } from '../lib/roomEngine';
import { fetchRoomsWithOccupancy } from '../lib/socialEngine';

const CATEGORIES = ['All', 'Social', 'Music', 'Games', 'PK Arena', 'Family'];

export default function VoiceRoomsTab({ user, onEnterRoom, onToast }) {
  const [rooms, setRooms] = useState([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    name: '',
    category: 'Social',
    room_type: 'public',
    seat_count: 8,
    background_theme: 'midnight',
    password: '',
  });

  const loadRooms = useCallback(async () => {
    try {
      const data = await fetchRoomsWithOccupancy();
      setRooms(data || []);
    } catch (err) {
      onToast?.(err.message || 'Could not load rooms', true);
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    loadRooms();
  }, [loadRooms]);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!user?.id) return onToast?.('Please sign in first', true);
    setBusy(true);
    try {
      const created = await createVoiceRoom(user.id, form);
      setShowCreate(false);
      onToast?.('Stage live! Entering room...');
      onEnterRoom?.(created.id);
    } catch (err) {
      onToast?.(err.message || 'Could not create room', true);
    } finally {
      setBusy(false);
    }
  };

  const handleQuickJoinById = (e) => {
    e.preventDefault();
    const q = search.trim().toLowerCase();
    if (!q) return;
    const exact = rooms.find(
      (r) => String(r.room_code || '').toLowerCase() === q || String(r.id).toLowerCase() === q
    );
    if (exact) {
      onEnterRoom?.(exact.id);
    } else {
      onToast?.('No room found with that exact ID', true);
    }
  };

  const filtered = rooms
    .filter((r) => {
      const q = search.trim().toLowerCase();
      const matchQuery =
        !q ||
        String(r.name || '').toLowerCase().includes(q) ||
        String(r.room_code || '').toLowerCase().includes(q);
      const matchCat = category === 'All' || String(r.category || '').toLowerCase() === category.toLowerCase();
      return matchQuery && matchCat;
    })
    .sort((a, b) => (b.active_speakers || 0) - (a.active_speakers || 0) || (b.room_level || 1) - (a.room_level || 1));

  return (
    <div className="lp-page" style={{ paddingBottom: 94 }}>
      <div className="lp-header">
        <div>
          <h2 style={{ margin: 0, fontSize: 21 }}>Voice Rooms</h2>
          <div style={{ fontSize: 11, color: '#94a3b8' }}>
            {rooms.length} stages live · {rooms.reduce((s, r) => s + (r.active_speakers || 0), 0)} talking now
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="lvr-icon-btn" title="Refresh" onClick={loadRooms}>↻</button>
          <button className="lvr-btn-primary" onClick={() => setShowCreate(!showCreate)}>
            {showCreate ? 'Close' : '+ Host Room'}
          </button>
        </div>
      </div>

      {/* SEARCH + INSTANT JOIN BY ROOM ID */}
      <form onSubmit={handleQuickJoinById} style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search room name or enter Room ID..."
          style={{
            flex: 1,
            background: 'rgba(255,255,255,0.08)',
            border: '1px solid rgba(255,255,255,0.14)',
            color: '#fff',
            borderRadius: 11,
            padding: '9px 12px',
            fontSize: 13,
          }}
        />
        {search.trim() && (
          <button type="submit" className="lvr-btn-sm">Go ID</button>
        )}
      </form>

      {/* CATEGORY FILTER PILLS */}
      <div className="lvr-tabs" style={{ padding: '0 0 10px', marginBottom: 10 }}>
        {CATEGORIES.map((cat) => (
          <button key={cat} className={category === cat ? 'active' : ''} onClick={() => setCategory(cat)}>
            {cat}
          </button>
        ))}
      </div>

      {/* CREATE ROOM CARD */}
      {showCreate && (
        <form onSubmit={handleCreate} className="lvr-card lvr-form" style={{ marginBottom: 14, borderColor: '#8b5cf6' }}>
          <strong style={{ fontSize: 14 }}>Create New Voice Stage</strong>
          <input
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Room name (e.g. Late Night Karaoke & PK)"
            required
          />
          <div className="lvr-grid-2">
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              {CATEGORIES.filter((c) => c !== 'All').map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select value={form.room_type} onChange={(e) => setForm({ ...form, room_type: e.target.value })}>
              {ROOM_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          </div>
          <div className="lvr-grid-2">
            <select value={form.seat_count} onChange={(e) => setForm({ ...form, seat_count: Number(e.target.value) })}>
              {[4, 6, 8, 10, 12, 16].map((n) => <option key={n} value={n}>{n} Mic Seats</option>)}
            </select>
            <select value={form.background_theme} onChange={(e) => setForm({ ...form, background_theme: e.target.value })}>
              {Object.entries(ROOM_THEMES).map(([k, v]) => (
                <option key={k} value={k}>{v.name}</option>
              ))}
            </select>
          </div>
          {form.room_type === 'password' && (
            <input
              type="password"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder="Room password"
            />
          )}
          <button type="submit" className="lvr-btn-primary" disabled={busy}>
            {busy ? 'Launching Stage...' : 'Launch Voice Room'}
          </button>
        </form>
      )}

      {loading && <div className="lvr-note">Loading live rooms...</div>}

      {/* LIVE ROOM DIRECTORY */}
      <div className="lvr-list">
        {!loading && filtered.length === 0 && (
          <div className="lvr-note">No rooms match this filter yet — tap + Host Room to launch yours!</div>
        )}
        {filtered.map((r) => {
          const theme = ROOM_THEMES[r.background_theme] || ROOM_THEMES.midnight;
          return (
            <div
              key={r.id}
              className="lvr-card"
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
                cursor: 'pointer',
                borderLeft: `3px solid ${theme.accent}`,
              }}
              onClick={() => onEnterRoom?.(r.id)}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                <div
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: 14,
                    background: theme.bg,
                    border: `2px solid ${theme.accent}`,
                    display: 'grid',
                    placeItems: 'center',
                    fontWeight: 900,
                    fontSize: 15,
                    flexShrink: 0,
                  }}
                >
                  {(r.name || 'LU').slice(0, 2).toUpperCase()}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                    <strong className="lvr-truncate" style={{ fontSize: 14 }}>{r.name}</strong>
                    <span className="lvr-badge" style={{ background: theme.accent }}>Lv.{r.room_level}</span>
                    {r.active_speakers > 0 && (
                      <span className="lvr-badge" style={{ background: '#10b981' }}>
                        🎙️ {r.active_speakers}/{r.seat_count}
                      </span>
                    )}
                    {r.room_type === 'password' && (
                      <span className="lvr-badge" style={{ background: '#f59e0b', color: '#000' }}>🔒</span>
                    )}
                  </div>
                  <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 3 }}>
                    ID: {r.room_code} · {r.category || 'Social'} · {r.language || 'English'}
                  </div>
                </div>
              </div>
              <button className="lvr-btn-primary">Enter</button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
