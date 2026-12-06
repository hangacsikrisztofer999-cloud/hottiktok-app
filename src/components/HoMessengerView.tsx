import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  Archive,
  Bell,
  BellOff,
  BellRing,
  CheckCheck,
  Coins,
  CornerDownRight,
  CreditCard,
  Download,
  Edit2,
  FileText,
  Flag,
  Forward,
  Gift,
  Heart,
  ImagePlus,
  Lock,
  Megaphone,
  MessageCircle,
  Mic,
  MicOff,
  Paperclip,
  Phone,
  PhoneCall,
  Plus,
  Radio,
  Search,
  Send,
  Settings,
  Smile,
  Square,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { apiFetch, formatHuDate } from '../api';
import type { useMessengerRealtime } from '../hooks/useMessengerRealtime';
import type {
  CallLogItem,
  ChatGroupItem,
  ConversationItem,
  DirectMessage,
  GroupMemberItem,
  GroupMessageItem,
  LiveRoomItem,
  LiveRoomParticipant,
  MessengerContact,
  NotificationItem,
  NotificationPreferences,
  PlatformState,
  StickerItem,
  SystemMessageItem,
  User,
  VoiceRoomItem,
  VoiceRoomNote,
} from '../types';
import { AvatarWithFrame } from './AvatarWithFrame';
import { ReportModal } from './ReportModal';
import { StickerPickerPopover } from './StickerPickerPopover';
import { UserIdentityBadges } from './UserIdentityBadges';

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

interface HoMessengerViewProps {
  currentUser: User;
  lockMessages?: boolean;
  initialPartner?: { id: string; username: string; avatarUrl: string } | null;
  initialGroupId?: string | null;
  onClearInitialGroup: () => void;
  realtime?: ReturnType<typeof useMessengerRealtime>;
  platformState?: PlatformState;
  onClearInitialPartner: () => void;
  onUnreadUpdated: () => void;
  onOpenUserProfile: (username: string) => void;
  onOpenVideoById: (videoId: string) => void;
}

type MessengerTab = 'messages' | 'groups' | 'voice_rooms' | 'live_rooms' | 'calls' | 'notifications';

const REACTION_EMOJIS = ['❄️', '🎄', '❤️', '😂', '👍'];

