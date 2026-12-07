import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  CameraOff,
  Coins,
  Gift,
  Mic,
  MicOff,
  Radio,
  Send,
  Sparkles,
  Square,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, getAuthToken } from '../api';
import { LiveAdminPanel } from './LiveAdminPanel';
import type { User } from '../types';

interface LiveSessionItem {
  id: string;
  title: string;
  hostId: string;
  hostUsername: string;
  hostAvatar: string;
  hostPremium: boolean;
  startedAt: string;
  viewers: number;
  peakViewers: number;
  totalCoins: number;
  giftCount: number;
}

interface LiveGift {
  id: string;
  name: string;
  emoji: string;
  price: number;
  tier: string;
  animation: string;
  sortOrder: number;
  isActive: boolean;
}

interface ChatMessage {
  id: string;
  userId: string;
  username: string;
  avatarUrl: string;
  message: string;
  createdAt: string;
  isHost?: boolean;
}

interface GiftEvent {
  transactionId: string;
  giftId: string;
  giftName: string;
  emoji: string;
  tier: string;
  animation: string;
  quantity: number;
  totalCoins: number;
  senderId: string;
  senderUsername: string;
  senderAvatar: string;
}

interface LiveSummary {
  sessionId: string;
  title: string;
  hostUsername: string;
  hostAvatar: string;
  durationSec: number;
  peakViewers: number;
  giftedCoins: number;
  giftCount: number;
  balance: number;
  gifts: { giftId: string; name: string; quantity: number; coins: number }[];
  topGifters: { userId: string; username: string; avatarUrl: string; coins: number; giftCount: number }[];
}

type LiveViewMode = 'lobby' | 'studio' | 'watch';

interface LiveViewProps {
  currentUser: User | null;
  onRequireAuth: () => void;
  onOpenEconomy: () => void;
  onBalanceUpdated: () => void;
}

function liveKeyframes(): string {
  return `
  @keyframes liveGiftFloat { 0% { transform: translateY(30px) scale(0.6); opacity: 0 } 25% { opacity: 1; transform: translateY(-10px) scale(1.05) } 75% { opacity: 1; transform: translateY(-70px) scale(1) } 100% { opacity: 0; transform: translateY(-130px) scale(0.9) } }
  @keyframes liveGiftThrow { 0% { transform: translate(-60%, 40%) rotate(-25deg) scale(0.5); opacity: 0 } 30% { opacity: 1; transform: translate(0, 0) rotate(0deg) scale(1.15) } 100% { transform: translate(120%, -90%) rotate(25deg) scale(0.8); opacity: 0 } }
  @keyframes liveGiftBounce { 0% { transform: translateY(0) scale(0.4); opacity: 0 } 20% { transform: translateY(-40px) scale(1.2); opacity: 1 } 45% { transform: translateY(0) scale(1) } 65% { transform: translateY(-18px) scale(1.05) } 100% { transform: translateY(0) scale(1); opacity: 0 } }
  @keyframes liveGiftSparkle { 0% { transform: scale(0.3) rotate(0deg); opacity: 0 } 25% { transform: scale(1.3) rotate(20deg); opacity: 1 } 60% { transform: scale(1) rotate(-10deg) } 100% { transform: scale(0.6) rotate(30deg); opacity: 0 } }
  @keyframes liveGiftFall { 0% { transform: translateY(-80px) scale(0.5); opacity: 0 } 30% { opacity: 1 } 100% { transform: translateY(140px) scale(1.1); opacity: 0 } }
  @keyframes liveFullGlow { 0% { opacity: 0; transform: scale(0.7) } 15% { opacity: 1; transform: scale(1.05) } 80% { opacity: 1; transform: scale(1) } 100% { opacity: 0; transform: scale(1.15) } }
  @keyframes livePulseRing { 0% { transform: scale(0.6); opacity: 0.9 } 100% { transform: scale(2.4); opacity: 0 } }
  `;
}

const giftAnimationClass = (gift: GiftEvent): string => {
  if (gift.tier !== 'basic') return 'animate-[liveFullGlow_4.2s_ease-in-out_forwards]';
  switch (gift.animation) {
    case 'fall':
      return 'animate-[liveGiftFall_2.2s_ease-in_forwards]';
    case 'throw':
      return 'animate-[liveGiftThrow_2.2s_ease-out_forwards]';
    case 'bounce':
      return 'animate-[liveGiftBounce_2.2s_ease-in-out_forwards]';
    case 'sparkle':
      return 'animate-[liveGiftSparkle_2.2s_ease-in-out_forwards]';
    default:
      return 'animate-[liveGiftFloat_2.2s_ease-in-out_forwards]';
  }
};

