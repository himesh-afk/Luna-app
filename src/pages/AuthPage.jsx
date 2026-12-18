import React, { useState } from 'react';
import { supabase } from '../lib/supabase.js';

export default function AuthPage({ onToast }) {
  const [mode, setMode] = useState('login'); // login | signup | phone | forgot
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function handleEmailAuth(e) {
    e.preventDefault();
    setError(''); setNotice(''); setBusy(true);
    try {
      if (mode === 'login') {
        const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (err) throw err;
        onToast('Welcome back to LUNA!');
      } else if (mode === 'signup') {
        const { error: err } = await supabase.auth.signUp({ email: email.trim(), password });
        if (err) throw err;
        setNotice('Account created! If email confirmation is enabled in Supabase, check your inbox.');
      } else if (mode === 'forgot') {
        const { error: err } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: window.location.origin
        });
        if (err) throw err;
        setNotice('Password reset link sent to your email.');
      }
    } catch (err) {
      setError(err.message || 'Authentication failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleGoogleLogin() {
    setError(''); setBusy(true);
    try {
      const { error: err } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin }
      });
      if (err) throw err;
    } catch (err) {
      setError((err.message || 'Google login failed') + ' (Enable Google in Supabase → Auth → Providers.)');
      setBusy(false);
    }
  }

  async function handlePhoneOtp(e) {
    e.preventDefault();
    setError(''); setNotice(''); setBusy(true);
    try {
      if (!otpSent) {
        const { error: err } = await supabase.auth.signInWithOtp({ phone: phone.trim() });
        if (err) throw err;
        setOtpSent(true);
        setNotice('OTP sent via SMS. Enter the 6-digit code below.');
      } else {
        const { error: err } = await supabase.auth.verifyOtp({
          phone: phone.trim(),
          token: otp.trim(),
          type: 'sms'
        });
        if (err) throw err;
        onToast('Phone verified!');
      }
    } catch (err) {
      setError((err.message || 'Phone OTP error') + ' (Enable Phone + SMS provider in Supabase Auth first.)');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="scroll-body" style={{ justifyContent: 'center', paddingBottom: 24 }}>
      <div style={{ textAlign: 'center', marginBottom: 8 }}>
        <div style={{ fontSize: 46 }}>🌙</div>
        <h1 style={{ fontSize: 24, fontWeight: 900, color: 'var(--gold-soft)' }}>LUNA</h1>
        <p className="muted">Live Voice Rooms, Social Chat & Multiplayer Games</p>
      </div>

      <div className="card">
        <div className="chip-row">
          <button className={`chip ${mode === 'login' ? 'active' : ''}`} onClick={() => { setMode('login'); setError(''); setNotice(''); }}>Email Login</button>
          <button className={`chip ${mode === 'signup' ? 'active' : ''}`} onClick={() => { setMode('signup'); setError(''); setNotice(''); }}>Register</button>
          <button className={`chip ${mode === 'phone' ? 'active' : ''}`} onClick={() => { setMode('phone'); setError(''); setNotice(''); }}>Phone OTP</button>
          <button className={`chip ${mode === 'forgot' ? 'active' : ''}`} onClick={() => { setMode('forgot'); setError(''); setNotice(''); }}>Forgot Password</button>
        </div>

        {error && <div className="error-box">{error}</div>}
        {notice && <div className="ok-box">{notice}</div>}

        {mode !== 'phone' ? (
          <form onSubmit={handleEmailAuth} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div>
              <label className="label">Email Address</label>
              <input className="field" type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="you@email.com" />
            </div>
            {mode !== 'forgot' && (
              <div>
                <label className="label">Password (6+ characters)</label>
                <input className="field" type="password" required minLength={6} value={password} onChange={e => setPassword(e.target.value)} placeholder="••••••••" />
              </div>
            )}
            <button className="btn btn-gold" type="submit" disabled={busy}>
              {busy ? 'Please wait...' : mode === 'login' ? 'Sign In' : mode === 'signup' ? 'Create Account' : 'Send Reset Link'}
            </button>
          </form>
        ) : (
          <form onSubmit={handlePhoneOtp} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div>
              <label className="label">Phone Number (with country code)</label>
              <input className="field" type="tel" required value={phone} onChange={e => setPhone(e.target.value)} placeholder="+919876543210" />
            </div>
            {otpSent && (
              <div>
                <label className="label">6-Digit OTP</label>
                <input className="field" inputMode="numeric" required value={otp} onChange={e => setOtp(e.target.value)} placeholder="123456" />
              </div>
            )}
            <button className="btn btn-gold" type="submit" disabled={busy}>
              {busy ? 'Working...' : otpSent ? 'Verify OTP' : 'Send OTP'}
            </button>
          </form>
        )}

        <div style={{ textAlign: 'center', fontSize: 11, color: 'var(--muted)', margin: '4px 0' }}>— OR —</div>
        <button className="btn" onClick={handleGoogleLogin} disabled={busy}>Continue with Google</button>
      </div>
    </div>
  );
}