export function HoMessengerView({
  currentUser,
  lockMessages = false,
  initialPartner,
  initialGroupId = null,
  onClearInitialGroup,
  realtime,
  platformState,
  onClearInitialPartner,
  onUnreadUpdated,
  onOpenUserProfile,
  onOpenVideoById,
}: HoMessengerViewProps) {
  const [tab, setTab] = useState<MessengerTab>('messages');
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [systemMessages, setSystemMessages] = useState<SystemMessageItem[]>([]);
  const [myWarnings, setMyWarnings] = useState<
    { id: string; issuerUsername: string; reason: string; severity: string; createdAt: string }[]
  >([]);
  const [showNotifPrefs, setShowNotifPrefs] = useState(false);
  const [notifPrefs, setNotifPrefs] = useState<NotificationPreferences>({
    followers: true,
    messages: true,
    comments: true,
    gifts: true,
    payments: true,
    announcements: true,
    pushEnabled: true,
  });
  const [pushSubsCount, setPushSubsCount] = useState(0);
  const [pushStatusMsg, setPushStatusMsg] = useState('');
  const [pushBusy, setPushBusy] = useState(false);

  // Conversations & contacts
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [showArchived, setShowArchived] = useState(false);
  const [contactSearch, setContactSearch] = useState('');
  const [contacts, setContacts] = useState<MessengerContact[]>([]);
  const [activePartner, setActivePartner] = useState<{
    id: string;
    username: string;
    avatarUrl: string;
    equippedFrame?: string;
    isOnline?: boolean;
    isArchived?: boolean;
    isMuted?: boolean;
  } | null>(initialPartner ?? null);
  const [thread, setThread] = useState<DirectMessage[]>([]);

  // Groups state
  const [groups, setGroups] = useState<ChatGroupItem[]>([]);
  const [activeGroup, setActiveGroup] = useState<{
    id: string;
    name: string;
    description: string;
    avatarUrl?: string;
    ownerId?: string;
    membersCount: number;
  } | null>(null);
  const [groupMembers, setGroupMembers] = useState<GroupMemberItem[]>([]);
  const [groupMessages, setGroupMessages] = useState<GroupMessageItem[]>([]);
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [showGroupMembers, setShowGroupMembers] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupMembers, setNewGroupMembers] = useState('');
  const [addMemberName, setAddMemberName] = useState('');

  // Compose, Edit, Forward, Voice Note Recording
  const [messageText, setMessageText] = useState('');
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [replyTo, setReplyTo] = useState<{ id: string; preview: string } | null>(null);
  const [editingMsg, setEditingMsg] = useState<{ id: string; text: string } | null>(null);
  const [forwardingMsgId, setForwardingMsgId] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recChunksRef = useRef<BlobPart[]>([]);
  const recTimerRef = useRef<number | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);

  // Voice Rooms (asynchronous voice note rooms)
  const [voiceRooms, setVoiceRooms] = useState<VoiceRoomItem[]>([]);
  const [activeVoiceRoom, setActiveVoiceRoom] = useState<{
    id: string;
    creatorId: string;
    creatorUsername: string;
    title: string;
    description: string;
    isPrivate: boolean;
    selfMuted: boolean;
    isHost: boolean;
  } | null>(null);
  const [voiceRoomMembers, setVoiceRoomMembers] = useState<
    { userId: string; username: string; avatarUrl: string; role: string; isMuted: boolean }[]
  >([]);
  const [voiceRoomNotes, setVoiceRoomNotes] = useState<VoiceRoomNote[]>([]);
  const [newVoiceTitle, setNewVoiceTitle] = useState('');
  const [newVoiceDesc, setNewVoiceDesc] = useState('');
  const [newVoicePrivate, setNewVoicePrivate] = useState(false);
  const [voiceInviteUser, setVoiceInviteUser] = useState('');
  const [voiceNoteCaption, setVoiceNoteCaption] = useState('');
  const [voiceRoomRecording, setVoiceRoomRecording] = useState(false);
  const voiceRoomRecRef = useRef<MediaRecorder | null>(null);
  const voiceRoomChunksRef = useRef<BlobPart[]>([]);
  const voiceRoomRecStartRef = useRef<number>(0);

  // Live Rooms (WebRTC multi-peer audio)
  const [liveRooms, setLiveRooms] = useState<LiveRoomItem[]>([]);
  const [activeLiveRoom, setActiveLiveRoom] = useState<{
    id: string;
    hostId: string;
    hostUsername: string;
    title: string;
    topic: string;
    isPrivate: boolean;
    maxParticipants: number;
    isModerator: boolean;
  } | null>(null);
  const [liveRoomParticipants, setLiveRoomParticipants] = useState<LiveRoomParticipant[]>([]);
  const [newLiveTitle, setNewLiveTitle] = useState('');
  const [newLiveTopic, setNewLiveTopic] = useState('');
  const [newLivePrivate, setNewLivePrivate] = useState(false);
  const [liveInviteUser, setLiveInviteUser] = useState('');

  // Call History
  const [callHistory, setCallHistory] = useState<CallLogItem[]>([]);

  // Reporting & feedback
  const [reportTarget, setReportTarget] = useState<{
    targetType: 'message' | 'voice_room' | 'live_room';
    targetId: string;
    targetLabel: string;
  } | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [dmStickerOpen, setDmStickerOpen] = useState(false);
  const [groupStickerOpen, setGroupStickerOpen] = useState(false);

  const bottomRef = useRef<HTMLDivElement | null>(null);

  const callsFeatureOn = platformState?.featureCallsEnabled !== false;
  const voiceFeatureOn = platformState?.featureVoiceEnabled !== false;
  const groupsFeatureOn = platformState?.featureGroupsEnabled !== false;

  useEffect(() => {
    if (initialPartner) {
      setTab('messages');
      setActivePartner(initialPartner);
    }
  }, [initialPartner]);

  const loadNotifications = useCallback(async () => {
    try {
      const [notifRes, sysRes, prefRes] = await Promise.all([
        apiFetch<{ notifications: NotificationItem[] }>('/api/notifications'),
        apiFetch<{
          messages: SystemMessageItem[];
          warnings: { id: string; issuerUsername: string; reason: string; severity: string; createdAt: string }[];
        }>('/api/system-messages'),
        apiFetch<{ preferences: NotificationPreferences; activePushSubscriptions: number }>('/api/notifications/preferences').catch(
          () => null
        ),
      ]);
      setNotifications(notifRes.notifications);
      setSystemMessages(sysRes.messages);
      setMyWarnings(sysRes.warnings);
      if (prefRes) {
        setNotifPrefs(prefRes.preferences);
        setPushSubsCount(prefRes.activePushSubscriptions);
      }
    } catch {
      // ignore
    }
  }, []);

  const loadConversations = useCallback(async () => {
    try {
      const res = await apiFetch<{ conversations: ConversationItem[] }>(
        `/api/messages/conversations${showArchived ? '?archived=1' : ''}`
      );
      setConversations(res.conversations);
    } catch {
      // ignore
    }
  }, [showArchived]);

  const loadContacts = useCallback(async (q: string) => {
    try {
      const res = await apiFetch<{ contacts: MessengerContact[] }>(
        `/api/messenger/contacts${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`
      );
      setContacts(res.contacts);
    } catch {
      // ignore
    }
  }, []);

  const loadGroups = useCallback(async () => {
    try {
      const res = await apiFetch<{ groups: ChatGroupItem[] }>('/api/groups');
      setGroups(res.groups);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (initialGroupId) void loadGroups();
  }, [initialGroupId, loadGroups]);

  useEffect(() => {
    if (!initialGroupId) return;
    const g = groups.find((item) => item.id === initialGroupId);
    if (!g) return;
    setTab('groups');
    setActiveGroup({
      id: g.id,
      name: g.name,
      description: g.description,
      avatarUrl: g.avatarUrl,
      ownerId: g.ownerId,
      membersCount: g.membersCount,
    });
    onClearInitialGroup();
  }, [initialGroupId, groups, onClearInitialGroup]);

  const loadThread = useCallback(
    async (partnerId: string) => {
      try {
        const res = await apiFetch<{
          partner: {
            id: string;
            username: string;
            avatarUrl: string;
            equippedFrame?: string;
            isOnline?: boolean;
            isArchived?: boolean;
            isMuted?: boolean;
          };
          messages: DirectMessage[];
        }>(`/api/messages/${partnerId}`);
        setActivePartner(res.partner);
        setThread(res.messages);
        realtime?.markMessagesRead(partnerId);
        onUnreadUpdated();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Nem sikerült betölteni a beszélgetést.');
      }
    },
    [onUnreadUpdated, realtime]
  );

  const loadGroupThread = useCallback(async (groupId: string) => {
    try {
      const res = await apiFetch<{
        group: {
          id: string;
          name: string;
          description: string;
          avatarUrl?: string;
          ownerId?: string;
          membersCount: number;
        };
        members?: GroupMemberItem[];
        messages: GroupMessageItem[];
      }>(`/api/groups/${groupId}/messages`);
      setActiveGroup(res.group);
      setGroupMembers(res.members ?? []);
      setGroupMessages(res.messages);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nem sikerült betölteni a csoportot.');
    }
  }, []);

  const loadVoiceRooms = useCallback(async () => {
    try {
      const res = await apiFetch<{ rooms: VoiceRoomItem[] }>('/api/voice-rooms');
      setVoiceRooms(res.rooms);
    } catch {
      // ignore
    }
  }, []);

  const loadVoiceRoomDetail = useCallback(async (roomId: string) => {
    try {
      const res = await apiFetch<{
        room: NonNullable<typeof activeVoiceRoom>;
        members: typeof voiceRoomMembers;
        notes: VoiceRoomNote[];
      }>(`/api/voice-rooms/${roomId}`);
      setActiveVoiceRoom(res.room);
      setVoiceRoomMembers(res.members);
      setVoiceRoomNotes(res.notes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nem sikerült megnyitni a hangszobát.');
    }
  }, []);

  const loadLiveRooms = useCallback(async () => {
    try {
      const res = await apiFetch<{ rooms: LiveRoomItem[] }>('/api/live-rooms');
      setLiveRooms(res.rooms);
    } catch {
      // ignore
    }
  }, []);

  const loadLiveRoomDetail = useCallback(async (roomId: string) => {
    try {
      const res = await apiFetch<{
        room: NonNullable<typeof activeLiveRoom>;
        participants: LiveRoomParticipant[];
      }>(`/api/live-rooms/${roomId}`);
      setActiveLiveRoom(res.room);
      setLiveRoomParticipants(res.participants);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nem sikerült megnyitni az élő szobát.');
    }
  }, []);

  const loadCallHistory = useCallback(async () => {
    try {
      const res = await apiFetch<{ calls: CallLogItem[] }>('/api/calls/history');
      setCallHistory(res.calls);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void loadNotifications();
    void loadConversations();
    void loadGroups();
    if (tab === 'voice_rooms') void loadVoiceRooms();
    if (tab === 'live_rooms') void loadLiveRooms();
    if (tab === 'calls') void loadCallHistory();

    const interval = setInterval(() => {
      void loadNotifications();
      void loadConversations();
      void loadGroups();
      if (activePartner && tab === 'messages') void loadThread(activePartner.id);
      if (activeGroup && tab === 'groups') void loadGroupThread(activeGroup.id);
      if (tab === 'voice_rooms') {
        void loadVoiceRooms();
        if (activeVoiceRoom) void loadVoiceRoomDetail(activeVoiceRoom.id);
      }
      if (tab === 'live_rooms') {
        void loadLiveRooms();
        if (activeLiveRoom) void loadLiveRoomDetail(activeLiveRoom.id);
      }
    }, 4500);
    return () => clearInterval(interval);
  }, [
    activePartner?.id,
    activeGroup?.id,
    activeVoiceRoom?.id,
    activeLiveRoom?.id,
    tab,
    loadNotifications,
    loadConversations,
    loadGroups,
    loadThread,
    loadGroupThread,
    loadVoiceRooms,
    loadVoiceRoomDetail,
    loadLiveRooms,
    loadLiveRoomDetail,
    loadCallHistory,
  ]);

  useEffect(() => {
    if (activePartner) void loadThread(activePartner.id);
  }, [activePartner?.id]);

  useEffect(() => {
    void loadContacts(contactSearch);
  }, [contactSearch, loadContacts]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [thread.length, groupMessages.length]);

  const handleToggleNotifPref = async (key: keyof NotificationPreferences) => {
    const next = { ...notifPrefs, [key]: !notifPrefs[key] };
    setNotifPrefs(next);
    try {
      await apiFetch('/api/notifications/preferences', {
        method: 'PUT',
        body: JSON.stringify(next),
      });
    } catch {
      setNotifPrefs(notifPrefs);
    }
  };

  const handleEnablePush = async () => {
    setPushStatusMsg('');
    if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      setPushStatusMsg('Ez a böngésző vagy előnézeti ablak nem támogatja a Web Push értesítéseket.');
      return;
    }
    setPushBusy(true);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        setPushStatusMsg('Az értesítési engedély megtagadva a böngészőben.');
        return;
      }
      const keyRes = await apiFetch<{ publicKey: string }>('/api/push/vapid-key');
      const reg = await navigator.serviceWorker.ready;
      const appServerKey = urlBase64ToUint8Array(keyRes.publicKey);
      const subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: appServerKey.buffer as ArrayBuffer,
      });
      await apiFetch('/api/push/subscribe', {
        method: 'POST',
        body: JSON.stringify({ subscription: subscription.toJSON() }),
      });
      setPushSubsCount((c) => Math.max(1, c + 1));
      setPushStatusMsg('Push értesítések sikeresen bekapcsolva ezen az eszközön!');
    } catch (err) {
      setPushStatusMsg(err instanceof Error ? err.message : 'Nem sikerült aktiválni a Push értesítéseket.');
    } finally {
      setPushBusy(false);
    }
  };

  const handleDisablePush = async () => {
    setPushBusy(true);
    setPushStatusMsg('');
    try {
      let endpoint = '';
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (sub) {
          endpoint = sub.endpoint;
          await sub.unsubscribe();
        }
      }
      await apiFetch('/api/push/unsubscribe', {
        method: 'DELETE',
        body: JSON.stringify({ endpoint }),
      });
      setPushSubsCount(0);
      setPushStatusMsg('Push értesítések leállítva.');
    } catch (err) {
      setPushStatusMsg(err instanceof Error ? err.message : 'Hiba a leiratkozáskor.');
    } finally {
      setPushBusy(false);
    }
  };

  const handleMarkAllRead = async () => {
    await apiFetch('/api/notifications/read', { method: 'POST', body: JSON.stringify({}) });
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    onUnreadUpdated();
  };

  const handleNotificationClick = async (n: NotificationItem) => {
    if (!n.isRead) {
      await apiFetch('/api/notifications/read', {
        method: 'POST',
        body: JSON.stringify({ notificationId: n.id }),
      }).catch(() => {});
      setNotifications((prev) => prev.map((item) => (item.id === n.id ? { ...item, isRead: true } : item)));
      onUnreadUpdated();
    }

    if (n.type === 'follow') onOpenUserProfile(n.actorUsername);
    else if (n.type === 'group' && n.entityId) {
      const g = groups.find((item) => item.id === n.entityId);
      setTab('groups');
      if (g) {
        setActiveGroup({
          id: g.id,
          name: g.name,
          description: g.description,
          avatarUrl: g.avatarUrl,
          ownerId: g.ownerId,
          membersCount: g.membersCount,
        });
      } else {
        void loadGroups();
      }
    } else if (n.type === 'message') {
      setTab('messages');
      setActivePartner({ id: n.actorId, username: n.actorUsername, avatarUrl: n.actorAvatar });
    } else if (n.entityId) {
      onOpenVideoById(n.entityId);
    }
  };

  const handlePickMedia = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      setError('A csatolmány legfeljebb 25 MB lehet.');
      return;
    }
    setMediaFile(file);
    setError('');
  };

  const handleComposerTextChange = (val: string, targetType: 'dm' | 'group', targetId: string) => {
    setMessageText(val);
    if (!realtime) return;
    realtime.sendTyping(targetType, targetId, Boolean(val.trim()));
    if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
    if (val.trim()) {
      typingTimeoutRef.current = window.setTimeout(() => {
        realtime.sendTyping(targetType, targetId, false);
      }, 2200);
    }
  };

  const sendAudioBlob = async (blob: Blob, dur: number, targetType: 'dm' | 'group') => {
    const file = new File([blob], `hanguzenet_${Date.now()}.webm`, { type: blob.type || 'audio/webm' });
    const fd = new FormData();
    fd.append('content', '');
    fd.append('isVoice', 'true');
    fd.append('durationSec', String(dur));
    fd.append('media', file);
    if (replyTo) fd.append('replyToId', replyTo.id);

    setSending(true);
    try {
      if (targetType === 'dm' && activePartner) {
        const res = await apiFetch<{ message: DirectMessage }>(`/api/messages/${activePartner.id}`, {
          method: 'POST',
          body: fd,
        });
        setThread((prev) => [...prev, res.message]);
        void loadConversations();
      } else if (targetType === 'group' && activeGroup) {
        const res = await apiFetch<{ message: GroupMessageItem }>(`/api/groups/${activeGroup.id}/messages`, {
          method: 'POST',
          body: fd,
        });
        setGroupMessages((prev) => [...prev, res.message]);
        void loadGroups();
      }
      setReplyTo(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nem sikerült elküldeni a hangüzenetet.');
    } finally {
      setSending(false);
    }
  };

  const startVoiceRecording = async (targetType: 'dm' | 'group') => {
    if (isRecording) return;
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      recChunksRef.current = [];
      let sec = 0;
      setRecordingSec(0);
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) recChunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (recTimerRef.current) clearInterval(recTimerRef.current);
        const blob = new Blob(recChunksRef.current, { type: rec.mimeType || 'audio/webm' });
        if (blob.size > 200) {
          void sendAudioBlob(blob, Math.max(1, sec), targetType);
        }
        setIsRecording(false);
        setRecordingSec(0);
      };
      mediaRecorderRef.current = rec;
      rec.start();
      setIsRecording(true);
      recTimerRef.current = window.setInterval(() => {
        sec += 1;
        setRecordingSec(sec);
      }, 1000);
    } catch {
      setError('Nem érhető el a mikrofon a hangüzenet felvételéhez.');
    }
  };

  const stopVoiceRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const handleSendDirect = async (e: FormEvent) => {
    e.preventDefault();
    if (!activePartner || (!messageText.trim() && !mediaFile)) return;
    setError('');
    setSending(true);
    realtime?.sendTyping('dm', activePartner.id, false);
    try {
      const fd = new FormData();
      fd.append('content', messageText.trim());
      if (replyTo) fd.append('replyToId', replyTo.id);
      if (mediaFile) fd.append('media', mediaFile);

      const res = await apiFetch<{ message: DirectMessage }>(`/api/messages/${activePartner.id}`, {
        method: 'POST',
        body: fd,
      });
      setThread((prev) => [...prev, res.message]);
      setMessageText('');
      setMediaFile(null);
      setReplyTo(null);
      void loadConversations();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nem sikerült elküldeni az üzenetet.');
    } finally {
      setSending(false);
    }
  };

  const sendDirectSticker = async (sticker: StickerItem) => {
    if (!activePartner) return;
    setDmStickerOpen(false);
    setSending(true);
    try {
      const fd = new FormData();
      fd.append('stickerId', sticker.id);
      fd.append('content', '');
      const res = await apiFetch<{ message: DirectMessage }>(`/api/messages/${activePartner.id}`, {
        method: 'POST',
        body: fd,
      });
      setThread((prev) => [...prev, res.message]);
      void loadConversations();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nem sikerült elküldeni a matricát.');
    } finally {
      setSending(false);
    }
  };

  const sendGroupSticker = async (sticker: StickerItem) => {
    if (!activeGroup) return;
    setGroupStickerOpen(false);
    setSending(true);
    try {
      const fd = new FormData();
      fd.append('stickerId', sticker.id);
      fd.append('content', '');
      const res = await apiFetch<{ message: GroupMessageItem }>(`/api/groups/${activeGroup.id}/messages`, {
        method: 'POST',
        body: fd,
      });
      setGroupMessages((prev) => [...prev, res.message]);
      void loadGroups();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nem sikerült elküldeni a matricát.');
    } finally {
      setSending(false);
    }
  };

  const handleSendGroup = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeGroup || (!messageText.trim() && !mediaFile)) return;
    setError('');
    setSending(true);
    realtime?.sendTyping('group', activeGroup.id, false);
    try {
      const fd = new FormData();
      fd.append('content', messageText.trim());
      if (replyTo) fd.append('replyToId', replyTo.id);
      if (mediaFile) fd.append('media', mediaFile);

      const res = await apiFetch<{ message: GroupMessageItem }>(`/api/groups/${activeGroup.id}/messages`, {
        method: 'POST',
        body: fd,
      });
      setGroupMessages((prev) => [...prev, res.message]);
      setMessageText('');
      setMediaFile(null);
      setReplyTo(null);
      void loadGroups();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nem sikerült elküldeni a csoportüzenetet.');
    } finally {
      setSending(false);
    }
  };

  const handleSaveEditMessage = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingMsg || !editingMsg.text.trim()) return;
    try {
      await apiFetch(`/api/messages/${editingMsg.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ content: editingMsg.text.trim() }),
      });
      setEditingMsg(null);
      if (tab === 'messages' && activePartner) void loadThread(activePartner.id);
      if (tab === 'groups' && activeGroup) void loadGroupThread(activeGroup.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nem sikerült módosítani az üzenetet.');
    }
  };

  const handleDeleteMessage = async (msgId: string) => {
    try {
      await apiFetch(`/api/messages/${msgId}`, { method: 'DELETE' });
      if (tab === 'messages' && activePartner) void loadThread(activePartner.id);
      if (tab === 'groups' && activeGroup) void loadGroupThread(activeGroup.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nem sikerült törölni az üzenetet.');
    }
  };

  const handleForwardMessage = async (target: { targetPartnerId?: string; targetGroupId?: string }) => {
    if (!forwardingMsgId) return;
    try {
      await apiFetch(`/api/messages/${forwardingMsgId}/forward`, {
        method: 'POST',
        body: JSON.stringify(target),
      });
      setForwardingMsgId(null);
      setNotice('Üzenet továbbítva!');
      setTimeout(() => setNotice(''), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nem sikerült továbbítani az üzenetet.');
    }
  };

  const handleUpdateConversationSetting = async (
    partnerId: string,
    body: { isArchived?: boolean; isMuted?: boolean; clearHistory?: boolean }
  ) => {
    try {
      const res = await apiFetch<{ isArchived: boolean; isMuted: boolean }>(`/api/conversations/${partnerId}/settings`, {
        method: 'PUT',
        body: JSON.stringify(body),
      });
      setActivePartner((p) => (p && p.id === partnerId ? { ...p, isArchived: res.isArchived, isMuted: res.isMuted } : p));
      if (body.clearHistory) setThread([]);
      void loadConversations();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nem sikerült frissíteni a beszélgetés beállítását.');
    }
  };

  const handleReact = async (messageId: string, emoji: string) => {
    await apiFetch(`/api/messages/${messageId}/react`, {
      method: 'POST',
      body: JSON.stringify({ emoji }),
    });
    if (tab === 'messages' && activePartner) void loadThread(activePartner.id);
    if (tab === 'groups' && activeGroup) void loadGroupThread(activeGroup.id);
  };

  const handleCreateGroup = async (e: FormEvent) => {
    e.preventDefault();
    if (!newGroupName.trim()) return;
    try {
      const members = newGroupMembers
        .split(/[\s,]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await apiFetch<{ id: string }>('/api/groups', {
        method: 'POST',
        body: JSON.stringify({ name: newGroupName.trim(), memberUsernames: members }),
      });
      setNewGroupName('');
      setNewGroupMembers('');
      setShowNewGroup(false);
      await loadGroups();
      await loadGroupThread(res.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nem sikerült létrehozni a csoportot.');
    }
  };

  const handleUploadGroupAvatar = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeGroup) return;
    try {
      const fd = new FormData();
      fd.append('avatar', file);
      const res = await apiFetch<{ avatarUrl: string }>(`/api/groups/${activeGroup.id}/avatar`, {
        method: 'POST',
        body: fd,
      });
      setActiveGroup((g) => (g ? { ...g, avatarUrl: res.avatarUrl } : g));
      void loadGroups();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Csoportkép feltöltése sikertelen.');
    }
  };

  const handleAddGroupMember = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeGroup || !addMemberName.trim()) return;
    try {
      await apiFetch(`/api/groups/${activeGroup.id}/members`, {
        method: 'POST',
        body: JSON.stringify({ username: addMemberName.trim() }),
      });
      setAddMemberName('');
      void loadGroupThread(activeGroup.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nem sikerült hozzáadni a tagot.');
    }
  };

  const handleRemoveGroupMember = async (userId: string) => {
    if (!activeGroup) return;
    try {
      const res = await apiFetch<{ deletedGroup?: boolean }>(`/api/groups/${activeGroup.id}/members/${userId}`, {
        method: 'DELETE',
      });
      if (res.deletedGroup || userId === currentUser.id) {
        setActiveGroup(null);
      } else {
        void loadGroupThread(activeGroup.id);
      }
      void loadGroups();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nem sikerült eltávolítani a tagot.');
    }
  };

  // Voice rooms handlers
  const handleCreateVoiceRoom = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ id: string }>('/api/voice-rooms', {
        method: 'POST',
        body: JSON.stringify({ title: newVoiceTitle, description: newVoiceDesc, isPrivate: newVoicePrivate }),
      });
      setNewVoiceTitle('');
      setNewVoiceDesc('');
      setNewVoicePrivate(false);
      await loadVoiceRooms();
      await loadVoiceRoomDetail(res.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nem sikerült létrehozni a hangszobát.');
    }
  };

  const startVoiceRoomRecording = async () => {
    if (!activeVoiceRoom || voiceRoomRecording) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      voiceRoomChunksRef.current = [];
      voiceRoomRecStartRef.current = Date.now();
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) voiceRoomChunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const dur = Math.max(1, Math.round((Date.now() - voiceRoomRecStartRef.current) / 1000));
        const blob = new Blob(voiceRoomChunksRef.current, { type: rec.mimeType || 'audio/webm' });
        if (blob.size > 200 && activeVoiceRoom) {
          const fd = new FormData();
          fd.append('audio', new File([blob], `hangjegyzet_${Date.now()}.webm`, { type: blob.type || 'audio/webm' }));
          fd.append('durationSec', String(dur));
          fd.append('caption', voiceNoteCaption);
          try {
            await apiFetch(`/api/voice-rooms/${activeVoiceRoom.id}/notes`, { method: 'POST', body: fd });
            setVoiceNoteCaption('');
            await loadVoiceRoomDetail(activeVoiceRoom.id);
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Hangjegyzet feltöltési hiba.');
          }
        }
        setVoiceRoomRecording(false);
      };
      voiceRoomRecRef.current = rec;
      rec.start();
      setVoiceRoomRecording(true);
    } catch {
      setError('Mikrofon nem érhető el.');
    }
  };

  const stopVoiceRoomRecording = () => {
    if (voiceRoomRecRef.current && voiceRoomRecRef.current.state !== 'inactive') {
      voiceRoomRecRef.current.stop();
    }
  };

  const handleUploadVoiceRoomFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeVoiceRoom) return;
    const fd = new FormData();
    fd.append('audio', file);
    fd.append('caption', voiceNoteCaption);
    try {
      await apiFetch(`/api/voice-rooms/${activeVoiceRoom.id}/notes`, { method: 'POST', body: fd });
      setVoiceNoteCaption('');
      await loadVoiceRoomDetail(activeVoiceRoom.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Hangüzenet feltöltése sikertelen.');
    }
  };

  // Live talk room handlers
  const handleCreateLiveRoom = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ id: string }>('/api/live-rooms', {
        method: 'POST',
        body: JSON.stringify({ title: newLiveTitle, topic: newLiveTopic, isPrivate: newLivePrivate }),
      });
      setNewLiveTitle('');
      setNewLiveTopic('');
      setNewLivePrivate(false);
      await loadLiveRooms();
      await loadLiveRoomDetail(res.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nem sikerült létrehozni az élő szobát.');
    }
  };

  const getNotifIcon = (type: string) => {
    switch (type) {
      case 'follow':
        return <UserPlus className="h-4 w-4 text-sky-400" />;
      case 'like':
      case 'comment_like':
        return <Heart className="h-4 w-4 text-rose-400" />;
      case 'video_reply':
        return <Video className="h-4 w-4 text-cyan-300" />;
      case 'payment':
        return <CreditCard className="h-4 w-4 text-emerald-400" />;
      case 'coin':
        return <Coins className="h-4 w-4 text-amber-300" />;
      case 'gift':
        return <Gift className="h-4 w-4 text-amber-400" />;
      case 'news':
      case 'system':
        return <Megaphone className="h-4 w-4 text-sky-300" />;
      default:
        return <MessageCircle className="h-4 w-4 text-sky-300" />;
    }
  };

  const renderMessageContent = (m: {
    id: string;
    content: string;
    mediaUrl?: string;
    mediaType?: string;
    attachmentName?: string;
    attachmentSize?: number;
    durationSec?: number;
    replyPreview?: string | null;
    forwardedFromId?: string | null;
    editedAt?: string | null;
    isDeleted?: boolean;
  }) => {
    if (m.isDeleted) {
      return <p className="italic opacity-65 text-xs">Üzenet törölve</p>;
    }
    return (
      <>
        {m.forwardedFromId && (
          <div className="flex items-center gap-1 text-[10px] opacity-80">
            <Forward className="w-3 h-3" /> Továbbított üzenet
          </div>
        )}
        {m.replyPreview && (
          <div className="rounded-lg bg-black/15 dark:bg-black/25 px-2.5 py-1 text-[11px] opacity-85 truncate">
            Válasz: {m.replyPreview}
          </div>
        )}
        {m.mediaUrl && m.mediaType === 'sticker' && (
          <img src={m.mediaUrl} alt="Matrica" className="h-24 w-24 object-contain rounded-xl" />
        )}
        {m.mediaUrl && m.mediaType === 'image' && (
          <img src={m.mediaUrl} alt="Küldött kép" className="max-h-56 rounded-xl object-cover" />
        )}
        {m.mediaUrl && m.mediaType === 'video' && (
          <video src={m.mediaUrl} controls className="max-h-56 rounded-xl" />
        )}
        {m.mediaUrl && m.mediaType === 'audio' && (
          <div className="space-y-1">
            <audio src={m.mediaUrl} controls className="max-w-full h-9" />
            {m.durationSec ? <p className="text-[10px] opacity-75 tabular-nums">{m.durationSec} mp hangüzenet</p> : null}
          </div>
        )}
        {m.mediaUrl && m.mediaType === 'file' && (
          <a
            href={m.mediaUrl}
            target="_blank"
            rel="noopener noreferrer"
            download={m.attachmentName || true}
            className="flex items-center gap-2 rounded-xl bg-black/15 px-3 py-2 text-xs hover:underline"
          >
            <FileText className="w-4 h-4 shrink-0" />
            <span className="truncate">{m.attachmentName || 'Csatolt fájl'}</span>
            <Download className="w-3.5 h-3.5 shrink-0" />
          </a>
        )}
        {m.content && <p className="break-words">{m.content}</p>}
        {m.editedAt && <span className="text-[10px] opacity-70 italic block">(szerkesztve)</span>}
      </>
    );
  };

  const unreadNotifCount = notifications.filter((n) => !n.isRead).length;
  const isStaffUser = ['owner', 'head_admin', 'admin'].includes(currentUser.role);
  const typingPartnerName = activePartner ? realtime?.typingMap[`dm:${activePartner.id}`] : undefined;
  const typingGroupName = activeGroup ? realtime?.typingMap[`group:${activeGroup.id}`] : undefined;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 pb-24 lg:pb-10 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 rounded-xl bg-white dark:bg-[#0B172A] p-1 border border-slate-200 dark:border-slate-800 shadow-sm">
          <button
            type="button"
            onClick={() => setTab('messages')}
            className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors min-h-[42px] ${
              tab === 'messages' ? 'bg-sky-500 text-white' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            HóMessenger
          </button>
          {groupsFeatureOn && (
            <button
              type="button"
              onClick={() => setTab('groups')}
              className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors min-h-[42px] ${
                tab === 'groups' ? 'bg-sky-500 text-white' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Csoportok
            </button>
          )}
          {voiceFeatureOn && (
            <button
              type="button"
              onClick={() => setTab('voice_rooms')}
              className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors min-h-[42px] ${
                tab === 'voice_rooms' ? 'bg-sky-500 text-white' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Hangszobák
            </button>
          )}
          {callsFeatureOn && (
            <button
              type="button"
              onClick={() => setTab('live_rooms')}
              className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors min-h-[42px] ${
                tab === 'live_rooms' ? 'bg-sky-500 text-white' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Élő szobák
            </button>
          )}
          {callsFeatureOn && (
            <button
              type="button"
              onClick={() => setTab('calls')}
              className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors min-h-[42px] ${
                tab === 'calls' ? 'bg-sky-500 text-white' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Hívások
            </button>
          )}
          <button
            type="button"
            onClick={() => setTab('notifications')}
            className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors min-h-[42px] ${
              tab === 'notifications' ? 'bg-sky-500 text-white' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Értesítések ({unreadNotifCount})
          </button>
        </div>

        {tab === 'notifications' && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowNotifPrefs((s) => !s)}
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B172A] px-3.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-sky-400"
            >
              <Settings className="h-4 w-4 text-sky-500 dark:text-sky-400" />
              <span>Értesítési beállítások & Push</span>
            </button>
            {notifications.some((n) => !n.isRead) && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 text-xs font-medium text-sky-600 dark:text-sky-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <CheckCheck className="h-4 w-4" />
                <span>Összes olvasott</span>
              </button>
            )}
          </div>
        )}

        {tab === 'groups' && (
          <button
            type="button"
            onClick={() => setShowNewGroup((s) => !s)}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-sky-500 px-4 text-xs font-semibold text-white hover:bg-sky-400"
          >
            <Plus className="h-4 w-4" />
            <span>Új csoport</span>
          </button>
        )}
      </div>

      {notice && (
        <div className="rounded-2xl border border-sky-400/40 bg-sky-500/15 px-4 py-2.5 text-xs font-medium text-sky-700 dark:text-sky-100 flex justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} className="font-bold">OK</button>
        </div>
      )}

      {showNewGroup && tab === 'groups' && (
        <form onSubmit={handleCreateGroup} className="rounded-2xl border border-sky-400/30 bg-white dark:bg-[#0B172A] p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="text"
            required
            value={newGroupName}
            onChange={(e) => setNewGroupName(e.target.value)}
            placeholder="Csoport neve (pl. Téli Túrázók)"
            className="h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 text-sm text-slate-900 dark:text-white focus:border-sky-400 focus:outline-none"
          />
          <input
            type="text"
            value={newGroupMembers}
            onChange={(e) => setNewGroupMembers(e.target.value)}
            placeholder="Tagok felhasználónevei (vesszővel elválasztva)"
            className="h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 text-sm text-slate-900 dark:text-white focus:border-sky-400 focus:outline-none"
          />
          <button type="submit" className="h-11 rounded-xl bg-sky-500 text-white font-semibold text-sm hover:bg-sky-400">
            Csoport létrehozása
          </button>
        </form>
      )}

      {lockMessages && !isStaffUser && (
        <div className="flex items-center gap-2 rounded-2xl border border-amber-400/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
          <Lock className="h-4 w-4 shrink-0" />
          <span>Vészhelyzeti zár: az új üzenetek küldése ideiglenesen le van tiltva.</span>
        </div>
      )}

      {/* ==================== NOTIFICATIONS ==================== */}
      {tab === 'notifications' && (
        <div className="space-y-5">
          {showNotifPrefs && (
            <div className="rounded-3xl border border-sky-400/30 bg-white dark:bg-[#0B172A]/95 p-5 space-y-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <BellRing className="h-5 w-5 text-sky-500 dark:text-sky-400" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">Értesítési kategóriák és Web Push</h3>
                </div>
                <span className="text-xs text-sky-600 dark:text-sky-300 font-mono tabular-nums">
                  Aktív Push eszközök: {pushSubsCount}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                {[
                  { key: 'followers' as const, label: 'Új követők' },
                  { key: 'messages' as const, label: 'Privát és csoportos üzenetek' },
                  { key: 'comments' as const, label: 'Kommentek és kedvelések' },
                  { key: 'gifts' as const, label: 'Ajándékok és HóCoin átadás' },
                  { key: 'payments' as const, label: 'HóCoin vásárlások és egyenleg' },
                  { key: 'announcements' as const, label: 'Hivatalos közlemények és hírek' },
                  { key: 'pushEnabled' as const, label: 'Push értesítések fogadása' },
                ].map((item) => (
                  <label
                    key={item.key}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/75 px-3.5 py-2.5 cursor-pointer"
                  >
                    <span className="text-slate-700 dark:text-slate-200">{item.label}</span>
                    <input
                      type="checkbox"
                      checked={notifPrefs[item.key]}
                      onChange={() => handleToggleNotifPref(item.key)}
                      className="h-4 w-4 accent-sky-500"
                    />
                  </label>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  disabled={pushBusy}
                  onClick={handleEnablePush}
                  className="h-10 rounded-xl bg-sky-500 px-4 text-xs font-bold text-white hover:bg-sky-400 disabled:opacity-50"
                >
                  {pushBusy ? 'Folyamatban...' : 'Push értesítések aktiválása'}
                </button>
                {pushSubsCount > 0 && (
                  <button
                    type="button"
                    disabled={pushBusy}
                    onClick={handleDisablePush}
                    className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 px-4 text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Push leállítása
                  </button>
                )}
                {pushStatusMsg && <span className="text-xs text-sky-600 dark:text-sky-200">{pushStatusMsg}</span>}
              </div>
            </div>
          )}

          {myWarnings.length > 0 && (
            <div className="rounded-3xl border border-rose-500/35 bg-rose-500/10 p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-rose-700 dark:text-rose-200">
                <AlertTriangle className="h-4 w-4 text-rose-500 dark:text-rose-400" />
                <span>Moderátori figyelmeztetések ({myWarnings.length})</span>
              </div>
              <div className="space-y-2">
                {myWarnings.map((w) => (
                  <div key={w.id} className="rounded-xl border border-rose-500/30 bg-white/80 dark:bg-slate-950/60 px-4 py-3 text-xs space-y-1">
                    <div className="flex items-center justify-between text-rose-600 dark:text-rose-300 font-semibold">
                      <span>Kiállította: @{w.issuerUsername} · Szint: {w.severity}</span>
                      <span>{formatHuDate(w.createdAt)}</span>
                    </div>
                    <p className="text-slate-800 dark:text-slate-100">{w.reason}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {systemMessages.length > 0 && (
            <div className="rounded-3xl border border-sky-400/30 bg-white dark:bg-[#0B172A]/95 p-5 space-y-3 shadow-sm">
              <div className="flex items-center gap-2 text-sm font-bold text-sky-700 dark:text-sky-200">
                <Megaphone className="h-4 w-4 text-sky-500 dark:text-sky-400" />
                <span>Hivatalos rendszerüzenetek ({systemMessages.length})</span>
              </div>
              <div className="space-y-2.5">
                {systemMessages.map((sm) => (
                  <div key={sm.id} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 p-4 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                        {sm.title}
                        <UserIdentityBadges role={sm.senderRole} compact />
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        @{sm.senderUsername} · {formatHuDate(sm.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">{sm.body}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B172A]/85 divide-y divide-slate-200 dark:divide-slate-800/80 overflow-hidden shadow-sm">
            {notifications.length === 0 ? (
              <div className="py-16 text-center space-y-2">
                <Bell className="mx-auto h-8 w-8 text-slate-500 dark:text-slate-400" />
                <p className="text-sm font-medium text-slate-500 dark:text-slate-300">Még nincsenek értesítéseid</p>
              </div>
            ) : (
              notifications.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => handleNotificationClick(n)}
                  className={`flex w-full items-center gap-3.5 px-5 py-4 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-900/70 ${
                    !n.isRead ? 'bg-sky-500/8' : ''
                  }`}
                >
                  <AvatarWithFrame username={n.actorUsername} avatarUrl={n.actorAvatar} size="md" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-slate-900 dark:text-slate-100">{n.message}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{formatHuDate(n.createdAt)}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {getNotifIcon(n.type)}
                    {!n.isRead && <span className="text-[11px] font-semibold text-sky-500 dark:text-sky-400">Új</span>}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {/* ==================== DIRECT MESSAGES ==================== */}
      {tab === 'messages' && (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 min-h-[560px]">
          <div className="md:col-span-4 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B172A]/90 overflow-hidden flex flex-col shadow-sm">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300">
                <span>{showArchived ? 'Archivált beszélgetések' : 'Privát beszélgetések'}</span>
                <button
                  type="button"
                  onClick={() => setShowArchived((a) => !a)}
                  className="text-[11px] text-sky-600 dark:text-sky-400 hover:underline flex items-center gap-1"
                >
                  <Archive className="w-3.5 h-3.5" />
                  {showArchived ? 'Aktívak' : 'Archívum'}
                </button>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={contactSearch}
                  onChange={(e) => setContactSearch(e.target.value)}
                  placeholder="Keresés név alapján..."
                  className="w-full h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 pl-8 pr-3 text-xs text-slate-900 dark:text-white outline-none focus:border-sky-400"
                />
              </div>
            </div>

            {contactSearch.trim() ? (
              <div className="flex-1 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800/70">
                {contacts.length === 0 ? (
                  <p className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">Nincs találat.</p>
                ) : (
                  contacts.map((ct) => {
                    const isOnline = ct.isOnline || Boolean(realtime?.onlineUserIds.has(ct.id));
                    return (
                      <button
                        key={ct.id}
                        type="button"
                        onClick={() => {
                          setContactSearch('');
                          onClearInitialPartner();
                          setActivePartner({
                            id: ct.id,
                            username: ct.username,
                            avatarUrl: ct.avatarUrl,
                            equippedFrame: ct.equippedFrame,
                            isOnline,
                          });
                        }}
                        className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-900/70"
                      >
                        <AvatarWithFrame
                          username={ct.username}
                          avatarUrl={ct.avatarUrl}
                          frameId={ct.equippedFrame}
                          isOnline={isOnline}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-slate-900 dark:text-white truncate">@{ct.username}</p>
                          <p className="text-[11px] text-slate-500">{ct.isFriend ? 'HóBarát' : 'Közösségi tag'}</p>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800/70">
                {conversations.length === 0 && !activePartner ? (
                  <p className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    Még nincs beszélgetésed itt. Keress rá bárkire fenn, vagy írj a profiljáról!
                  </p>
                ) : (
                  conversations.map((c) => {
                    const isOnline = c.isOnline || Boolean(realtime?.onlineUserIds.has(c.partnerId));
                    return (
                      <button
                        key={c.partnerId}
                        type="button"
                        onClick={() => {
                          onClearInitialPartner();
                          setActivePartner({
                            id: c.partnerId,
                            username: c.partnerUsername,
                            avatarUrl: c.partnerAvatar,
                            equippedFrame: c.partnerFrame,
                            isOnline,
                            isArchived: c.isArchived,
                            isMuted: c.isMuted,
                          });
                        }}
                        className={`flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-900/70 transition-colors ${
                          activePartner?.id === c.partnerId ? 'bg-sky-500/15' : ''
                        }`}
                      >
                        <AvatarWithFrame
                          username={c.partnerUsername}
                          avatarUrl={c.partnerAvatar}
                          frameId={c.partnerFrame}
                          isOnline={isOnline}
                          size="md"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-slate-900 dark:text-white truncate flex items-center gap-1">
                              @{c.partnerUsername}
                              {c.isMuted && <BellOff className="w-3 h-3 text-slate-500 dark:text-slate-400" />}
                            </span>
                            {c.unreadCount > 0 && (
                              <span className="font-mono text-[11px] font-bold text-sky-500 dark:text-sky-400 tabular-nums">
                                {c.unreadCount} új
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">{c.lastMessage}</p>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>

          <div className="md:col-span-8 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B172A]/90 flex flex-col overflow-hidden min-h-[460px] shadow-sm">
            {activePartner ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 border-b border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => onOpenUserProfile(activePartner.username)}
                    className="flex items-center gap-3 hover:text-sky-500 transition-colors"
                  >
                    <AvatarWithFrame
                      username={activePartner.username}
                      avatarUrl={activePartner.avatarUrl}
                      frameId={activePartner.equippedFrame}
                      isOnline={activePartner.isOnline || Boolean(realtime?.onlineUserIds.has(activePartner.id))}
                      size="sm"
                    />
                    <div className="text-left">
                      <span className="font-display text-sm font-bold text-slate-900 dark:text-white block">
                        @{activePartner.username}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {typingPartnerName
                          ? `${typingPartnerName} éppen ír...`
                          : activePartner.isOnline || realtime?.onlineUserIds.has(activePartner.id)
                            ? 'Elérhető most'
                            : 'Offline'}
                      </span>
                    </div>
                  </button>

                  <div className="flex items-center gap-1.5">
                    {callsFeatureOn && realtime && (
                      <>
                        <button
                          type="button"
                          onClick={() => realtime.initiateCall(activePartner, 'audio')}
                          title="Hanghívás"
                          className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-sky-600 dark:text-sky-300 hover:bg-sky-500/15"
                        >
                          <Phone className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => realtime.initiateCall(activePartner, 'video')}
                          title="Videóhívás"
                          className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-sky-600 dark:text-sky-300 hover:bg-sky-500/15"
                        >
                          <Video className="w-4 h-4" />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateConversationSetting(activePartner.id, { isMuted: !activePartner.isMuted })
                      }
                      title={activePartner.isMuted ? 'Értesítések bekapcsolása' : 'Beszélgetés némítása'}
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      {activePartner.isMuted ? <BellOff className="w-4 h-4 text-amber-500" /> : <Bell className="w-4 h-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateConversationSetting(activePartner.id, { isArchived: !activePartner.isArchived })
                      }
                      title={activePartner.isArchived ? 'Kivétel az archívumból' : 'Beszélgetés archiválása'}
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Archive className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUpdateConversationSetting(activePartner.id, { clearHistory: true })}
                      title="Előzmények törlése nálam"
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-rose-500 hover:bg-rose-500/10"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-4 space-y-3 max-h-[420px]">
                  {thread.map((m) => {
                    const mine = m.senderId === currentUser.id;
                    return (
                      <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                        <div
                          className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm space-y-1.5 ${
                            mine
                              ? 'bg-sky-500 text-white font-medium'
                              : 'bg-slate-100 dark:bg-slate-800/90 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {renderMessageContent(m)}
                          <div className="flex items-center justify-between gap-3 text-[10px] opacity-75">
                            <span>{formatHuDate(m.createdAt)}</span>
                            {mine && (
                              <span>{m.isRead ? 'Olvasva' : m.deliveredAt ? 'Kézbesítve' : 'Elküldve'}</span>
                            )}
                          </div>
                        </div>

                        {!m.isDeleted && (
                          <div className="flex flex-wrap items-center gap-1.5 mt-1">
                            {(m.reactions ?? []).map((r) => (
                              <button
                                key={r.emoji}
                                type="button"
                                onClick={() => handleReact(m.id, r.emoji)}
                                className={`rounded-lg px-1.5 py-0.5 text-[11px] border ${
                                  r.byMe
                                    ? 'border-sky-400 bg-sky-500/20 text-sky-900 dark:text-white'
                                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                {r.emoji} {r.count}
                              </button>
                            ))}
                            <div className="flex items-center gap-0.5 opacity-60 hover:opacity-100">
                              {REACTION_EMOJIS.map((em) => (
                                <button
                                  key={em}
                                  type="button"
                                  onClick={() => handleReact(m.id, em)}
                                  className="px-1 text-xs hover:scale-125 transition-transform"
                                >
                                  {em}
                                </button>
                              ))}
                              <button
                                type="button"
                                onClick={() => setReplyTo({ id: m.id, preview: m.content || 'Média' })}
                                className="ml-1 text-[11px] text-sky-600 dark:text-sky-300 hover:underline inline-flex items-center gap-0.5"
                              >
                                <CornerDownRight className="h-3 w-3" /> Válasz
                              </button>
                              <button
                                type="button"
                                onClick={() => setForwardingMsgId(m.id)}
                                className="ml-1 text-[11px] text-slate-500 dark:text-slate-300 hover:underline inline-flex items-center gap-0.5"
                              >
                                <Forward className="h-3 w-3" /> Továbbítás
                              </button>
                              {mine && m.content && (
                                <button
                                  type="button"
                                  onClick={() => setEditingMsg({ id: m.id, text: m.content })}
                                  className="ml-1 text-[11px] text-slate-500 dark:text-slate-300 hover:underline inline-flex items-center gap-0.5"
                                >
                                  <Edit2 className="h-3 w-3" /> Szerk.
                                </button>
                              )}
                              {mine && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteMessage(m.id)}
                                  className="ml-1 text-[11px] text-rose-500 hover:underline inline-flex items-center gap-0.5"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              )}
                              {!mine && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setReportTarget({
                                      targetType: 'message',
                                      targetId: m.id,
                                      targetLabel: `@${activePartner.username} üzenete`,
                                    })
                                  }
                                  className="ml-1 text-[11px] text-amber-500 hover:underline inline-flex items-center gap-0.5"
                                  title="Üzenet jelentése"
                                >
                                  <Flag className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                  <div ref={bottomRef} />
                </div>

                {error && (
                  <div className="mx-4 mb-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-200">
                    {error}
                  </div>
                )}

                {editingMsg && (
                  <form onSubmit={handleSaveEditMessage} className="mx-4 mb-2 flex items-center gap-2 rounded-xl border border-sky-400/40 bg-sky-500/10 px-3 py-2">
                    <input
                      type="text"
                      value={editingMsg.text}
                      onChange={(e) => setEditingMsg({ ...editingMsg, text: e.target.value })}
                      className="flex-1 bg-transparent text-xs outline-none"
                    />
                    <button type="submit" className="text-xs font-bold text-sky-600 dark:text-sky-300">Mentés</button>
                    <button type="button" onClick={() => setEditingMsg(null)} className="text-xs text-slate-500 dark:text-slate-400">Mégse</button>
                  </form>
                )}

                {replyTo && (
                  <div className="mx-4 mb-2 flex items-center justify-between rounded-xl bg-slate-100 dark:bg-slate-900 px-3 py-1.5 text-xs text-sky-600 dark:text-sky-300">
                    <span className="truncate">Válasz erre: {replyTo.preview}</span>
                    <button type="button" onClick={() => setReplyTo(null)} className="text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-white">
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                {mediaFile && (
                  <div className="mx-4 mb-2 flex items-center justify-between rounded-xl bg-slate-100 dark:bg-slate-900 px-3 py-1.5 text-xs text-sky-700 dark:text-sky-200">
                    <span className="truncate">Csatolmány: {mediaFile.name}</span>
                    <button type="button" onClick={() => setMediaFile(null)} className="text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-white">
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                <div className="relative">
                  {dmStickerOpen && (
                    <div className="absolute bottom-16 left-4 z-50">
                      <StickerPickerPopover onSelect={(st) => void sendDirectSticker(st)} onClose={() => setDmStickerOpen(false)} />
                    </div>
                  )}
                <form onSubmit={handleSendDirect} className="p-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDmStickerOpen((v) => !v)}
                    title="Matrica küldése"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sky-500 dark:text-sky-400 hover:border-sky-400"
                  >
                    <Smile className="h-5 w-5" />
                  </button>
                  <label
                    title="Kép, videó vagy fájl csatolása"
                    className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sky-500 dark:text-sky-400 hover:border-sky-400"
                  >
                    <Paperclip className="h-5 w-5" />
                    <input
                      type="file"
                      accept="image/*,video/mp4,video/webm,audio/*,.pdf,.txt,.zip,.doc,.docx,.xls,.xlsx"
                      onChange={handlePickMedia}
                      className="hidden"
                    />
                  </label>
                  {voiceFeatureOn && (
                    <button
                      type="button"
                      onClick={() => (isRecording ? stopVoiceRecording() : void startVoiceRecording('dm'))}
                      title={isRecording ? 'Felvétel leállítása és küldése' : 'Hangüzenet felvétele'}
                      className={`flex h-11 px-3 shrink-0 items-center justify-center gap-1.5 rounded-xl border text-xs font-bold ${
                        isRecording
                          ? 'border-rose-500 bg-rose-500 text-white animate-pulse'
                          : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sky-500 dark:text-sky-400'
                      }`}
                    >
                      {isRecording ? (
                        <>
                          <Square className="h-4 w-4" />
                          <span className="tabular-nums">{recordingSec}mp</span>
                        </>
                      ) : (
                        <Mic className="h-5 w-5" />
                      )}
                    </button>
                  )}
                  <input
                    type="text"
                    value={messageText}
                    onChange={(e) => handleComposerTextChange(e.target.value, 'dm', activePartner.id)}
                    maxLength={2000}
                    placeholder="Írj üzenetet a HóMessengerben..."
                    className="flex-1 h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-4 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={sending || (!messageText.trim() && !mediaFile)}
                    aria-label="Küldés"
                    className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-500 text-white hover:bg-sky-400 disabled:opacity-50"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </form>
                </div>
              </>
            ) : (
              <div className="flex flex-1 items-center justify-center p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                Válassz beszélgetést vagy keress rá bárkire a bal oldalon!
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== GROUPS ==================== */}
      {tab === 'groups' && (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 min-h-[540px]">
          <div className="md:col-span-4 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B172A]/90 overflow-hidden flex flex-col shadow-sm">
            <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-2">
              <Users className="h-4 w-4 text-sky-500 dark:text-sky-400" />
              <span>Csoportos beszélgetések</span>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800/70">
              {groups.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  Még nincs csoportod. Hozz létre egyet az „Új csoport” gombbal!
                </p>
              ) : (
                groups.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => void loadGroupThread(g.id)}
                    className={`w-full px-4 py-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-900/70 transition-colors flex items-center gap-3 ${
                      activeGroup?.id === g.id ? 'bg-sky-500/15' : ''
                    }`}
                  >
                    <AvatarWithFrame avatarUrl={g.avatarUrl} username={g.name} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">{g.name}</span>
                        <span className="text-[11px] font-mono text-sky-600 dark:text-sky-300 shrink-0 tabular-nums">
                          {g.membersCount} tag
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">{g.lastMessage}</p>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="md:col-span-8 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B172A]/90 flex flex-col overflow-hidden min-h-[440px] shadow-sm">
            {activeGroup ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                  <div className="flex items-center gap-3">
                    <label className="cursor-pointer relative group" title="Csoportkép feltöltése">
                      <AvatarWithFrame avatarUrl={activeGroup.avatarUrl} username={activeGroup.name} size="sm" />
                      <input type="file" accept="image/*" onChange={handleUploadGroupAvatar} className="hidden" />
                    </label>
                    <div>
                      <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">{activeGroup.name}</h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {typingGroupName ? `${typingGroupName} ír...` : `${activeGroup.membersCount} résztvevő`}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowGroupMembers((s) => !s)}
                      className="h-9 rounded-xl border border-slate-200 dark:border-slate-700 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      Tagok ({groupMembers.length})
                    </button>
                    <form onSubmit={handleAddGroupMember} className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={addMemberName}
                        onChange={(e) => setAddMemberName(e.target.value)}
                        placeholder="@felhasználó"
                        className="h-9 w-36 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs text-slate-900 dark:text-white focus:border-sky-400 focus:outline-none"
                      />
                      <button type="submit" className="h-9 rounded-xl bg-sky-500 px-3 text-xs font-semibold text-white">
                        Hozzáad
                      </button>
                    </form>
                  </div>
                </div>

                {showGroupMembers && (
                  <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 space-y-2">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Csoport tagjai</p>
                    <div className="flex flex-wrap gap-2">
                      {groupMembers.map((gm) => (
                        <div
                          key={gm.id}
                          className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B172A] px-2.5 py-1.5 text-xs"
                        >
                          <span className={`w-2 h-2 rounded-full ${gm.isOnline ? 'bg-emerald-400' : 'bg-slate-400'}`} />
                          <span className="font-semibold">@{gm.username}</span>
                          {gm.role === 'owner' && <span className="text-[10px] text-amber-500 font-bold">Tulaj</span>}
                          {(activeGroup.ownerId === currentUser.id || gm.id === currentUser.id) && (
                            <button
                              type="button"
                              onClick={() => handleRemoveGroupMember(gm.id)}
                              title={gm.id === currentUser.id ? 'Kilépés a csoportból' : 'Tag eltávolítása'}
                              className="text-rose-500 hover:text-rose-400"
                            >
                              <UserMinus className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex-1 overflow-y-auto p-4 space-y-3 max-h-[400px]">
                  {groupMessages.map((m) => {
                    const mine = m.senderId === currentUser.id;
                    return (
                      <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                        {!mine && (
                          <span className="text-[11px] text-sky-600 dark:text-sky-300 font-semibold mb-1">
                            @{m.senderUsername}
                          </span>
                        )}
                        <div
                          className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm space-y-1.5 ${
                            mine
                              ? 'bg-sky-500 text-white font-medium'
                              : 'bg-slate-100 dark:bg-slate-800/90 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {renderMessageContent(m)}
                          <p className="text-[10px] opacity-75">{formatHuDate(m.createdAt)}</p>
                        </div>
                        {!m.isDeleted && (
                          <div className="flex items-center gap-2 mt-1 text-[11px] text-slate-500">
                            <button
                              type="button"
                              onClick={() => setReplyTo({ id: m.id, preview: m.content || 'Média' })}
                              className="hover:text-sky-500"
                            >
                              Válasz
                            </button>
                            <button type="button" onClick={() => setForwardingMsgId(m.id)} className="hover:text-sky-500">
                              Továbbítás
                            </button>
                            {mine && (
                              <button type="button" onClick={() => handleDeleteMessage(m.id)} className="text-rose-500">
                                Törlés
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  <div ref={bottomRef} />
                </div>

                {replyTo && (
                  <div className="mx-4 mb-2 flex items-center justify-between rounded-xl bg-slate-100 dark:bg-slate-900 px-3 py-1.5 text-xs text-sky-600 dark:text-sky-300">
                    <span className="truncate">Válasz erre: {replyTo.preview}</span>
                    <button type="button" onClick={() => setReplyTo(null)}>
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                {mediaFile && (
                  <div className="mx-4 mb-2 flex items-center justify-between rounded-xl bg-slate-100 dark:bg-slate-900 px-3 py-1.5 text-xs text-sky-600 dark:text-sky-200">
                    <span className="truncate">Csatolmány: {mediaFile.name}</span>
                    <button type="button" onClick={() => setMediaFile(null)}>
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                <div className="relative">
                  {groupStickerOpen && (
                    <div className="absolute bottom-16 left-4 z-50">
                      <StickerPickerPopover onSelect={(st) => void sendGroupSticker(st)} onClose={() => setGroupStickerOpen(false)} />
                    </div>
                  )}
                <form onSubmit={handleSendGroup} className="p-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setGroupStickerOpen((v) => !v)}
                    title="Matrica küldése"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sky-500 dark:text-sky-400 hover:border-sky-400"
                  >
                    <Smile className="h-5 w-5" />
                  </button>
                  <label className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sky-500 dark:text-sky-400 hover:border-sky-400">
                    <ImagePlus className="h-5 w-5" />
                    <input
                      type="file"
                      accept="image/*,video/mp4,video/webm,audio/*,.pdf,.txt,.zip"
                      onChange={handlePickMedia}
                      className="hidden"
                    />
                  </label>
                  {voiceFeatureOn && (
                    <button
                      type="button"
                      onClick={() => (isRecording ? stopVoiceRecording() : void startVoiceRecording('group'))}
                      className={`flex h-11 px-3 shrink-0 items-center justify-center gap-1 rounded-xl border text-xs font-bold ${
                        isRecording
                          ? 'border-rose-500 bg-rose-500 text-white animate-pulse'
                          : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sky-500'
                      }`}
                    >
                      {isRecording ? <Square className="h-4 w-4" /> : <Mic className="h-5 w-5" />}
                    </button>
                  )}
                  <input
                    type="text"
                    value={messageText}
                    onChange={(e) => handleComposerTextChange(e.target.value, 'group', activeGroup.id)}
                    placeholder="Üzenet a csoportnak..."
                    className="flex-1 h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-4 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-sky-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={sending || (!messageText.trim() && !mediaFile)}
                    className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-500 text-white hover:bg-sky-400 disabled:opacity-50"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </form>
                </div>
              </>
            ) : (
              <div className="flex flex-1 items-center justify-center p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                Válassz ki egy csoportot vagy hozz létre újat!
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== HANGÜZENET-SZOBÁK ==================== */}
      {tab === 'voice_rooms' && (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-5 space-y-4">
            <form
              onSubmit={handleCreateVoiceRoom}
              className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B172A]/90 p-5 space-y-3 shadow-sm"
            >
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Mic className="w-4 h-4 text-sky-500" /> Új hangüzenet-szoba nyitása
              </h3>
              <input
                type="text"
                required
                value={newVoiceTitle}
                onChange={(e) => setNewVoiceTitle(e.target.value)}
                placeholder="Szoba címe (pl. Esti téli sztorik)"
                className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs"
              />
              <input
                type="text"
                value={newVoiceDesc}
                onChange={(e) => setNewVoiceDesc(e.target.value)}
                placeholder="Rövid leírás..."
                className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs"
              />
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={newVoicePrivate}
                  onChange={(e) => setNewVoicePrivate(e.target.checked)}
                  className="w-4 h-4 accent-sky-500"
                />
                <span>Zárt, meghívásos szoba</span>
              </label>
              <button type="submit" className="w-full h-10 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-bold">
                Hangszoba létrehozása
              </button>
            </form>

            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B172A]/90 divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden shadow-sm">
              {voiceRooms.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-500">Még nincs aktív hangüzenet-szoba.</p>
              ) : (
                voiceRooms.map((vr) => (
                  <button
                    key={vr.id}
                    type="button"
                    onClick={() => void loadVoiceRoomDetail(vr.id)}
                    className={`w-full p-4 text-left hover:bg-slate-50 dark:hover:bg-slate-900/60 transition-colors ${
                      activeVoiceRoom?.id === vr.id ? 'bg-sky-500/15' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900 dark:text-white truncate">{vr.title}</span>
                      {vr.isPrivate && <Lock className="w-3.5 h-3.5 text-amber-500 shrink-0" />}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">{vr.description}</p>
                    <p className="text-[11px] text-sky-600 dark:text-sky-300 mt-1 tabular-nums">
                      @{vr.creatorUsername} · {vr.notesCount} hangüzenet · {vr.membersCount} tag
                    </p>
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="md:col-span-7 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B172A]/90 p-5 space-y-4 shadow-sm">
            {activeVoiceRoom ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
                  <div>
                    <h3 className="font-display text-lg font-bold">{activeVoiceRoom.title}</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Házigazda: @{activeVoiceRoom.creatorUsername} {activeVoiceRoom.isPrivate ? '· Zárt szoba' : '· Nyilvános'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setReportTarget({
                          targetType: 'voice_room',
                          targetId: activeVoiceRoom.id,
                          targetLabel: `Hangszoba: ${activeVoiceRoom.title}`,
                        })
                      }
                      className="h-9 px-3 rounded-xl border border-rose-400/40 text-rose-500 text-xs font-semibold"
                    >
                      Jelentés
                    </button>
                    {activeVoiceRoom.isHost && (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/voice-rooms/${activeVoiceRoom.id}/moderate`, {
                            method: 'POST',
                            body: JSON.stringify({ action: 'close' }),
                          });
                          setActiveVoiceRoom(null);
                          void loadVoiceRooms();
                        }}
                        className="h-9 px-3 rounded-xl bg-rose-500 text-white text-xs font-bold"
                      >
                        Szoba lezárása
                      </button>
                    )}
                  </div>
                </div>

                {activeVoiceRoom.isHost && (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={voiceInviteUser}
                      onChange={(e) => setVoiceInviteUser(e.target.value)}
                      placeholder="@felhasználó meghívása..."
                      className="h-9 flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        if (!voiceInviteUser.trim()) return;
                        await apiFetch(`/api/voice-rooms/${activeVoiceRoom.id}/invite`, {
                          method: 'POST',
                          body: JSON.stringify({ username: voiceInviteUser.trim() }),
                        });
                        setVoiceInviteUser('');
                        void loadVoiceRoomDetail(activeVoiceRoom.id);
                      }}
                      className="h-9 px-4 rounded-xl bg-sky-500 text-white text-xs font-bold"
                    >
                      Meghívás
                    </button>
                  </div>
                )}

                {!activeVoiceRoom.selfMuted && (
                  <div className="rounded-2xl border border-sky-400/25 bg-sky-500/5 p-3.5 space-y-2.5">
                    <input
                      type="text"
                      value={voiceNoteCaption}
                      onChange={(e) => setVoiceNoteCaption(e.target.value)}
                      placeholder="Rövid felirat a hangüzenetedhez (opcionális)..."
                      className="w-full h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => (voiceRoomRecording ? stopVoiceRoomRecording() : void startVoiceRoomRecording())}
                        className={`h-10 px-4 rounded-xl text-xs font-bold flex items-center gap-2 ${
                          voiceRoomRecording ? 'bg-rose-500 text-white animate-pulse' : 'bg-sky-500 text-white'
                        }`}
                      >
                        {voiceRoomRecording ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                        {voiceRoomRecording ? 'Felvétel leállítása és küldése' : 'Hangjegyzet felvétele'}
                      </button>
                      <label className="h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-2 cursor-pointer">
                        <Paperclip className="w-4 h-4" /> Hangfájl feltöltése
                        <input type="file" accept="audio/*" onChange={handleUploadVoiceRoomFile} className="hidden" />
                      </label>
                    </div>
                  </div>
                )}

                <div className="space-y-2.5 max-h-[340px] overflow-y-auto">
                  {voiceRoomNotes.map((n) => (
                    <div
                      key={n.id}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold">@{n.authorUsername}</span>
                        <div className="flex items-center gap-2 text-slate-500">
                          <span>{formatHuDate(n.createdAt)}</span>
                          {(n.userId === currentUser.id || activeVoiceRoom.isHost) && (
                            <button
                              type="button"
                              onClick={async () => {
                                await apiFetch(`/api/voice-rooms/${activeVoiceRoom.id}/notes/${n.id}`, {
                                  method: 'DELETE',
                                });
                                void loadVoiceRoomDetail(activeVoiceRoom.id);
                              }}
                              className="text-rose-500"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      {n.caption && <p className="text-xs text-slate-700 dark:text-slate-300">{n.caption}</p>}
                      <audio src={n.audioUrl} controls className="w-full h-9" />
                    </div>
                  ))}
                </div>

                {activeVoiceRoom.isHost && voiceRoomMembers.length > 0 && (
                  <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-2">
                    <p className="text-[11px] font-bold uppercase text-slate-500">Résztvevők moderálása</p>
                    <div className="flex flex-wrap gap-2">
                      {voiceRoomMembers.map((m) => (
                        <div key={m.userId} className="rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs flex items-center gap-2">
                          <span>@{m.username}</span>
                          {m.userId !== activeVoiceRoom.creatorId && (
                            <>
                              <button
                                type="button"
                                onClick={async () => {
                                  await apiFetch(`/api/voice-rooms/${activeVoiceRoom.id}/moderate`, {
                                    method: 'POST',
                                    body: JSON.stringify({ action: m.isMuted ? 'unmute' : 'mute', targetUserId: m.userId }),
                                  });
                                  void loadVoiceRoomDetail(activeVoiceRoom.id);
                                }}
                                className="text-amber-500 font-bold"
                              >
                                {m.isMuted ? 'Feloldás' : 'Némít'}
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  await apiFetch(`/api/voice-rooms/${activeVoiceRoom.id}/moderate`, {
                                    method: 'POST',
                                    body: JSON.stringify({ action: 'ban', targetUserId: m.userId }),
                                  });
                                  void loadVoiceRoomDetail(activeVoiceRoom.id);
                                }}
                                className="text-rose-500 font-bold"
                              >
                                Kitilt
                              </button>
                            </>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="py-20 text-center text-xs text-slate-500">
                Válassz ki egy hangüzenet-szobát vagy nyiss egy újat!
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== ÉLŐ BESZÉLGETŐSZOBÁK (LIVE WEBRTC AUDIO) ==================== */}
      {tab === 'live_rooms' && (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-5 space-y-4">
            <form
              onSubmit={handleCreateLiveRoom}
              className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B172A]/90 p-5 space-y-3 shadow-sm"
            >
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Radio className="w-4 h-4 text-rose-500" /> Élő beszélgetőszoba indítása
              </h3>
              <input
                type="text"
                required
                value={newLiveTitle}
                onChange={(e) => setNewLiveTitle(e.target.value)}
                placeholder="Szoba címe"
                className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs"
              />
              <input
                type="text"
                value={newLiveTopic}
                onChange={(e) => setNewLiveTopic(e.target.value)}
                placeholder="Beszélgetés témája..."
                className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs"
              />
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={newLivePrivate}
                  onChange={(e) => setNewLivePrivate(e.target.checked)}
                  className="w-4 h-4 accent-sky-500"
                />
                <span>Privát (csak meghívottaknak)</span>
              </label>
              <button type="submit" className="w-full h-10 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-bold">
                Élő szoba indítása
              </button>
            </form>

            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B172A]/90 divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden shadow-sm">
              {liveRooms.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-500">Jelenleg nincs aktív élő szoba.</p>
              ) : (
                liveRooms.map((lr) => (
                  <button
                    key={lr.id}
                    type="button"
                    onClick={() => void loadLiveRoomDetail(lr.id)}
                    className={`w-full p-4 text-left hover:bg-slate-50 dark:hover:bg-slate-900/60 transition-colors ${
                      activeLiveRoom?.id === lr.id ? 'bg-sky-500/15' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold truncate">{lr.title}</span>
                      <span className="text-[11px] font-bold text-rose-500 shrink-0">ÉLŐ</span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">{lr.topic}</p>
                    <p className="text-[11px] text-sky-600 dark:text-sky-300 mt-1 tabular-nums">
                      Házigazda: @{lr.hostUsername} · {lr.participantsCount}/{lr.maxParticipants} fő
                    </p>
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="md:col-span-7 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B172A]/90 p-5 space-y-4 shadow-sm">
            {realtime?.liveRoomError && (
              <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-3 text-xs flex justify-between">
                <span>{realtime.liveRoomError}</span>
                <button type="button" onClick={realtime.clearLiveRoomError} className="font-bold">OK</button>
              </div>
            )}

            {activeLiveRoom ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
                  <div>
                    <h3 className="font-display text-lg font-bold">{activeLiveRoom.title}</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {activeLiveRoom.topic || 'Élő közösségi beszélgetés'} · @{activeLiveRoom.hostUsername}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {realtime && (
                      realtime.liveRoomId === activeLiveRoom.id ? (
                        <>
                          <button
                            type="button"
                            onClick={realtime.toggleLiveRoomMute}
                            className={`h-10 px-4 rounded-xl text-xs font-bold flex items-center gap-1.5 ${
                              realtime.liveRoomMicMuted ? 'bg-amber-500 text-white' : 'bg-emerald-500 text-white'
                            }`}
                          >
                            {realtime.liveRoomMicMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                            {realtime.liveRoomMicMuted ? 'Némítva' : 'Mikrofon aktív'}
                          </button>
                          <button
                            type="button"
                            onClick={realtime.leaveLiveRoom}
                            className="h-10 px-4 rounded-xl border border-rose-400/40 text-rose-500 text-xs font-bold"
                          >
                            Kilépés a hangból
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void realtime.joinLiveRoom(activeLiveRoom.id)}
                          className="h-10 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white text-xs font-bold flex items-center gap-1.5"
                        >
                          <Volume2 className="w-4 h-4" /> Csatlakozás élő hanghoz
                        </button>
                      )
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setReportTarget({
                          targetType: 'live_room',
                          targetId: activeLiveRoom.id,
                          targetLabel: `Élő szoba: ${activeLiveRoom.title}`,
                        })
                      }
                      className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-rose-500 text-xs font-semibold"
                    >
                      <Flag className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {activeLiveRoom.isModerator && (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={liveInviteUser}
                      onChange={(e) => setLiveInviteUser(e.target.value)}
                      placeholder="@felhasználó meghívása..."
                      className="h-9 flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        if (!liveInviteUser.trim()) return;
                        await apiFetch(`/api/live-rooms/${activeLiveRoom.id}/invite`, {
                          method: 'POST',
                          body: JSON.stringify({ username: liveInviteUser.trim() }),
                        });
                        setLiveInviteUser('');
                        void loadLiveRoomDetail(activeLiveRoom.id);
                      }}
                      className="h-9 px-4 rounded-xl bg-sky-500 text-white text-xs font-bold"
                    >
                      Meghívás
                    </button>
                    {activeLiveRoom.hostId === currentUser.id && (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/live-rooms/${activeLiveRoom.id}/moderate`, {
                            method: 'POST',
                            body: JSON.stringify({ action: 'close' }),
                          });
                          realtime?.leaveLiveRoom();
                          setActiveLiveRoom(null);
                          void loadLiveRooms();
                        }}
                        className="h-9 px-3 rounded-xl bg-rose-500 text-white text-xs font-bold"
                      >
                        Szoba lezárása
                      </button>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(realtime?.liveRoomId === activeLiveRoom.id && realtime.livePeers.length > 0
                    ? realtime.livePeers
                    : liveRoomParticipants
                  ).map((p) => (
                    <div
                      key={p.userId}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-3 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <AvatarWithFrame avatarUrl={p.avatarUrl} username={p.username} size="sm" />
                        <div className="min-w-0">
                          <p className="text-xs font-bold truncate">@{p.username}</p>
                          <p className="text-[11px] text-slate-500">
                            {p.role === 'host' ? 'Házigazda' : p.role === 'moderator' ? 'Moderátor' : 'Beszélgető'}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {p.isMuted ? (
                          <VolumeX className="w-4 h-4 text-amber-500" />
                        ) : (
                          <Volume2 className="w-4 h-4 text-emerald-500" />
                        )}
                        {activeLiveRoom.isModerator && p.userId !== activeLiveRoom.hostId && (
                          <>
                            <button
                              type="button"
                              onClick={async () => {
                                await apiFetch(`/api/live-rooms/${activeLiveRoom.id}/moderate`, {
                                  method: 'POST',
                                  body: JSON.stringify({ action: p.isMuted ? 'unmute' : 'mute', targetUserId: p.userId }),
                                });
                                void loadLiveRoomDetail(activeLiveRoom.id);
                              }}
                              className="text-[11px] font-bold text-amber-600 dark:text-amber-300"
                            >
                              {p.isMuted ? 'Hang' : 'Némít'}
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await apiFetch(`/api/live-rooms/${activeLiveRoom.id}/moderate`, {
                                  method: 'POST',
                                  body: JSON.stringify({ action: 'kick', targetUserId: p.userId }),
                                });
                                void loadLiveRoomDetail(activeLiveRoom.id);
                              }}
                              className="text-[11px] font-bold text-rose-500"
                            >
                              Kirak
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="py-20 text-center text-xs text-slate-500">
                Válassz egy élő szobát a csatlakozáshoz, vagy indíts saját szobát!
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== HÍVÁSI NAPLÓ ==================== */}
      {tab === 'calls' && (
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B172A]/90 divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden shadow-sm">
          <div className="p-4 flex items-center gap-2 text-sm font-bold">
            <PhoneCall className="w-4 h-4 text-sky-500" /> Korábbi hang- és videóhívások
          </div>
          {callHistory.length === 0 ? (
            <p className="p-8 text-center text-xs text-slate-500">Még nincs rögzített hívásod.</p>
          ) : (
            callHistory.map((cl) => {
              const outgoing = cl.callerId === currentUser.id;
              const peerName = outgoing ? cl.calleeUsername : cl.callerUsername;
              return (
                <div key={cl.id} className="px-5 py-3.5 flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-3">
                    {cl.callType === 'video' ? (
                      <Video className="w-4 h-4 text-indigo-500" />
                    ) : (
                      <Phone className="w-4 h-4 text-sky-500" />
                    )}
                    <div>
                      <p className="font-bold">
                        @{peerName} ({outgoing ? 'Kimenő' : 'Bejövő'})
                      </p>
                      <p className="text-slate-500">{formatHuDate(cl.createdAt)}</p>
                    </div>
                  </div>
                  <div className="text-right tabular-nums">
                    <p className="font-semibold">{cl.status}</p>
                    {cl.durationSec > 0 && <p className="text-slate-500">{cl.durationSec} mp</p>}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Forward Message Modal */}
      {forwardingMsgId && (
        <div
          className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/75 p-4"
          onClick={() => setForwardingMsgId(null)}
        >
          <div
            className="w-full max-w-sm rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B172A] p-5 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h4 className="font-display font-bold text-sm">Üzenet továbbítása</h4>
              <button type="button" onClick={() => setForwardingMsgId(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1.5 max-h-60 overflow-y-auto">
              {conversations.map((c) => (
                <button
                  key={c.partnerId}
                  type="button"
                  onClick={() => void handleForwardMessage({ targetPartnerId: c.partnerId })}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 text-left text-xs font-semibold hover:border-sky-400"
                >
                  @{c.partnerUsername}
                </button>
              ))}
              {groups.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => void handleForwardMessage({ targetGroupId: g.id })}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 text-left text-xs font-semibold hover:border-sky-400"
                >
                  Csoport: {g.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {reportTarget && (
        <ReportModal
          targetType={reportTarget.targetType}
          targetId={reportTarget.targetId}
          targetLabel={reportTarget.targetLabel}
          onClose={() => setReportTarget(null)}
        />
      )}
    </div>
  );
}
