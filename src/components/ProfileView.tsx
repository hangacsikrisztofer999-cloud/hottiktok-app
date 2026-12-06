import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  Award,
  BarChart3,
  Camera,
  Coins,
  Crown,
  Edit3,
  Flag,
  HeartHandshake,
  Home,
  Image as ImageIcon,
  Lock,
  LogOut,
  MailCheck,
  MessageCircle,
  Play,
  Shield,
  ShieldBan,
  Snowflake,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
  VolumeX,
  X,
} from 'lucide-react';
import { apiFetch, formatCompactCount } from '../api';
import type { PublicProfile, User, VideoItem } from '../types';
import { AvatarWithFrame } from './AvatarWithFrame';
import { CreatorSupportModal } from './CreatorStudioView';
import { HoIcon } from './HoIcon';
import { ReportModal } from './ReportModal';
import { UserIdentityBadges } from './UserIdentityBadges';

interface ProfileViewProps {
  username: string;
  currentUser: User | null;
  creatorSupportEnabled?: boolean;
  onUserUpdated: (user: User) => void;
  onLogout: () => void;
  onRequireAuth: () => void;
  onOpenVerifyEmail: () => void;
  onOpenVideo: (videoId: string, list: VideoItem[]) => void;
  onMessageUser: (partner: { id: string; username: string; avatarUrl: string }) => void;
  onOpenAdmin: () => void;
  onOpenOwner?: () => void;
  onOpenStudio?: () => void;
  onOpenAppMap?: () => void;
  onOpenCreatorStudio?: () => void;
  onOpenPrivacyCenter?: () => void;
  onOpenUserWorld?: (username: string, tab: 'room' | 'snowworld') => void;
  onCoinsChanged?: () => void;
}

