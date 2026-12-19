import React, { useEffect, useState, useMemo, useCallback } from 'react';
import {
  Search,
  Plus,
  Lock,
  Users,
  Radio,
  Heart,
  Gavel,
  Youtube,
  Gamepad2,
  X,
  Sparkles,
} from 'lucide-react';
import { supabase } from '../lib/supabase.js';

const LOBBY_TABS = ['Related', 'All', 'Popular'];
const CATEGORY_CHIPS = ['All', 'Friends', 'Music', 'Video', 'Games', 'Chats'];
const ROOM_TAGS = ['Friends', 'Music', 'Game', 'Chats'];

const CREATE_MODES = [
  { id: 'normal', label: 'Normal', icon: Radio, color: '#38BDF8' },
  { id: 'acquaint', label: 'Acquaint', icon: Heart, color: '#F472B6' },
  { id: 'auction', label: 'Auction', icon: Gavel, color: '#FACC15' },
  { id: 'video', label: 'Video', icon: Youtube, color: '#EF4444' },
  { id: 'games', label: 'Games', icon: Gamepad2, color: '#A78BFA', isNew: true },
];

export default function RoomsPage({ profile, onEnterRoom, onToast }) {
  const [rooms, setRooms] = useState([]);
  const [seatCounts, setSeatCounts] = useState({});
  const [hostsMap, setHostsMap] = useState({});
  const [loading, setLoading] = useState(true);

  // Lobby filters
  const [lobbyTab, setLobbyTab] = useState('All');
  const [category, setCategory] = useState('All');
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Create Voice Room modal state
  const [showCreate, setShowCreate] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newMode, setNewMode] = useState('normal');
  const [newTag, setNewTag] = useState('Friends');
  const [newLocked, setNewLocked] = useState(false);
  const [creating, setCreating] = useState(false);

  const loadRooms = useCallback(async () => {
    setLoading(true);
    try {
      const [roomsRes, seatsRes] = await Promise.all([
        supabase.from('rooms').select('*').order('created_at', { ascending: false }).limit(40),
        supabase.from('room_seats').select('room_id, user_id').not('user_id', 'is', null),
      ]);

      const list = roomsRes.data || [];
      setRooms(list);

      const counts = {};
      (seatsRes.data || []).forEach((s) => {
        counts[s.room_id] = (counts[s.room_id] || 0) + 1;
      });
      setSeatCounts(counts);

      const hostIds = [...new Set(list.map((r) => r.host_id || r.owner_id || r.created_by).filter(Boolean))];
      if (hostIds.length) {
        const { data: hostProfiles } = await supabase
          .from('profiles')
          .select('id, display_name, avatar_url, level')
          .in('id', hostIds);
        if (hostProfiles) {
          const map = {};
          hostProfiles.forEach((p) => {
            map[p.id] = p;
          });
          setHostsMap(map);
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRooms();
  }, [loadRooms]);

  const handleCreateRoom = async (e) => {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title) {
      onToast?.('Enter a room title first');
      return;
    }
    setCreating(true);
    try {
      const hostKey =
        rooms[0] && 'owner_id' in rooms[0] && !('host_id' in rooms[0])
          ? 'owner_id'
          : 'host_id';

      const { data, error } = await supabase
        .from('rooms')
        .insert({
          name: title,
          [hostKey]: profile.id,
          room_mode: newMode,
          room_tag: newTag,
          is_password_protected: newLocked,
        })
        .select('*')
        .single();

      if (error) {
        onToast?.(error.message);
        return;
      }

      setShowCreate(false);
      setNewTitle('');
      onToast?.(`Created "${data.name || data.title}"!`);
      loadRooms();
      onEnterRoom?.(data);
    } finally {
      setCreating(false);
    }
  };

  const visibleRooms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = [...rooms];

    if (lobbyTab === 'Related') {
      list = list.filter((r) => (r.host_id || r.owner_id) === profile.id || (seatCounts[r.id] || 0) > 0);
    } else if (lobbyTab === 'Popular') {
      list.sort((a, b) => (seatCounts[b.id] || 0) - (seatCounts[a.id] || 0));
    }

    return list.filter((r) => {
      const title = (r.name || r.title || '').toLowerCase();
      const tag = (r.room_tag || r.category || '').toLowerCase();
      const mode = (r.room_mode || 'normal').toLowerCase();
      const matchesQ = !q || title.includes(q) || tag.includes(q) || mode.includes(q);
      const matchesCat =
        category === 'All' ||
        tag.includes(category.toLowerCase()) ||
        mode.includes(category.toLowerCase());
      return matchesQ && matchesCat;
    });
  }, [rooms, lobbyTab, category, searchQuery, profile.id, seatCounts]);

  return (
    <div className="lobby-shell">
      {/* Top Bar: Related | All | Popular + Search + Create (+) */}
      <header className="lobby-header">
        <div className="lobby-tabs">
          {LOBBY_TABS.map((t) => (
            <button
              key={t}
              className={`lobby-tab ${lobbyTab === t ? 'active' : ''}`}
              onClick={() => setLobbyTab(t)}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="lobby-actions">
          <button
            className="lobby-icon-btn"
            onClick={() => setShowSearch((v) => !v)}
            title="Search rooms"
          >
            <Search size={18} />
          </button>
          <button
            className="lobby-create-fab"
            onClick={() => setShowCreate(true)}
            title="Create Voice Room"
          >
            <Plus size={18} />
          </button>
        </div>
      </header>

      {showSearch && (
        <div className="lobby-search-row">
          <input
            type="text"
            placeholder="Search room name, tag, or mode..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            autoFocus
          />
        </div>
      )}

      {/* Promo Banner */}
      <div className="lobby-promo" onClick={() => setShowCreate(true)}>
        <div>
          <div className="lobby-promo-tag">
            <Sparkles size={12} /> LUNA VOICE PARTY
          </div>
          <h3>Host a 5-Mode Room & Earn Charm</h3>
          <p>Normal • Acquaint • Auction • YouTube Watch Party • Games</p>
        </div>
        <span className="lobby-promo-cta">Host +</span>
      </div>

      {/* Category Filter Chips */}
      <div className="lobby-chips">
        {CATEGORY_CHIPS.map((c) => (
          <button
            key={c}
            className={`lobby-chip ${category === c ? 'active' : ''}`}
            onClick={() => setCategory(c)}
          >
            {c}
          </button>
        ))}
      </div>

      {/* Room List Rows */}
      <div className="lobby-list">
        {loading ? (
          <div className="lobby-empty">Loading voice rooms...</div>
        ) : visibleRooms.length === 0 ? (
          <div className="lobby-empty">
            <p>No rooms found in this tab yet.</p>
            <button className="lobby-confirm-btn" onClick={() => setShowCreate(true)}>
              Create Voice Room
            </button>
          </div>
        ) : (
          visibleRooms.map((room) => {
            const roomName = room.name || room.title || 'LUNA Room';
            const host = hostsMap[room.host_id || room.owner_id];
            const count = seatCounts[room.id] || 0;
            const modeLabel = (room.room_mode || 'normal').toUpperCase();
            const tagLabel = room.room_tag || 'Friends';

            return (
              <button
                key={room.id}
                className="lobby-room-row"
                onClick={() => onEnterRoom?.(room)}
              >
                <div className="lobby-room-thumb">
                  {host?.avatar_url ? (
                    <img src={host.avatar_url} alt={roomName} />
                  ) : (
                    <span>{roomName.slice(0, 1).toUpperCase()}</span>
                  )}
                  <span className="lobby-mode-pill">{modeLabel}</span>
                </div>

                <div className="lobby-room-info">
                  <div className="lobby-room-name">
                    <span>{roomName}</span>
                    {room.is_password_protected && <Lock size={13} />}
                  </div>
                  <div className="lobby-room-meta">
                    <span className="lobby-tag-badge">{tagLabel}</span>
                    <span className="lobby-live-count">
                      <Users size={12} /> {Math.max(count, 1)}
                    </span>
                    <span className="lobby-host-by">
                      {host?.display_name ? `by ${host.display_name}` : ''}
                    </span>
                  </div>
                </div>

                <div className="lobby-medals">
                  <span className="medal-dot m-gold">👑</span>
                  <span className="medal-dot m-silver">✨</span>
                </div>
              </button>
            );
          })
        )}
      </div>

      {/* Create Voice Room Modal */}
      {showCreate && (
        <div className="wp-backdrop" onClick={() => setShowCreate(false)}>
          <form
            className="wp-sheet create-room-sheet"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleCreateRoom}
          >
            <div className="wp-sheet-head">
              <button
                type="button"
                className="wp-close-x"
                onClick={() => setShowCreate(false)}
              >
                <X size={16} />
              </button>
              <div className="wp-sheet-title">Create Voice Room</div>
              <div style={{ width: 30 }} />
            </div>

            <input
              type="text"
              className="create-title-input"
              placeholder="Enter room title"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              maxLength={40}
              required
            />

            <div className="create-toggle-row">
              <span>Password Protected</span>
              <button
                type="button"
                className={`create-switch ${newLocked ? 'on' : ''}`}
                onClick={() => setNewLocked((v) => !v)}
              >
                <span />
              </button>
            </div>

            <div className="create-label">Room mode</div>
            <div className="create-mode-grid">
              {CREATE_MODES.map((m) => {
                const Icon = m.icon;
                return (
                  <button
                    key={m.id}
                    type="button"
                    className={`create-mode-card ${newMode === m.id ? 'active' : ''}`}
                    onClick={() => setNewMode(m.id)}
                  >
                    {m.isNew && <span className="create-new-pill">NEW</span>}
                    <Icon size={22} color={m.color} />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="create-label">Select Room Tag</div>
            <div className="create-tag-row">
              {ROOM_TAGS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  className={`create-tag-pill ${newTag === tag ? 'active' : ''}`}
                  onClick={() => setNewTag(tag)}
                >
                  {tag}
                </button>
              ))}
            </div>

            <button type="submit" className="lobby-confirm-btn" disabled={creating}>
              {creating ? 'Creating...' : 'Confirm'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
