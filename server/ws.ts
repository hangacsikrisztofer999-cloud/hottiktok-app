import crypto from 'node:crypto';
import type http from 'node:http';
import { URL } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import { db, getSetting } from './db.ts';
import { verifySessionToken } from './security.ts';

interface SocketMeta {
  userId: string;
  username: string;
  avatarUrl: string;
  showOnline: boolean;
  isAlive: boolean;
}

interface ActiveCall {
  callId: string;
  callerId: string;
  calleeId: string;
  callType: 'audio' | 'video';
  status: 'ringing' | 'connected';
  startedAt: number;
}

const userSockets = new Map<string, Set<WebSocket>>();
const socketMeta = new Map<WebSocket, SocketMeta>();
const activeCalls = new Map<string, ActiveCall>();
const liveRoomPeers = new Map<string, Set<string>>();
const userLiveRooms = new Map<string, Set<string>>();

// ==================== LIVE STREAM ROOMS ====================
interface LivePeer {
  ws: WebSocket;
  username: string;
  avatarUrl: string;
}
const liveStreamRooms = new Map<string, Map<string, LivePeer>>();
const userLiveSessions = new Map<string, Set<string>>();

export function broadcastLiveRoom(sessionId: string, event: string, payload: unknown, excludeUserId?: string): void {
  const room = liveStreamRooms.get(sessionId);
  if (!room) return;
  for (const [userId, peer] of room) {
    if (excludeUserId && userId === excludeUserId) continue;
    sendFrame(peer.ws, event, payload);
  }
}

export function getLiveViewerCount(sessionId: string): number {
  const room = liveStreamRooms.get(sessionId);
  if (!room) return 0;
  const session = db.prepare('SELECT host_id FROM live_sessions WHERE id = ?').get(sessionId) as
    | { host_id: string }
    | undefined;
  const hostId = session?.host_id;
  let count = 0;
  for (const userId of room.keys()) {
    if (userId !== hostId) count += 1;
  }
  return count;
}

function syncLiveViewers(sessionId: string): void {
  const room = liveStreamRooms.get(sessionId);
  const session = db.prepare('SELECT host_id, peak_viewers FROM live_sessions WHERE id = ?').get(sessionId) as
    | { host_id: string; peak_viewers: number }
    | undefined;
  const hostId = session?.host_id;
  let count = 0;
  if (room) {
    for (const userId of room.keys()) {
      if (userId !== hostId) count += 1;
    }
  }
  if (session && count > Number(session.peak_viewers ?? 0)) {
    db.prepare('UPDATE live_sessions SET peak_viewers = ? WHERE id = ?').run(count, sessionId);
  }
  broadcastLiveRoom(sessionId, 'live:viewers', { sessionId, viewers: count });
}

function removeFromLiveStream(sessionId: string, userId: string): void {
  const room = liveStreamRooms.get(sessionId);
  if (!room) return;
  const peer = room.get(userId);
  if (!peer) return;
  room.delete(userId);
  const joined = userLiveSessions.get(userId);
  if (joined) {
    joined.delete(sessionId);
    if (joined.size === 0) userLiveSessions.delete(userId);
  }
  const session = db.prepare('SELECT host_id FROM live_sessions WHERE id = ?').get(sessionId) as
    | { host_id: string }
    | undefined;
  if (session && session.host_id !== userId) {
    emitToUser(session.host_id, 'live:viewer_left', { sessionId, viewerId: userId });
  }
  if (room.size === 0) {
    liveStreamRooms.delete(sessionId);
  } else {
    syncLiveViewers(sessionId);
  }
  void peer;
}

function sendFrame(ws: WebSocket, event: string, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ event, payload }));
  }
}

export function emitToUser(userId: string, event: string, payload: unknown): void {
  const set = userSockets.get(userId);
  if (!set) return;
  for (const ws of set) {
    sendFrame(ws, event, payload);
  }
}

export function emitToGroup(groupId: string, event: string, payload: unknown, excludeUserId?: string): void {
  const members = db.prepare('SELECT user_id FROM chat_group_members WHERE group_id = ?').all(groupId) as {
    user_id: string;
  }[];
  for (const m of members) {
    if (excludeUserId && m.user_id === excludeUserId) continue;
    emitToUser(m.user_id, event, payload);
  }
}

