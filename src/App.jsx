import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from './lib/supabase';
import { fetchConversations } from './lib/socialEngine';
import HomePage from './pages/HomePage';
import VoiceRoomsTab from './pages/VoiceRoomsTab';
import ChatsPage from './pages/ChatsPage';
import DiscoverPage from './pages/DiscoverPage';
import ProfilePage from './pages/ProfilePage';
import VoiceRoom from './pages/VoiceRoom';
import LunaShopModal from './components/LunaShopModal';

const TABS = [
  { id: 'home', label: 'Luna', icon: '✦' },
  { id: 'rooms', label: 'Voice Room', icon: '🎤' },
  { id: 'chats', label: 'Chats', icon: '💬' },
  { id: 'discover', label: 'Discover', icon: '🧭' },
  { id: 'me', label: 'Me', icon: '👤' },
];

export default function App() {
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authMode, setAuthMode] = useState('login');
  const [authMsg, setAuthMsg] = useState('');

  const [tab, setTab] = useState(() => {
    const qpRoom = new URLSearchParams(window.location.search).get('room');
    return qpRoom ? 'rooms' : 'home';
  });
  const [activeRoomId, setActiveRoomId] = useState(() => {
    return new URLSearchParams(window.location.search).get('room') || null;
  });
  const [dmPeerId, setDmPeerId] = useState(null);
  const [openFamilyFlag, setOpenFamilyFlag] = useState(false);
  const [unreadDmCount, setUnreadDmCount] = useState(0);
  const [shopTab, setShopTab] = useState(null);
  const [toast, setToast] = useState(null);

  const showToast = useCallback((text, isError = false) => {
    setToast({ text, isError });
    setTimeout(() => setToast(null), 3200);
  }, []);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      setUser(data?.user || null);
      setAuthReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user || null);
      setAuthReady(true);
    });
    return () => sub?.subscription?.unsubscribe();
  }, []);

  useEffect(() => {
    if (!user?.id) return;
    fetchConversations(user.id)
      .then((res) => setUnreadDmCount(res.totalUnread || 0))
      .catch(() => {});
  }, [user?.id, tab]);

  const handleAuth = async (e) => {
    e.preventDefault();
    setAuthMsg('');
    try {
      if (authMode === 'signup') {
        const { error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        setAuthMsg('Account created! Check your email or sign in.');
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
    } catch (err) {
      setAuthMsg(err.message);
    }
  };

  if (!authReady) {
    return (
      <div className="la-shell" style={{ alignItems: 'center', justifyContent: 'center' }}>
        <style>{APP_CSS}</style>
        <div>Loading LUNA...</div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="la-shell" style={{ alignItems: 'center', justifyContent: 'center', padding: 18 }}>
        <style>{APP_CSS}</style>
        <div className="lvr-card" style={{ width: '100%', maxWidth: 380 }}>
          <h2 style={{ margin: '0 0 4px' }}>LUNA Voice Party</h2>
          <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 14 }}>
            Sign in to claim 1,000,000 Founders Beta coins &amp; enter live rooms.
          </div>
          <form onSubmit={handleAuth} className="lvr-form">
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" required />
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" required />
            <button type="submit" className="lvr-btn-primary">
              {authMode === 'login' ? 'Sign In' : 'Create Account'}
            </button>
          </form>
          {authMsg && <div className="lvr-note" style={{ marginTop: 10, color: '#fde68a' }}>{authMsg}</div>}
          <button
            className="lvr-btn-sm"
            style={{ width: '100%', marginTop: 10 }}
            onClick={() => setAuthMode(authMode === 'login' ? 'signup' : 'login')}
          >
            {authMode === 'login' ? 'Need an account? Sign Up' : 'Have an account? Sign In'}
          </button>
        </div>
      </div>
    );
  }

  // FULL-SCREEN VOICE ROOM STAGE
  if (activeRoomId) {
    return (
      <>
        <style>{APP_CSS}</style>
        <VoiceRoom
          roomId={activeRoomId}
          onLeave={() => setActiveRoomId(null)}
        />
      </>
    );
  }

  return (
    <div className="la-shell">
      <style>{APP_CSS}</style>

      {toast && <div className={`lvr-toast ${toast.isError ? 'err' : ''}`}>{toast.text}</div>}

      <main className="la-main">
        {tab === 'home' && (
          <HomePage
            user={user}
            onEnterRoom={(rid) => setActiveRoomId(rid)}
            onOpenShop={(initialTab) => setShopTab(initialTab || 'gold')}
            onNavigateTab={(nextTab) => setTab(nextTab)}
            onOpenChat={(peerId) => { setOpenFamilyFlag(false); setDmPeerId(peerId); setTab('chats'); }}
            onToast={showToast}
          />
        )}
        {tab === 'rooms' && (
          <VoiceRoomsTab
            user={user}
            onEnterRoom={(rid) => setActiveRoomId(rid)}
            onToast={showToast}
          />
        )}
        {tab === 'chats' && (
          <ChatsPage
            user={user}
            initialPeerId={dmPeerId}
            initialOpenFamily={openFamilyFlag}
            onClearInitial={() => { setDmPeerId(null); setOpenFamilyFlag(false); }}
            onUnreadChange={setUnreadDmCount}
            onEnterRoom={(rid) => setActiveRoomId(rid)}
            onOpenShop={(initialTab) => setShopTab(initialTab || 'gold')}
            onToast={showToast}
          />
        )}
        {tab === 'discover' && (
          <DiscoverPage
            userId={user.id}
            onOpenChat={(peerId) => { setOpenFamilyFlag(false); setDmPeerId(peerId); setTab('chats'); }}
            onOpenFamilyChat={() => { setDmPeerId(null); setOpenFamilyFlag(true); setTab('chats'); }}
            onEnterRoom={(rid) => setActiveRoomId(rid)}
            onOpenShop={(initialTab) => setShopTab(initialTab || 'gold')}
            onToast={showToast}
          />
        )}
        {tab === 'me' && (
          <ProfilePage
            user={user}
            onOpenShop={(initialTab) => setShopTab(initialTab || 'gold')}
            onEnterRoom={(rid) => setActiveRoomId(rid)}
            onOpenChat={(peerId) => { setOpenFamilyFlag(false); setDmPeerId(peerId); setTab('chats'); }}
            onToast={showToast}
          />
        )}
      </main>

      {/* 5-TAB BOTTOM NAVIGATION BAR */}
      <nav className="la-nav">
        {TABS.map((t) => {
          const active = tab === t.id;
          return (
            <button key={t.id} className={`la-nav-btn ${active ? 'active' : ''}`} onClick={() => setTab(t.id)}>
              <span className="la-nav-icon">
                {t.icon}
                {t.id === 'chats' && unreadDmCount > 0 && (
                  <span className="la-badge-dot">{unreadDmCount > 9 ? '9+' : unreadDmCount}</span>
                )}
              </span>
              <span>{t.label}</span>
            </button>
          );
        })}
      </nav>

      {shopTab && (
        <LunaShopModal
          userId={user.id}
          initialTab={shopTab}
          onClose={() => setShopTab(null)}
          onToast={showToast}
        />
      )}
    </div>
  );
}

