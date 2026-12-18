import React, { useEffect, useState } from 'react';
import { supabase, isStaffRole } from '../lib/supabase.js';

export default function RoomsPage({ profile, onToast }) {
  const [rooms, setRooms] = useState([]);
  const [activeRoom, setActiveRoom] = useState(null);
  const [seats, setSeats] = useState([]);
  const [messages, setMessages] = useState([]);
  const [chatText, setChatText] = useState('');
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newCat, setNewCat] = useState('Parties');

  async function loadRooms() {
    const { data } = await supabase.from('rooms').select('*').order('created_at', { ascending: false }).limit(30);
    if (data) setRooms(data);
  }

  useEffect(() => { loadRooms(); }, []);

  useEffect(() => {
    if (!activeRoom) return;
    let alive = true;

    async function loadRoomData() {
      const [{ data: sData }, { data: mData }] = await Promise.all([
        supabase.from('room_seats').select('*, profiles(display_name, avatar_emoji, avatar_url)').eq('room_id', activeRoom.id).order('seat_index'),
        supabase.from('room_messages').select('*').eq('room_id', activeRoom.id).order('created_at', { ascending: false }).limit(50)
      ]);
      if (!alive) return;
      setSeats(sData || []);
      setMessages((mData || []).reverse());
    }

    loadRoomData();

    const ch = supabase.channel(`room-db:${activeRoom.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_seats', filter: `room_id=eq.${activeRoom.id}` }, () => loadRoomData())
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'room_messages', filter: `room_id=eq.${activeRoom.id}` }, ({ new: msg }) => {
        setMessages(prev => prev.some(x => x.id === msg.id) ? prev : [...prev, msg]);
      })
      .subscribe();

    return () => { alive = false; supabase.removeChannel(ch); };
  }, [activeRoom?.id]);

  async function createRoom(e) {
    e.preventDefault();
    if (!newName.trim()) return;
    const { data, error } = await supabase.from('rooms').insert({
      name: newName.trim(),
      description: newDesc.trim(),
      category: newCat,
      host_id: profile.id,
      host_name: profile.display_name
    }).select().single();
    if (error) return onToast(error.message);
    setCreating(false); setNewName(''); setNewDesc('');
    await loadRooms();
    setActiveRoom(data);
  }

  async function seatAction(seatIndex, action) {
    const { error } = await supabase.rpc('room_seat_action_v2', {
      p_room_id: activeRoom.id,
      p_seat_index: seatIndex,
      p_action: action
    });
    if (error) onToast(error.message);
  }

  async function leaveRoom() {
    const mySeat = seats.find(s => s.user_id === profile.id);
    if (mySeat) await seatAction(mySeat.seat_index, 'leave');
    setActiveRoom(null);
    loadRooms();
  }

  async function sendRoomMessage(e) {
    e.preventDefault();
    const body = chatText.trim();
    if (!body) return;
    setChatText('');
    const { error } = await supabase.from('room_messages').insert({
      room_id: activeRoom.id,
      user_id: profile.id,
      sender_name: profile.display_name,
      sender_avatar: profile.avatar_emoji || '🌙',
      msg_type: 'chat',
      body
    });
    if (error) onToast(error.message);
  }

  if (activeRoom) {
    const seatMap = Object.fromEntries(seats.map(s => [s.seat_index, s]));
    const isMgr = activeRoom.host_id === profile.id || isStaffRole(profile.role);

    return (
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
        <div className="between" style={{ padding: '12px 12px 8px', borderBottom: '1px solid var(--border)' }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 900, fontSize: 15, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{activeRoom.name}</div>
            <div className="muted" style={{ fontSize: 11 }}>{activeRoom.category} • Host: {activeRoom.host_name}</div>
          </div>
          <button className="btn btn-danger btn-sm" onClick={leaveRoom}>Leave Room</button>
        </div>

        <div style={{ padding: '10px 12px', borderBottom: '1px solid var(--border)' }}>
          <div className="seat-grid">
            {[0, 1, 2, 3, 4, 5, 6, 7].map(idx => {
              const s = seatMap[idx] || { seat_index: idx, user_id: null, is_locked: false, is_muted: false };
              const mine = s.user_id === profile.id;
              return (
                <button
                  key={idx}
                  className={`seat-tile ${idx === 0 ? 'host' : ''}`}
                  onClick={() => {
                    if (mine) seatAction(idx, 'leave');
                    else if (!s.user_id && !s.is_locked) seatAction(idx, 'take');
                    else if (isMgr && s.user_id) seatAction(idx, 'leave');
                    else if (isMgr) seatAction(idx, s.is_locked ? 'unlock' : 'lock');
                  }}
                >
                  <div style={{ fontSize: 22 }}>
                    {s.is_locked ? '🔒' : s.user_id ? (s.profiles?.avatar_emoji || '🌙') : (idx === 0 ? '👑' : '+')}
                  </div>
                  <div style={{ fontSize: 10, maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {s.user_id ? (s.profiles?.display_name || 'Seated') : idx === 0 ? 'Host' : `Seat ${idx}`}
                  </div>
                </button>
              );
            })}
          </div>
          <div className="muted" style={{ fontSize: 10.5, marginTop: 6 }}>
            Seats & chat sync live via Supabase. Real microphone audio connects in Phase 2 (LiveKit).
          </div>
        </div>

        <div className="chat-box">
          {messages.map(m => (
            <div key={m.id} className={`bubble ${m.user_id === profile.id ? 'mine' : ''}`}>
              <div style={{ fontSize: 10.5, fontWeight: 800, opacity: 0.85 }}>{m.sender_avatar} {m.sender_name}</div>
              <div>{m.body}</div>
            </div>
          ))}
        </div>

        <form className="toolbar" onSubmit={sendRoomMessage}>
          <input className="field" value={chatText} onChange={e => setChatText(e.target.value)} placeholder="Type in room chat..." />
          <button className="btn btn-gold" type="submit">Send</button>
        </form>
      </div>
    );
  }

  return (
    <div className="scroll-body">
      <div className="between">
        <h2 style={{ fontSize: 19, fontWeight: 900 }}>Rooms</h2>
        <button className="btn btn-pink btn-sm" onClick={() => setCreating(v => !v)}>+ Create Room</button>
      </div>

      {creating && (
        <form className="card" onSubmit={createRoom}>
          <div>
            <label className="label">Room Title</label>
            <input className="field" required value={newName} onChange={e => setNewName(e.target.value)} placeholder="Midnight Hangout" />
          </div>
          <div>
            <label className="label">Description</label>
            <input className="field" value={newDesc} onChange={e => setNewDesc(e.target.value)} placeholder="Chill & games" />
          </div>
          <div>
            <label className="label">Category</label>
            <select className="field" value={newCat} onChange={e => setNewCat(e.target.value)}>
              <option>Parties</option>
              <option>Games</option>
              <option>Music</option>
              <option>Open Rooms</option>
            </select>
          </div>
          <button className="btn btn-gold" type="submit">Create & Enter</button>
        </form>
      )}

      {rooms.map(r => (
        <div key={r.id} className="card row" style={{ cursor: 'pointer' }} onClick={() => setActiveRoom(r)}>
          <div className="avatar">🎙️</div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 800, fontSize: 14 }}>{r.name}</div>
            <div className="muted">{r.category} • Host: {r.host_name}</div>
          </div>
          <span className="badge online">Join</span>
        </div>
      ))}
    </div>
  );
}