export function broadcastAll(event: string, payload: unknown): void {
  for (const [ws] of socketMeta) {
    sendFrame(ws, event, payload);
  }
}

export function isUserSocketOnline(userId: string): boolean {
  const set = userSockets.get(userId);
  return Boolean(set && set.size > 0);
}

export function getRealtimeStats(): {
  onlineUsersCount: number;
  activeSocketsCount: number;
  activeCallsCount: number;
  onlineUserIds: string[];
} {
  return {
    onlineUsersCount: userSockets.size,
    activeSocketsCount: socketMeta.size,
    activeCallsCount: activeCalls.size,
    onlineUserIds: Array.from(userSockets.keys()),
  };
}

function isBlockedBetween(userA: string, userB: string): boolean {
  return Boolean(
    db
      .prepare('SELECT 1 FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?) LIMIT 1')
      .get(userA, userB, userB, userA)
  );
}

function hasActiveCallForUser(userId: string): ActiveCall | undefined {
  for (const call of activeCalls.values()) {
    if (call.callerId === userId || call.calleeId === userId) {
      return call;
    }
  }
  return undefined;
}

function finalizeCall(callId: string, status: string): ActiveCall | undefined {
  const call = activeCalls.get(callId);
  if (!call) return undefined;
  activeCalls.delete(callId);
  const durationSec =
    call.status === 'connected' ? Math.max(0, Math.round((Date.now() - call.startedAt) / 1000)) : 0;
  try {
    db.prepare('UPDATE call_logs SET status = ?, duration_sec = ? WHERE id = ?').run(status, durationSec, callId);
  } catch {
    // ignore log failure
  }
  return call;
}

function removeUserFromLiveRoom(roomId: string, userId: string): void {
  const peers = liveRoomPeers.get(roomId);
  if (peers && peers.delete(userId)) {
    for (const peerId of peers) {
      emitToUser(peerId, 'live_room:peer_left', { roomId, userId });
    }
    if (peers.size === 0) {
      liveRoomPeers.delete(roomId);
    }
  }
  const joined = userLiveRooms.get(userId);
  if (joined) {
    joined.delete(roomId);
    if (joined.size === 0) userLiveRooms.delete(userId);
  }
}

function registerSocketForUser(ws: WebSocket, token: string): boolean {
  const verified = verifySessionToken(token);
  if (!verified) return false;
  const user = verified.user;

  const prevSet = userSockets.get(user.id) ?? new Set<WebSocket>();
  const wasOffline = prevSet.size === 0;
  prevSet.add(ws);
  userSockets.set(user.id, prevSet);

  const meta: SocketMeta = {
    userId: user.id,
    username: user.username,
    avatarUrl: user.avatar_url,
    showOnline: user.show_online_status === 1,
    isAlive: true,
  };
  socketMeta.set(ws, meta);

  // Mark pending direct messages as delivered immediately
  const nowIso = new Date().toISOString();
  const undelivered = db
    .prepare('SELECT id, sender_id FROM messages WHERE receiver_id = ? AND delivered_at IS NULL')
    .all(user.id) as { id: string; sender_id: string }[];
  if (undelivered.length > 0) {
    db.prepare('UPDATE messages SET delivered_at = ? WHERE receiver_id = ? AND delivered_at IS NULL').run(
      nowIso,
      user.id
    );
    const bySender = new Map<string, string[]>();
    for (const row of undelivered) {
      const list = bySender.get(row.sender_id) ?? [];
      list.push(row.id);
      bySender.set(row.sender_id, list);
    }
    for (const [senderId, msgIds] of bySender) {
      emitToUser(senderId, 'message:receipt', {
        partnerId: user.id,
        kind: 'delivered',
        messageIds: msgIds,
        timestamp: nowIso,
      });
    }
  }

  sendFrame(ws, 'auth:ok', {
    userId: user.id,
    onlineUserIds: Array.from(userSockets.keys()),
  });

  if (wasOffline && meta.showOnline) {
    broadcastAll('presence:update', {
      userId: user.id,
      isOnline: true,
      lastSeenAt: nowIso,
    });
  }

  return true;
}

