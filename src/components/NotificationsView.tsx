import { useCallback, useEffect, useState } from 'react';
import { Bell, BellRing, CheckCheck, Heart, MessageCircle, Snowflake, UserPlus } from 'lucide-react';
import { apiFetch, formatHuDate } from '../api';
import type { NotificationItem } from '../types';

interface NotificationsViewProps {
  onOpenUserProfile: (username: string) => void;
  onOpenVideoById: (videoId: string) => void;
  onOpenMessages: (partner: { id: string; username: string; avatarUrl: string } | null) => void;
  onOpenGroup: (groupId: string) => void;
  onUnreadUpdated: () => void;
}

function iconFor(type: string) {
  if (type === 'follow') return <UserPlus className="h-5 w-5" />;
  if (type === 'comment' || type === 'reply' || type === 'comment_like' || type === 'video_reply') {
    return <MessageCircle className="h-5 w-5" />;
  }
  if (type === 'gift' || type === 'coin' || type === 'payment') return <Heart className="h-5 w-5" />;
  return <Bell className="h-5 w-5" />;
}

/** Értesítések: kedvelések, kommentek, követések és rendszerüzenetek egy helyen. */
export function NotificationsView({
  onOpenUserProfile,
  onOpenVideoById,
  onOpenMessages,
  onOpenGroup,
  onUnreadUpdated,
}: NotificationsViewProps) {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ notifications: NotificationItem[] }>('/api/notifications');
      setItems(res.notifications ?? []);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Az értesítések betöltése nem sikerült.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const markAllRead = async () => {
    try {
      await apiFetch('/api/notifications/read', { method: 'POST', body: JSON.stringify({}) });
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
      onUnreadUpdated();
    } catch {
      // csendben
    }
  };

  const openNotification = async (n: NotificationItem) => {
    try {
      await apiFetch('/api/notifications/read', {
        method: 'POST',
        body: JSON.stringify({ notificationId: n.id }),
      });
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)));
      onUnreadUpdated();
    } catch {
      // csendben
    }

    if (n.type === 'follow') {
      onOpenUserProfile(n.actorUsername);
      return;
    }
    if (n.type === 'group' && n.entityId) {
      onOpenGroup(n.entityId);
      return;
    }
    if (n.type === 'message') {
      onOpenMessages({ id: n.actorId, username: n.actorUsername, avatarUrl: n.actorAvatar });
      return;
    }
    if (n.entityId) {
      if (['comment', 'reply', 'comment_like', 'video_reply', 'video', 'like', 'gift'].includes(n.type)) {
        onOpenVideoById(n.entityId);
        return;
      }
    }
    onOpenUserProfile(n.actorUsername);
  };

  const unread = items.filter((n) => !n.isRead).length;

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-8 pb-28 lg:pb-12">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-3 font-display text-3xl font-bold text-slate-900 sm:text-4xl dark:text-white">
            <BellRing className="h-8 w-8 text-sky-500 dark:text-sky-300" />
            <span>Értesítések</span>
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {unread > 0 ? `${unread} olvasatlan értesítés` : 'Minden értesítés olvasott'}
          </p>
        </div>
        {items.length > 0 && (
          <button
            type="button"
            onClick={markAllRead}
            disabled={unread === 0}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-sky-300/70 bg-white px-4 text-sm font-semibold text-sky-700 transition-colors hover:bg-sky-50 disabled:opacity-50 dark:border-sky-400/30 dark:bg-[#0B172A] dark:text-sky-200"
          >
            <CheckCheck className="h-4 w-4" /> Összes olvasott
          </button>
        )}
      </header>

      {error && (
        <div role="alert" className="rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex flex-col items-center gap-3 py-16 text-slate-500 dark:text-slate-300">
          <Snowflake className="h-10 w-10 animate-spin text-sky-400" />
          <p className="text-base">Értesítések betöltése...</p>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-3xl border border-sky-200/80 bg-white/90 py-16 text-center dark:border-sky-400/20 dark:bg-[#0B172A]/90">
          <Bell className="mx-auto h-12 w-12 text-sky-400" />
          <p className="mt-4 font-display text-2xl font-bold text-slate-900 dark:text-white">Még nincs értesítésed</p>
          <p className="mx-auto mt-2 max-w-sm px-6 text-sm text-slate-600 dark:text-slate-400">
            Ha valaki kedveli a videódat, kommentel vagy követ, itt fogod látni.
          </p>
        </div>
      ) : (
        <ul className="space-y-2.5">
          {items.map((n) => (
            <li key={n.id}>
              <button
                type="button"
                onClick={() => void openNotification(n)}
                className={`flex w-full items-center gap-3 rounded-2xl border p-3.5 text-left transition-colors sm:gap-4 sm:p-4 ${
                  n.isRead
                    ? 'border-slate-200 bg-white hover:border-sky-300 dark:border-slate-800 dark:bg-[#0B172A]'
                    : 'border-sky-300/80 bg-sky-50 hover:bg-sky-100 dark:border-sky-400/35 dark:bg-sky-500/10 dark:hover:bg-sky-500/15'
                }`}
              >
                <img
                  src={n.actorAvatar || '/pwa-192x192.png'}
                  alt=""
                  className="h-12 w-12 shrink-0 rounded-full object-cover ring-2 ring-sky-200 dark:ring-sky-400/30"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    @{n.actorUsername}
                    {!n.isRead && (
                      <span className="ml-2 inline-block h-2 w-2 rounded-full bg-sky-500 align-middle" aria-label="olvasatlan" />
                    )}
                  </p>
                  <p className="line-clamp-2 text-sm text-slate-600 dark:text-slate-300">{n.message}</p>
                  <p className="mt-1 text-xs text-slate-400">{formatHuDate(n.createdAt)}</p>
                </div>
                <span className="shrink-0 rounded-xl bg-white p-2.5 text-sky-500 shadow-sm dark:bg-white/5 dark:text-sky-300">
                  {iconFor(n.type)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