export function ProfileView({
  username,
  currentUser,
  creatorSupportEnabled = true,
  onUserUpdated,
  onLogout,
  onRequireAuth,
  onOpenVerifyEmail,
  onOpenVideo,
  onMessageUser,
  onOpenAdmin,
  onOpenOwner,
  onOpenStudio,
  onOpenAppMap,
  onOpenCreatorStudio,
  onOpenPrivacyCenter,
  onOpenUserWorld,
  onCoinsChanged,
}: ProfileViewProps) {
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [likedVideos, setLikedVideos] = useState<VideoItem[]>([]);
  const [savedVideos, setSavedVideos] = useState<VideoItem[]>([]);
  const [tab, setTab] = useState<'uploaded' | 'liked' | 'saved'>('uploaded');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Edit profile modal (includes cover image + snowProfileTheme)
  const [editOpen, setEditOpen] = useState(false);
  const [editUsername, setEditUsername] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editSnowTheme, setEditSnowTheme] = useState('classic');
  const [editAvatarFile, setEditAvatarFile] = useState<File | null>(null);
  const [editAvatarPreview, setEditAvatarPreview] = useState('');
  const [editCoverFile, setEditCoverFile] = useState<File | null>(null);
  const [editCoverPreview, setEditCoverPreview] = useState('');
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState('');

  // Privacy & Security modal
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [showOnlineStatus, setShowOnlineStatus] = useState(true);
  const [allowDms, setAllowDms] = useState(true);
  const [privateProfile, setPrivateProfile] = useState(false);
  const [currPass, setCurrPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confPass, setConfPass] = useState('');
  const [privacyMsg, setPrivacyMsg] = useState('');

  const [reportOpen, setReportOpen] = useState(false);
  const [supportModalOpen, setSupportModalOpen] = useState(false);

  const isOwnProfile = Boolean(currentUser && profile && currentUser.id === profile.id);

  const loadProfileData = async () => {
    setLoading(true);
    setError('');
    try {
      const pRes = await apiFetch<{ profile: PublicProfile }>(`/api/users/${encodeURIComponent(username)}`);
      setProfile(pRes.profile);
      const reqs: Promise<{ videos: VideoItem[] }>[] = [
        apiFetch<{ videos: VideoItem[] }>(`/api/videos?userId=${encodeURIComponent(pRes.profile.id)}`),
        apiFetch<{ videos: VideoItem[] }>(`/api/videos?likedBy=${encodeURIComponent(pRes.profile.id)}`),
      ];
      if (currentUser && currentUser.id === pRes.profile.id) {
        reqs.push(apiFetch<{ videos: VideoItem[] }>(`/api/videos?bookmarkedBy=${encodeURIComponent(pRes.profile.id)}`));
      }
      const results = await Promise.all(reqs);
      setVideos(results[0].videos);
      setLikedVideos(results[1].videos);
      if (results[2]) setSavedVideos(results[2].videos);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nem sikerült betölteni a profilt.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfileData();
  }, [username, currentUser?.id]);

  useEffect(() => {
    if (currentUser) {
      setShowOnlineStatus(currentUser.showOnlineStatus ?? true);
      setAllowDms(currentUser.allowDms ?? true);
      setPrivateProfile(currentUser.privateProfile ?? false);
    }
  }, [currentUser]);

  const handleFollow = async () => {
    if (!profile) return;
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    const res = await apiFetch<{ following: boolean; followersCount: number }>(`/api/users/${profile.id}/follow`, {
      method: 'POST',
    });
    setProfile((p) => (p ? { ...p, isFollowing: res.following, followersCount: res.followersCount } : p));
  };

  const handleFriendRequest = async () => {
    if (!profile) return;
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    try {
      await apiFetch(`/api/friends/request/${profile.id}`, { method: 'POST' });
      setProfile((p) => (p ? { ...p, friendshipStatus: 'pending' } : p));
      setNotice('HóBarát kérelem elküldve!');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Hiba a barátjelölésnél.');
    }
  };

  const handleBlock = async () => {
    if (!profile) return;
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    const res = await apiFetch<{ blocked: boolean }>(`/api/users/${profile.id}/block`, { method: 'POST' });
    setProfile((p) => (p ? { ...p, isBlocked: res.blocked, isFollowing: res.blocked ? false : p.isFollowing } : p));
  };

  const handleMute = async () => {
    if (!profile) return;
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    const res = await apiFetch<{ muted: boolean }>(`/api/users/${profile.id}/mute`, { method: 'POST' });
    setProfile((p) => (p ? { ...p, isMuted: res.muted } : p));
  };

  const handleDeleteOwnVideo = async (videoId: string) => {
    try {
      await apiFetch(`/api/videos/${videoId}`, { method: 'DELETE' });
      setVideos((prev) => prev.filter((v) => v.id !== videoId));
      setLikedVideos((prev) => prev.filter((v) => v.id !== videoId));
      setSavedVideos((prev) => prev.filter((v) => v.id !== videoId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nem sikerült törölni a videót.');
    }
  };

  const openEditModal = () => {
    if (!profile) return;
    setEditUsername(profile.username);
    setEditBio(profile.bio);
    setEditSnowTheme(profile.snowProfileTheme ?? 'classic');
    setEditAvatarFile(null);
    setEditAvatarPreview(profile.avatarUrl);
    setEditCoverFile(null);
    setEditCoverPreview(profile.coverUrl ?? '');
    setEditError('');
    setEditOpen(true);
  };

  const handleEditAvatar = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setEditAvatarFile(file);
    setEditAvatarPreview(URL.createObjectURL(file));
  };

  const handleEditCover = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setEditCoverFile(file);
    setEditCoverPreview(URL.createObjectURL(file));
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setEditError('');
    try {
      const fd = new FormData();
      fd.append('username', editUsername.trim());
      fd.append('bio', editBio);
      fd.append('snowProfileTheme', editSnowTheme);
      if (editAvatarFile) fd.append('avatar', editAvatarFile);
      if (editCoverFile) fd.append('cover', editCoverFile);

      const res = await apiFetch<{ user: User }>('/api/profile', {
        method: 'PATCH',
        body: fd,
      });
      onUserUpdated(res.user);
      setProfile((p) =>
        p
          ? {
              ...p,
              username: res.user.username,
              bio: res.user.bio,
              avatarUrl: res.user.avatarUrl,
              coverUrl: res.user.coverUrl,
              snowProfileTheme: res.user.snowProfileTheme,
            }
          : p
      );
      setEditOpen(false);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Nem sikerült menteni a profilt.');
    } finally {
      setSaving(false);
    }
  };

  const handleSavePrivacy = async (e: FormEvent) => {
    e.preventDefault();
    setPrivacyMsg('');
    try {
      const res = await apiFetch<{ user: User }>('/api/privacy', {
        method: 'PATCH',
        body: JSON.stringify({ showOnlineStatus, allowDms, privateProfile }),
      });
      onUserUpdated(res.user);
      setPrivacyMsg('Adatvédelmi beállítások elmentve.');
    } catch (err) {
      setPrivacyMsg(err instanceof Error ? err.message : 'Hiba a mentésnél.');
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPrivacyMsg('');
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword: currPass, newPassword: newPass, confirmPassword: confPass }),
      });
      setCurrPass('');
      setNewPass('');
      setConfPass('');
      setPrivacyMsg(res.message);
    } catch (err) {
      setPrivacyMsg(err instanceof Error ? err.message : 'Hiba a jelszócsere során.');
    }
  };

  if (loading) {
    return <p className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">Profil betöltése...</p>;
  }

  if (error || !profile) {
    return (
      <div className="mx-auto max-w-md py-16 px-4 text-center">
        <p className="text-sm text-rose-300">{error || 'A profil nem található.'}</p>
      </div>
    );
  }

  const activeList = tab === 'uploaded' ? videos : tab === 'liked' ? likedVideos : savedVideos;

  const headerThemeClasses =
    profile.profileBg === 'bg_arctic_aurora'
      ? 'border-emerald-400/35 bg-gradient-to-br from-[#071E2E] via-[#0B2838] to-[#0B172A] text-white'
      : profile.profileBg === 'bg_midnight_blizzard'
        ? 'border-sky-400/40 bg-gradient-to-br from-[#061329] via-[#0C244A] to-[#081223] text-white'
        : profile.profileBg === 'bg_golden_hearth'
          ? 'border-amber-400/35 bg-gradient-to-br from-[#1B192B] via-[#17213B] to-[#0B172A] text-white'
          : profile.snowProfileTheme === 'frost_palace'
            ? 'border-cyan-400/35 bg-gradient-to-b from-[#0C213D]/95 to-[#081426] text-white'
            : profile.snowProfileTheme === 'aurora_night'
              ? 'border-teal-400/30 bg-gradient-to-b from-[#091F2E]/95 to-[#091529] text-white'
              : profile.snowProfileTheme === 'candy_christmas'
                ? 'border-rose-400/30 bg-gradient-to-b from-[#1E142D]/95 to-[#0B172A] text-white'
                : 'border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/90 text-slate-900 dark:text-white';

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-6 pb-24 lg:pb-10 space-y-6">
      {isOwnProfile && currentUser && !currentUser.emailVerified && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-100">
          <div className="flex items-center gap-2.5">
            <MailCheck className="h-4 w-4 text-amber-300 shrink-0" />
            <span>Az e-mail-címed ({currentUser.email}) még nincs megerősítve.</span>
          </div>
          <button
            type="button"
            onClick={onOpenVerifyEmail}
            className="h-9 rounded-xl bg-amber-400 px-3.5 font-semibold text-slate-950 hover:bg-amber-300"
          >
            Megerősítés most
          </button>
        </div>
      )}

      {isOwnProfile && (currentUser?.warningsCount ?? 0) > 0 && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0" />
          <span>
            Fiókod {currentUser?.warningsCount} aktív moderátori figyelmeztetéssel rendelkezik. Részletek a HóMessenger / Értesítések fülön.
          </span>
        </div>
      )}

      {notice && (
        <div className="rounded-2xl border border-sky-400/35 bg-sky-500/10 px-4 py-2.5 text-xs text-sky-200">
          {notice}
        </div>
      )}

      {/* Profile Header with Cover Image & Custom Winter Theme */}
      <div className={`overflow-hidden rounded-3xl border ${headerThemeClasses}`}>
        <div className="relative h-36 sm:h-48 w-full bg-gradient-to-r from-[#0B172A] via-[#132B4C] to-[#0B172A]">
          {profile.coverUrl ? (
            <img src={profile.coverUrl} alt="Borítókép" className="h-full w-full object-cover" />
          ) : (
            <img
              src="/src/assets/images/winter_alpine_backdrop_1796332765135.jpg"
              alt="Téli borító"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover opacity-45"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B172A] via-transparent to-transparent" />
        </div>

        <div className="px-6 pb-6 -mt-12 relative z-10 space-y-5">
          <div className="flex flex-col sm:flex-row items-center sm:items-end justify-between gap-4">
            <div className="flex flex-col sm:flex-row items-center sm:items-end gap-4 text-center sm:text-left">
              <AvatarWithFrame
                username={profile.username}
                avatarUrl={profile.avatarUrl}
                frameId={profile.equippedFrame}
                isOnline={profile.isOnline}
                size="xl"
              />
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                  <h2 className="font-display text-2xl font-bold">@{profile.username}</h2>
                  <UserIdentityBadges
                    role={profile.role}
                    badges={profile.badges}
                    isVerifiedCreator={profile.isVerifiedCreator}
                    isPremium={profile.isPremium}
                    premiumPlan={profile.premiumPlan}
                    maxBadges={4}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-xs text-sky-500 dark:text-sky-300">
                  <span className="font-semibold">
                    {profile.rank?.level ? `${profile.rank.level}. szint · ` : ''}
                    {profile.rank?.name ?? 'Hópehely Újonc'}
                  </span>
                  <span aria-hidden="true" className="text-slate-500 dark:text-slate-400 dark:text-slate-500">·</span>
                  <span className="font-mono tabular-nums opacity-85">
                    {profile.hopoints ?? 0} HóPont
                  </span>
                  {isOwnProfile && (
                    <>
                      <span aria-hidden="true" className="text-slate-500 dark:text-slate-400 dark:text-slate-500">·</span>
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums text-amber-500 dark:text-amber-300">
                        <Coins className="h-3.5 w-3.5" />
                        {profile.hocoins ?? 0} HóCoin
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center sm:justify-end gap-2">
              {isOwnProfile ? (
                <>
                  <button
                    type="button"
                    onClick={openEditModal}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-700/60 bg-white dark:bg-slate-900 px-3.5 text-xs font-semibold text-white hover:border-sky-400"
                  >
                    <Edit3 className="h-3.5 w-3.5 text-sky-400" />
                    <span>Szerkesztés</span>
                  </button>
                  {onOpenCreatorStudio && (
                    <button
                      type="button"
                      onClick={onOpenCreatorStudio}
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-500/15 px-3.5 text-xs font-semibold text-sky-700 dark:text-sky-200 hover:bg-sky-500/25"
                    >
                      <BarChart3 className="h-3.5 w-3.5 text-sky-500 dark:text-sky-400" />
                      <span>Alkotói központ</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => (onOpenPrivacyCenter ? onOpenPrivacyCenter() : setPrivacyOpen(true))}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-700/60 bg-white dark:bg-slate-900 px-3.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-sky-400"
                  >
                    <Lock className="h-3.5 w-3.5 text-sky-400" />
                    <span>Adatvédelem</span>
                  </button>
                  {onOpenUserWorld && (
                    <button
                      type="button"
                      onClick={() => onOpenUserWorld(profile.username, 'room')}
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-indigo-400/40 bg-indigo-500/15 px-3.5 text-xs font-semibold text-indigo-700 dark:text-indigo-200 hover:bg-indigo-500/25"
                    >
                      <Home className="h-3.5 w-3.5" />
                      <span>Szobám</span>
                    </button>
                  )}
                  {currentUser?.role === 'owner' && onOpenOwner && (
                    <button
                      type="button"
                      onClick={onOpenOwner}
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3.5 text-xs font-semibold text-amber-700 dark:text-amber-200 hover:bg-amber-500/25"
                    >
                      <Crown className="h-3.5 w-3.5 text-amber-500 dark:text-amber-300" />
                      <span>Tulajdonos</span>
                    </button>
                  )}
                  {currentUser?.role === 'owner' && onOpenStudio && (
                    <button
                      type="button"
                      onClick={onOpenStudio}
                      className="inline-flex h-10 items-center gap-2 rounded-xl border border-cyan-300/60 bg-gradient-to-r from-sky-500/25 via-cyan-400/20 to-sky-500/25 px-3.5 text-xs font-bold text-sky-800 dark:text-sky-100 shadow-[0_0_16px_rgba(56,189,248,0.35)] hover:shadow-[0_0_22px_rgba(56,189,248,0.55)] transition-all"
                    >
                      <HoIcon iconKey="owner_studio" size={18} active />
                      <span>HóTikTok Szerkesztő Stúdió</span>
                    </button>
                  )}
                  {currentUser?.role === 'owner' && onOpenAppMap && (
                    <button
                      type="button"
                      onClick={onOpenAppMap}
                      className="inline-flex h-10 items-center gap-2 rounded-xl border border-sky-400/45 bg-sky-500/15 px-3.5 text-xs font-semibold text-sky-700 dark:text-sky-200 hover:bg-sky-500/25"
                    >
                      <HoIcon iconKey="owner_map" size={18} active />
                      <span>Alkalmazástérkép</span>
                    </button>
                  )}
                  {['owner', 'head_admin', 'admin', 'moderator', 'helper_moderator'].includes(currentUser?.role ?? '') && (
                    <button
                      type="button"
                      onClick={onOpenAdmin}
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-sky-400/35 bg-sky-500/15 px-3.5 text-xs font-semibold text-sky-700 dark:text-sky-200 hover:bg-sky-500/25"
                    >
                      <Shield className="h-3.5 w-3.5 text-sky-500 dark:text-sky-400" />
                      <span>Admin</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onLogout}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-rose-400/40 px-3.5 text-xs font-semibold text-rose-500 dark:text-rose-300 hover:bg-rose-500/10"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Kilépés</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleFollow}
                    className={`inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold ${
                      profile.isFollowing
                        ? 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200'
                        : 'bg-sky-500 text-white hover:bg-sky-400'
                    }`}
                  >
                    {profile.isFollowing ? <UserCheck className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
                    <span>{profile.isFollowing ? 'Követve' : 'Követés'}</span>
                  </button>
                  {profile.friendshipStatus === 'accepted' ? (
                    <span className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3.5 text-xs font-semibold text-emerald-700 dark:text-emerald-200">
                      <UserCheck className="h-3.5 w-3.5" />
                      <span>HóBarát</span>
                    </span>
                  ) : profile.friendshipStatus === 'none' ? (
                    <button
                      type="button"
                      onClick={handleFriendRequest}
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-500/10 px-3.5 text-xs font-semibold text-sky-700 dark:text-sky-200 hover:bg-sky-500/20"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      <span>HóBarát</span>
                    </button>
                  ) : null}
                  {creatorSupportEnabled && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!currentUser) {
                          onRequireAuth();
                          return;
                        }
                        setSupportModalOpen(true);
                      }}
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3.5 text-xs font-semibold text-emerald-700 dark:text-emerald-200 hover:bg-emerald-500/25"
                    >
                      <HeartHandshake className="h-4 w-4" />
                      <span>Támogatás</span>
                    </button>
                  )}
                  {onOpenUserWorld && (
                    <>
                      <button
                        type="button"
                        onClick={() => onOpenUserWorld(profile.username, 'room')}
                        className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-indigo-400/40 bg-indigo-500/15 px-3 text-xs font-semibold text-indigo-700 dark:text-indigo-200 hover:bg-indigo-500/25"
                      >
                        <Home className="h-3.5 w-3.5" />
                        <span>Szoba</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenUserWorld(profile.username, 'snowworld')}
                        className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-3 text-xs font-semibold text-cyan-700 dark:text-cyan-200 hover:bg-cyan-500/25"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>HóVilág</span>
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (!currentUser) {
                        onRequireAuth();
                        return;
                      }
                      onMessageUser({
                        id: profile.id,
                        username: profile.username,
                        avatarUrl: profile.avatarUrl,
                      });
                    }}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-xs font-semibold text-white hover:border-sky-400"
                  >
                    <MessageCircle className="h-4 w-4 text-sky-400" />
                    <span>Üzenet</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleMute}
                    className="inline-flex h-10 items-center gap-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs text-slate-600 dark:text-slate-300"
                  >
                    <VolumeX className="h-4 w-4" />
                    <span>{profile.isMuted ? 'Némítva' : 'Némítás'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleBlock}
                    className="inline-flex h-10 items-center gap-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs text-rose-300"
                  >
                    <ShieldBan className="h-4 w-4" />
                    <span>{profile.isBlocked ? 'Tiltva' : 'Letiltás'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!currentUser) {
                        onRequireAuth();
                        return;
                      }
                      setReportOpen(true);
                    }}
                    aria-label="Jelentés"
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-amber-300"
                  >
                    <Flag className="h-4 w-4" />
                  </button>
                </>
              )}
            </div>
          </div>

          <p className="text-sm opacity-90 max-w-2xl">
            {profile.bio || 'Még nincs bemutatkozás megadva.'}
          </p>

          <div className="flex flex-wrap items-center gap-6 text-sm pt-1">
            <div>
              <span className="font-mono font-bold tabular-nums">
                {formatCompactCount(profile.followingCount)}
              </span>{' '}
              <span className="opacity-70 text-xs">Követés</span>
            </div>
            <div>
              <span className="font-mono font-bold tabular-nums">
                {formatCompactCount(profile.followersCount)}
              </span>{' '}
              <span className="opacity-70 text-xs">Követő</span>
            </div>
            <div>
              <span className="font-mono font-bold tabular-nums">
                {formatCompactCount(profile.totalLikesReceived)}
              </span>{' '}
              <span className="opacity-70 text-xs">Kedvelés</span>
            </div>
            {profile.favoriteSnowflake && (
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-500 dark:text-sky-300">
                <Snowflake className="h-3.5 w-3.5" />
                <span>Kedvenc hópehely: {profile.favoriteSnowflake.name}</span>
              </div>
            )}
          </div>

          {profile.interests && profile.interests.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {profile.interests.map((tag) => (
                <span
                  key={tag}
                  className="rounded-md border border-sky-400/30 bg-sky-500/10 px-2 py-0.5 text-[11px] font-medium text-sky-600 dark:text-sky-200"
                >
                  #{tag}
                </span>
              ))}
            </div>
          )}

          {/* Earned Badges */}
          {profile.badges && profile.badges.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-2 border-t border-slate-200/40 dark:border-slate-800/80 text-xs opacity-90">
              <span className="inline-flex items-center gap-1 text-sky-500 dark:text-sky-300 font-semibold">
                <Award className="h-4 w-4" /> Jelvények:
              </span>
              {profile.badges.map((b, i) => (
                <span key={b.id}>
                  {b.name}
                  {i < (profile.badges?.length ?? 0) - 1 ? ' ·' : ''}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 rounded-xl bg-white dark:bg-[#0B172A] p-1 border border-slate-200 dark:border-slate-800 w-fit">
        <button
          type="button"
          onClick={() => setTab('uploaded')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors min-h-[40px] ${
            tab === 'uploaded' ? 'bg-sky-500 text-white' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          Saját videók ({videos.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('liked')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors min-h-[40px] ${
            tab === 'liked' ? 'bg-sky-500 text-white' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          Kedvelt ({likedVideos.length})
        </button>
        {isOwnProfile && (
          <button
            type="button"
            onClick={() => setTab('saved')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors min-h-[40px] ${
              tab === 'saved' ? 'bg-sky-500 text-white' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Mentett videók ({savedVideos.length})
          </button>
        )}
      </div>

      {activeList.length === 0 ? (
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-[#0B172A]/70 p-12 text-center text-sm text-slate-500 dark:text-slate-400">
          {tab === 'uploaded'
            ? 'Még nincs feltöltött videó.'
            : tab === 'liked'
              ? 'Még nincs kedvelt videó.'
              : 'Még nincs elmentett kedvenc videó.'}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
          {activeList.map((v) => (
            <div
              key={v.id}
              className="group relative aspect-[9/16] overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-950"
            >
              <button
                type="button"
                onClick={() => onOpenVideo(v.id, activeList)}
                className="h-full w-full text-left"
              >
                {v.thumbnailUrl ? (
                  <img src={v.thumbnailUrl} alt={v.description || v.authorUsername} className="h-full w-full object-cover" />
                ) : (
                  <video src={v.videoUrl} muted className="h-full w-full object-cover" />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-transparent" />
                <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between text-xs text-white font-mono tabular-nums">
                  <span className="inline-flex items-center gap-1">
                    <Play className="h-3.5 w-3.5 fill-white" />
                    {formatCompactCount(v.viewsCount)}
                  </span>
                  <span>{formatCompactCount(v.likesCount)} kedvelés</span>
                </div>
              </button>

              {isOwnProfile && tab === 'uploaded' && (
                <button
                  type="button"
                  onClick={() => handleDeleteOwnVideo(v.id)}
                  aria-label="Videó törlése"
                  className="absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-full bg-slate-950/80 text-rose-400 hover:bg-rose-500 hover:text-white transition-colors"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Edit Profile Modal (Avatar + Cover + Bio + Username) */}
      {editOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSaveProfile}
            className="w-full max-w-md rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B172A] p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-white">Profil testreszabása</h3>
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="flex h-10 w-10 items-center justify-center rounded-full text-slate-500 dark:text-slate-400 hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {editError && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {editError}
              </div>
            )}

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Borítókép</label>
              <label className="relative flex h-24 w-full cursor-pointer items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-sky-400">
                {editCoverPreview ? (
                  <img src={editCoverPreview} alt="Borító előnézet" className="h-full w-full object-cover" />
                ) : (
                  <span className="inline-flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <ImageIcon className="h-4 w-4 text-sky-400" /> Borítókép kiválasztása
                  </span>
                )}
                <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={handleEditCover} className="hidden" />
              </label>
            </div>

            <div className="flex items-center gap-4">
              <label className="relative flex h-16 w-16 cursor-pointer items-center justify-center overflow-hidden rounded-full border-2 border-dashed border-sky-400/50 bg-white dark:bg-slate-900">
                {editAvatarPreview ? (
                  <img src={editAvatarPreview} alt="Profilkép" className="h-full w-full object-cover" />
                ) : (
                  <Camera className="h-6 w-6 text-sky-400" />
                )}
                <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={handleEditAvatar} className="hidden" />
              </label>
              <span className="text-xs text-slate-600 dark:text-slate-300">Profilkép cseréje</span>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Felhasználónév</label>
              <input
                type="text"
                required
                minLength={3}
                maxLength={24}
                value={editUsername}
                onChange={(e) => setEditUsername(e.target.value)}
                className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-sm text-white focus:border-sky-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Bemutatkozás</label>
              <textarea
                rows={3}
                maxLength={220}
                value={editBio}
                onChange={(e) => setEditBio(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 text-sm text-white focus:border-sky-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Téli Profilvilág téma</label>
              <select
                value={editSnowTheme}
                onChange={(e) => setEditSnowTheme(e.target.value)}
                className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-white focus:border-sky-400 focus:outline-none"
              >
                <option value="classic">Klasszikus Téli Éj</option>
                <option value="frost_palace">Jégpalota</option>
                <option value="aurora_night">Sarki Fény Éj</option>
                <option value="candy_christmas">Ünnepi Karácsony</option>
              </select>
            </div>

            <div className="flex gap-3 pt-1">
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="flex-1 h-11 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-800 text-sm font-medium"
              >
                Mégse
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 h-11 rounded-xl bg-sky-500 text-slate-950 font-semibold text-sm hover:bg-sky-400 disabled:opacity-50"
              >
                {saving ? 'Mentés...' : 'Mentés'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Privacy & Security Settings Modal */}
      {privacyOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B172A] p-6 space-y-5 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-white">Adatvédelem és biztonság</h3>
              <button
                type="button"
                onClick={() => setPrivacyOpen(false)}
                className="flex h-10 w-10 items-center justify-center rounded-full text-slate-500 dark:text-slate-400 hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {privacyMsg && (
              <div className="rounded-xl border border-sky-400/40 bg-sky-500/10 px-3 py-2 text-xs text-sky-200">
                {privacyMsg}
              </div>
            )}

            <form onSubmit={handleSavePrivacy} className="space-y-3">
              <label className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/70 p-3 cursor-pointer">
                <span className="text-xs text-slate-700 dark:text-slate-200">Online állapot megjelenítése</span>
                <input
                  type="checkbox"
                  checked={showOnlineStatus}
                  onChange={(e) => setShowOnlineStatus(e.target.checked)}
                  className="h-4 w-4 accent-sky-400"
                />
              </label>
              <label className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/70 p-3 cursor-pointer">
                <span className="text-xs text-slate-700 dark:text-slate-200">Privát üzenetek fogadása másoktól</span>
                <input
                  type="checkbox"
                  checked={allowDms}
                  onChange={(e) => setAllowDms(e.target.checked)}
                  className="h-4 w-4 accent-sky-400"
                />
              </label>
              <label className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/70 p-3 cursor-pointer">
                <span className="text-xs text-slate-700 dark:text-slate-200">Privát profil jelölés</span>
                <input
                  type="checkbox"
                  checked={privateProfile}
                  onChange={(e) => setPrivateProfile(e.target.checked)}
                  className="h-4 w-4 accent-sky-400"
                />
              </label>
              <button type="submit" className="w-full h-10 rounded-xl bg-sky-500 text-slate-950 font-semibold text-xs">
                Beállítások mentése
              </button>
            </form>

            <form onSubmit={handleChangePassword} className="space-y-2.5 pt-4 border-t border-slate-200 dark:border-slate-800">
              <h4 className="text-xs font-semibold text-white">Jelszó módosítása</h4>
              <input
                type="password"
                required
                value={currPass}
                onChange={(e) => setCurrPass(e.target.value)}
                placeholder="Jelenlegi jelszó"
                className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs text-white"
              />
              <input
                type="password"
                required
                minLength={8}
                value={newPass}
                onChange={(e) => setNewPass(e.target.value)}
                placeholder="Új jelszó (min. 8 karakter)"
                className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs text-white"
              />
              <input
                type="password"
                required
                minLength={8}
                value={confPass}
                onChange={(e) => setConfPass(e.target.value)}
                placeholder="Új jelszó megerősítése"
                className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs text-white"
              />
              <button type="submit" className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-white hover:border-sky-400">
                Jelszó frissítése
              </button>
            </form>
          </div>
        </div>
      )}

      {supportModalOpen && profile && (
        <CreatorSupportModal
          creatorId={profile.id}
          creatorUsername={profile.username}
          myCoins={currentUser?.hocoins ?? 0}
          onClose={() => setSupportModalOpen(false)}
          onSuccess={() => onCoinsChanged?.()}
        />
      )}

      {reportOpen && (
        <ReportModal
          targetType="user"
          targetId={profile.id}
          targetLabel={`@${profile.username} felhasználó`}
          onClose={() => setReportOpen(false)}
        />
      )}
    </div>
  );
}