function handleIncomingEvent(ws: WebSocket, rawMsg: string): void {
  let parsed: { event?: string; payload?: Record<string, unknown> };
  try {
    parsed = JSON.parse(rawMsg);
  } catch {
    return;
  }

  const event = typeof parsed.event === 'string' ? parsed.event : '';
  const payload = parsed.payload && typeof parsed.payload === 'object' ? parsed.payload : {};

  if (event === 'auth') {
    const token = typeof payload.token === 'string' ? payload.token.trim() : '';
    if (!registerSocketForUser(ws, token)) {
      sendFrame(ws, 'auth:error', { error: 'Érvénytelen munkamenet.' });
      ws.close(4001, 'Unauthorized');
    }
    return;
  }

  const meta = socketMeta.get(ws);
  if (!meta) {
    sendFrame(ws, 'auth:error', { error: 'Hitelesítés szükséges.' });
    return;
  }

  if (event === 'ping') {
    sendFrame(ws, 'pong', { ts: Date.now() });
    return;
  }

  if (event === 'typing:start' || event === 'typing:stop') {
    const targetType = payload.targetType === 'group' ? 'group' : 'dm';
    const targetId = typeof payload.targetId === 'string' ? payload.targetId : '';
    if (!targetId) return;

    const isTyping = event === 'typing:start';
    if (targetType === 'dm') {
      if (targetId === meta.userId || isBlockedBetween(meta.userId, targetId)) return;
      emitToUser(targetId, 'typing', {
        targetType: 'dm',
        userId: meta.userId,
        username: meta.username,
        isTyping,
      });
    } else {
      const member = db
        .prepare('SELECT 1 FROM chat_group_members WHERE group_id = ? AND user_id = ?')
        .get(targetId, meta.userId);
      if (!member) return;
      emitToGroup(
        targetId,
        'typing',
        {
          targetType: 'group',
          groupId: targetId,
          userId: meta.userId,
          username: meta.username,
          isTyping,
        },
        meta.userId
      );
    }
    return;
  }

  if (event === 'message:read') {
    const partnerId = typeof payload.partnerId === 'string' ? payload.partnerId : '';
    if (!partnerId || partnerId === meta.userId) return;
    const nowIso = new Date().toISOString();
    const unreadRows = db
      .prepare('SELECT id FROM messages WHERE sender_id = ? AND receiver_id = ? AND is_read = 0')
      .all(partnerId, meta.userId) as { id: string }[];
    if (unreadRows.length > 0) {
      db.prepare(
        'UPDATE messages SET is_read = 1, read_at = COALESCE(read_at, ?), delivered_at = COALESCE(delivered_at, ?) WHERE sender_id = ? AND receiver_id = ? AND is_read = 0'
      ).run(nowIso, nowIso, partnerId, meta.userId);

      emitToUser(partnerId, 'message:receipt', {
        partnerId: meta.userId,
        kind: 'read',
        messageIds: unreadRows.map((r) => r.id),
        timestamp: nowIso,
      });
    }
    return;
  }

  // ==================== WEBRTC CALL SIGNALING ====================
  if (event === 'call:initiate') {
    if (getSetting('feature_calls_enabled') === '0' || getSetting('lock_messages') === '1') {
      sendFrame(ws, 'call:error', { error: 'A hang- és videóhívások jelenleg szünetelnek.' });
      return;
    }

    const calleeId = typeof payload.calleeId === 'string' ? payload.calleeId.trim() : '';
    const callType: 'audio' | 'video' = payload.callType === 'video' ? 'video' : 'audio';

    if (!calleeId || calleeId === meta.userId) {
      sendFrame(ws, 'call:error', { error: 'Érvénytelen hívott fél.' });
      return;
    }

    const callee = db
      .prepare('SELECT id, username, avatar_url, allow_dms, is_banned, is_locked FROM users WHERE id = ?')
      .get(calleeId) as
      | { id: string; username: string; avatar_url: string; allow_dms: number; is_banned: number; is_locked: number }
      | undefined;

    if (!callee || callee.is_banned === 1 || callee.is_locked === 1) {
      sendFrame(ws, 'call:unavailable', { calleeId, reason: 'unavailable' });
      return;
    }
    if (isBlockedBetween(meta.userId, calleeId)) {
      sendFrame(ws, 'call:error', { error: 'Letiltás miatt nem indítható hívás.' });
      return;
    }
    if (callee.allow_dms === 0) {
      sendFrame(ws, 'call:error', { error: 'Ez a felhasználó nem fogad privát hívásokat/üzeneteket.' });
      return;
    }
    if (!isUserSocketOnline(calleeId)) {
      sendFrame(ws, 'call:unavailable', { calleeId, reason: 'offline' });
      return;
    }
    if (hasActiveCallForUser(calleeId) || hasActiveCallForUser(meta.userId)) {
      sendFrame(ws, 'call:busy', { calleeId });
      return;
    }

    const callId = crypto.randomUUID();
    const call: ActiveCall = {
      callId,
      callerId: meta.userId,
      calleeId,
      callType,
      status: 'ringing',
      startedAt: Date.now(),
    };
    activeCalls.set(callId, call);

    try {
      db.prepare('INSERT INTO call_logs (id, caller_id, callee_id, call_type, status, duration_sec, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)').run(
        callId,
        meta.userId,
        calleeId,
        callType,
        'ringing',
        new Date().toISOString()
      );
    } catch {
      // ignore call log insert error
    }

    sendFrame(ws, 'call:ringing', {
      callId,
      calleeId,
      calleeUsername: callee.username,
      calleeAvatar: callee.avatar_url,
      callType,
    });

    emitToUser(calleeId, 'call:incoming', {
      callId,
      callerId: meta.userId,
      callerUsername: meta.username,
      callerAvatar: meta.avatarUrl,
      callType,
    });
    return;
  }

  if (event === 'call:accept') {
    const callId = typeof payload.callId === 'string' ? payload.callId : '';
    const call = activeCalls.get(callId);
    if (!call || call.calleeId !== meta.userId) return;
    call.status = 'connected';
    call.startedAt = Date.now();
    try {
      db.prepare("UPDATE call_logs SET status = 'connected' WHERE id = ?").run(callId);
    } catch {
      // ignore
    }
    emitToUser(call.callerId, 'call:accepted', { callId, calleeId: meta.userId });
    return;
  }

  if (event === 'call:reject') {
    const callId = typeof payload.callId === 'string' ? payload.callId : '';
    const call = activeCalls.get(callId);
    if (!call || call.calleeId !== meta.userId) return;
    finalizeCall(callId, 'rejected');
    emitToUser(call.callerId, 'call:rejected', { callId, reason: 'rejected' });
    return;
  }

  if (event === 'call:hangup') {
    const callId = typeof payload.callId === 'string' ? payload.callId : '';
    const call = activeCalls.get(callId);
    if (!call || (call.callerId !== meta.userId && call.calleeId !== meta.userId)) return;
    const ended = finalizeCall(callId, call.status === 'connected' ? 'ended' : 'missed');
    if (ended) {
      const peerId = ended.callerId === meta.userId ? ended.calleeId : ended.callerId;
      emitToUser(peerId, 'call:ended', { callId, reason: 'hangup' });
    }
    return;
  }

  if (event === 'call:offer' || event === 'call:answer' || event === 'call:ice') {
    const callId = typeof payload.callId === 'string' ? payload.callId : '';
    const call = activeCalls.get(callId);
    if (!call || (call.callerId !== meta.userId && call.calleeId !== meta.userId)) return;
    const peerId = call.callerId === meta.userId ? call.calleeId : call.callerId;
    emitToUser(peerId, event, {
      ...payload,
      fromUserId: meta.userId,
    });
    return;
  }

  // ==================== LIVE TALK ROOMS (ÉLŐ BESZÉLGETŐSZOBÁK) WEBRTC ====================
  if (event === 'live_room:join') {
    const roomId = typeof payload.roomId === 'string' ? payload.roomId.trim() : '';
    if (!roomId) return;
    const room = db
      .prepare('SELECT id, host_id, is_private, max_participants, is_closed FROM live_rooms WHERE id = ?')
      .get(roomId) as
      | { id: string; host_id: string; is_private: number; max_participants: number; is_closed: number }
      | undefined;

    if (!room || room.is_closed === 1) {
      sendFrame(ws, 'live_room:error', { roomId, error: 'A szoba lezárult vagy nem található.' });
      return;
    }

    const existingParticipant = db
      .prepare('SELECT role, is_muted, is_banned FROM live_room_participants WHERE room_id = ? AND user_id = ?')
      .get(roomId, meta.userId) as { role: string; is_muted: number; is_banned: number } | undefined;

    if (existingParticipant && existingParticipant.is_banned === 1) {
      sendFrame(ws, 'live_room:error', { roomId, error: 'Ki lettél zárva ebből a beszélgetőszobából.' });
      return;
    }

    if (room.is_private === 1 && room.host_id !== meta.userId && !existingParticipant) {
      sendFrame(ws, 'live_room:error', { roomId, error: 'Ez egy meghívásos beszélgetőszoba.' });
      return;
    }

    const peers = liveRoomPeers.get(roomId) ?? new Set<string>();
    if (!peers.has(meta.userId) && peers.size >= Math.max(2, room.max_participants || 12)) {
      sendFrame(ws, 'live_room:error', { roomId, error: 'A szoba elérte a maximális létszámot.' });
      return;
    }

    if (!existingParticipant) {
      db.prepare(
        'INSERT OR IGNORE INTO live_room_participants (room_id, user_id, role, is_muted, is_banned, joined_at) VALUES (?, ?, ?, 0, 0, ?)'
      ).run(roomId, meta.userId, room.host_id === meta.userId ? 'host' : 'speaker', new Date().toISOString());
    }

    const existingPeerIds = Array.from(peers).filter((pid) => pid !== meta.userId);
    const peerDetails = existingPeerIds.map((pid) => {
      const u = db.prepare('SELECT id, username, avatar_url FROM users WHERE id = ?').get(pid) as
        | { id: string; username: string; avatar_url: string }
        | undefined;
      const p = db
        .prepare('SELECT role, is_muted FROM live_room_participants WHERE room_id = ? AND user_id = ?')
        .get(roomId, pid) as { role: string; is_muted: number } | undefined;
      return {
        userId: pid,
        username: u?.username ?? 'Felhasználó',
        avatarUrl: u?.avatar_url ?? '',
        role: p?.role ?? 'speaker',
        isMuted: Number(p?.is_muted ?? 0) === 1,
      };
    });

    peers.add(meta.userId);
    liveRoomPeers.set(roomId, peers);
    const joinedSet = userLiveRooms.get(meta.userId) ?? new Set<string>();
    joinedSet.add(roomId);
    userLiveRooms.set(meta.userId, joinedSet);

    sendFrame(ws, 'live_room:peers', {
      roomId,
      peers: peerDetails,
      selfMuted: Number(existingParticipant?.is_muted ?? 0) === 1,
      selfRole: existingParticipant?.role ?? (room.host_id === meta.userId ? 'host' : 'speaker'),
    });

    for (const pid of existingPeerIds) {
      emitToUser(pid, 'live_room:peer_joined', {
        roomId,
        userId: meta.userId,
        username: meta.username,
        avatarUrl: meta.avatarUrl,
        role: existingParticipant?.role ?? (room.host_id === meta.userId ? 'host' : 'speaker'),
        isMuted: Number(existingParticipant?.is_muted ?? 0) === 1,
      });
    }
    return;
  }

  if (event === 'live_room:leave') {
    const roomId = typeof payload.roomId === 'string' ? payload.roomId.trim() : '';
    if (!roomId) return;
    removeUserFromLiveRoom(roomId, meta.userId);
    return;
  }

  if (event === 'live_room:offer' || event === 'live_room:answer' || event === 'live_room:ice') {
    const roomId = typeof payload.roomId === 'string' ? payload.roomId.trim() : '';
    const targetUserId = typeof payload.targetUserId === 'string' ? payload.targetUserId.trim() : '';
    const peers = liveRoomPeers.get(roomId);
    if (!roomId || !targetUserId || !peers || !peers.has(meta.userId) || !peers.has(targetUserId)) {
      return;
    }
    emitToUser(targetUserId, event, {
      ...payload,
      roomId,
      fromUserId: meta.userId,
      fromUsername: meta.username,
      fromAvatar: meta.avatarUrl,
    });
    return;
  }

  if (event === 'live_room:mute_state') {
    const roomId = typeof payload.roomId === 'string' ? payload.roomId.trim() : '';
    const isMuted = Boolean(payload.isMuted);
    const peers = liveRoomPeers.get(roomId);
    if (!roomId || !peers || !peers.has(meta.userId)) return;
    for (const pid of peers) {
      if (pid !== meta.userId) {
        emitToUser(pid, 'live_room:peer_muted', { roomId, userId: meta.userId, isMuted });
      }
    }
  }

  // ==================== LIVE STREAMING (ÉLŐ KÖZVETÍTÉS) ====================
  if (event === 'live:join') {
    const sessionId = typeof payload.sessionId === 'string' ? payload.sessionId.trim() : '';
    if (!sessionId) return;
    const session = db.prepare('SELECT id, host_id, status FROM live_sessions WHERE id = ?').get(sessionId) as
      | { id: string; host_id: string; status: string }
      | undefined;
    if (!session || session.status !== 'live') {
      sendFrame(ws, 'live:error', { sessionId, error: 'A közvetítés véget ért vagy nem található.' });
      return;
    }
    const user = db.prepare('SELECT is_banned FROM users WHERE id = ?').get(meta.userId) as
      | { is_banned: number }
      | undefined;
    if (user?.is_banned === 1) {
      sendFrame(ws, 'live:error', { sessionId, error: 'A fiókod jelenleg tiltva van.' });
      return;
    }

    const room = liveStreamRooms.get(sessionId) ?? new Map<string, LivePeer>();
    room.set(meta.userId, { ws, username: meta.username, avatarUrl: meta.avatarUrl });
    liveStreamRooms.set(sessionId, room);
    const joinedSet = userLiveSessions.get(meta.userId) ?? new Set<string>();
    joinedSet.add(sessionId);
    userLiveSessions.set(meta.userId, joinedSet);

    const viewers = Array.from(room.entries())
      .filter(([uid]) => uid !== session.host_id)
      .map(([uid, peer]) => ({ userId: uid, username: peer.username, avatarUrl: peer.avatarUrl }));

    sendFrame(ws, 'live:room_state', {
      sessionId,
      hostId: session.host_id,
      selfId: meta.userId,
      isHost: session.host_id === meta.userId,
      viewers: viewers.length,
      viewerList: session.host_id === meta.userId ? viewers : [],
    });

    if (session.host_id !== meta.userId) {
      emitToUser(session.host_id, 'live:viewer_joined', {
        sessionId,
        viewerId: meta.userId,
        username: meta.username,
        avatarUrl: meta.avatarUrl,
        viewers: viewers.length,
      });
    }
    syncLiveViewers(sessionId);
    return;
  }

  if (event === 'live:leave') {
    const sessionId = typeof payload.sessionId === 'string' ? payload.sessionId.trim() : '';
    if (!sessionId) return;
    removeFromLiveStream(sessionId, meta.userId);
    return;
  }

  if (event === 'live:offer' || event === 'live:answer' || event === 'live:ice') {
    const sessionId = typeof payload.sessionId === 'string' ? payload.sessionId.trim() : '';
    const targetUserId = typeof payload.targetUserId === 'string' ? payload.targetUserId.trim() : '';
    const room = liveStreamRooms.get(sessionId);
    if (!sessionId || !targetUserId || !room || !room.has(meta.userId) || !room.has(targetUserId)) return;
    const target = room.get(targetUserId);
    if (!target) return;
    sendFrame(target.ws, event, {
      ...payload,
      sessionId,
      fromUserId: meta.userId,
      fromUsername: meta.username,
    });
    return;
  }

  if (event === 'live:chat') {
    const sessionId = typeof payload.sessionId === 'string' ? payload.sessionId.trim() : '';
    const message = typeof payload.message === 'string' ? payload.message.trim().slice(0, 300) : '';
    const room = liveStreamRooms.get(sessionId);
    if (!sessionId || !message || !room || !room.has(meta.userId)) return;
    const session = db.prepare('SELECT host_id, status FROM live_sessions WHERE id = ?').get(sessionId) as
      | { host_id: string; status: string }
      | undefined;
    if (!session || session.status !== 'live') return;
    if (getSetting('lock_messages') === '1') {
      sendFrame(ws, 'live:error', { sessionId, error: 'A hozzászólások jelenleg szünetelnek.' });
      return;
    }
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    db.prepare(
      'INSERT INTO live_chat_messages (id, session_id, user_id, message, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(id, sessionId, meta.userId, message, createdAt);
    broadcastLiveRoom(sessionId, 'live:chat', {
      id,
      sessionId,
      userId: meta.userId,
      username: meta.username,
      avatarUrl: meta.avatarUrl,
      message,
      createdAt,
      isHost: session.host_id === meta.userId,
    });
    return;
  }
}

export function initWebSocketServer(server: http.Server): void {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    try {
      const parsedUrl = new URL(req.url || '/', 'http://localhost');
      if (parsedUrl.pathname !== '/ws') {
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req, parsedUrl);
      });
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', (ws: WebSocket, _req: http.IncomingMessage, parsedUrl: URL) => {
    const queryToken = parsedUrl.searchParams.get('token') ?? '';
    if (queryToken) {
      if (!registerSocketForUser(ws, queryToken)) {
        sendFrame(ws, 'auth:error', { error: 'Érvénytelen token.' });
        ws.close(4001, 'Unauthorized');
        return;
      }
    }

    const authTimeout = setTimeout(() => {
      if (!socketMeta.has(ws)) {
        ws.close(4001, 'Auth timeout');
      }
    }, 6000);

    ws.on('pong', () => {
      const m = socketMeta.get(ws);
      if (m) m.isAlive = true;
    });

    ws.on('message', (data) => {
      const str = typeof data === 'string' ? data : data.toString('utf8');
      handleIncomingEvent(ws, str);
    });

    ws.on('close', () => {
      clearTimeout(authTimeout);
      const m = socketMeta.get(ws);
      socketMeta.delete(ws);
      if (!m) return;

      const set = userSockets.get(m.userId);
      if (set) {
        set.delete(ws);
        if (set.size === 0) {
          userSockets.delete(m.userId);
          const nowIso = new Date().toISOString();
          try {
            db.prepare('UPDATE users SET last_seen_at = ? WHERE id = ?').run(nowIso, m.userId);
          } catch {
            // ignore
          }
          if (m.showOnline) {
            broadcastAll('presence:update', {
              userId: m.userId,
              isOnline: false,
              lastSeenAt: nowIso,
            });
          }

          const active = hasActiveCallForUser(m.userId);
          if (active) {
            finalizeCall(active.callId, 'disconnected');
            const peerId = active.callerId === m.userId ? active.calleeId : active.callerId;
            emitToUser(peerId, 'call:ended', { callId: active.callId, reason: 'disconnect' });
          }

          const joinedRooms = userLiveRooms.get(m.userId);
          if (joinedRooms) {
            for (const rid of Array.from(joinedRooms)) {
              removeUserFromLiveRoom(rid, m.userId);
            }
          }

          const joinedStreams = userLiveSessions.get(m.userId);
          if (joinedStreams) {
            for (const sid of Array.from(joinedStreams)) {
              removeFromLiveStream(sid, m.userId);
            }
          }
        }
      }
    });
  });

  const heartbeatInterval = setInterval(() => {
    for (const [ws, m] of socketMeta) {
      if (!m.isAlive) {
        ws.terminate();
        continue;
      }
      m.isAlive = false;
      ws.ping();
    }
  }, 25_000);

  wss.on('close', () => {
    clearInterval(heartbeatInterval);
  });
}
