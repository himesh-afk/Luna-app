import React, { useEffect, useState } from 'react';
import { supabase, isStaffRole } from '../lib/supabase.js';

export default function ProfilePage({ profile, onProfileUpdated, onToast }) {
  const [counts, setCounts] = useState({ followers: 0, following: 0, friends: 0 });
  const [editing, setEditing] = useState(false);
  const [displayName, setDisplayName] = useState(profile.display_name);
  const [bio, setBio] = useState(profile.bio || '');
  const [frame, setFrame] = useState(profile.profile_frame || 'none');

  useEffect(() => {
    async function loadCounts() {
      const [{ count: followers }, { count: following }, { count: friends }] = await Promise.all([
        supabase.from('follows').select('*', { count: 'exact', head: true }).eq('following_id', profile.id),
        supabase.from('follows').select('*', { count: 'exact', head: true }).eq('follower_id', profile.id),
        supabase.from('friendships').select('*', { count: 'exact', head: true }).eq('status', 'accepted').or(`requester_id.eq.${profile.id},addressee_id.eq.${profile.id}`)
      ]);
      setCounts({ followers: followers || 0, following: following || 0, friends: friends || 0 });
    }
    loadCounts();
  }, [profile.id]);

  async function saveEdits(e) {
    e.preventDefault();
    const { data, error } = await supabase.rpc('update_profile_safe', {
      p_username: profile.username,
      p_display_name: displayName,
      p_bio: bio,
      p_avatar_emoji: profile.avatar_emoji,
      p_avatar_url: profile.avatar_url,
      p_dob: profile.dob,
      p_gender: profile.gender,
      p_profile_frame: frame,
      p_profile_bg: profile.profile_bg,
      p_accept_terms: false
    });
    if (error) return onToast(error.message);
    onProfileUpdated(data);
    setEditing(false);
    onToast('Profile updated!');
  }

  return (
    <div className="scroll-body">
      <div className="card" style={{ background: 'linear-gradient(135deg, #3b136c, #7a174c 65%, #5b2b0d)' }}>
        <div className="between">
          <div className="row">
            <div className={`avatar lg ${frame !== 'none' ? `frame-${frame}` : ''}`}>
              {profile.avatar_url ? <img src={profile.avatar_url} alt="" /> : profile.avatar_emoji}
            </div>
            <div>
              <div style={{ fontSize: 18, fontWeight: 900 }}>{profile.display_name}</div>
              <div className="muted" style={{ color: '#f3e8ff' }}>@{profile.username} • ID: {profile.user_code}</div>
              <div className="row" style={{ marginTop: 4, gap: 6 }}>
                <span className="badge">Lv.{profile.level} ({profile.xp} XP)</span>
                {isStaffRole(profile.role) && <span className="badge staff">{profile.role}</span>}
              </div>
            </div>
          </div>
          <button className="btn btn-sm" onClick={() => setEditing(v => !v)}>Edit</button>
        </div>
        <p style={{ fontSize: 12.5, opacity: 0.92 }}>{profile.bio}</p>
        <div className="grid-3" style={{ textAlign: 'center', paddingTop: 4 }}>
          <div><b>{counts.friends}</b><div className="muted">Friends</div></div>
          <div><b>{counts.followers}</b><div className="muted">Followers</div></div>
          <div><b>{counts.following}</b><div className="muted">Following</div></div>
        </div>
      </div>

      <div className="grid-2">
        <div className="card"><b>🪙 {Number(profile.coins).toLocaleString('en-IN')}</b><span className="muted">Server-Validated Coins</span></div>
        <div className="card"><b>✨ {Number(profile.charm).toLocaleString('en-IN')}</b><span className="muted">Charm & Gifts ({profile.gifts_received_count})</span></div>
        <div className="card"><b>🎮 {profile.games_played}</b><span className="muted">Games Played</span></div>
        <div className="card"><b>🏆 {profile.games_won}</b><span className="muted">Games Won</span></div>
      </div>

      {editing && (
        <form className="card" onSubmit={saveEdits}>
          <div>
            <label className="label">Display Name</label>
            <input className="field" value={displayName} onChange={e => setDisplayName(e.target.value)} />
          </div>
          <div>
            <label className="label">Bio</label>
            <textarea className="field" rows={2} value={bio} onChange={e => setBio(e.target.value)} />
          </div>
          <div>
            <label className="label">Profile Frame</label>
            <select className="field" value={frame} onChange={e => setFrame(e.target.value)}>
              <option value="none">Default</option>
              <option value="gold">Royal Gold</option>
              <option value="neon">Neon Pink</option>
              <option value="emerald">Emerald Aura</option>
            </select>
          </div>
          <button className="btn btn-gold" type="submit">Save Changes</button>
        </form>
      )}

      <button className="btn btn-danger" onClick={() => supabase.auth.signOut()}>Sign Out</button>
    </div>
  );
}
