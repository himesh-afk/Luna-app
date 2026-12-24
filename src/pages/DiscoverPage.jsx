import React, { useCallback, useEffect, useState } from 'react';
import { GIFT_CATALOG, resolveAvatar, resolveProfileName } from '../lib/roomEngine';
import {
  addMomentComment,
  claimFamilyGashapon,
  createFamily,
  createMoment,
  divorceBond,
  fetchDiscoverBundle,
  fetchPublicProfile,
  joinFamily,
  leaveFamily,
  recordProfileVisit,
  sendDmGift,
  sendGlobalBroadcast,
  toggleMomentLike,
  voteMomentPoll,
} from '../lib/socialEngine';

export default function DiscoverPage({
  userId,
  onOpenChat,
  onOpenFamilyChat,
  onEnterRoom,
  onOpenShop,
  onToast,
}) {
  const [view, setView] = useState('hub'); // hub, moments, church, family, nearby
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [data, setData] = useState({
    moments: [],
    likes: [],
    comments: [],
    pollVotes: [],
    broadcasts: [],
    bonds: [],
    families: [],
    familyMembers: [],
    myFamilyId: null,
    nearby: [],
    userActiveRoom: {},
    profilesMap: {},
  });

  // Moments composer, visibility, polls & inbox
  const [showComposer, setShowComposer] = useState(false);
  const [postText, setPostText] = useState('');
  const [postImage, setPostImage] = useState('');
  const [postVisibility, setPostVisibility] = useState('public');
  const [pollOptionsText, setPollOptionsText] = useState('');
  const [showInbox, setShowInbox] = useState(false);
  const [commentOpenId, setCommentOpenId] = useState(null);
  const [commentText, setCommentText] = useState('');

  // Broadcasts (VIP vs Normal + Schedule)
  const [broadcastTab, setBroadcastTab] = useState('normal');
  const [broadcastText, setBroadcastText] = useState('');
  const [scheduleTime, setScheduleTime] = useState('');

  // Church & Family extras
  const [showChurchRules, setShowChurchRules] = useState(false);
  const [showFamilyGuide, setShowFamilyGuide] = useState(false);
  const [showCreateFam, setShowCreateFam] = useState(false);
  const [famForm, setFamForm] = useState({ name: '', tag: 'LUNA', emoji: '🔥', description: '' });

  // Public Profile Sheet (Nearby / Moments)
  const [inspectProfile, setInspectProfile] = useState(null);

  const loadDiscover = useCallback(async () => {
    try {
      const res = await fetchDiscoverBundle(userId);
      setData(res);
    } catch (err) {
      onToast?.(err.message || 'Could not load Discover', true);
    } finally {
      setLoading(false);
    }
  }, [userId, onToast]);

  useEffect(() => {
    loadDiscover();
  }, [loadDiscover]);

  const handleOpenProfile = async (targetId) => {
    if (!targetId || targetId === userId) return;
    try {
      await recordProfileVisit(targetId);
      const res = await fetchPublicProfile(targetId);
      setInspectProfile(res);
    } catch (err) {
      onToast?.(err.message, true);
    }
  };

  const handlePostMoment = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const opts = pollOptionsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      await createMoment(postText, postImage, postVisibility, opts.length >= 2 ? opts : null);
      setPostText('');
      setPostImage('');
      setPollOptionsText('');
      setShowComposer(false);
      onToast?.('✨ Moment published! (+25 XP)');
      await loadDiscover();
    } catch (err) {
      onToast?.(err.message, true);
    } finally {
      setBusy(false);
    }
  };

  const handleBroadcast = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const schedIso = scheduleTime ? new Date(scheduleTime).toISOString() : null;
      await sendGlobalBroadcast(broadcastText, broadcastTab, schedIso);
      setBroadcastText('');
      setScheduleTime('');
      onToast?.(schedIso ? '⏰ Broadcast scheduled!' : `📣 ${broadcastTab.toUpperCase()} Broadcast sent!`);
      await loadDiscover();
    } catch (err) {
      onToast?.(err.message, true);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateFamily = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await createFamily(famForm.name, famForm.tag, famForm.emoji, famForm.description);
      setShowCreateFam(false);
      setFamForm({ name: '', tag: 'LUNA', emoji: '🔥', description: '' });
      onToast?.('🛡️ Family created!');
      await loadDiscover();
    } catch (err) {
      onToast?.(err.message, true);
    } finally {
      setBusy(false);
    }
  };

  const {
    moments, likes, comments, pollVotes, broadcasts, bonds,
    families, familyMembers, myFamilyId, nearby, userActiveRoom, profilesMap,
  } = data;

  const latestMomentAvatar = moments[0] ? resolveAvatar(profilesMap[moments[0].user_id]) : '';
  const myMomentIds = new Set(moments.filter((m) => m.user_id === userId).map((m) => m.id));
  const incomingLikes = likes.filter((l) => myMomentIds.has(l.moment_id) && l.user_id !== userId);

  // SUB-VIEW 1: MOMENTS + POLLS + VIP/SCHEDULED BROADCASTS
  if (view === 'moments') {
    const shownBroadcasts = broadcasts.filter((b) => (b.broadcast_type || 'normal') === broadcastTab);

    return (
      <div className="lp-page" style={{ paddingBottom: 94 }}>
        <div className="lp-header">
          <button className="lvr-icon-btn" onClick={() => setView('hub')}>←</button>
          <h2 style={{ margin: 0, fontSize: 18 }}>Moments</h2>
          <div style={{ display: 'flex', gap: 6 }}>
            <button className="lvr-icon-btn" title="Activity Inbox" onClick={() => setShowInbox(!showInbox)}>
              🔔{incomingLikes.length > 0 ? ` ${incomingLikes.length}` : ''}
            </button>
            <button className="lvr-btn-primary" onClick={() => setShowComposer(!showComposer)}>
              {showComposer ? 'Close' : '📷 Post'}
            </button>
          </div>
        </div>

        {showInbox && (
          <div className="lvr-card" style={{ marginBottom: 12 }}>
            <strong style={{ fontSize: 13 }}>🔔 Moments Activity</strong>
            {incomingLikes.length === 0 ? (
              <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 6 }}>No new likes yet.</div>
            ) : (
              <div className="lvr-list" style={{ marginTop: 8 }}>
                {incomingLikes.slice(0, 8).map((l) => (
                  <div key={`${l.moment_id}-${l.user_id}`} style={{ fontSize: 12 }}>
                    ❤️ <strong>{resolveProfileName(profilesMap[l.user_id], l.user_id)}</strong> liked your Moment
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {showComposer && (
          <form onSubmit={handlePostMoment} className="lvr-card lvr-form" style={{ marginBottom: 12, borderColor: '#8b5cf6' }}>
            <textarea
              rows={2}
              value={postText}
              onChange={(e) => setPostText(e.target.value)}
              placeholder="Share a room highlight, PK win, or question..."
              required
            />
            <input value={postImage} onChange={(e) => setPostImage(e.target.value)} placeholder="Optional image URL..." />
            <input
              value={pollOptionsText}
              onChange={(e) => setPollOptionsText(e.target.value)}
              placeholder="Optional Poll choices (comma-separated, e.g. Spy, Karaoke, PK)"
            />
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <select value={postVisibility} onChange={(e) => setPostVisibility(e.target.value)} style={{ flex: 1 }}>
                <option value="public">🌍 Visible to All</option>
                <option value="friends">👥 Friends Only</option>
                <option value="only_me">🔒 Only Me</option>
              </select>
              <button type="submit" className="lvr-btn-primary" disabled={busy}>Publish</button>
            </div>
          </form>
        )}

        {/* VIP VS NORMAL + SCHEDULED BROADCASTS */}
        <div
          className="lvr-card"
          style={{
            marginBottom: 12,
            background: 'linear-gradient(135deg, rgba(245,158,11,0.2), rgba(15,23,42,0.9))',
            borderColor: 'rgba(245,158,11,0.45)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <div className="lvr-tabs" style={{ padding: 0 }}>
              <button className={broadcastTab === 'normal' ? 'active' : ''} onClick={() => setBroadcastTab('normal')}>
                Normal (5K 🪙)
              </button>
              <button className={broadcastTab === 'vip' ? 'active' : ''} onClick={() => setBroadcastTab('vip')}>
                👑 VIP Gold (15K 🪙)
              </button>
            </div>
            <button className="lvr-btn-sm" onClick={() => onOpenShop?.('gold')}>Top Up</button>
          </div>

          {shownBroadcasts.slice(0, 3).map((b) => (
            <div key={b.id} style={{ padding: '5px 0', borderBottom: '1px solid rgba(255,255,255,0.07)', fontSize: 12 }}>
              <strong style={{ color: '#fde68a' }}>{resolveProfileName(profilesMap[b.user_id], b.user_id)}</strong>{' '}
              {b.vip_level > 0 && <span className="lvr-badge" style={{ background: '#ec4899' }}>V{b.vip_level}</span>}
              {b.scheduled_for && <span style={{ fontSize: 10, color: '#94a3b8', marginLeft: 6 }}>⏰ {new Date(b.scheduled_for).toLocaleString()}</span>}
              <div style={{ color: '#f8fafc', marginTop: 2 }}>{b.content}</div>
            </div>
          ))}

          <form onSubmit={handleBroadcast} style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                value={broadcastText}
                onChange={(e) => setBroadcastText(e.target.value)}
                placeholder={`Send ${broadcastTab.toUpperCase()} broadcast...`}
                style={{ flex: 1, background: 'rgba(15,23,42,0.8)', border: '1px solid rgba(245,158,11,0.4)', color: '#fff', borderRadius: 8, padding: '7px 10px', fontSize: 12 }}
              />
              <button type="submit" className="lvr-btn-primary" disabled={busy}>Send</button>
            </div>
            <input
              type="datetime-local"
              value={scheduleTime}
              onChange={(e) => setScheduleTime(e.target.value)}
              style={{ background: 'rgba(15,23,42,0.65)', border: '1px solid rgba(255,255,255,0.12)', color: '#cbd5e1', borderRadius: 8, padding: '5px 8px', fontSize: 11 }}
              title="Optional: Schedule broadcast for a future time"
            />
          </form>
        </div>

        {/* MOMENTS STREAM */}
        <div className="lvr-list">
          {moments.length === 0 && <div className="lvr-note">No Moments yet — tap 📷 Post to start the feed!</div>}
          {moments.map((m) => {
            const author = profilesMap[m.user_id];
            const authorName = resolveProfileName(author, m.user_id);
            const mLikes = likes.filter((l) => l.moment_id === m.id);
            const iLiked = mLikes.some((l) => l.user_id === userId);
            const mComments = comments.filter((c) => c.moment_id === m.id);
            const mVotes = pollVotes.filter((v) => v.moment_id === m.id);
            const myVote = mVotes.find((v) => v.user_id === userId);

            return (
              <div key={m.id} className="lvr-card">
                <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 8 }}>
                  <div className="lp-mini-avatar" style={{ cursor: 'pointer' }} onClick={() => handleOpenProfile(m.user_id)}>
                    {authorName.slice(0, 2).toUpperCase()}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      <strong style={{ fontSize: 13, cursor: 'pointer' }} onClick={() => handleOpenProfile(m.user_id)}>{authorName}</strong>
                      {author?.vip_level > 0 && <span className="lvr-badge" style={{ background: '#eab308', color: '#000' }}>V{author.vip_level}</span>}
                      {m.visibility && m.visibility !== 'public' && (
                        <span className="lvr-badge" style={{ background: '#334155' }}>{m.visibility}</span>
                      )}
                    </div>
                    <div style={{ fontSize: 10, color: '#64748b' }}>{new Date(m.created_at).toLocaleString()}</div>
                  </div>
                  {m.user_id !== userId && (
                    <button className="lvr-btn-sm" onClick={() => onOpenChat?.(m.user_id)}>Chat</button>
                  )}
                </div>

                <div style={{ fontSize: 14, color: '#f1f5f9', marginBottom: 8, whiteSpace: 'pre-wrap' }}>{m.content}</div>
                {m.image_url && (
                  <img src={m.image_url} alt="moment" style={{ width: '100%', maxHeight: 260, objectFit: 'cover', borderRadius: 12, marginBottom: 8 }} />
                )}

                {/* BUILT-IN MOMENT POLL */}
                {Array.isArray(m.poll_options) && m.poll_options.length >= 2 && (
                  <div className="lvr-list" style={{ marginBottom: 10 }}>
                    {m.poll_options.map((opt, idx) => {
                      const cnt = mVotes.filter((v) => v.option_index === idx).length;
                      const pct = mVotes.length > 0 ? Math.round((cnt / mVotes.length) * 100) : 0;
                      const picked = myVote?.option_index === idx;
                      return (
                        <button
                          key={idx}
                          onClick={async () => {
                            await voteMomentPoll(m.id, idx);
                            loadDiscover();
                          }}
                          style={{
                            position: 'relative',
                            overflow: 'hidden',
                            background: 'rgba(255,255,255,0.06)',
                            border: picked ? '1px solid #8b5cf6' : '1px solid rgba(255,255,255,0.12)',
                            borderRadius: 9,
                            padding: '7px 10px',
                            color: '#fff',
                            cursor: 'pointer',
                            textAlign: 'left',
                          }}
                        >
                          <div style={{ position: 'absolute', inset: 0, width: `${pct}%`, background: 'rgba(139,92,246,0.32)', pointerEvents: 'none' }} />
                          <div style={{ position: 'relative', display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                            <span>{picked ? '✓ ' : ''}{opt}</span>
                            <strong>{pct}% ({cnt})</strong>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                <div style={{ display: 'flex', gap: 14, alignItems: 'center', fontSize: 13 }}>
                  <button
                    onClick={async () => { await toggleMomentLike(m.id); loadDiscover(); }}
                    style={{ background: 'none', border: 'none', color: iLiked ? '#f43f5e' : '#94a3b8', cursor: 'pointer', padding: 0, fontWeight: 700 }}
                  >
                    {iLiked ? '❤️' : '🤍'} {mLikes.length}
                  </button>
                  <button
                    onClick={() => setCommentOpenId(commentOpenId === m.id ? null : m.id)}
                    style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: 0 }}
                  >
                    💬 {mComments.length}
                  </button>
                </div>

                {mLikes.length > 0 && (
                  <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 6 }}>
                    ♡ {mLikes.slice(0, 6).map((l) => resolveProfileName(profilesMap[l.user_id], l.user_id)).join(', ')}
                    {mLikes.length > 6 ? ` +${mLikes.length - 6}` : ''}
                  </div>
                )}

                {commentOpenId === m.id && (
                  <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid rgba(255,255,255,0.08)' }}>
                    {mComments.map((c) => (
                      <div key={c.id} style={{ fontSize: 12, marginBottom: 4 }}>
                        <strong style={{ color: '#c4b5fd' }}>{resolveProfileName(profilesMap[c.user_id], c.user_id)}:</strong> {c.content}
                      </div>
                    ))}
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!commentText.trim()) return;
                        await addMomentComment(m.id, userId, commentText);
                        setCommentText('');
                        loadDiscover();
                      }}
                      style={{ display: 'flex', gap: 6, marginTop: 6 }}
                    >
                      <input
                        value={commentText}
                        onChange={(e) => setCommentText(e.target.value)}
                        placeholder="Write a comment..."
                        style={{ flex: 1, background: '#1e293b', border: '1px solid rgba(255,255,255,0.12)', color: '#fff', borderRadius: 8, padding: '6px 9px', fontSize: 12 }}
                      />
                      <button type="submit" className="lvr-btn-sm">Reply</button>
                    </form>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // SUB-VIEW 2: CHURCH (CP WEDDING HALL + RULES + DIVORCE)
  if (view === 'church') {
    return (
      <div className="lp-page" style={{ paddingBottom: 94 }}>
        <div className="lp-header">
          <button className="lvr-icon-btn" onClick={() => setView('hub')}>←</button>
          <h2 style={{ margin: 0, fontSize: 18 }}>⛪ Luna Church</h2>
          <button className="lvr-btn-primary" onClick={() => onOpenShop?.('rings')}>💍 Rings</button>
        </div>

        <button className="lvr-card" style={{ width: '100%', textAlign: 'left', color: '#fff', cursor: 'pointer', marginBottom: 12 }} onClick={() => setShowChurchRules(!showChurchRules)}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
            <strong>📖 About Church &amp; CP Rules</strong>
            <span>{showChurchRules ? '▲' : '▼'}</span>
          </div>
          {showChurchRules && (
            <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 8, lineHeight: 1.5 }}>
              1. Buy a Proposal Ring from Shop → Rings.<br />
              2. Propose live inside any Voice Room (declined rings auto-refund to your Package).<br />
              3. Accepted couples unlock a permanent CP Bond, couple ranking points, and +150 Room XP.
            </div>
          )}
        </button>

        <strong style={{ fontSize: 13, display: 'block', marginBottom: 8 }}>Today&apos;s Weddings &amp; CP Hall ({bonds.length})</strong>
        <div className="lvr-list">
          {bonds.length === 0 && <div className="lvr-note">No CP couples yet — propose in a Voice Room to be first!</div>}
          {bonds.map((b) => {
            const isMine = b.user_a === userId || b.user_b === userId;
            return (
              <div
                key={b.id}
                className="lvr-card"
                style={{
                  background: 'linear-gradient(135deg, rgba(236,72,153,0.22), rgba(139,92,246,0.16))',
                  borderColor: 'rgba(236,72,153,0.45)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <div>
                  <div style={{ fontWeight: 800, fontSize: 14 }}>
                    {resolveProfileName(profilesMap[b.user_a], b.user_a)} {b.ring_emoji}{' '}
                    {resolveProfileName(profilesMap[b.user_b], b.user_b)}
                  </div>
                  <div style={{ fontSize: 11, color: '#fbcfe8', marginTop: 3 }}>
                    {b.ring_name} · CP Lv.{b.bond_level} · {new Date(b.created_at).toLocaleDateString()}
                  </div>
                </div>
                {isMine ? (
                  <button
                    className="lvr-btn-sm lvr-danger"
                    onClick={async () => {
                      await divorceBond(b.id);
                      onToast?.('CP Bond dissolved');
                      loadDiscover();
                    }}
                  >
                    End Bond
                  </button>
                ) : (
                  <span className="lvr-badge" style={{ background: '#ec4899' }}>CP</span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // SUB-VIEW 3: FAMILY (CLANS + GASHAPON + GUIDE + FAMILY CHAT)
  if (view === 'family') {
    return (
      <div className="lp-page" style={{ paddingBottom: 94 }}>
        <div className="lp-header">
          <button className="lvr-icon-btn" onClick={() => setView('hub')}>←</button>
          <h2 style={{ margin: 0, fontSize: 18 }}>🛡️ Families &amp; Clans</h2>
          <button className="lvr-btn-primary" onClick={() => setShowCreateFam(!showCreateFam)}>
            {showCreateFam ? 'Close' : '+ Create'}
          </button>
        </div>

        <button className="lvr-card" style={{ width: '100%', textAlign: 'left', color: '#fff', cursor: 'pointer', marginBottom: 10 }} onClick={() => setShowFamilyGuide(!showFamilyGuide)}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
            <strong>📘 Family Guide (Gashapon, XP &amp; Perks)</strong>
            <span>{showFamilyGuide ? '▲' : '▼'}</span>
          </div>
          {showFamilyGuide && (
            <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 8, lineHeight: 1.5 }}>
              • Spin your <strong>Daily Family Gashapon</strong> for 15K–60K free coins + 100 Family XP.<br />
              • Joining a Family automatically unlocks your live <strong>Family Group Chat</strong> inside the Chats tab.<br />
              • Climb the Global Family Ranking podium together!
            </div>
          )}
        </button>

        {showCreateFam && (
          <form onSubmit={handleCreateFamily} className="lvr-card lvr-form" style={{ marginBottom: 12 }}>
            <input value={famForm.name} onChange={(e) => setFamForm({ ...famForm, name: e.target.value })} placeholder="Family Name (e.g. Royal Legends)" required />
            <div className="lvr-grid-2">
              <input value={famForm.tag} maxLength={5} onChange={(e) => setFamForm({ ...famForm, tag: e.target.value })} placeholder="Tag (e.g. KING)" />
              <input value={famForm.emoji} onChange={(e) => setFamForm({ ...famForm, emoji: e.target.value })} placeholder="Emoji (🔥)" />
            </div>
            <input value={famForm.description} onChange={(e) => setFamForm({ ...famForm, description: e.target.value })} placeholder="Family motto..." />
            <button type="submit" className="lvr-btn-primary" disabled={busy}>Create Family</button>
          </form>
        )}

        <div className="lvr-list">
          {families.length === 0 && <div className="lvr-note">No Families yet — create the first Luna Clan!</div>}
          {families.map((fam) => {
            const count = familyMembers.filter((m) => m.family_id === fam.id).length;
            const isMine = myFamilyId === fam.id;
            return (
              <div key={fam.id} className="lvr-card" style={{ borderColor: isMine ? '#f59e0b' : undefined }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ fontSize: 20 }}>{fam.badge_emoji}</span>
                      <strong>{fam.name}</strong>
                      <span className="lvr-badge" style={{ background: '#f59e0b', color: '#000' }}>{fam.tag}</span>
                    </div>
                    <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>
                      Lv.{fam.family_level} · {count} members · {fam.family_xp} XP
                    </div>
                  </div>
                  {!isMine ? (
                    <button
                      className="lvr-btn-primary"
                      onClick={async () => {
                        await joinFamily(fam.id);
                        onToast?.(`Joined ${fam.name}!`);
                        loadDiscover();
                      }}
                    >
                      Join
                    </button>
                  ) : (
                    <button
                      className="lvr-btn-sm lvr-danger"
                      onClick={async () => {
                        await leaveFamily();
                        onToast?.('Left family');
                        loadDiscover();
                      }}
                    >
                      Leave
                    </button>
                  )}
                </div>

                {isMine && (
                  <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                    <button
                      className="lvr-btn-primary"
                      style={{ flex: 1, background: 'linear-gradient(135deg,#f59e0b,#ec4899)' }}
                      onClick={async () => {
                        try {
                          const res = await claimFamilyGashapon(fam.id);
                          onToast?.(`🎰 Family Gashapon: +${Number(res.coins_won).toLocaleString()} coins!`);
                          loadDiscover();
                        } catch (err) {
                          onToast?.(err.message, true);
                        }
                      }}
                    >
                      🎰 Daily Gashapon
                    </button>
                    <button className="lvr-btn-sm" style={{ flex: 1 }} onClick={() => onOpenFamilyChat?.()}>
                      💬 Family Chat
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // SUB-VIEW 4: NEARBY + PUBLIC PROFILE SHEET
  if (view === 'nearby') {
    return (
      <div className="lp-page" style={{ paddingBottom: 94 }}>
        <div className="lp-header">
          <button className="lvr-icon-btn" onClick={() => setView('hub')}>←</button>
          <h2 style={{ margin: 0, fontSize: 18 }}>📍 Nearby &amp; Active</h2>
          <div style={{ width: 32 }} />
        </div>
        <div className="lvr-list">
          {nearby.length === 0 && <div className="lvr-note">No other active players yet — invite your friends!</div>}
          {nearby.map((p) => {
            const roomId = userActiveRoom[p.id];
            return (
              <div key={p.id} className="lvr-member-row">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', minWidth: 0, flex: 1 }} onClick={() => handleOpenProfile(p.id)}>
                  <div className="lp-mini-avatar">{resolveProfileName(p, p.id).slice(0, 2).toUpperCase()}</div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                      <strong className="lvr-truncate">{resolveProfileName(p, p.id)}</strong>
                      <span className="lvr-badge" style={{ background: '#8b5cf6' }}>Lv.{p.user_level || 1}</span>
                      {roomId && <span className="lvr-badge" style={{ background: '#10b981' }}>In Voice Room</span>}
                    </div>
                    <div style={{ fontSize: 11, color: '#94a3b8' }} className="lvr-truncate">
                      {p.city || 'India'} · {p.bio || 'On LUNA'}
                    </div>
                  </div>
                </div>
                <button className="lvr-btn-primary" onClick={() => onOpenChat?.(p.id)}>💬 Hi</button>
              </div>
            );
          })}
        </div>

        {/* PUBLIC PROFILE INSPECTION SHEET */}
        {inspectProfile && (
          <div className="lvr-modal-backdrop" onClick={() => setInspectProfile(null)}>
            <div className="lvr-sheet" onClick={(e) => e.stopPropagation()}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                <div>
                  <h4 style={{ margin: 0 }}>{resolveProfileName(inspectProfile.profile, inspectProfile.profile.id)}</h4>
                  <div style={{ fontSize: 11, color: '#fbbf24' }}>
                    {inspectProfile.profile.lucky_id || 'LUNA'} · Lv.{inspectProfile.profile.user_level || 1} · Charm Lv.{inspectProfile.profile.charm_level || 1}
                  </div>
                </div>
                <button className="lvr-icon-btn" onClick={() => setInspectProfile(null)}>✕</button>
              </div>
              <div className="lvr-note" style={{ marginBottom: 10 }}>
                {inspectProfile.profile.bio || 'Hey! I am on LUNA.'} · 💖 {inspectProfile.bffCount} BFF(s)
              </div>
              {inspectProfile.giftWall?.length > 0 && (
                <div style={{ marginBottom: 10 }}>
                  <strong style={{ fontSize: 12 }}>🎁 Gift Wall</strong>
                  <div style={{ display: 'flex', gap: 6, overflowX: 'auto', marginTop: 6 }}>
                    {inspectProfile.giftWall.map((g) => (
                      <div key={g.gift_id} className="lvr-card" style={{ padding: '6px 10px', textAlign: 'center', flexShrink: 0 }}>
                        <div style={{ fontSize: 20 }}>{g.gift_emoji}</div>
                        <div style={{ fontSize: 10 }}>x{g.count}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  className="lvr-btn-primary"
                  style={{ flex: 1 }}
                  onClick={() => {
                    const id = inspectProfile.profile.id;
                    setInspectProfile(null);
                    onOpenChat?.(id);
                  }}
                >
                  💬 Chat
                </button>
                <button
                  className="lvr-btn-sm"
                  style={{ flex: 1 }}
                  onClick={async () => {
                    try {
                      await sendDmGift(inspectProfile.profile.id, GIFT_CATALOG[0]);
                      onToast?.(`Sent ${GIFT_CATALOG[0].emoji} Rose!`);
                    } catch (err) {
                      onToast?.(err.message, true);
                    }
                  }}
                >
                  🌹 Send Rose (500)
                </button>
                {userActiveRoom[inspectProfile.profile.id] && (
                  <button
                    className="lvr-btn-sm"
                    onClick={() => {
                      const rid = userActiveRoom[inspectProfile.profile.id];
                      setInspectProfile(null);
                      onEnterRoom?.(rid);
                    }}
                  >
                    🎤 Room
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // MAIN DISCOVER HUB
  return (
    <div className="lp-page" style={{ paddingBottom: 94 }}>
      <div className="lp-header">
        <h2 style={{ margin: 0, fontSize: 22 }}>Discover</h2>
        <button className="lvr-btn-sm" onClick={() => onOpenShop?.('gold')}>🎁 Gift Packs</button>
      </div>

      <button
        onClick={() => setView('moments')}
        className="lvr-card"
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          cursor: 'pointer',
          color: '#fff',
          marginBottom: 14,
          padding: '14px 16px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ fontSize: 28 }}>🌈</span>
          <div style={{ textAlign: 'left' }}>
            <div style={{ fontSize: 16, fontWeight: 800 }}>Moments</div>
            <div style={{ fontSize: 11, color: '#94a3b8' }}>
              {moments.length} posts · Polls &amp; {broadcasts.length} broadcasts
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {latestMomentAvatar && (
            <img src={latestMomentAvatar} alt="" style={{ width: 32, height: 32, borderRadius: '50%', objectFit: 'cover' }} />
          )}
          <span style={{ color: '#94a3b8', fontSize: 18 }}>›</span>
        </div>
      </button>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10, marginBottom: 16 }}>
        <button className="lp-discover-tile" onClick={() => setView('church')}>
          <div className="lp-tile-icon" style={{ background: 'rgba(236,72,153,0.22)' }}>⛪</div>
          <strong>Church</strong>
          <span style={{ fontSize: 10, color: '#fbcfe8' }}>{bonds.length} CPs</span>
        </button>

        <button className="lp-discover-tile" onClick={() => setView('family')}>
          <div className="lp-tile-icon" style={{ background: 'rgba(245,158,11,0.22)' }}>🛡️</div>
          <strong>Family</strong>
          <span style={{ fontSize: 10, color: '#fde68a' }}>{families.length} Clans</span>
        </button>

        <button className="lp-discover-tile" onClick={() => setView('nearby')}>
          <div className="lp-tile-icon" style={{ background: 'rgba(16,185,129,0.22)' }}>📍</div>
          <strong>Nearby</strong>
          <span style={{ fontSize: 10, color: '#6ee7b7' }}>{nearby.length} Live</span>
        </button>
      </div>

      {broadcasts.length > 0 && (
        <div
          className="lvr-card"
          onClick={() => setView('moments')}
          style={{
            cursor: 'pointer',
            background: 'linear-gradient(135deg, rgba(245,158,11,0.18), rgba(15,23,42,0.85))',
            borderColor: 'rgba(245,158,11,0.42)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#fbbf24', marginBottom: 4 }}>
            <strong>📣 Latest Global Broadcast</strong>
            <span>All Broadcasts ›</span>
          </div>
          <div style={{ fontSize: 13 }}>
            <strong>{resolveProfileName(profilesMap[broadcasts[0].user_id], broadcasts[0].user_id)}:</strong>{' '}
            {broadcasts[0].content}
          </div>
        </div>
      )}

      {loading && <div className="lvr-note" style={{ marginTop: 10 }}>Refreshing Discover...</div>}
    </div>
  );
}