export function LiveView({ currentUser, onRequireAuth, onOpenEconomy, onBalanceUpdated }: LiveViewProps) {
  const [mode, setMode] = useState<LiveViewMode>('lobby');
  const [sessions, setSessions] = useState<LiveSessionItem[]>([]);
  const [gifts, setGifts] = useState<LiveGift[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Közvetítés állapot
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [sessionInfo, setSessionInfo] = useState<LiveSessionItem | null>(null);
  const [isHost, setIsHost] = useState(false);
  const [viewers, setViewers] = useState(0);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [chatText, setChatText] = useState('');
  const [giftPanelOpen, setGiftPanelOpen] = useState(false);
  const [giftQuantity, setGiftQuantity] = useState<Record<string, number>>({});
  const [sendingGift, setSendingGift] = useState<string | null>(null);
  const [giftQueue, setGiftQueue] = useState<GiftEvent[]>([]);
  const [activeGift, setActiveGift] = useState<GiftEvent | null>(null);
  const [summary, setSummary] = useState<LiveSummary | null>(null);

  // Eszközök
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [title, setTitle] = useState('');
  const [preparing, setPreparing] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const isHostRef = useRef(false);
  const localStreamRef = useRef<MediaStream | null>(null);
  const hostPcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const viewerPcRef = useRef<RTCPeerConnection | null>(null);
  const iceServersRef = useRef<RTCIceServer[]>([{ urls: 'stun:stun.l.google.com:19302' }]);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const studioVideoContainerRef = useRef<HTMLDivElement | null>(null);
  const watchVideoContainerRef = useRef<HTMLDivElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const toggleFullscreen = useCallback((containerRef: { current: HTMLDivElement | null }) => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => undefined);
    } else {
      el.requestFullscreen().catch(() => undefined);
    }
  }, []);

  useEffect(() => {
    const handler = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, []);

  sessionIdRef.current = sessionId;
  isHostRef.current = isHost;
  localStreamRef.current = localStream;

  const wsSend = useCallback((event: string, payload: Record<string, unknown> = {}) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ event, payload }));
    }
  }, []);

  const closeHostPeer = useCallback((viewerId: string) => {
    const pc = hostPcsRef.current.get(viewerId);
    if (pc) {
      try {
        pc.close();
      } catch {
        // ignore
      }
      hostPcsRef.current.delete(viewerId);
    }
  }, []);

  const closeAllPeers = useCallback(() => {
    for (const id of Array.from(hostPcsRef.current.keys())) closeHostPeer(id);
    if (viewerPcRef.current) {
      try {
        viewerPcRef.current.close();
      } catch {
        // ignore
      }
      viewerPcRef.current = null;
    }
  }, [closeHostPeer]);

  const hostCreateOffer = useCallback(
    async (viewerId: string) => {
      const stream = localStreamRef.current;
      const sid = sessionIdRef.current;
      if (!stream || !sid) return;
      closeHostPeer(viewerId);
      const pc = new RTCPeerConnection({ iceServers: iceServersRef.current });
      hostPcsRef.current.set(viewerId, pc);
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      pc.onicecandidate = (evt) => {
        if (evt.candidate) wsSend('live:ice', { sessionId: sid, targetUserId: viewerId, candidate: evt.candidate });
      };
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') closeHostPeer(viewerId);
      };
      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        wsSend('live:offer', { sessionId: sid, targetUserId: viewerId, sdp: offer });
      } catch {
        closeHostPeer(viewerId);
      }
    },
    [closeHostPeer, wsSend]
  );

  const handleSocketEvent = useCallback(
    async (event: string, payload: Record<string, unknown>) => {
      const sid = sessionIdRef.current;
      if (event === 'live:viewer_joined') {
        if (!isHostRef.current) return;
        if (String(payload.sessionId) !== sid) return;
        setViewers(Number(payload.viewers ?? 0));
        await hostCreateOffer(String(payload.viewerId));
        return;
      }
      if (event === 'live:room_state') {
        if (String(payload.sessionId) !== sid) return;
        setViewers(Number(payload.viewers ?? 0));
        if (isHostRef.current) {
          const list = Array.isArray(payload.viewerList) ? (payload.viewerList as { userId: string }[]) : [];
          for (const viewer of list) {
            await hostCreateOffer(String(viewer.userId));
          }
        }
        return;
      }
      if (event === 'live:viewer_left') {
        if (String(payload.sessionId) !== sid) return;
        closeHostPeer(String(payload.viewerId));
        return;
      }
      if (event === 'live:viewers') {
        if (String(payload.sessionId) !== sid) return;
        setViewers(Number(payload.viewers ?? 0));
        return;
      }
      if (event === 'live:offer') {
        if (String(payload.sessionId) !== sid) return;
        const fromUserId = String(payload.fromUserId ?? '');
        if (!fromUserId || isHostRef.current) return;
        if (viewerPcRef.current) {
          try {
            viewerPcRef.current.close();
          } catch {
            // ignore
          }
        }
        const pc = new RTCPeerConnection({ iceServers: iceServersRef.current });
        viewerPcRef.current = pc;
        pc.ontrack = (evt) => {
          const stream = evt.streams[0] ?? new MediaStream([evt.track]);
          setRemoteStream(stream);
        };
        pc.onicecandidate = (evt) => {
          if (evt.candidate) wsSend('live:ice', { sessionId: sid, targetUserId: fromUserId, candidate: evt.candidate });
        };
        try {
          await pc.setRemoteDescription(payload.sdp as RTCSessionDescriptionInit);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          wsSend('live:answer', { sessionId: sid, targetUserId: fromUserId, sdp: answer });
        } catch {
          setError('Nem sikerült fogadni a közvetítést.');
        }
        return;
      }
      if (event === 'live:answer') {
        const fromUserId = String(payload.fromUserId ?? '');
        const pc = hostPcsRef.current.get(fromUserId);
        if (pc) {
          try {
            await pc.setRemoteDescription(payload.sdp as RTCSessionDescriptionInit);
          } catch {
            // ignore
          }
        }
        return;
      }
      if (event === 'live:ice') {
        const candidate = payload.candidate as RTCIceCandidateInit | undefined;
        if (!candidate) return;
        const fromUserId = String(payload.fromUserId ?? '');
        if (isHostRef.current) {
          const pc = hostPcsRef.current.get(fromUserId);
          if (pc) void pc.addIceCandidate(candidate).catch(() => undefined);
        } else if (viewerPcRef.current) {
          void viewerPcRef.current.addIceCandidate(candidate).catch(() => undefined);
        }
        return;
      }
      if (event === 'live:chat') {
        if (String(payload.sessionId) !== sid) return;
        setChat((prev) => [
          ...prev.slice(-150),
          {
            id: String(payload.id),
            userId: String(payload.userId),
            username: String(payload.username ?? 'Felhasználó'),
            avatarUrl: String(payload.avatarUrl ?? ''),
            message: String(payload.message ?? ''),
            createdAt: String(payload.createdAt ?? new Date().toISOString()),
            isHost: Boolean(payload.isHost),
          },
        ]);
        return;
      }
      if (event === 'live:gift') {
        if (String(payload.sessionId) !== sid) return;
        setGiftQueue((prev) => [
          ...prev.slice(-30),
          {
            transactionId: String(payload.transactionId ?? ''),
            giftId: String(payload.giftId ?? ''),
            giftName: String(payload.giftName ?? 'Ajándék'),
            emoji: String(payload.emoji ?? '🎁'),
            tier: String(payload.tier ?? 'basic'),
            animation: String(payload.animation ?? 'float'),
            quantity: Number(payload.quantity ?? 1),
            totalCoins: Number(payload.totalCoins ?? 0),
            senderId: String(payload.senderId ?? ''),
            senderUsername: String(payload.senderUsername ?? ''),
            senderAvatar: String(payload.senderAvatar ?? ''),
          },
        ]);
        return;
      }
      if (event === 'live:ended') {
        if (String(payload.sessionId) !== sid) return;
        setNotice('A közvetítés véget ért.');
        cleanupAndExit();
        void loadSessions();
        return;
      }
      if (event === 'live:error') {
        setError(String(payload.error ?? 'LIVE hiba történt.'));
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [closeHostPeer, hostCreateOffer, wsSend]
  );

  const socketHandlerRef = useRef(handleSocketEvent);
  socketHandlerRef.current = handleSocketEvent;

  // WebSocket kapcsolat
  useEffect(() => {
    const token = getAuthToken();
    if (!token) return;
    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${window.location.host}/ws?token=${encodeURIComponent(token)}`);
    wsRef.current = ws;
    ws.onmessage = (event) => {
      try {
        const parsed = JSON.parse(event.data) as { event?: string; payload?: Record<string, unknown> };
        if (!parsed.event) return;
        void socketHandlerRef.current(parsed.event, parsed.payload ?? {});
      } catch {
        // ignore
      }
    };
    ws.onclose = () => {
      wsRef.current = null;
    };
    return () => {
      ws.onmessage = null;
      ws.onclose = null;
      ws.close();
      wsRef.current = null;
    };
  }, []);

  // ICE szerverek
  useEffect(() => {
    void apiFetch<{ iceServers?: RTCIceServer[] }>('/api/rtc/config')
      .then((res) => {
        if (Array.isArray(res.iceServers) && res.iceServers.length > 0) iceServersRef.current = res.iceServers;
      })
      .catch(() => undefined);
  }, []);

  const loadSessions = useCallback(async () => {
    try {
      const data = await apiFetch<LiveSessionItem[]>('/api/live/sessions');
      setSessions(Array.isArray(data) ? data : []);
    } catch {
      setSessions([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSessions();
    void apiFetch<LiveGift[]>('/api/live/gifts')
      .then((data) => setGifts(Array.isArray(data) ? data : []))
      .catch(() => setGifts([]));
    const timer = window.setInterval(() => void loadSessions(), 15000);
    return () => window.clearInterval(timer);
  }, [loadSessions]);

  // Ajándék animáció sor (nem csúsznak össze)
  useEffect(() => {
    if (activeGift || giftQueue.length === 0) return;
    const [next, ...rest] = giftQueue;
    setGiftQueue(rest);
    setActiveGift(next);
    const duration = next.tier === 'basic' ? 2300 : 4300;
    const timer = window.setTimeout(() => setActiveGift(null), duration);
    return () => window.clearTimeout(timer);
  }, [giftQueue, activeGift]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chat.length]);

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream, mode]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
      void remoteVideoRef.current.play().catch(() => undefined);
    }
  }, [remoteStream, mode]);

  const stopLocalStream = useCallback(() => {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
    }
    setLocalStream(null);
  }, []);

  function cleanupAndExit() {
    closeAllPeers();
    const sid = sessionIdRef.current;
    if (sid) wsSend('live:leave', { sessionId: sid });
    stopLocalStream();
    setRemoteStream(null);
    setSessionId(null);
    setSessionInfo(null);
    setIsHost(false);
    setViewers(0);
    setChat([]);
    setChatText('');
    setGiftPanelOpen(false);
    setGiftQueue([]);
    setActiveGift(null);
    setMode('lobby');
  }

  const prepareCamera = async () => {
    setError('');
    setPreparing(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1920 }, height: { ideal: 1080 }, facingMode: 'user', frameRate: { ideal: 30 } },
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, sampleRate: 48000 },
      });
      localStreamRef.current = stream;
      setLocalStream(stream);
      setMicOn(true);
      setCamOn(true);
      setMode('studio');
    } catch {
      setError('Nem sikerült elérni a kamerát/mikrofont. Engedélyezd a böngészőben!');
    } finally {
      setPreparing(false);
    }
  };

  const startBroadcast = async () => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    setError('');
    try {
      const res = await apiFetch<{ ok: boolean; sessionId: string }>('/api/live/start', {
        method: 'POST',
        body: JSON.stringify({ title: title.trim() }),
      });
      const sid = res.sessionId;
      setSessionId(sid);
      sessionIdRef.current = sid;
      setIsHost(true);
      isHostRef.current = true;
      setSessionInfo(null);
      setChat([]);
      setViewers(0);
      wsSend('live:join', { sessionId: sid });
      setMode('studio');
      setNotice('Adásban vagy! 🎥');
      window.setTimeout(() => setNotice(''), 3500);
      void loadSessions();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'A közvetítés indítása nem sikerült.');
    }
  };

  const endBroadcast = async () => {
    const sid = sessionIdRef.current;
    if (!sid) {
      cleanupAndExit();
      return;
    }
    try {
      const res = await apiFetch<{ ok: boolean; summary: LiveSummary | null }>(`/api/live/${sid}/end`, {
        method: 'POST',
      });
      cleanupAndExit();
      if (res.summary) setSummary(res.summary);
      void loadSessions();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'A közvetítés befejezése nem sikerült.');
      cleanupAndExit();
    }
  };

  const joinSession = async (item: LiveSessionItem) => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    setError('');
    try {
      const data = await apiFetch<{
        id: string;
        title: string;
        hostId: string;
        hostUsername: string;
        hostAvatar: string;
        hostPremium: boolean;
        viewers: number;
        totalCoins: number;
        giftCount: number;
        peakViewers: number;
        startedAt: string;
        chat: ChatMessage[];
      }>(`/api/live/${item.id}`);
      setSessionId(data.id);
      sessionIdRef.current = data.id;
      setIsHost(false);
      isHostRef.current = false;
      setSessionInfo({
        id: data.id,
        title: data.title,
        hostId: data.hostId,
        hostUsername: data.hostUsername,
        hostAvatar: data.hostAvatar,
        hostPremium: data.hostPremium,
        startedAt: data.startedAt,
        viewers: data.viewers,
        peakViewers: data.peakViewers,
        totalCoins: data.totalCoins,
        giftCount: data.giftCount,
      });
      setChat(Array.isArray(data.chat) ? data.chat : []);
      setViewers(Number(data.viewers ?? 0));
      setRemoteStream(null);
      setMode('watch');
      wsSend('live:join', { sessionId: data.id });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nem sikerült belépni a közvetítésbe.');
    }
  };

  const sendChat = () => {
    const text = chatText.trim();
    const sid = sessionIdRef.current;
    if (!text || !sid) return;
    wsSend('live:chat', { sessionId: sid, message: text });
    setChatText('');
  };

  const sendGift = async (giftItem: LiveGift) => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    const sid = sessionIdRef.current;
    if (!sid) return;
    const quantity = Math.max(1, giftQuantity[giftItem.id] ?? 1);
    setSendingGift(giftItem.id);
    setError('');
    try {
      const idempotencyKey = `${sid}-${giftItem.id}-${crypto.randomUUID()}`;
      await apiFetch(`/api/live/${sid}/gift`, {
        method: 'POST',
        body: JSON.stringify({ giftId: giftItem.id, quantity, idempotencyKey }),
      });
      onBalanceUpdated();
      setGiftQuantity((prev) => ({ ...prev, [giftItem.id]: 1 }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Az ajándék küldése nem sikerült.');
    } finally {
      setSendingGift(null);
    }
  };

  const myCoins = Number(currentUser?.hocoins ?? 0);
  const isStaffMember = Boolean(
    currentUser && ['owner', 'head_admin', 'admin', 'moderator', 'helper_moderator'].includes(currentUser.role)
  );
  const sortedGifts = useMemo(
    () => [...gifts].sort((a, b) => a.price - b.price || a.sortOrder - b.sortOrder),
    [gifts]
  );

  // ==================== RENDER ====================
  return (
    <div className="min-h-full px-3 pb-24 pt-3 sm:px-6">
      <style>{liveKeyframes()}</style>

      {notice && (
        <div className="fixed left-1/2 top-20 z-[320] -translate-x-1/2 rounded-2xl bg-emerald-500 px-5 py-2.5 text-sm font-bold text-white shadow-xl">
          {notice}
        </div>
      )}

      {/* Fejléc */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {mode !== 'lobby' && (
            <button
              type="button"
              onClick={() => {
                cleanupAndExit();
                void loadSessions();
              }}
              className="grid h-10 w-10 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              aria-label="Vissza"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          )}
          <div>
            <h1 className="flex items-center gap-2 font-display text-2xl font-extrabold text-slate-900 dark:text-white">
              <span className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2 py-0.5 text-xs font-black uppercase tracking-wider text-white">
                <Radio className="h-3.5 w-3.5" /> Live
              </span>
              Élő közvetítések
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Valós idejű videó, élő chat és HóCoin ajándékok
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-bold text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-300">
            <Coins className="h-4 w-4" />
            {myCoins} HóCoin
          </div>
          {mode === 'lobby' && (
            <button
              type="button"
              onClick={() => {
                if (!currentUser) {
                  onRequireAuth();
                  return;
                }
                if (!localStreamRef.current) void prepareCamera();
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-rose-600/25 hover:bg-rose-500"
            >
              <Camera className="h-4 w-4" /> LIVE indítása
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="mb-3 flex items-start justify-between gap-3 rounded-2xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-sm text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-300">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} aria-label="Hiba bezárása">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* LOBBY */}
      {mode === 'lobby' && (
        <>
          {preparing && (
            <div className="mb-4 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm font-semibold text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-300">
              Kamera és mikrofon engedély kérése…
            </div>
          )}
          {localStream && !sessionId && (
            <div className="mb-4 overflow-hidden rounded-2xl border border-slate-200 bg-black dark:border-slate-700">
              <video ref={localVideoRef} autoPlay muted playsInline className="mx-auto max-h-72 w-full object-contain" />
              <div className="space-y-3 bg-white p-4 dark:bg-slate-900">
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Mi lesz az adás címe? (pl. Esti havas beszélgetés)"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={startBroadcast}
                    className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-rose-500"
                  >
                    <Radio className="h-4 w-4" /> Adásba!
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      stopLocalStream();
                    }}
                    className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                  >
                    Mégse
                  </button>
                </div>
              </div>
            </div>
          )}

          {loading ? (
            <p className="py-16 text-center text-sm text-slate-500">Élő adások betöltése…</p>
          ) : sessions.length === 0 ? (
            <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
              <div className="mx-auto mb-3 grid h-16 w-16 place-items-center rounded-2xl bg-rose-500/10">
                <Radio className="h-8 w-8 text-rose-500" />
              </div>
              <p className="font-display text-lg font-bold text-slate-900 dark:text-white">Most nincs élő adás</p>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Indítsd el te az elsőt – kamerával, mikrofonnal és HóCoin ajándékokkal!
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {sessions.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void joinSession(item)}
                  className="group overflow-hidden rounded-3xl border border-slate-200 bg-white text-left transition-shadow hover:shadow-xl dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="relative flex h-56 items-center justify-center bg-gradient-to-br from-slate-900 via-sky-950 to-slate-900">
                    <span className="text-5xl">❄️</span>
                    <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-md bg-rose-600 px-2 py-1 text-[10px] font-black uppercase tracking-wider text-white">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" /> Élő
                    </span>
                    <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-md bg-black/60 px-2 py-1 text-[11px] font-bold text-white">
                      <Users className="h-3.5 w-3.5" /> {item.viewers}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 p-4">
                    <div className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full bg-sky-500 text-sm font-bold text-white">
                      {item.hostAvatar ? (
                        <img src={item.hostAvatar} alt="" className="h-full w-full object-cover" />
                      ) : (
                        item.hostUsername.slice(0, 1).toUpperCase()
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-slate-900 dark:text-white">{item.title}</p>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">@{item.hostUsername}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-[11px] font-bold text-amber-500">{item.totalCoins} 🪙</p>
                      <p className="text-[10px] text-slate-400">{item.giftCount} ajándék</p>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}

          {isStaffMember && <LiveAdminPanel />}
        </>
      )}

      {/* STÚDIÓ (közvetítő) */}
      {mode === 'studio' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_320px]">
          <div ref={studioVideoContainerRef} className="overflow-hidden rounded-3xl border border-slate-800 bg-black">
            <div className="relative">
              <video ref={localVideoRef} autoPlay muted playsInline className="aspect-video w-full bg-black object-cover" />
              <button
                type="button"
                onClick={() => toggleFullscreen(studioVideoContainerRef)}
                className="absolute right-3 bottom-3 z-20 grid h-9 w-9 place-items-center rounded-xl bg-black/60 text-white backdrop-blur-sm hover:bg-black/80 transition"
                aria-label="Teljes képernyő"
              >
                {isFullscreen ? (
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 9V4.5M9 9H4.5M9 9L3.75 3.75M15 9h4.5M15 9V4.5M15 9l5.25-5.25M9 15v4.5M9 15H4.5M9 15l-5.25 5.25M15 15h4.5M15 15v4.5m0-4.5l5.25 5.25" /></svg>
                ) : (
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M3.75 3.75v4.5m0-4.5h4.5m-4.5 0L9 9M3.75 20.25v-4.5m0 4.5h4.5m-4.5 0L9 15M20.25 3.75h-4.5m4.5 0v4.5m0-4.5L15 9m5.25 11.25h-4.5m4.5 0v-4.5m0 4.5L15 15" /></svg>
                )}
              </button>
              <div className="absolute left-3 top-3 flex items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-md bg-rose-600 px-2 py-1 text-[10px] font-black uppercase tracking-wider text-white">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" /> Élő
                </span>
                <span className="rounded-md bg-black/60 px-2 py-1 text-[11px] font-bold text-white">
                  <Users className="mr-1 inline h-3.5 w-3.5" />
                  {viewers} néző
                </span>
              </div>
              {activeGift && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className={`flex flex-col items-center ${giftAnimationClass(activeGift)}`}>
                    <span className="text-6xl drop-shadow-lg">{activeGift.emoji}</span>
                    <span className="mt-2 rounded-full bg-black/60 px-3 py-1 text-xs font-bold text-white">
                      {activeGift.senderUsername} → {activeGift.giftName}
                      {activeGift.quantity > 1 ? ` ×${activeGift.quantity}` : ''}
                    </span>
                  </div>
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 p-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMicOn((prev) => {
                      const next = !prev;
                      localStreamRef.current?.getAudioTracks().forEach((t) => (t.enabled = next));
                      return next;
                    });
                  }}
                  className={`grid h-11 w-11 place-items-center rounded-xl ${micOn ? 'bg-slate-800 text-white' : 'bg-rose-600 text-white'}`}
                  aria-label="Mikrofon"
                >
                  {micOn ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCamOn((prev) => {
                      const next = !prev;
                      localStreamRef.current?.getVideoTracks().forEach((t) => (t.enabled = next));
                      return next;
                    });
                  }}
                  className={`grid h-11 w-11 place-items-center rounded-xl ${camOn ? 'bg-slate-800 text-white' : 'bg-rose-600 text-white'}`}
                  aria-label="Kamera"
                >
                  {camOn ? <Camera className="h-5 w-5" /> : <CameraOff className="h-5 w-5" />}
                </button>
              </div>
              <button
                type="button"
                onClick={() => void endBroadcast()}
                className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-rose-500"
              >
                <Square className="h-4 w-4" /> LIVE befejezése
              </button>
            </div>
          </div>

          <div className="flex flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="border-b border-slate-200 px-4 py-3 text-sm font-bold text-slate-900 dark:border-slate-800 dark:text-white">
              Élő chat
            </div>
            <div className="min-h-[240px] flex-1 space-y-2 overflow-y-auto p-3">
              {chat.length === 0 && <p className="text-xs text-slate-400">Még nincs hozzászólás.</p>}
              {chat.map((m) => (
                <div key={m.id} className="text-sm">
                  <span className={`font-bold ${m.isHost ? 'text-rose-500' : 'text-sky-600 dark:text-sky-300'}`}>
                    {m.isHost ? '🎥 ' : ''}
                    {m.username}
                  </span>
                  <span className="text-slate-700 dark:text-slate-200">: {m.message}</span>
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>
            <ChatInput value={chatText} onChange={setChatText} onSend={sendChat} />
          </div>
        </div>
      )}

      {/* NÉZŐ */}
      {mode === 'watch' && sessionInfo && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_320px]">
          <div ref={watchVideoContainerRef} className="relative overflow-hidden rounded-3xl border border-slate-800 bg-black">
            <video ref={remoteVideoRef} autoPlay playsInline className="aspect-video w-full bg-black object-contain" />
            <button
              type="button"
              onClick={() => toggleFullscreen(watchVideoContainerRef)}
              className="absolute right-3 bottom-3 z-20 grid h-9 w-9 place-items-center rounded-xl bg-black/60 text-white backdrop-blur-sm hover:bg-black/80 transition"
              aria-label="Teljes képernyő"
            >
              {isFullscreen ? (
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 9V4.5M9 9H4.5M9 9L3.75 3.75M15 9h4.5M15 9V4.5M15 9l5.25-5.25M9 15v4.5M9 15H4.5M9 15l-5.25 5.25M15 15h4.5M15 15v4.5m0-4.5l5.25 5.25" /></svg>
              ) : (
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M3.75 3.75v4.5m0-4.5h4.5m-4.5 0L9 9M3.75 20.25v-4.5m0 4.5h4.5m-4.5 0L9 15M20.25 3.75h-4.5m4.5 0v4.5m0-4.5L15 9m5.25 11.25h-4.5m4.5 0v-4.5m0 4.5L15 15" /></svg>
              )}
            </button>
            {!remoteStream && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-slate-300">
                <span className="text-4xl">❄️</span>
                <p className="text-sm">Kapcsolódás a közvetítéshez…</p>
              </div>
            )}
            <div className="absolute left-3 top-3 flex items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-md bg-rose-600 px-2 py-1 text-[10px] font-black uppercase tracking-wider text-white">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" /> Élő
              </span>
              <span className="rounded-md bg-black/60 px-2 py-1 text-[11px] font-bold text-white">
                <Users className="mr-1 inline h-3.5 w-3.5" />
                {viewers} néző
              </span>
              <span className="rounded-md bg-black/60 px-2 py-1 text-[11px] font-bold text-amber-300">
                {sessionInfo.totalCoins} 🪙
              </span>
            </div>
            <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded-full bg-black/60 px-3 py-1.5">
              <div className="grid h-7 w-7 place-items-center overflow-hidden rounded-full bg-sky-500 text-[11px] font-bold text-white">
                {sessionInfo.hostAvatar ? (
                  <img src={sessionInfo.hostAvatar} alt="" className="h-full w-full object-cover" />
                ) : (
                  sessionInfo.hostUsername.slice(0, 1).toUpperCase()
                )}
              </div>
              <span className="text-xs font-bold text-white">@{sessionInfo.hostUsername}</span>
            </div>

            {/* Jobb oldali ajándék ikon */}
            <button
              type="button"
              onClick={() => setGiftPanelOpen((prev) => !prev)}
              className="absolute right-3 top-1/2 z-20 grid h-14 w-14 -translate-y-1/2 place-items-center rounded-full bg-gradient-to-br from-amber-400 to-rose-500 text-white shadow-xl shadow-rose-600/40 transition-transform hover:scale-105"
              aria-label="Ajándékpanel"
            >
              <Gift className="h-7 w-7" />
            </button>

            {activeGift && (
              <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
                {activeGift.tier === 'basic' ? (
                  <div className={`flex flex-col items-center ${giftAnimationClass(activeGift)}`}>
                    <span className="text-6xl drop-shadow-xl">{activeGift.emoji}</span>
                    <span className="mt-2 rounded-full bg-black/70 px-3 py-1 text-xs font-bold text-white">
                      {activeGift.senderUsername} → {activeGift.giftName}
                      {activeGift.quantity > 1 ? ` ×${activeGift.quantity}` : ''}
                    </span>
                  </div>
                ) : (
                  <div className="fixed inset-0 z-[380] flex items-center justify-center overflow-hidden bg-slate-950/70 backdrop-blur-sm">
                    <div className="pointer-events-none absolute inset-0">
                      {[0, 1, 2, 3, 4, 5].map((i) => (
                        <span
                          key={i}
                          className="absolute left-1/2 top-1/2 h-40 w-40 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-amber-300/60 animate-[livePulseRing_2.2s_ease-out_infinite]"
                          style={{ animationDelay: `${i * 0.35}s` }}
                        />
                      ))}
                    </div>
                    <div className="relative flex flex-col items-center gap-3 text-center">
                      <span className="text-[120px] leading-none drop-shadow-[0_0_40px_rgba(56,189,248,0.9)]">
                        {activeGift.emoji}
                      </span>
                      <p className="font-display text-3xl font-black text-white sm:text-5xl">{activeGift.giftName}</p>
                      <p className="text-lg font-bold text-amber-300 sm:text-2xl">
                        {activeGift.senderUsername} ajándéka · {activeGift.totalCoins} HóCoin
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="border-b border-slate-200 px-4 py-3 text-sm font-bold text-slate-900 dark:border-slate-800 dark:text-white">
              Élő chat
            </div>
            <div className="min-h-[240px] flex-1 space-y-2 overflow-y-auto p-3">
              {chat.length === 0 && <p className="text-xs text-slate-400">Légy az első, aki köszön!</p>}
              {chat.map((m) => (
                <div key={m.id} className="text-sm">
                  <span className={`font-bold ${m.isHost ? 'text-rose-500' : 'text-sky-600 dark:text-sky-300'}`}>
                    {m.isHost ? '🎥 ' : ''}
                    {m.username}
                  </span>
                  <span className="text-slate-700 dark:text-slate-200">: {m.message}</span>
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>
            <ChatInput value={chatText} onChange={setChatText} onSend={sendChat} />
          </div>
        </div>
      )}

      {/* AJÁNDÉKPANEL */}
      {giftPanelOpen && mode === 'watch' && (
        <div className="fixed inset-0 z-[360] flex justify-end bg-slate-950/50" onClick={() => setGiftPanelOpen(false)}>
          <div
            className="flex h-full w-full max-w-sm flex-col border-l border-slate-800 bg-[#081223] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
              <div>
                <p className="flex items-center gap-2 text-sm font-bold text-white">
                  <Gift className="h-4 w-4 text-amber-300" /> Ajándékok
                </p>
                <p className="text-[11px] text-slate-400">Egyenleg: {myCoins} HóCoin</p>
              </div>
              <button
                type="button"
                onClick={() => setGiftPanelOpen(false)}
                className="grid h-9 w-9 place-items-center rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700"
                aria-label="Bezárás"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid flex-1 grid-cols-2 gap-2 overflow-y-auto p-3">
              {sortedGifts.map((giftItem) => {
                const qty = giftQuantity[giftItem.id] ?? 1;
                const total = giftItem.price * qty;
                const affordable = myCoins >= total;
                return (
                  <div
                    key={giftItem.id}
                    className={`flex flex-col items-center gap-1 rounded-2xl border p-3 ${
                      giftItem.tier === 'legendary'
                        ? 'border-amber-400/60 bg-amber-400/10'
                        : giftItem.tier === 'premium'
                          ? 'border-sky-400/40 bg-sky-400/10'
                          : 'border-slate-700 bg-slate-900/70'
                    }`}
                  >
                    <span className="text-3xl">{giftItem.emoji}</span>
                    <p className="text-center text-[11px] font-bold leading-tight text-white">{giftItem.name}</p>
                    <p className="text-[11px] font-black text-amber-300">{giftItem.price} 🪙</p>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setGiftQuantity((prev) => ({ ...prev, [giftItem.id]: Math.max(1, qty - 1) }))
                        }
                        className="h-6 w-6 rounded-md bg-slate-800 text-xs font-bold text-white"
                      >
                        −
                      </button>
                      <span className="w-6 text-center text-xs font-bold text-white">{qty}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setGiftQuantity((prev) => ({ ...prev, [giftItem.id]: Math.min(99, qty + 1) }))
                        }
                        className="h-6 w-6 rounded-md bg-slate-800 text-xs font-bold text-white"
                      >
                        +
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={!affordable || sendingGift === giftItem.id}
                      onClick={() => void sendGift(giftItem)}
                      className="mt-1 w-full rounded-lg bg-sky-500 px-2 py-1.5 text-[11px] font-bold text-slate-950 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {sendingGift === giftItem.id ? 'Küldés…' : `${total} 🪙 küldése`}
                    </button>
                  </div>
                );
              })}
            </div>
            {sortedGifts.some((g) => myCoins < g.price) && (
              <div className="border-t border-slate-800 p-3">
                <button
                  type="button"
                  onClick={() => {
                    setGiftPanelOpen(false);
                    onOpenEconomy();
                  }}
                  className="w-full rounded-xl bg-gradient-to-r from-sky-500 to-indigo-500 px-4 py-2.5 text-sm font-bold text-white"
                >
                  <Sparkles className="mr-1.5 inline h-4 w-4" /> HóCoin feltöltése
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* LIVE ÖSSZESÍTŐ */}
      {summary && (
        <div className="fixed inset-0 z-[420] flex items-center justify-center overflow-y-auto bg-slate-950/85 p-4 backdrop-blur-md">
          <div className="relative w-full max-w-2xl overflow-hidden rounded-[2rem] border-2 border-sky-400/40 bg-gradient-to-b from-[#0B1F3A] to-[#060D1A] p-6 shadow-[0_0_120px_-20px_rgba(56,189,248,0.7)] sm:p-9">
            <span className="pointer-events-none absolute right-6 top-6 text-2xl animate-pulse">❄️</span>
            <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-sky-300">LIVE összesítő</p>
            <h2 className="mt-2 font-display text-3xl font-black text-white sm:text-4xl">
              Ennyi Hócoinnal gazdagodtál!
            </h2>
            <p className="mt-1 text-sm text-slate-400">{summary.title}</p>

            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <SummaryStat label="Kapott HóCoin" value={`${summary.giftedCoins}`} accent />
              <SummaryStat label="Jelenlegi egyenleg" value={`${summary.balance}`} />
              <SummaryStat label="Nézőcsúcs" value={`${summary.peakViewers}`} />
              <SummaryStat label="Ajándékok" value={`${summary.giftCount}`} />
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border border-slate-700/60 bg-slate-900/60 p-4">
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">Kapott ajándékok</p>
                {summary.gifts.length === 0 ? (
                  <p className="text-sm text-slate-500">Nem érkezett ajándék.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {summary.gifts.map((g) => (
                      <li key={g.giftId} className="flex items-center justify-between text-sm text-slate-200">
                        <span>
                          {g.name} <span className="text-slate-500">×{g.quantity}</span>
                        </span>
                        <span className="font-bold text-amber-300">{g.coins} 🪙</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="rounded-2xl border border-slate-700/60 bg-slate-900/60 p-4">
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">Legnagyobb ajándékozók</p>
                {summary.topGifters.length === 0 ? (
                  <p className="text-sm text-slate-500">Még senki nem küldött ajándékot.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {summary.topGifters.map((g, idx) => (
                      <li key={g.userId} className="flex items-center justify-between gap-2 text-sm text-slate-200">
                        <span className="truncate">
                          {idx === 0 ? '🥇 ' : idx === 1 ? '🥈 ' : idx === 2 ? '🥉 ' : `${idx + 1}. `}
                          @{g.username}
                        </span>
                        <span className="shrink-0 font-bold text-amber-300">{g.coins} 🪙</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="mt-6 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setSummary(null)}
                className="rounded-xl border border-slate-600 px-5 py-2.5 text-sm font-semibold text-slate-300 hover:bg-slate-800"
              >
                Bezárás
              </button>
              <button
                type="button"
                onClick={() => {
                  setSummary(null);
                  onOpenEconomy();
                }}
                className="rounded-xl bg-gradient-to-r from-sky-500 to-indigo-500 px-5 py-2.5 text-sm font-bold text-white shadow-lg shadow-sky-600/30"
              >
                <Coins className="mr-1.5 inline h-4 w-4" /> HóCoin felhasználása
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ChatInput({
  value,
  onChange,
  onSend,
}: {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
}) {
  return (
    <div className="flex items-center gap-2 border-t border-slate-200 p-2 dark:border-slate-800">
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            onSend();
          }
        }}
        placeholder="Írj valamit…"
        maxLength={300}
        className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
      />
      <button
        type="button"
        onClick={onSend}
        className="grid h-10 w-10 place-items-center rounded-xl bg-sky-500 text-slate-950 hover:bg-sky-400"
        aria-label="Küldés"
      >
        <Send className="h-4 w-4" />
      </button>
    </div>
  );
}

function SummaryStat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div
      className={`rounded-2xl border p-3 text-center ${
        accent ? 'border-amber-400/50 bg-amber-400/10' : 'border-slate-700/60 bg-slate-900/60'
      }`}
    >
      <p className={`font-display text-2xl font-black ${accent ? 'text-amber-300' : 'text-white'}`}>{value}</p>
      <p className="mt-0.5 text-[10px] uppercase tracking-wider text-slate-400">{label}</p>
    </div>
  );
}
