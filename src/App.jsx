import React, { useEffect, useState } from 'react';
import { supabase } from './lib/supabase.js';
import AuthPage from './pages/AuthPage.jsx';
import OnboardingPage from './pages/OnboardingPage.jsx';
import RoomsPage from './pages/RoomsPage.jsx';
import SocialChatPage from './pages/SocialChatPage.jsx';
import ProfilePage from './pages/ProfilePage.jsx';

export default function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('rooms');
  const [toastMsg, setToastMsg] = useState('');

  function onToast(msg) {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 2800);
  }

  async function fetchProfile(userId) {
    const { data } = await supabase.from('profiles').select('*').eq('id', userId).single();
    setProfile(data || null);
    setLoading(false);
  }

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session: s } }) => {
      setSession(s);
      if (s?.user) fetchProfile(s.user.id);
      else setLoading(false);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_ev, s) => {
      setSession(s);
      if (s?.user) fetchProfile(s.user.id);
      else { setProfile(null); setLoading(false); }
    });
    return () => subscription.unsubscribe();
  }, []);

  return (
    <div className="app-shell">
      {toastMsg && <div className="toast">{toastMsg}</div>}

      {loading ? (
        <div style={{ flex: 1, display: 'grid', placeItems: 'center' }} className="muted">Connecting to LUNA...</div>
      ) : !session ? (
        <AuthPage onToast={onToast} />
      ) : !profile || !profile.username || !profile.terms_accepted_at ? (
        <OnboardingPage
          profile={profile || { id: session.user.id, display_name: session.user.email?.split('@')[0] || 'Player' }}
          onCompleted={(p) => { setProfile(p); onToast('Welcome to LUNA!'); }}
          onToast={onToast}
        />
      ) : (
        <>
          {tab === 'rooms' && <RoomsPage profile={profile} onToast={onToast} />}
          {tab === 'chat' && <SocialChatPage profile={profile} onToast={onToast} />}
          {tab === 'profile' && <ProfilePage profile={profile} onProfileUpdated={setProfile} onToast={onToast} />}

          <nav className="bottom-nav">
            <button className={`nav-btn ${tab === 'rooms' ? 'active' : ''}`} onClick={() => setTab('rooms')}>
              <span style={{ fontSize: 19 }}>🎙️</span>Rooms
            </button>
            <button className={`nav-btn ${tab === 'chat' ? 'active' : ''}`} onClick={() => setTab('chat')}>
              <span style={{ fontSize: 19 }}>💬</span>Chat & Friends
            </button>
            <button className={`nav-btn ${tab === 'profile' ? 'active' : ''}`} onClick={() => setTab('profile')}>
              <span style={{ fontSize: 19 }}>👤</span>Profile
            </button>
          </nav>
        </>
      )}
    </div>
  );
}
