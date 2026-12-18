import React, { useState } from 'react';
import { supabase } from '../lib/supabase.js';

const EMOJIS = ['🌙', '😎', '👑', '🔥', '🐺', '🦊', '🎧', '⚡', '💎', '🌸'];

export default function OnboardingPage({ profile, onCompleted, onToast }) {
  const [username, setUsername] = useState(profile.username || '');
  const [displayName, setDisplayName] = useState(profile.display_name || '');
  const [dob, setDob] = useState(profile.dob || '');
  const [gender, setGender] = useState(profile.gender || '');
  const [avatarEmoji, setAvatarEmoji] = useState(profile.avatar_emoji || '🌙');
  const [avatarUrl, setAvatarUrl] = useState(profile.avatar_url || '');
  const [agreed, setAgreed] = useState(Boolean(profile.terms_accepted_at));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handlePhotoUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true); setError('');
    try {
      const ext = file.name.split('.').pop() || 'png';
      const path = `${profile.id}/avatar-${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage.from('avatars').upload(path, file, { upsert: true });
      if (upErr) throw upErr;
      const { data } = supabase.storage.from('avatars').getPublicUrl(path);
      setAvatarUrl(data.publicUrl);
      onToast('Profile photo uploaded!');
    } catch (err) {
      setError('Photo upload failed: ' + err.message + ' (Make sure the public "avatars" bucket exists in Supabase Storage.)');
    } finally {
      setBusy(false);
    }
  }

  async function handleSave(e) {
    e.preventDefault();
    setError('');
    if (!agreed) return setError('Please accept the Terms & Privacy Policy to continue.');
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(username.trim())) {
      return setError('Username must be 3–20 letters, numbers, or underscores.');
    }
    setBusy(true);
    try {
      const { data, error: rpcErr } = await supabase.rpc('update_profile_safe', {
        p_username: username.trim().toLowerCase(),
        p_display_name: displayName.trim() || username.trim(),
        p_bio: profile.bio || 'Chilling on LUNA',
        p_avatar_emoji: avatarEmoji,
        p_avatar_url: avatarUrl || null,
        p_dob: dob || null,
        p_gender: gender || null,
        p_profile_frame: profile.profile_frame || 'none',
        p_profile_bg: profile.profile_bg || 'moon-temple',
        p_accept_terms: true
      });
      if (rpcErr) throw rpcErr;
      onCompleted(data);
    } catch (err) {
      setError(err.message || 'Could not save profile');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="scroll-body" style={{ paddingBottom: 24 }}>
      <h2 style={{ fontSize: 20, fontWeight: 900, color: 'var(--gold-soft)' }}>Finish Your LUNA Profile</h2>
      <p className="muted">Choose your unique username, avatar, and basic details.</p>

      <form className="card" onSubmit={handleSave}>
        {error && <div className="error-box">{error}</div>}

        <div className="row">
          <div className="avatar lg">
            {avatarUrl ? <img src={avatarUrl} alt="avatar" /> : avatarEmoji}
          </div>
          <div style={{ flex: 1 }}>
            <label className="label">Upload Profile Photo (Optional)</label>
            <input className="field" type="file" accept="image/*" onChange={handlePhotoUpload} />
          </div>
        </div>

        <div className="chip-row">
          {EMOJIS.map(em => (
            <button key={em} type="button" className={`chip ${avatarEmoji === em ? 'active' : ''}`} onClick={() => setAvatarEmoji(em)}>{em}</button>
          ))}
        </div>

        <div>
          <label className="label">Unique Username *</label>
          <input className="field" required value={username} onChange={e => setUsername(e.target.value)} placeholder="e.g. himesh_luna" />
        </div>

        <div>
          <label className="label">Display Name *</label>
          <input className="field" required value={displayName} onChange={e => setDisplayName(e.target.value)} placeholder="Your visible name" />
        </div>

        <div className="grid-2">
          <div>
            <label className="label">Date of Birth *</label>
            <input className="field" type="date" required value={dob} onChange={e => setDob(e.target.value)} />
          </div>
          <div>
            <label className="label">Gender (Optional)</label>
            <select className="field" value={gender} onChange={e => setGender(e.target.value)}>
              <option value="">Skip</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
              <option value="non_binary">Non-binary</option>
              <option value="prefer_not_to_say">Prefer not to say</option>
            </select>
          </div>
        </div>

        <label className="row" style={{ fontSize: 12, cursor: 'pointer' }}>
          <input type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)} />
          <span>I agree to LUNA's Terms of Service and Privacy Policy.</span>
        </label>

        <button className="btn btn-gold" type="submit" disabled={busy}>
          {busy ? 'Saving...' : 'Enter LUNA'}
        </button>
      </form>
    </div>
  );
}
