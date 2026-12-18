import React, { useEffect, useRef, useState } from 'react';
import { supabase, STAFF_CONVERSATION_ID, isStaffRole } from '../lib/supabase.js';

export default function SocialChatPage({ profile, onToast }) {
  const [tab, setTab] = useState('chats'); // chats | friends | search
  const [conversations, setConversations] = useState([]);
  const [activeConv, setActiveConv] = useState(null);
  const [messages, setMessages] = useState([]);
  const [msgText, setMsgText] = useState('');
  const [friends, setFriends] = useState([]);
  const [pending, setPending] = useState([]);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [recording, setRecording] = useState(false);
  const mediaRecRef = useRef(null);
  const chunksRef = useRef([]);

  async function loadSocial() {
    const [{ data: convs }, { data: frs }] = await Promise.all([
      supabase.from('conversations').select('*, conversation_members(user_id, profiles(id, display_name, username, avatar_emoji, avatar_url, role))').order('created_at', { ascending: false }),
      supabase.from('friendships').select('*, req:profiles!friendships_requester_id_fkey(id, display_name, username, user_code, avatar_emoji, avatar_url), addr:profiles!friendships_addressee_id_fkey(id, display_name, username, user_code, avatar_emoji, avatar_url)')
    ]);
    if (convs) setConversations(convs);
    if (frs) {
      setFriends(frs.filter(f => f.status === 'accepted'));
      setPending(frs.filter(f => f.status === 'pending' && f.addressee_id === profile.id));
    }
  }

  useEffect(() => { loadSocial(); }, [profile.id]);

  useEffect(() => {
    if (!activeConv) return;
    let alive = true;

    async function loadMsgs() {
      const { data } = await supabase
        .from('direct_messages')
        .select('*, sender:profiles(display_name, avatar_emoji, role)')
        .eq('conversation_id', activeConv.id)
        .order('created_at', { ascending: true })
        .limit(80);
      if (alive && data) setMessages(data);
    }

    loadMsgs();

    const ch = supabase.channel(`dm:${activeConv.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'direct_messages', filter: `conversation_id=eq.${activeConv.id}` }, () => loadMsgs())
      .subscribe();

    return () => { alive = false; supabase.removeChannel(ch); };
  }, [activeConv?.id]);

  async function runSearch(e) {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    const { data } = await supabase
      .from('profiles')
      .select('id, username, display_name, user_code, avatar_emoji, avatar_url, role')
      .or(`username.ilike.%${q}%,user_code.ilike.%${q}%,display_name.ilike.%${q}%`)
      .neq('id', profile.id)
      .limit(20);
    setResults(data || []);
  }

  async function sendFriendRequest(targetId) {
    const { error } = await supabase.from('friendships').insert({
      requester_id: profile.id,
      addressee_id: targetId,
      status: 'pending'
    });
    if (error) return onToast(error.message);
    onToast('Friend request sent!');
    loadSocial();
  }

  async function respondFriend(id, accept) {
    if (accept) {
      await supabase.from('friendships').update({ status: 'accepted', updated_at: new Date().toISOString() }).eq('id', id);
      onToast('Friend request accepted!');
    } else {
      await supabase.from('friendships').delete().eq('id', id);
    }
    loadSocial();
  }

  async function blockUser(targetId) {
    await supabase.from('friendships').upsert({
      requester_id: profile.id,
      addressee_id: targetId,
      status: 'blocked'
    }, { onConflict: 'requester_id,addressee_id' });
    onToast('User blocked');
    loadSocial();
  }

  async function reportUser(targetId) {
    const reason = prompt('Reason for reporting this user:');
    if (!reason || !reason.trim()) return;
    const { error } = await supabase.from('reports').insert({
      reporter_id: profile.id,
      target_user_id: targetId,
      reason: reason.trim()
    });
    if (error) return onToast(error.message);
    onToast('Report submitted for admin review.');
  }

  async function openDmWith(userId) {
    const { data: convId, error } = await supabase.rpc('get_or_create_dm', { p_other_user: userId });
    if (error) return onToast(error.message);
    await loadSocial();
    const { data: conv } = await supabase
      .from('conversations')
      .select('*, conversation_members(user_id, profiles(id, display_name, username, avatar_emoji))')
      .eq('id', convId)
      .single();
    if (conv) setActiveConv(conv);
  }

  async function createGroup() {
    const title = prompt('Group chat name:');
    if (!title || !title.trim()) return;
    const friendIds = friends.map(f => (f.requester_id === profile.id ? f.addressee_id : f.requester_id));
    const { data: convId, error } = await supabase.rpc('create_group_chat', { p_title: title.trim(), p_member_ids: friendIds });
    if (error) return onToast(error.message);
    await loadSocial();
    const { data: conv } = await supabase.from('conversations').select('*').eq('id', convId).single();
    if (conv) setActiveConv(conv);
  }

  async function sendText(e) {
    e.preventDefault();
    const body = msgText.trim();
    if (!body) return;
    setMsgText('');
    const { error } = await supabase.from('direct_messages').insert({
      conversation_id: activeConv.id,
      sender_id: profile.id,
      msg_type: 'text',
      body
    });
    if (error) onToast(error.message);
  }

  async function sendImage(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const path = `${profile.id}/img-${Date.now()}-${file.name}`;
    const { error: upErr } = await supabase.storage.from('chat-media').upload(path, file);
    if (upErr) return onToast('Upload failed: ' + upErr.message);
    const { data } = supabase.storage.from('chat-media').getPublicUrl(path);
    await supabase.from('direct_messages').insert({
      conversation_id: activeConv.id,
      sender_id: profile.id,
      msg_type: 'image',
      body: 'Shared an image',
      media_url: data.publicUrl
    });
  }

  async function toggleVoiceNote() {
    if (recording && mediaRecRef.current) {
      mediaRecRef.current.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = ev => { if (ev.data.size > 0) chunksRef.current.push(ev.data); };
      rec.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        const path = `${profile.id}/voice-${Date.now()}.webm`;
        const { error: upErr } = await supabase.storage.from('chat-media').upload(path, blob);
        if (upErr) return onToast('Voice upload failed: ' + upErr.message);
        const { data } = supabase.storage.from('chat-media').getPublicUrl(path);
        await supabase.from('direct_messages').insert({
          conversation_id: activeConv.id,
          sender_id: profile.id,
          msg_type: 'voice',
          body: 'Voice message',
          media_url: data.publicUrl
        });
      };
      rec.start();
      mediaRecRef.current = rec;
      setRecording(true);
    } catch {
      onToast('Microphone permission denied');
    }
  }

  function convTitle(c) {
    if (c.kind === 'staff') return '🛡️ Staff HQ (Owner • Co-Owner • Admins)';
    if (c.kind === 'group') return `👥 ${c.title || 'Group Chat'}`;
    const other = c.conversation_members?.find(m => m.user_id !== profile.id)?.profiles;
    return other ? `${other.avatar_emoji || '🌙'} ${other.display_name}` : 'Direct Message';
  }

  if (activeConv) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
        <div className="between" style={{ padding: '12px', borderBottom: '1px solid var(--border)' }}>
          <button className="btn btn-sm" onClick={() => setActiveConv(null)}>← Back</button>
          <div style={{ fontWeight: 800, fontSize: 13.5, flex: 1, textAlign: 'center', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {convTitle(activeConv)}
          </div>
          <div style={{ width: 52 }} />
        </div>

        <div className="chat-box">
          {messages.map(m => (
            <div key={m.id} className={`bubble ${m.sender_id === profile.id ? 'mine' : ''}`}>
              <div style={{ fontSize: 10.5, fontWeight: 800, opacity: 0.85 }}>
                {m.sender?.avatar_emoji || '🌙'} {m.sender?.display_name || 'User'}
                {isStaffRole(m.sender?.role) && <span className="badge staff" style={{ marginLeft: 5 }}>{m.sender.role}</span>}
              </div>
              {m.msg_type === 'image' && m.media_url && <img src={m.media_url} alt="shared" />}
              {m.msg_type === 'voice' && m.media_url && <audio controls src={m.media_url} />}
              {m.msg_type === 'text' && <div>{m.body}</div>}
            </div>
          ))}
        </div>

        <form className="toolbar" onSubmit={sendText}>
          <label className="btn btn-sm" title="Send image" style={{ cursor: 'pointer' }}>
            📷
            <input type="file" accept="image/*" style={{ display: 'none' }} onChange={sendImage} />
          </label>
          <button type="button" className={`btn btn-sm ${recording ? 'btn-danger' : ''}`} onClick={toggleVoiceNote} title="Record voice message">
            {recording ? '⏹️' : '🎙️'}
          </button>
          <input className="field" value={msgText} onChange={e => setMsgText(e.target.value)} placeholder="Write a message..." />
          <button className="btn btn-pink btn-sm" type="submit">Send</button>
        </form>
      </div>
    );
  }

  return (
    <div className="scroll-body">
      <div className="between">
        <h2 style={{ fontSize: 19, fontWeight: 900 }}>Social & Chat</h2>
        <button className="btn btn-sm btn-pink" onClick={createGroup}>+ Group</button>
      </div>

      <div className="chip-row">
        <button className={`chip ${tab === 'chats' ? 'active' : ''}`} onClick={() => setTab('chats')}>Chats ({conversations.length})</button>
        <button className={`chip ${tab === 'friends' ? 'active' : ''}`} onClick={() => setTab('friends')}>Friends ({friends.length})</button>
        <button className={`chip ${tab === 'search' ? 'active' : ''}`} onClick={() => setTab('search')}>Find Users</button>
      </div>

      {tab === 'chats' && (
        <>
          {isStaffRole(profile.role) && (
            <div className="card row" style={{ borderColor: 'var(--pink)', cursor: 'pointer' }} onClick={() => setActiveConv({ id: STAFF_CONVERSATION_ID, kind: 'staff' })}>
              <div className="avatar">🛡️</div>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 900 }}>Owner • Co-Owner • Admin Chat</div>
                <div className="muted">Private RLS-protected staff channel</div>
              </div>
              <span className="badge staff">{profile.role}</span>
            </div>
          )}
          {conversations.filter(c => c.kind !== 'staff').map(c => (
            <div key={c.id} className="card row" style={{ cursor: 'pointer' }} onClick={() => setActiveConv(c)}>
              <div className="avatar">{c.kind === 'group' ? '👥' : '💬'}</div>
              <div style={{ flex: 1, fontWeight: 800 }}>{convTitle(c)}</div>
              <span className="muted">Open ›</span>
            </div>
          ))}
          {conversations.filter(c => c.kind !== 'staff').length === 0 && (
            <div className="card muted">No direct or group chats yet. Search a friend by username or ID to start messaging!</div>
          )}
        </>
      )}

      {tab === 'friends' && (
        <>
          {pending.length > 0 && (
            <div className="card">
              <div style={{ fontWeight: 800, color: 'var(--gold-soft)' }}>Incoming Requests</div>
              {pending.map(p => (
                <div key={p.id} className="between">
                  <div>{p.req?.avatar_emoji} <b>{p.req?.display_name}</b> <span className="muted">@{p.req?.username}</span></div>
                  <div className="row" style={{ gap: 6 }}>
                    <button className="btn btn-green btn-sm" onClick={() => respondFriend(p.id, true)}>Accept</button>
                    <button className="btn btn-danger btn-sm" onClick={() => respondFriend(p.id, false)}>Decline</button>
                  </div>
                </div>
              ))}
            </div>
          )}
          {friends.map(f => {
            const peer = f.requester_id === profile.id ? f.addr : f.req;
            if (!peer) return null;
            return (
              <div key={f.id} className="card between">
                <div className="row">
                  <div className="avatar">{peer.avatar_url ? <img src={peer.avatar_url} alt="" /> : peer.avatar_emoji}</div>
                  <div>
                    <div style={{ fontWeight: 800 }}>{peer.display_name}</div>
                    <div className="muted">@{peer.username} • {peer.user_code}</div>
                  </div>
                </div>
                <div className="row" style={{ gap: 6 }}>
                  <button className="btn btn-pink btn-sm" onClick={() => openDmWith(peer.id)}>Chat</button>
                  <button className="btn btn-sm" onClick={() => reportUser(peer.id)}>Flag</button>
                  <button className="btn btn-danger btn-sm" onClick={() => blockUser(peer.id)}>Block</button>
                </div>
              </div>
            );
          })}
          {friends.length === 0 && <div className="card muted">No friends yet. Open "Find Users" to add friends by username or ID.</div>}
        </>
      )}

      {tab === 'search' && (
        <>
          <form className="row" onSubmit={runSearch}>
            <input className="field" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search username or LN-123456" />
            <button className="btn btn-gold" type="submit">Search</button>
          </form>
          {results.map(u => (
            <div key={u.id} className="card between">
              <div className="row">
                <div className="avatar">{u.avatar_url ? <img src={u.avatar_url} alt="" /> : u.avatar_emoji}</div>
                <div>
                  <div style={{ fontWeight: 800 }}>{u.display_name}</div>
                  <div className="muted">@{u.username || 'player'} • {u.user_code}</div>
                </div>
              </div>
              <div className="row" style={{ gap: 6 }}>
                <button className="btn btn-gold btn-sm" onClick={() => sendFriendRequest(u.id)}>+ Add</button>
                <button className="btn btn-pink btn-sm" onClick={() => openDmWith(u.id)}>DM</button>
              </div>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
