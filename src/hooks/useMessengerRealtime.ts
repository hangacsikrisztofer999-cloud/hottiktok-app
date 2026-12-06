import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '../api';
import type { LiveRoomParticipant } from '../types';

export interface ActiveCallInfo {
  callId: string;
  peerId: string;
  peerUsername: string;
  peerAvatar: string;
  callType: 'audio' | 'video';
}

export type CallPhase = 'idle' | 'outgoing' | 'incoming' | 'connected';

interface UseMessengerRealtimeProps {
  token: string | null;
  currentUserId: string | null;
  hdCalls?: boolean;
  onSocketEvent?: (event: string, payload: Record<string, unknown>) => void;
}

export function useMessengerRealtime({
  token,
  currentUserId,
  hdCalls = false,
  onSocketEvent,
}: UseMessengerRealtimeProps) {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const onEventRef = useRef(onSocketEvent);
  onEventRef.current = onSocketEvent;

  const [wsConnected, setWsConnected] = useState(false);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());
  const [typingMap, setTypingMap] = useState<Record<string, string>>({});

  // 1:1 WebRTC Call state
  const [callPhase, setCallPhase] = useState<CallPhase>('idle');
  const [callInfo, setCallInfo] = useState<ActiveCallInfo | null>(null);
  const [callError, setCallError] = useState<string | null>(null);
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const callPhaseRef = useRef<CallPhase>('idle');
  const callInfoRef = useRef<ActiveCallInfo | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  callPhaseRef.current = callPhase;
  callInfoRef.current = callInfo;

  // Multi-peer Live Talk Room WebRTC Audio state
  const [liveRoomId, setLiveRoomId] = useState<string | null>(null);
  const [livePeers, setLivePeers] = useState<LiveRoomParticipant[]>([]);
  const [liveRoomMicMuted, setLiveRoomMicMuted] = useState(false);
  const [liveRoomError, setLiveRoomError] = useState<string | null>(null);
  const liveRoomIdRef = useRef<string | null>(null);
  const liveMicStreamRef = useRef<MediaStream | null>(null);
  const livePeerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const liveAudioElementsRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  liveRoomIdRef.current = liveRoomId;

  const sendWs = useCallback((event: string, payload: Record<string, unknown> = {}) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ event, payload }));
    }
  }, []);

  const fetchIceServers = useCallback(async (): Promise<RTCIceServer[]> => {
    try {
      const res = await apiFetch<{ iceServers?: RTCIceServer[] }>('/api/rtc/config');
      if (Array.isArray(res.iceServers) && res.iceServers.length > 0) {
        return res.iceServers;
      }
    } catch {
      // fallback to default Google STUN
    }
    return [{ urls: 'stun:stun.l.google.com:19302' }];
  }, []);

  const cleanupOneToOneCall = useCallback(() => {
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    setLocalStream(null);
    setRemoteStream(null);
    setCallPhase('idle');
    setCallInfo(null);
    setMicMuted(false);
    setCamOff(false);
  }, []);

  const cleanupLiveRoom = useCallback((sendLeave = true) => {
    const activeId = liveRoomIdRef.current;
    if (sendLeave && activeId) {
      sendWs('live_room:leave', { roomId: activeId });
    }
    for (const pc of livePeerConnectionsRef.current.values()) {
      pc.close();
    }
    livePeerConnectionsRef.current.clear();

    for (const audioEl of liveAudioElementsRef.current.values()) {
      audioEl.pause();
      audioEl.srcObject = null;
      audioEl.remove();
    }
    liveAudioElementsRef.current.clear();

    if (liveMicStreamRef.current) {
      liveMicStreamRef.current.getTracks().forEach((t) => t.stop());
      liveMicStreamRef.current = null;
    }
    setLiveRoomId(null);
    setLivePeers([]);
    setLiveRoomMicMuted(false);
  }, [sendWs]);

  const createPeerForCall = useCallback(
    async (callId: string, stream: MediaStream) => {
      const iceServers = await fetchIceServers();
      const pc = new RTCPeerConnection({ iceServers });
      pcRef.current = pc;

      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      const inbound = new MediaStream();
      setRemoteStream(inbound);

      pc.ontrack = (evt) => {
        evt.streams[0]?.getTracks().forEach((t) => inbound.addTrack(t));
        setRemoteStream(new MediaStream(inbound.getTracks()));
      };

      pc.onicecandidate = (evt) => {
        if (evt.candidate) {
          sendWs('call:ice', { callId, candidate: evt.candidate });
        }
      };

      return pc;
    },
    [fetchIceServers, sendWs]
  );

  const createLiveRoomPeerConnection = useCallback(
    async (roomId: string, targetUserId: string, initiateOffer: boolean) => {
      const existing = livePeerConnectionsRef.current.get(targetUserId);
      if (existing) existing.close();

      const iceServers = await fetchIceServers();
      const pc = new RTCPeerConnection({ iceServers });
      livePeerConnectionsRef.current.set(targetUserId, pc);

      if (liveMicStreamRef.current) {
        liveMicStreamRef.current.getTracks().forEach((t) => pc.addTrack(t, liveMicStreamRef.current!));
      }

      pc.ontrack = (evt) => {
        const stream = evt.streams[0];
        if (!stream) return;
        let audioEl = liveAudioElementsRef.current.get(targetUserId);
        if (!audioEl) {
          audioEl = document.createElement('audio');
          audioEl.autoplay = true;
          audioEl.setAttribute('playsinline', 'true');
          audioEl.style.display = 'none';
          document.body.appendChild(audioEl);
          liveAudioElementsRef.current.set(targetUserId, audioEl);
        }
        audioEl.srcObject = stream;
        void audioEl.play().catch(() => {});
      };

      pc.onicecandidate = (evt) => {
        if (evt.candidate) {
          sendWs('live_room:ice', { roomId, targetUserId, candidate: evt.candidate });
        }
      };

      if (initiateOffer) {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        sendWs('live_room:offer', { roomId, targetUserId, sdp: offer });
      }
      return pc;
    },
    [fetchIceServers, sendWs]
  );

  // Connect WebSocket
  useEffect(() => {
    if (!token || !currentUserId) {
      cleanupOneToOneCall();
      cleanupLiveRoom(false);
      setWsConnected(false);
      setOnlineUserIds(new Set());
      return;
    }

    let disposed = false;
    let pingInterval: number | null = null;

    const connect = () => {
      if (disposed) return;
      const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
      const ws = new WebSocket(`${proto}://${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) {
          ws.close();
          return;
        }
        ws.send(JSON.stringify({ event: 'auth', payload: { token } }));
        pingInterval = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ event: 'ping', payload: {} }));
          }
        }, 20000);
      };

      ws.onmessage = async (evt) => {
        let parsed: { event?: string; payload?: Record<string, unknown> };
        try {
          parsed = JSON.parse(String(evt.data));
        } catch {
          return;
        }
        const event = parsed.event || '';
        const payload = parsed.payload || {};

        if (event === 'auth:ok') {
          setWsConnected(true);
          const ids = Array.isArray(payload.onlineUserIds) ? payload.onlineUserIds.map(String) : [];
          setOnlineUserIds(new Set(ids));
        } else if (event === 'presence:update') {
          const uid = String(payload.userId || '');
          const isOnline = Boolean(payload.isOnline);
          if (uid) {
            setOnlineUserIds((prev) => {
              const next = new Set(prev);
              if (isOnline) next.add(uid);
              else next.delete(uid);
              return next;
            });
          }
        } else if (event === 'typing') {
          const targetType = payload.targetType === 'group' ? 'group' : 'dm';
          const key = targetType === 'group' ? `group:${String(payload.groupId || '')}` : `dm:${String(payload.userId || '')}`;
          const isTyping = Boolean(payload.isTyping);
          const uname = String(payload.username || '');
          setTypingMap((prev) => {
            const next = { ...prev };
            if (isTyping) next[key] = uname;
            else delete next[key];
            return next;
          });
        } else if (event === 'call:ringing') {
          setCallError(null);
          setCallPhase('outgoing');
          setCallInfo({
            callId: String(payload.callId),
            peerId: String(payload.calleeId),
            peerUsername: String(payload.calleeUsername),
            peerAvatar: String(payload.calleeAvatar || ''),
            callType: payload.callType === 'video' ? 'video' : 'audio',
          });
        } else if (event === 'call:incoming') {
          setCallError(null);
          setCallPhase('incoming');
          setCallInfo({
            callId: String(payload.callId),
            peerId: String(payload.callerId),
            peerUsername: String(payload.callerUsername),
            peerAvatar: String(payload.callerAvatar || ''),
            callType: payload.callType === 'video' ? 'video' : 'audio',
          });
        } else if (event === 'call:accepted') {
          const active = callInfoRef.current;
          if (!active || !localStreamRef.current) return;
          setCallPhase('connected');
          const pc = await createPeerForCall(active.callId, localStreamRef.current);
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          sendWs('call:offer', { callId: active.callId, sdp: offer });
        } else if (event === 'call:offer') {
          const active = callInfoRef.current;
          if (!active || !localStreamRef.current) return;
          const pc = pcRef.current || (await createPeerForCall(active.callId, localStreamRef.current));
          await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp as RTCSessionDescriptionInit));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          sendWs('call:answer', { callId: active.callId, sdp: answer });
        } else if (event === 'call:answer') {
          if (pcRef.current && payload.sdp) {
            await pcRef.current.setRemoteDescription(new RTCSessionDescription(payload.sdp as RTCSessionDescriptionInit));
          }
        } else if (event === 'call:ice') {
          if (pcRef.current && payload.candidate) {
            try {
              await pcRef.current.addIceCandidate(new RTCIceCandidate(payload.candidate as RTCIceCandidateInit));
            } catch {
              // ignore late candidates
            }
          }
        } else if (event === 'call:rejected' || event === 'call:ended' || event === 'call:unavailable' || event === 'call:busy' || event === 'call:error') {
          if (event === 'call:rejected') setCallError('A hívott fél elutasította a hívást.');
          else if (event === 'call:unavailable') setCallError('A felhasználó jelenleg nem elérhető (offline).');
          else if (event === 'call:busy') setCallError('A felhasználó éppen másik hívásban van.');
          else if (event === 'call:error') setCallError(String(payload.error || 'Hívási hiba történt.'));
          cleanupOneToOneCall();
        } else if (event === 'live_room:peers') {
          const rId = String(payload.roomId || '');
          const list = Array.isArray(payload.peers) ? (payload.peers as LiveRoomParticipant[]) : [];
          setLivePeers(list);
          if (payload.selfMuted && liveMicStreamRef.current) {
            liveMicStreamRef.current.getAudioTracks().forEach((t) => {
              t.enabled = false;
            });
            setLiveRoomMicMuted(true);
          }
          for (const peer of list) {
            await createLiveRoomPeerConnection(rId, peer.userId, true);
          }
        } else if (event === 'live_room:peer_joined') {
          const newPeer: LiveRoomParticipant = {
            userId: String(payload.userId),
            username: String(payload.username),
            avatarUrl: String(payload.avatarUrl || ''),
            role: String(payload.role || 'speaker'),
            isMuted: Boolean(payload.isMuted),
          };
          setLivePeers((prev) => (prev.some((p) => p.userId === newPeer.userId) ? prev : [...prev, newPeer]));
        } else if (event === 'live_room:peer_left') {
          const uid = String(payload.userId);
          setLivePeers((prev) => prev.filter((p) => p.userId !== uid));
          const pc = livePeerConnectionsRef.current.get(uid);
          if (pc) {
            pc.close();
            livePeerConnectionsRef.current.delete(uid);
          }
          const audioEl = liveAudioElementsRef.current.get(uid);
          if (audioEl) {
            audioEl.pause();
            audioEl.srcObject = null;
            audioEl.remove();
            liveAudioElementsRef.current.delete(uid);
          }
        } else if (event === 'live_room:peer_muted') {
          const uid = String(payload.userId);
          const muted = Boolean(payload.isMuted);
          setLivePeers((prev) => prev.map((p) => (p.userId === uid ? { ...p, isMuted: muted } : p)));
        } else if (event === 'live_room:offer') {
          const rId = String(payload.roomId || '');
          const fromId = String(payload.fromUserId || '');
          const pc = await createLiveRoomPeerConnection(rId, fromId, false);
          await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp as RTCSessionDescriptionInit));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          sendWs('live_room:answer', { roomId: rId, targetUserId: fromId, sdp: answer });
        } else if (event === 'live_room:answer') {
          const fromId = String(payload.fromUserId || '');
          const pc = livePeerConnectionsRef.current.get(fromId);
          if (pc && payload.sdp) {
            await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp as RTCSessionDescriptionInit));
          }
        } else if (event === 'live_room:ice') {
          const fromId = String(payload.fromUserId || '');
          const pc = livePeerConnectionsRef.current.get(fromId);
          if (pc && payload.candidate) {
            try {
              await pc.addIceCandidate(new RTCIceCandidate(payload.candidate as RTCIceCandidateInit));
            } catch {
              // ignore
            }
          }
        } else if (event === 'live_room:force_muted') {
          const muted = Boolean(payload.muted);
          setLiveRoomMicMuted(muted);
          if (liveMicStreamRef.current) {
            liveMicStreamRef.current.getAudioTracks().forEach((t) => {
              t.enabled = !muted;
            });
          }
          sendWs('live_room:mute_state', { roomId: String(payload.roomId || ''), isMuted: muted });
        } else if (event === 'live_room:kicked' || event === 'live_room:closed') {
          setLiveRoomError(
            event === 'live_room:kicked'
              ? 'Eltávolítottak ebből az élő beszélgetőszobából.'
              : 'Az élő beszélgetőszobát a házigazda lezárta.'
          );
          cleanupLiveRoom(false);
        } else if (event === 'live_room:error') {
          setLiveRoomError(String(payload.error || 'Hiba az élő szobában.'));
          cleanupLiveRoom(false);
        }

        onEventRef.current?.(event, payload);
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (pingInterval) {
          clearInterval(pingInterval);
          pingInterval = null;
        }
        if (!disposed) {
          reconnectTimerRef.current = window.setTimeout(connect, 3500);
        }
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (pingInterval) clearInterval(pingInterval);
      wsRef.current?.close();
      wsRef.current = null;
      cleanupOneToOneCall();
      cleanupLiveRoom(false);
    };
  }, [token, currentUserId, cleanupOneToOneCall, cleanupLiveRoom, createLiveRoomPeerConnection, createPeerForCall, sendWs]);

  const initiateCall = useCallback(
    async (partner: { id: string; username: string; avatarUrl: string }, callType: 'audio' | 'video') => {
      if (callPhaseRef.current !== 'idle') return;
      setCallError(null);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video:
            callType === 'video'
              ? hdCalls
                ? { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }
                : true
              : false,
        });
        localStreamRef.current = stream;
        setLocalStream(stream);
        sendWs('call:initiate', { calleeId: partner.id, callType });
      } catch {
        setCallError('Nem sikerült elérni a mikrofont vagy a kamerát. Engedélyezd a böngészőben!');
      }
    },
    [sendWs, hdCalls]
  );

  const acceptCall = useCallback(async () => {
    const active = callInfoRef.current;
    if (!active) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video:
          active.callType === 'video'
            ? hdCalls
              ? { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }
              : true
            : false,
      });
      localStreamRef.current = stream;
      setLocalStream(stream);
      setCallPhase('connected');
      sendWs('call:accept', { callId: active.callId });
    } catch {
      setCallError('Nem sikerült elérni a mikrofont vagy a kamerát.');
      sendWs('call:reject', { callId: active.callId });
      cleanupOneToOneCall();
    }
  }, [cleanupOneToOneCall, sendWs, hdCalls]);

  const rejectCall = useCallback(() => {
    const active = callInfoRef.current;
    if (active) {
      sendWs('call:reject', { callId: active.callId });
    }
    cleanupOneToOneCall();
  }, [cleanupOneToOneCall, sendWs]);

  const hangupCall = useCallback(() => {
    const active = callInfoRef.current;
    if (active) {
      sendWs('call:hangup', { callId: active.callId });
    }
    cleanupOneToOneCall();
  }, [cleanupOneToOneCall, sendWs]);

  const toggleMic = useCallback(() => {
    if (!localStreamRef.current) return;
    setMicMuted((prev) => {
      const next = !prev;
      localStreamRef.current?.getAudioTracks().forEach((t) => {
        t.enabled = !next;
      });
      return next;
    });
  }, []);

  const toggleCam = useCallback(() => {
    if (!localStreamRef.current) return;
    setCamOff((prev) => {
      const next = !prev;
      localStreamRef.current?.getVideoTracks().forEach((t) => {
        t.enabled = !next;
      });
      return next;
    });
  }, []);

  const sendTyping = useCallback(
    (targetType: 'dm' | 'group', targetId: string, isTyping: boolean) => {
      sendWs(isTyping ? 'typing:start' : 'typing:stop', { targetType, targetId });
    },
    [sendWs]
  );

  const markMessagesRead = useCallback(
    (partnerId: string) => {
      sendWs('message:read', { partnerId });
    },
    [sendWs]
  );

  // Live Talk Rooms API
  const joinLiveRoom = useCallback(
    async (roomId: string) => {
      setLiveRoomError(null);
      if (liveRoomIdRef.current && liveRoomIdRef.current !== roomId) {
        cleanupLiveRoom(true);
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        liveMicStreamRef.current = stream;
      } catch {
        setLiveRoomError('Csatlakozás hallgatóként (mikrofon nem érhető el vagy nincs engedélyezve).');
      }
      setLiveRoomId(roomId);
      sendWs('live_room:join', { roomId });
    },
    [cleanupLiveRoom, sendWs]
  );

  const leaveLiveRoom = useCallback(() => {
    cleanupLiveRoom(true);
  }, [cleanupLiveRoom]);

  const toggleLiveRoomMute = useCallback(() => {
    setLiveRoomMicMuted((prev) => {
      const next = !prev;
      if (liveMicStreamRef.current) {
        liveMicStreamRef.current.getAudioTracks().forEach((t) => {
          t.enabled = !next;
        });
      }
      if (liveRoomIdRef.current) {
        sendWs('live_room:mute_state', { roomId: liveRoomIdRef.current, isMuted: next });
      }
      return next;
    });
  }, [sendWs]);

  return {
    wsConnected,
    onlineUserIds,
    typingMap,
    sendTyping,
    markMessagesRead,
    // 1:1 WebRTC calls
    callPhase,
    callInfo,
    callError,
    clearCallError: () => setCallError(null),
    micMuted,
    camOff,
    localStream,
    remoteStream,
    initiateCall,
    acceptCall,
    rejectCall,
    hangupCall,
    toggleMic,
    toggleCam,
    // Multi-peer Live Talk Room
    liveRoomId,
    livePeers,
    liveRoomMicMuted,
    liveRoomError,
    clearLiveRoomError: () => setLiveRoomError(null),
    joinLiveRoom,
    leaveLiveRoom,
    toggleLiveRoomMute,
  };
}
