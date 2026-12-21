import React, { useEffect, useState } from 'react';
import { Home, Radio, MessageCircle, User, Maximize2, X } from 'lucide-react';
import { supabase } from './lib/supabase.js';
import AuthPage from './pages/AuthPage.jsx';
import OnboardingPage from './pages/OnboardingPage.jsx';
import HomePage from './pages/HomePage.jsx';
import RoomsPage from './pages/RoomsPage.jsx';
import SocialChatPage from './pages/SocialChatPage.jsx';
import ProfilePage from './pages/ProfilePage.jsx';
import VoiceRoom from './pages/VoiceRoom.jsx';
import { useLiveKitVoice } from './lib/useLiveKitVoice.js';

export default function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('rooms');
  const [toastMsg, setToastMsg] = useState('');
  const [activeRoom, setActiveRoom] = useState(null);
  const [roomMinimized, setRoomMinimized] = useState(false);
  const [theme, setTheme] = useState('dark');
  const voiceAdapter = useLiveKitVoice(activeRoom?.id, profile, onToast);

  function onToast(msg) {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 2800);
  }

  async function fetchProfile(userId) {
    const { data } = await supabase.from('profiles').select('*').eq('id', userId).single();
    setProfile(data || null);
    if (data?.theme_preference) setTheme(data.theme_preference);
    setLoading(false);
  }

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session: s } }) => {
      setSession(s);
      if (s?.user) fetchProfile(s.user.id);
      else setLoading(false);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_ev, s) => {
      setSession(s);
      if (s?.user) fetchProfile(s.user.id);
      else {
        setProfile(null);
        setActiveRoom(null);
        setLoading(false);
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  async function handleToggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    if (profile?.id) {
      await supabase.from('profiles').update({ theme_preference: next }).eq('id', profile.id);
    }
  }

  function handleEnterRoom(room) {
    setActiveRoom(room);
    setRoomMinimized(false);
  }

  function handleProfilePatch(patch) {
    setProfile((prev) => (prev ? { ...prev, ...patch } : prev));
  }

  return (
    <div className="app-shell">
      {toastMsg && <div className="toast">{toastMsg}</div>}

      {loading ? (
        <div style={{ flex: 1, display: 'grid', placeItems: 'center' }} className="muted">
          Connecting to LUNA...
        </div>
      ) : !session ? (
        <AuthPage onToast={onToast} />
      ) : !profile || !profile.username || !profile.terms_accepted_at ? (
        <OnboardingPage
          profile={profile || { id: session.user.id, display_name: session.user.email?.split('@')[0] || 'Player' }}
          onCompleted={(p) => {
            setProfile(p);
            onToast('Welcome to LUNA!');
          }}
          onToast={onToast}
        />
      ) : activeRoom && !roomMinimized ? (
       <VoiceRoom
  room={activeRoom}
  currentUser={session.user}
  profile={profile}
  voiceAdapter={voiceAdapter}
  onLeave={() => {
    setActiveRoom(null);
    setRoomMinimized(false);
  }}
  onMinimize={() => setRoomMinimized(true)}
  onProfileUpdated={handleProfilePatch}
/>
      ) : (
        <>
          {tab === 'home' && (
            <HomePage
              profile={profile}
              onEnterRoom={handleEnterRoom}
              onOpenRoomsTab={() => setTab('rooms')}
              onProfileUpdated={handleProfilePatch}
              onToast={onToast}
              theme={theme}
              onToggleTheme={handleToggleTheme}
            />
          )}
          {tab === 'rooms' && (
            <RoomsPage
              profile={profile}
              onEnterRoom={handleEnterRoom}
              onToast={onToast}
            />
          )}
          {tab === 'chat' && <SocialChatPage profile={profile} onToast={onToast} />}
          {tab === 'profile' && (
            <ProfilePage profile={profile} onProfileUpdated={setProfile} onToast={onToast} />
          )}

          {activeRoom && roomMinimized && (
            <div className="mini-room-pill">
              <button className="mini-room-open" onClick={() => setRoomMinimized(false)}>
                <span className="vr-live-dot" />
                <span className="mini-room-name">{activeRoom.title || activeRoom.name || 'Voice Room'}</span>
                <Maximize2 size={14} />
              </button>
              <button
                className="mini-room-close"
                onClick={() => {
                  setActiveRoom(null);
                  setRoomMinimized(false);
                }}
              >
                <X size={14} />
              </button>
            </div>
          )}

          <nav className="luna-nav-bar">
            <button className={`luna-nav-item ${tab === 'home' ? 'active' : ''}`} onClick={() => setTab('home')}>
              <Home size={20} />
              <span>Home</span>
            </button>
            <button className={`luna-nav-item ${tab === 'rooms' ? 'active' : ''}`} onClick={() => setTab('rooms')}>
              <Radio size={20} />
              <span>Voice Room</span>
            </button>
            <button className={`luna-nav-item ${tab === 'chat' ? 'active' : ''}`} onClick={() => setTab('chat')}>
              <MessageCircle size={20} />
              <span>Chats</span>
            </button>
            <button className={`luna-nav-item ${tab === 'profile' ? 'active' : ''}`} onClick={() => setTab('profile')}>
              <User size={20} />
              <span>Me</span>
            </button>
          </nav>
        </>
      )}
    </div>
  );
}
