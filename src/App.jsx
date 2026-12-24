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
  const [showPass, setShowPass] = useState(false);
  const [authMode, setAuthMode] = useState('login'); // login | signup
  const [authBusy, setAuthBusy] = useState(false);
  const [authNotice, setAuthNotice] = useState(null); // { text, isError }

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
    setAuthNotice(null);
    setAuthBusy(true);
    const cleanEmail = email.trim().toLowerCase();
    try {
      if (authMode === 'signup') {
        const { error } = await supabase.auth.signUp({ email: cleanEmail, password });
        if (error) throw error;
        setAuthNotice({ text: 'Account created! Check your inbox or sign in now.', isError: false });
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
        if (error) throw error;
      }
    } catch (err) {
      setAuthNotice({ text: err.message || 'Authentication failed', isError: true });
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleLogin = async () => {
    setAuthNotice(null);
    setAuthBusy(true);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    if (error) {
      setAuthNotice({ text: error.message, isError: true });
      setAuthBusy(false);
    }
  };

  const handleMagicLink = async () => {
    if (!email.trim()) {
      return setAuthNotice({ text: 'Type your email above to receive a 1-tap Magic Link.', isError: true });
    }
    setAuthNotice(null);
    setAuthBusy(true);
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: { emailRedirectTo: window.location.origin },
    });
    setAuthBusy(false);
    if (error) {
      setAuthNotice({ text: error.message, isError: true });
    } else {
      setAuthNotice({ text: 'Magic login link sent! Open your Gmail inbox to enter LUNA.', isError: false });
    }
  };

  if (!authReady) {
    return (
      <div className="la-auth-screen">
        <style>{APP_CSS}</style>
        <div className="la-auth-orb orb-1" />
        <div className="la-auth-orb orb-2" />
        <div style={{ position: 'relative', zIndex: 2, textAlign: 'center' }}>
          <div className="la-brand-mark" style={{ margin: '0 auto 12px' }}>✦</div>
          <div style={{ fontWeight: 800, letterSpacing: '0.18em', fontSize: 13, color: '#fde68a' }}>
            LOADING LUNA...
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="la-auth-screen">
        <style>{APP_CSS}</style>

        {/* Ambient Nebula Orbs */}
        <div className="la-auth-orb orb-1" />
        <div className="la-auth-orb orb-2" />
        <div className="la-auth-orb orb-3" />

        <div className="la-auth-wrap">
          {/* Brand Hero */}
          <div className="la-auth-hero">
            <div className="la-brand-mark">☾</div>
            <div className="la-brand-pill">✦ FOUNDERS BETA</div>
            <h1 className="la-brand-title">LUNA</h1>
            <p className="la-brand-sub">Voice Stages · Live PK Battles · Party Games</p>

            <div className="la-perk-row">
              <span>🪙 1M Free Coins</span>
              <span>🎤 Live Voice</span>
              <span>⚔️ PK &amp; Games</span>
            </div>
          </div>

          {/* Frosted Glass Auth Card */}
          <div className="la-auth-card">
            {/* Primary Google Sign-In */}
            <button
              type="button"
              className="la-google-btn"
              disabled={authBusy}
              onClick={handleGoogleLogin}
            >
              <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
              </svg>
              <span>Continue with Google</span>
            </button>

            <div className="la-divider">
              <span>or use email</span>
            </div>

            {/* Segmented Mode Tabs */}
            <div className="la-auth-tabs">
              <button
                type="button"
                className={authMode === 'login' ? 'active' : ''}
                onClick={() => { setAuthMode('login'); setAuthNotice(null); }}
              >
                Sign In
              </button>
              <button
                type="button"
                className={authMode === 'signup' ? 'active' : ''}
                onClick={() => { setAuthMode('signup'); setAuthNotice(null); }}
              >
                Create Account
              </button>
            </div>

            <form onSubmit={handleAuth} className="la-auth-form">
              <div className="la-field">
                <label>Email Address</label>
                <div className="la-input-wrap">
                  <span className="la-input-ico">✉</span>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@gmail.com"
                    autoComplete="email"
                    required
                  />
                </div>
              </div>

              <div className="la-field">
                <label>Password</label>
                <div className="la-input-wrap">
                  <span className="la-input-ico">🔒</span>
                  <input
                    type={showPass ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={authMode === 'signup' ? 'Create a strong password' : 'Enter your password'}
                    autoComplete={authMode === 'signup' ? 'new-password' : 'current-password'}
                    required
                  />
                  <button
                    type="button"
                    className="la-pass-toggle"
                    onClick={() => setShowPass(!showPass)}
                    aria-label={showPass ? 'Hide password' : 'Show password'}
                  >
                    {showPass ? '🙈' : '👁'}
                  </button>
                </div>
              </div>

              {authNotice && (
                <div className={`la-auth-notice ${authNotice.isError ? 'err' : 'ok'}`}>
                  {authNotice.isError ? '⚠ ' : '✓ '}{authNotice.text}
                </div>
              )}

              <button type="submit" className="la-submit-btn" disabled={authBusy}>
                {authBusy
                  ? 'Please wait...'
                  : authMode === 'login'
                    ? 'Enter LUNA Stage →'
                    : 'Claim 1M Coins & Join →'}
              </button>
            </form>

            <div className="la-auth-foot">
              <button type="button" className="la-link-btn" disabled={authBusy} onClick={handleMagicLink}>
                ✨ Send 1-Tap Email Magic Link instead
              </button>
            </div>
          </div>

          <div className="la-auth-caption">
            Instant browser voice · No download required
          </div>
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
/* ============================================================================
   LUXURY DARK-GLASS & GOLD AUTH SCREEN
   ============================================================================ */
.la-auth-screen {
  min-height: 100dvh;
  width: 100%;
  background: radial-gradient(circle at 18% 8%, #261447 0%, #0d1022 48%, #06070f 100%);
  color: #f8fafc;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px 16px;
  position: relative;
  overflow: hidden;
  box-sizing: border-box;
}
.la-auth-screen * { box-sizing: border-box; }
.la-auth-orb {
  position: absolute;
  border-radius: 50%;
  filter: blur(75px);
  opacity: 0.45;
  pointer-events: none;
  animation: laFloat 9s ease-in-out infinite alternate;
}
.la-auth-orb.orb-1 { width: 290px; height: 290px; top: -70px; left: -60px; background: #8b5cf6; }
.la-auth-orb.orb-2 { width: 260px; height: 260px; bottom: -80px; right: -50px; background: #f59e0b; animation-delay: -3s; }
.la-auth-orb.orb-3 { width: 200px; height: 200px; top: 42%; right: 12%; background: #ec4899; opacity: 0.25; animation-delay: -6s; }
@keyframes laFloat {
  0% { transform: translate(0, 0) scale(1); }
  100% { transform: translate(18px, -22px) scale(1.08); }
}
.la-auth-wrap {
  position: relative;
  z-index: 2;
  width: 100%;
  max-width: 410px;
  display: flex;
  flex-direction: column;
  align-items: center;
}
.la-auth-hero { text-align: center; margin-bottom: 18px; width: 100%; }
.la-brand-mark {
  width: 62px;
  height: 62px;
  margin: 0 auto 10px;
  border-radius: 20px;
  background: linear-gradient(135deg, #fbbf24 0%, #f59e0b 45%, #ec4899 100%);
  color: #120d1f;
  display: grid;
  place-items: center;
  font-size: 32px;
  font-weight: 900;
  box-shadow: 0 0 36px rgba(245, 158, 11, 0.48), inset 0 1px 1px rgba(255, 255, 255, 0.55);
}
.la-brand-pill {
  display: inline-block;
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.14em;
  color: #fde68a;
  background: rgba(245, 158, 11, 0.14);
  border: 1px solid rgba(245, 158, 11, 0.42);
  padding: 4px 10px;
  border-radius: 99px;
  margin-bottom: 6px;
}
.la-brand-title {
  margin: 0;
  font-size: 34px;
  font-weight: 900;
  letter-spacing: 0.12em;
  background: linear-gradient(90deg, #ffffff 0%, #fde68a 52%, #f59e0b 100%);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  line-height: 1.1;
}
.la-brand-sub { margin: 5px 0 12px; font-size: 13px; color: #cbd5e1; }
.la-perk-row { display: flex; justify-content: center; flex-wrap: wrap; gap: 6px; }
.la-perk-row span {
  font-size: 11px;
  font-weight: 700;
  color: #e2e8f0;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.11);
  border-radius: 99px;
  padding: 5px 10px;
  backdrop-filter: blur(8px);
}
.la-auth-card {
  width: 100%;
  background: linear-gradient(160deg, rgba(22, 27, 50, 0.84), rgba(11, 14, 29, 0.92));
  border: 1px solid rgba(255, 255, 255, 0.13);
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.58), 0 0 0 1px rgba(245, 158, 11, 0.12);
  backdrop-filter: blur(22px);
  border-radius: 24px;
  padding: 22px 20px 18px;
}
.la-google-btn {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  background: #ffffff;
  color: #0f172a;
  border: none;
  border-radius: 14px;
  padding: 12px 14px;
  font-size: 14px;
  font-weight: 800;
  cursor: pointer;
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.28);
  transition: transform 0.14s ease, box-shadow 0.14s ease;
}
.la-google-btn:hover { transform: translateY(-1px); box-shadow: 0 12px 26px rgba(245, 158, 11, 0.22); }
.la-google-btn:disabled { opacity: 0.65; cursor: not-allowed; }
.la-divider {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 16px 0 14px;
  color: #64748b;
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.08em;
}
.la-divider::before, .la-divider::after {
  content: '';
  flex: 1;
  height: 1px;
  background: rgba(255, 255, 255, 0.1);
}
.la-auth-tabs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 12px;
  padding: 4px;
  margin-bottom: 14px;
}
.la-auth-tabs button {
  background: transparent;
  border: none;
  color: #94a3b8;
  font-size: 12px;
  font-weight: 700;
  padding: 8px;
  border-radius: 9px;
  cursor: pointer;
  transition: all 0.15s ease;
}
.la-auth-tabs button.active {
  background: linear-gradient(135deg, rgba(139, 92, 246, 0.85), rgba(99, 102, 241, 0.9));
  color: #ffffff;
  box-shadow: 0 4px 12px rgba(99, 102, 241, 0.35);
}
.la-auth-form { display: flex; flex-direction: column; gap: 12px; }
.la-field { display: flex; flex-direction: column; gap: 5px; }
.la-field label { font-size: 11px; font-weight: 700; color: #cbd5e1; letter-spacing: 0.03em; }
.la-input-wrap {
  display: flex;
  align-items: center;
  background: rgba(15, 23, 42, 0.72);
  border: 1px solid rgba(255, 255, 255, 0.13);
  border-radius: 12px;
  padding: 0 10px;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}
.la-input-wrap:focus-within {
  border-color: #f59e0b;
  box-shadow: 0 0 0 3px rgba(245, 158, 11, 0.18);
}
.la-input-ico { font-size: 13px; opacity: 0.7; margin-right: 8px; }
.la-input-wrap input {
  flex: 1;
  background: transparent;
  border: none;
  color: #f8fafc;
  padding: 11px 0;
  font-size: 14px;
  outline: none;
  min-width: 0;
}
.la-pass-toggle {
  background: none;
  border: none;
  color: #94a3b8;
  cursor: pointer;
  font-size: 14px;
  padding: 4px;
}
.la-auth-notice {
  font-size: 12px;
  font-weight: 600;
  padding: 9px 12px;
  border-radius: 11px;
  line-height: 1.4;
}
.la-auth-notice.err {
  background: rgba(239, 68, 68, 0.16);
  border: 1px solid rgba(239, 68, 68, 0.45);
  color: #fecaca;
}
.la-auth-notice.ok {
  background: rgba(16, 185, 129, 0.16);
  border: 1px solid rgba(16, 185, 129, 0.45);
  color: #a7f3d0;
}
.la-submit-btn {
  width: 100%;
  margin-top: 2px;
  background: linear-gradient(135deg, #f59e0b 0%, #ec4899 55%, #8b5cf6 100%);
  color: #ffffff;
  border: none;
  border-radius: 13px;
  padding: 13px 16px;
  font-size: 14px;
  font-weight: 800;
  letter-spacing: 0.02em;
  cursor: pointer;
  box-shadow: 0 10px 26px rgba(236, 72, 153, 0.34);
  transition: transform 0.14s ease, filter 0.14s ease;
}
.la-submit-btn:hover { transform: translateY(-1px); filter: brightness(1.06); }
.la-submit-btn:disabled { opacity: 0.65; cursor: not-allowed; }
.la-auth-foot { margin-top: 14px; text-align: center; }
.la-link-btn {
  background: none;
  border: none;
  color: #fde68a;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  padding: 4px 6px;
}
.la-link-btn:hover { text-decoration: underline; }
.la-auth-caption { margin-top: 14px; font-size: 11px; color: #64748b; text-align: center; }

/* ============================================================================
   MAIN 5-PAGE APP SHELL
   ============================================================================ */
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
