import React, { useEffect, useState, useMemo, useCallback } from 'react';
import {
  Coins,
  Flame,
  Search,
  Sparkles,
  Sun,
  Moon,
  Radio,
  Users,
  Plus,
  UserPlus,
  UserCheck,
  CalendarCheck,
  Trophy,
} from 'lucide-react';
import { supabase } from '../lib/supabase.js';

const ROOM_FILTERS = ['All', 'Voice', 'Chill', 'Music', 'Games'];

export default function HomePage({
  profile,
  onEnterRoom,
  onOpenRoomsTab,
  onProfileUpdated,
  onToast,
  theme,
  onToggleTheme,
}) {
  const [rooms, setRooms] = useState([]);
  const [seatCounts, setSeatCounts] = useState({});
  const [people, setPeople] = useState([]);
  const [hostsMap, setHostsMap] = useState({});
  const [followingMap, setFollowingMap] = useState({});
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState('All');
  const [claimingDaily, setClaimingDaily] = useState(false);
  const [loading, setLoading] = useState(true);

  const todayISO = new Date().toISOString().slice(0, 10);
  const claimedToday = profile?.last_daily_claim_date === todayISO;

  const loadHomeData = useCallback(async () => {
    setLoading(true);
    try {
      const [roomsRes, seatsRes, peopleRes, followsRes] = await Promise.all([
        supabase.from('rooms').select('*').order('created_at', { ascending: false }).limit(24),
        supabase.from('room_seats').select('room_id, user_id').not('user_id', 'is', null),
        supabase
          .from('profiles')
          .select('id, username, display_name, user_code, avatar_url, level, charm, active_frame_id')
          .order('charm', { ascending: false })
          .limit(15),
        supabase.from('follows').select('following_id').eq('follower_id', profile.id),
      ]);

      const roomList = roomsRes.data || [];
      setRooms(roomList);

      const counts = {};
      (seatsRes.data || []).forEach((s) => {
        counts[s.room_id] = (counts[s.room_id] || 0) + 1;
      });
      setSeatCounts(counts);

      const peopleList = peopleRes.data || [];
      setPeople(peopleList);

      const pMap = {};
      peopleList.forEach((p) => {
        pMap[p.id] = p;
      });
      setHostsMap(pMap);

      const fMap = {};
      (followsRes.data || []).forEach((f) => {
        fMap[f.following_id] = true;
      });
      setFollowingMap(fMap);
    } finally {
      setLoading(false);
    }
  }, [profile.id]);

  useEffect(() => {
    loadHomeData();
  }, [loadHomeData]);

  const handleClaimDaily = async () => {
    if (claimingDaily || claimedToday) return;
    setClaimingDaily(true);
    try {
      const { data, error } = await supabase.rpc('claim_daily_reward');
      if (error) {
        onToast?.(error.message);
        return;
      }
      if (data) {
        onProfileUpdated?.({
          coins: data.new_balance,
          daily_streak: data.streak_day,
          last_daily_claim_date: todayISO,
        });
        onToast?.(`Day ${data.streak_day} Streak! +${data.coins_earned} Coins & +${data.xp_earned} XP`);
      }
    } finally {
      setClaimingDaily(false);
    }
  };

  const handleToggleFollow = async (targetId) => {
    if (!targetId || targetId === profile.id) return;
    const isFollowing = Boolean(followingMap[targetId]);

    if (isFollowing) {
      const { error } = await supabase
        .from('follows')
        .delete()
        .eq('follower_id', profile.id)
        .eq('following_id', targetId);
      if (!error) {
        setFollowingMap((prev) => ({ ...prev, [targetId]: false }));
        onToast?.('Unfollowed user');
      }
    } else {
      const { error } = await supabase
        .from('follows')
        .insert({ follower_id: profile.id, following_id: targetId });
      if (!error) {
        setFollowingMap((prev) => ({ ...prev, [targetId]: true }));
        onToast?.('Following user!');
      } else {
        onToast?.(error.message);
      }
    }
  };

  const filteredRooms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rooms.filter((r) => {
      const title = (r.title || r.name || '').toLowerCase();
      const cat = (r.category || r.theme || '').toLowerCase();
      const matchesSearch = !q || title.includes(q) || cat.includes(q);
      const matchesFilter = activeFilter === 'All' || cat.includes(activeFilter.toLowerCase());
      return matchesSearch && matchesFilter;
    });
  }, [rooms, searchQuery, activeFilter]);

  const filteredPeople = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return people
      .filter((p) => p.id !== profile.id)
      .filter((p) => {
        if (!q) return true;
        return (
          (p.display_name || '').toLowerCase().includes(q) ||
          (p.username || '').toLowerCase().includes(q) ||
          (p.user_code || '').toLowerCase().includes(q)
        );
      });
  }, [people, profile.id, searchQuery]);

  return (
    <div className="home-shell">
      {/* Top Status Bar */}
      <header className="home-topbar">
        <div className="home-brand">
          <div className="home-brand-dot">🌙</div>
          <div>
            <div className="home-greeting">Hey, {profile?.display_name || 'Player'}</div>
            <div className="home-sub-id">Lv.{profile?.level || 1} • ID: {profile?.user_code || 'LUNA'}</div>
          </div>
        </div>

        <div className="home-top-actions">
          <div className="home-wallet-pill">
            <Coins size={14} />
            <span>{(profile?.coins ?? 0).toLocaleString()}</span>
          </div>
          <button
            className="home-circle-btn"
            onClick={onToggleTheme}
            title="Switch Dark / Light Theme"
          >
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>
        </div>
      </header>

      {/* Search Bar */}
      <div className="home-search-wrap">
        <Search size={16} className="home-search-icon" />
        <input
          type="text"
          className="home-search-input"
          placeholder="Search rooms, @username, or LUNA ID..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
      </div>

      {/* Hero Daily Streak & Create Room Banner */}
      <section className="home-hero-banner">
        <div className="home-hero-copy">
          <span className="home-hero-badge">
            <Sparkles size={12} /> LUNA LIVE UNIVERSE
          </span>
          <h2 className="home-hero-title">Daily Streak & Voice Lounge</h2>
          <p className="home-hero-desc">
            Day {profile?.daily_streak || 0} streak • Claim daily coins or jump straight onto a live mic stage.
          </p>
        </div>

        <div className="home-hero-btns">
          <button
            className={`home-daily-btn ${claimedToday ? 'is-claimed' : ''}`}
            disabled={claimedToday || claimingDaily}
            onClick={handleClaimDaily}
          >
            <CalendarCheck size={15} />
            <span>{claimedToday ? 'Claimed Today' : claimingDaily ? 'Claiming...' : 'Claim Daily Coins'}</span>
          </button>

          <button className="home-create-btn" onClick={onOpenRoomsTab}>
            <Plus size={15} />
            <span>Create Room</span>
          </button>
        </div>
      </section>

      {/* Live Voice Rooms Section */}
      <section className="home-section">
        <div className="home-section-head">
          <div className="home-section-title">
            <Radio size={16} />
            <span>Live Voice Rooms</span>
          </div>
          <button className="home-link-btn" onClick={loadHomeData}>Refresh</button>
        </div>

        <div className="home-filter-row">
          {ROOM_FILTERS.map((f) => (
            <button
              key={f}
              className={`home-filter-pill ${activeFilter === f ? 'active' : ''}`}
              onClick={() => setActiveFilter(f)}
            >
              {f}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="home-empty-card">Loading live rooms...</div>
        ) : filteredRooms.length === 0 ? (
          <div className="home-empty-card">
            <p>No rooms match right now.</p>
            <button className="home-create-btn" onClick={onOpenRoomsTab}>
              <Plus size={15} /> Start a New Room
            </button>
          </div>
        ) : (
          <div className="home-room-grid">
            {filteredRooms.map((room) => {
              const title = room.title || room.name || 'LUNA Lounge';
              const hostId = room.host_id || room.owner_id || room.created_by;
              const host = hostsMap[hostId];
              const seatedCount = seatCounts[room.id] || 0;

              return (
                <button
                  key={room.id}
                  className="home-room-card"
                  onClick={() => onEnterRoom(room)}
                >
                  <div className="home-room-top">
                    <span className="home-live-tag">
                      <span className="vr-live-dot" /> LIVE
                    </span>
                    <span className="home-seat-count">
                      <Users size={11} /> {seatedCount}
                    </span>
                  </div>

                  <div className="home-room-title">{title}</div>
                  <div className="home-room-host">
                    Host: {host?.display_name || 'LUNA Host'}
                  </div>

                  <div className="home-room-footer">
                    <span className="home-theme-chip">{room.theme || room.category || 'moon-temple'}</span>
                    <span className="home-join-cta">Join →</span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Top Creators & Suggested Friends */}
      <section className="home-section">
        <div className="home-section-head">
          <div className="home-section-title">
            <Trophy size={16} />
            <span>Top Charm & People</span>
          </div>
        </div>

        {filteredPeople.length === 0 ? (
          <div className="home-empty-card">Invite friends to LUNA to see them here!</div>
        ) : (
          <div className="home-people-row">
            {filteredPeople.map((person) => {
              const isFollowing = Boolean(followingMap[person.id]);
              return (
                <div key={person.id} className="home-person-card">
                  <div className="home-person-avatar">
                    {person.avatar_url ? (
                      <img src={person.avatar_url} alt={person.display_name} />
                    ) : (
                      <span>{(person.display_name || 'U').slice(0, 1).toUpperCase()}</span>
                    )}
                  </div>
                  <div className="home-person-name">{person.display_name || 'Player'}</div>
                  <div className="home-person-charm">
                    <Flame size={11} /> {(person.charm || 0).toLocaleString()}
                  </div>
                  <button
                    className={`home-follow-btn ${isFollowing ? 'following' : ''}`}
                    onClick={() => handleToggleFollow(person.id)}
                  >
                    {isFollowing ? <UserCheck size={12} /> : <UserPlus size={12} />}
                    <span>{isFollowing ? 'Following' : 'Follow'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