const APP_CSS = `
.la-shell { min-height: 100dvh; background: radial-gradient(circle at 20% 0%, #241747 0%, #0d1020 55%, #070811 100%); color: #f8fafc; font-family: system-ui, -apple-system, sans-serif; display: flex; flex-direction: column; position: relative; }
.la-shell * { box-sizing: border-box; }
.la-main { flex: 1; width: 100%; max-width: 680px; margin: 0 auto; }
.lp-page { padding: 14px 14px 24px; }
.lp-header { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 12px; }
.lp-mini-avatar { width: 38px; height: 38px; border-radius: 12px; background: rgba(139,92,246,0.28); border: 1px solid rgba(255,255,255,0.16); display: grid; place-items: center; font-weight: 800; font-size: 13px; flex-shrink: 0; }
.lp-discover-tile { background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.12); border-radius: 16px; padding: 14px 8px; color: #fff; display: flex; flex-direction: column; align-items: center; gap: 5px; cursor: pointer; }
.lp-tile-icon { width: 46px; height: 46px; border-radius: 14px; display: grid; place-items: center; font-size: 24px; }
.lp-quick-btn { background: rgba(255,255,255,0.07); border: 1px solid rgba(255,255,255,0.12); border-radius: 12px; padding: 10px 4px; color: #f8fafc; display: flex; flex-direction: column; align-items: center; gap: 4px; font-size: 11px; font-weight: 600; cursor: pointer; }
.lp-menu-row { width: 100%; background: transparent; border: none; border-bottom: 1px solid rgba(255,255,255,0.07); color: #f8fafc; padding: 14px 14px; display: flex; justify-content: space-between; align-items: center; font-size: 14px; cursor: pointer; text-align: left; }
.lp-menu-row:last-child { border-bottom: none; }
.lp-row-right { font-size: 12px; color: #94a3b8; }
.la-nav { position: fixed; left: 0; right: 0; bottom: 0; z-index: 40; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); background: rgba(10,14,28,0.92); backdrop-filter: blur(14px); border-top: 1px solid rgba(255,255,255,0.1); padding: 6px 4px calc(8px + env(safe-area-inset-bottom, 0px)); }
.la-nav-btn { background: none; border: none; color: #94a3b8; display: flex; flex-direction: column; align-items: center; gap: 2px; font-size: 10px; font-weight: 600; cursor: pointer; padding: 3px 2px; }
.la-nav-btn.active { color: #fbbf24; font-weight: 800; }
.la-nav-icon { font-size: 19px; line-height: 1.05; position: relative; }
.la-badge-dot { position: absolute; top: -4px; right: -10px; background: #ef4444; color: #fff; font-size: 9px; font-weight: 800; padding: 1px 4px; border-radius: 99px; }
.lvr-truncate { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.lvr-card { background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.1); border-radius: 14px; padding: 12px; }
.lvr-list { display: flex; flex-direction: column; gap: 8px; }
.lvr-grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.lvr-member-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.09); border-radius: 12px; padding: 10px 12px; }
.lvr-form { display: flex; flex-direction: column; gap: 10px; }
.lvr-form label { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: #cbd5e1; }
.lvr-form input, .lvr-form select, .lvr-form textarea { background: #1e293b; border: 1px solid rgba(255,255,255,0.14); color: #f8fafc; border-radius: 9px; padding: 9px 11px; font-size: 13px; }
.lvr-tabs { display: flex; gap: 6px; overflow-x: auto; }
.lvr-tabs button { background: rgba(255,255,255,0.07); color: #cbd5e1; border: none; border-radius: 9px; padding: 6px 11px; font-size: 12px; cursor: pointer; white-space: nowrap; }
.lvr-tabs button.active { background: #8b5cf6; color: #fff; font-weight: 700; }
.lvr-badge { font-size: 9px; font-weight: 800; padding: 2px 6px; border-radius: 99px; color: #fff; text-transform: uppercase; }
.lvr-btn-primary { background: linear-gradient(135deg, #8b5cf6, #6366f1); color: #fff; border: none; border-radius: 10px; padding: 8px 13px; font-weight: 700; font-size: 12px; cursor: pointer; }
.lvr-btn-sm { background: rgba(255,255,255,0.1); color: #f8fafc; border: 1px solid rgba(255,255,255,0.14); border-radius: 9px; padding: 7px 10px; font-size: 12px; cursor: pointer; }
.lvr-icon-btn { background: rgba(255,255,255,0.09); color: #f8fafc; border: 1px solid rgba(255,255,255,0.14); border-radius: 10px; padding: 6px 9px; cursor: pointer; font-size: 13px; }
.lvr-danger { background: rgba(239,68,68,0.25) !important; border-color: rgba(239,68,68,0.5) !important; color: #fecaca !important; }
.lvr-xp-bar { height: 7px; background: rgba(255,255,255,0.12); border-radius: 99px; overflow: hidden; }
.lvr-xp-fill { height: 100%; background: linear-gradient(90deg, #8b5cf6, #f59e0b); }
.lvr-note { font-size: 12px; color: #94a3b8; background: rgba(255,255,255,0.05); padding: 10px 12px; border-radius: 12px; }
.lvr-toast { position: fixed; top: 12px; left: 50%; transform: translateX(-50%); background: #10b981; color: #052e16; font-weight: 800; padding: 8px 14px; border-radius: 99px; font-size: 12px; z-index: 99; max-width: 90vw; text-align: center; }
.lvr-toast.err { background: #ef4444; color: #fff; }
.lvr-modal-backdrop { position: fixed; inset: 0; background: rgba(2,6,23,0.78); display: flex; align-items: flex-end; justify-content: center; z-index: 80; padding: 10px; }
.lvr-modal, .lvr-sheet { background: #0f172a; color: #f8fafc; border: 1px solid rgba(255,255,255,0.12); border-radius: 18px; width: 100%; max-width: 560px; max-height: 88dvh; display: flex; flex-direction: column; overflow: hidden; }
.lvr-sheet { padding: 14px; overflow-y: auto; }
.lvr-modal-header { display: flex; align-items: center; justify-content: space-between; padding: 12px 14px; border-bottom: 1px solid rgba(255,255,255,0.08); }
.lvr-modal-body { padding: 14px; overflow-y: auto; }
@media (min-width: 640px) { .lvr-modal-backdrop { align-items: center; } }
`;
