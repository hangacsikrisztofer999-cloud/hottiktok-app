import { useEffect, useState, type FormEvent, type MouseEvent } from 'react';
import {
  Award,
  Calendar,
  Check,
  Crown,
  Dice5,
  Film,
  Flame,
  Heart,
  ImagePlus,
  Lock,
  MapPin,
  MessageSquare,
  Plus,
  Snowflake,
  Sparkles,
  Trash2,
  TreePine,
  Trophy,
  UserCheck,
  UserPlus,
  Users,
  Vote,
  X,
} from 'lucide-react';
import { apiFetch, formatCompactCount, formatHuDate } from '../api';
import type { User, UserRole } from '../types';
import { AvatarWithFrame } from './AvatarWithFrame';
import { UserIdentityBadges } from './UserIdentityBadges';

interface CommunityHubViewProps {
  currentUser: User | null;
  onRequireAuth: () => void;
  onOpenUserProfile: (username: string) => void;
  onMessageUser: (partner: { id: string; username: string; avatarUrl: string }) => void;
  onProgressUpdated: () => void;
}

type CommunityTab =
  | 'wall'
  | 'snowbattle'
  | 'championship'
  | 'creator_month'
  | 'vip'
  | 'challenge'
  | 'festival'
  | 'collabs'
  | 'fanclubs'
  | 'tree'
  | 'clubs'
  | 'stories'
  | 'polls'
  | 'duels'
  | 'events'
  | 'friends';

interface SnowBattleData {
  teams: { name: string; totalScore: number; members: number }[];
  topPlayers: {
    userId: string;
    username: string;
    avatarUrl: string;
    role: UserRole;
    team: string;
    score: number;
    throwsCount: number;
  }[];
  myPlayer: { team: string; score: number; throwsCount: number } | null;
}

interface ChampionshipStanding {
  position: number;
  userId: string;
  username: string;
  avatarUrl: string;
  role: UserRole;
  equippedFrame: string;
  weeklyVideos: number;
  weeklyLikes: number;
  weeklyComments: number;
  battleScore: number;
  championshipScore: number;
}

interface CreatorOfMonthData {
  creator: {
    id: string;
    username: string;
    avatarUrl: string;
    bio: string;
    role: UserRole;
    equippedFrame: string;
    hopoints: number;
    videosCount: number;
    totalViews: number;
    totalLikes: number;
    followersCount: number;
    isOwnerPicked: boolean;
  } | null;
  topVideos: {
    id: string;
    description: string;
    thumbnailUrl: string;
    videoUrl: string;
    viewsCount: number;
    createdAt: string;
  }[];
}

interface VipPostItem {
  id: string;
  userId: string;
  username: string;
  avatarUrl: string;
  role: UserRole;
  equippedFrame: string;
  content: string;
  createdAt: string;
}

interface ChallengeIdea {
  category: string;
  title: string;
  prompt: string;
  hashtag: string;
  rewardHint: string;
}

interface FestivalData {
  eventTitle: string;
  eventUntil: string;
  activities: {
    key: string;
    title: string;
    description: string;
    coins: number;
    points: number;
    totalParticipants: number;
    checkedIn: boolean;
  }[];
}

interface CollabItem {
  id: string;
  creatorId: string;
  creatorUsername: string;
  creatorAvatar: string;
  title: string;
  description: string;
  status: string;
  participantsCount: number;
  isJoined: boolean;
  participants: { id: string; username: string; avatarUrl: string; roleNote: string }[];
  createdAt: string;
}

interface FanClubItem {
  id: string;
  creatorId: string;
  creatorUsername: string;
  creatorAvatar: string;
  name: string;
  description: string;
  membersCount: number;
  isMember: boolean;
  createdAt: string;
}

interface FanClubMessage {
  id: string;
  userId: string;
  username: string;
  avatarUrl: string;
  role: UserRole;
  message: string;
  createdAt: string;
}

interface WallPost {
  id: string;
  userId: string;
  authorUsername: string;
  authorAvatar: string;
  authorFrame: string;
  clubId: string | null;
  content: string;
  mediaUrl: string;
  likesCount: number;
  isLiked: boolean;
  createdAt: string;
}

interface ClubItem {
  id: string;
  name: string;
  description: string;
  category: string;
  ownerUsername: string;
  membersCount: number;
  isMember: boolean;
  createdAt: string;
}

interface StoryItem {
  id: string;
  userId: string;
  authorUsername: string;
  authorAvatar: string;
  textContent: string;
  mediaUrl: string;
  bgTheme: string;
  viewsCount: number;
  expiresAt: string;
  createdAt: string;
}

interface PollItem {
  id: string;
  authorUsername: string;
  question: string;
  options: { label: string; votes: number }[];
  totalVotes: number;
  myVote: number | null;
  createdAt: string;
}

interface DuelItem {
  id: string;
  creatorUsername: string;
  title: string;
  description: string;
  hashtag: string;
  myVoteEntryId: string | null;
  entries: { id: string; authorUsername: string; entryText: string; votesCount: number }[];
  createdAt: string;
}

interface EventItem {
  id: string;
  creatorUsername: string;
  title: string;
  description: string;
  eventDate: string;
  location: string;
  rsvpCount: number;
  isGoing: boolean;
  createdAt: string;
}

interface FriendItem {
  id: string;
  status: string;
  direction: 'incoming' | 'outgoing';
  friendId: string;
  friendUsername: string;
  friendAvatar: string;
  friendFrame: string;
  createdAt: string;
}

interface TreeOrnament {
  id: string;
  userId: string;
  authorUsername: string;
  kind: string;
  color: string;
  message: string;
  posX: number;
  posY: number;
  createdAt: string;
}

const ORNAMENT_COLORS = [
  { name: 'Jégkék', value: '#38BDF8' },
  { name: 'Ezüst', value: '#E2E8F0' },
  { name: 'Ünnepi arany', value: '#FBBF24' },
  { name: 'Rubinpiros', value: '#FB7185' },
  { name: 'Smaragd', value: '#34D399' },
];

const ORNAMENT_KINDS = ['gömb', 'csillag', 'hópehely', 'ajándék', 'csengő'] as const;

export function CommunityHubView({
  currentUser,
  onRequireAuth,
  onOpenUserProfile,
  onMessageUser,
  onProgressUpdated,
}: CommunityHubViewProps) {
  const [tab, setTab] = useState<CommunityTab>('wall');
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Wall state
  const [posts, setPosts] = useState<WallPost[]>([]);
  const [wallText, setWallText] = useState('');
  const [wallImage, setWallImage] = useState<File | null>(null);
  const [wallSubmitting, setWallSubmitting] = useState(false);

  // Clubs state
  const [clubs, setClubs] = useState<ClubItem[]>([]);
  const [selectedClub, setSelectedClub] = useState<ClubItem | null>(null);
  const [clubPosts, setClubPosts] = useState<WallPost[]>([]);
  const [clubName, setClubName] = useState('');
  const [clubDesc, setClubDesc] = useState('');
  const [clubCat, setClubCat] = useState('Téli hobbik');
  const [clubWallText, setClubWallText] = useState('');

  // Stories state
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [activeStory, setActiveStory] = useState<StoryItem | null>(null);
  const [storyText, setStoryText] = useState('');
  const [storyTheme, setStoryTheme] = useState('winter');
  const [storyImage, setStoryImage] = useState<File | null>(null);

  // Polls state
  const [polls, setPolls] = useState<PollItem[]>([]);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState(['', '']);

  // Duels state
  const [duels, setDuels] = useState<DuelItem[]>([]);
  const [duelTitle, setDuelTitle] = useState('');
  const [duelDesc, setDuelDesc] = useState('');
  const [duelTag, setDuelTag] = useState('hópárbaj');
  const [entryTexts, setEntryTexts] = useState<Record<string, string>>({});

  // Events state
  const [events, setEvents] = useState<EventItem[]>([]);
  const [eventTitle, setEventTitle] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [eventLocation, setEventLocation] = useState('');
  const [eventDesc, setEventDesc] = useState('');

  // Friends state
  const [friendships, setFriendships] = useState<FriendItem[]>([]);

  // Tree state
  const [ornaments, setOrnaments] = useState<TreeOrnament[]>([]);
  const [selectedOrnament, setSelectedOrnament] = useState<TreeOrnament | null>(null);
  const [ornamentKind, setOrnamentKind] = useState<string>('gömb');
  const [ornamentColor, setOrnamentColor] = useState<string>('#38BDF8');
  const [ornamentMessage, setOrnamentMessage] = useState('');
  const [ornamentPos, setOrnamentPos] = useState<{ x: number; y: number }>({ x: 50, y: 52 });

  // New 8 community feature states
  const [snowBattle, setSnowBattle] = useState<SnowBattleData | null>(null);
  const [throwingSnowball, setThrowingSnowball] = useState(false);
  const [championship, setChampionship] = useState<ChampionshipStanding[]>([]);
  const [creatorMonth, setCreatorMonth] = useState<CreatorOfMonthData | null>(null);

  const [vipState, setVipState] = useState<{
    hasAccess: boolean;
    requirementText?: string;
    posts: VipPostItem[];
  } | null>(null);
  const [vipPostText, setVipPostText] = useState('');

  const [challengeIdeas, setChallengeIdeas] = useState<ChallengeIdea[]>([]);
  const [pickedChallenge, setPickedChallenge] = useState<ChallengeIdea | null>(null);

  const [festival, setFestival] = useState<FestivalData | null>(null);

  const [collabs, setCollabs] = useState<CollabItem[]>([]);
  const [collabTitle, setCollabTitle] = useState('');
  const [collabDesc, setCollabDesc] = useState('');
  const [collabRoleNote, setCollabRoleNote] = useState('Alkotótárs');

  const [fanClubs, setFanClubs] = useState<FanClubItem[]>([]);
  const [fanClubName, setFanClubName] = useState('');
  const [fanClubDesc, setFanClubDesc] = useState('');
  const [activeFanClub, setActiveFanClub] = useState<FanClubItem | null>(null);
  const [fanClubMessages, setFanClubMessages] = useState<FanClubMessage[]>([]);
  const [fanClubMsgText, setFanClubMsgText] = useState('');

  const flashSuccess = (msg: string) => {
    setErrorMsg('');
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(''), 3200);
  };

  const loadTabData = async (activeTab: CommunityTab) => {
    setErrorMsg('');
    try {
      if (activeTab === 'wall') {
        const res = await apiFetch<{ posts: WallPost[] }>('/api/wall');
        setPosts(res.posts);
      } else if (activeTab === 'snowbattle') {
        const res = await apiFetch<SnowBattleData>('/api/community/snowbattle');
        setSnowBattle(res);
      } else if (activeTab === 'championship') {
        const res = await apiFetch<{ standings: ChampionshipStanding[] }>('/api/community/championship');
        setChampionship(res.standings);
      } else if (activeTab === 'creator_month') {
        const res = await apiFetch<CreatorOfMonthData>('/api/community/creator-of-month');
        setCreatorMonth(res);
      } else if (activeTab === 'vip') {
        if (!currentUser) {
          setVipState(null);
          return;
        }
        const res = await apiFetch<{ hasAccess: boolean; requirementText?: string; posts: VipPostItem[] }>(
          '/api/community/vip'
        );
        setVipState(res);
      } else if (activeTab === 'challenge') {
        const res = await apiFetch<{ ideas: ChallengeIdea[] }>('/api/community/challenge-generator');
        setChallengeIdeas(res.ideas);
        if (!pickedChallenge && res.ideas.length > 0) {
          setPickedChallenge(res.ideas[Math.floor(Math.random() * res.ideas.length)]);
        }
      } else if (activeTab === 'festival') {
        const res = await apiFetch<FestivalData>('/api/community/festival');
        setFestival(res);
      } else if (activeTab === 'collabs') {
        const res = await apiFetch<{ collabs: CollabItem[] }>('/api/community/collabs');
        setCollabs(res.collabs);
      } else if (activeTab === 'fanclubs') {
        const res = await apiFetch<{ fanClubs: FanClubItem[] }>('/api/community/fanclubs');
        setFanClubs(res.fanClubs);
      } else if (activeTab === 'clubs') {
        const res = await apiFetch<{ clubs: ClubItem[] }>('/api/clubs');
        setClubs(res.clubs);
      } else if (activeTab === 'stories') {
        const res = await apiFetch<{ stories: StoryItem[] }>('/api/stories');
        setStories(res.stories);
      } else if (activeTab === 'polls') {
        const res = await apiFetch<{ polls: PollItem[] }>('/api/polls');
        setPolls(res.polls);
      } else if (activeTab === 'duels') {
        const res = await apiFetch<{ duels: DuelItem[] }>('/api/duels');
        setDuels(res.duels);
      } else if (activeTab === 'events') {
        const res = await apiFetch<{ events: EventItem[] }>('/api/events');
        setEvents(res.events);
      } else if (activeTab === 'friends') {
        if (!currentUser) {
          setFriendships([]);
          return;
        }
        const res = await apiFetch<{ friendships: FriendItem[] }>('/api/friends');
        setFriendships(res.friendships);
      } else if (activeTab === 'tree') {
        const res = await apiFetch<{ ornaments: TreeOrnament[] }>('/api/tree/ornaments');
        setOrnaments(res.ornaments);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Betöltési hiba történt.');
    }
  };

  useEffect(() => {
    loadTabData(tab);
  }, [tab, currentUser?.id]);

  // Wall actions
  const handlePostWall = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser) return onRequireAuth();
    setWallSubmitting(true);
    setErrorMsg('');
    try {
      const fd = new FormData();
      fd.append('content', wallText);
      if (wallImage) fd.append('image', wallImage);
      const res = await apiFetch<{ post: WallPost }>('/api/wall', { method: 'POST', body: fd });
      setPosts((prev) => [res.post, ...prev]);
      setWallText('');
      setWallImage(null);
      flashSuccess('Bejegyzés megosztva a HóTéren! (+5 HóCoin, +10 HóPont)');
      onProgressUpdated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Nem sikerült közzétenni.');
    } finally {
      setWallSubmitting(false);
    }
  };

  const handleLikeWallPost = async (postId: string) => {
    if (!currentUser) return onRequireAuth();
    const res = await apiFetch<{ liked: boolean; likesCount: number }>(`/api/wall/${postId}/like`, { method: 'POST' });
    setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, isLiked: res.liked, likesCount: res.likesCount } : p)));
    setClubPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, isLiked: res.liked, likesCount: res.likesCount } : p))
    );
  };

  // Club actions
  const handleCreateClub = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser) return onRequireAuth();
    try {
      await apiFetch('/api/clubs', {
        method: 'POST',
        body: JSON.stringify({ name: clubName, description: clubDesc, category: clubCat }),
      });
      setClubName('');
      setClubDesc('');
      flashSuccess('Új HóKlub létrehozva! (+10 HóCoin, +20 HóPont)');
      onProgressUpdated();
      loadTabData('clubs');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Hiba történt.');
    }
  };

  const handleJoinClub = async (clubId: string) => {
    if (!currentUser) return onRequireAuth();
    const res = await apiFetch<{ joined: boolean; membersCount: number }>(`/api/clubs/${clubId}/join`, {
      method: 'POST',
    });
    setClubs((prev) =>
      prev.map((c) => (c.id === clubId ? { ...c, isMember: res.joined, membersCount: res.membersCount } : c))
    );
  };

  const openClubWall = async (club: ClubItem) => {
    setSelectedClub(club);
    const res = await apiFetch<{ posts: WallPost[] }>(`/api/wall?clubId=${encodeURIComponent(club.id)}`);
    setClubPosts(res.posts);
  };

  const handlePostClubWall = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser) return onRequireAuth();
    if (!selectedClub || !clubWallText.trim()) return;
    try {
      const fd = new FormData();
      fd.append('content', clubWallText);
      fd.append('clubId', selectedClub.id);
      const res = await apiFetch<{ post: WallPost }>('/api/wall', { method: 'POST', body: fd });
      setClubPosts((prev) => [res.post, ...prev]);
      setClubWallText('');
      onProgressUpdated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Nem sikerült elküldeni.');
    }
  };

  // Story actions
  const handleCreateStory = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser) return onRequireAuth();
    try {
      const fd = new FormData();
      fd.append('textContent', storyText);
      fd.append('bgTheme', storyTheme);
      if (storyImage) fd.append('image', storyImage);
      await apiFetch('/api/stories', { method: 'POST', body: fd });
      setStoryText('');
      setStoryImage(null);
      flashSuccess('HóSztori közzétéve 24 órára! (+5 HóCoin, +8 HóPont)');
      onProgressUpdated();
      loadTabData('stories');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Hiba a sztori feltöltésekor.');
    }
  };

  const handleOpenStory = (story: StoryItem) => {
    setActiveStory(story);
    apiFetch(`/api/stories/${story.id}/view`, { method: 'POST' }).catch(() => {});
    setStories((prev) => prev.map((s) => (s.id === story.id ? { ...s, viewsCount: s.viewsCount + 1 } : s)));
  };

  // Poll actions
  const handleCreatePoll = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser) return onRequireAuth();
    try {
      await apiFetch('/api/polls', {
        method: 'POST',
        body: JSON.stringify({ question: pollQuestion, options: pollOptions.filter((o) => o.trim()) }),
      });
      setPollQuestion('');
      setPollOptions(['', '']);
      flashSuccess('HóKérdés szavazás közzétéve! (+5 HóCoin, +10 HóPont)');
      onProgressUpdated();
      loadTabData('polls');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Hiba történt.');
    }
  };

  const handleVotePoll = async (pollId: string, optionIndex: number) => {
    if (!currentUser) return onRequireAuth();
    await apiFetch(`/api/polls/${pollId}/vote`, {
      method: 'POST',
      body: JSON.stringify({ optionIndex }),
    });
    loadTabData('polls');
  };

  // Duel actions
  const handleCreateDuel = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser) return onRequireAuth();
    try {
      await apiFetch('/api/duels', {
        method: 'POST',
        body: JSON.stringify({ title: duelTitle, description: duelDesc, hashtag: duelTag }),
      });
      setDuelTitle('');
      setDuelDesc('');
      flashSuccess('HóPárbaj kihívás elindítva! (+10 HóCoin, +15 HóPont)');
      onProgressUpdated();
      loadTabData('duels');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Hiba történt.');
    }
  };

  const handleSubmitDuelEntry = async (duelId: string) => {
    if (!currentUser) return onRequireAuth();
    const txt = entryTexts[duelId]?.trim() ?? '';
    if (!txt) return;
    try {
      await apiFetch(`/api/duels/${duelId}/entries`, {
        method: 'POST',
        body: JSON.stringify({ entryText: txt }),
      });
      setEntryTexts((prev) => ({ ...prev, [duelId]: '' }));
      flashSuccess('Nevezés rögzítve! (+5 HóCoin, +10 HóPont)');
      onProgressUpdated();
      loadTabData('duels');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Hiba a nevezéskor.');
    }
  };

  const handleVoteDuel = async (duelId: string, entryId: string) => {
    if (!currentUser) return onRequireAuth();
    await apiFetch(`/api/duels/${duelId}/vote`, {
      method: 'POST',
      body: JSON.stringify({ entryId }),
    });
    loadTabData('duels');
  };

  // Event actions
  const handleCreateEvent = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser) return onRequireAuth();
    try {
      await apiFetch('/api/events', {
        method: 'POST',
        body: JSON.stringify({ title: eventTitle, eventDate, location: eventLocation, description: eventDesc }),
      });
      setEventTitle('');
      setEventDate('');
      setEventLocation('');
      setEventDesc('');
      flashSuccess('HóEsemény hozzáadva a naptárhoz! (+10 HóCoin, +15 HóPont)');
      onProgressUpdated();
      loadTabData('events');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Hiba történt.');
    }
  };

  const handleRsvp = async (eventId: string) => {
    if (!currentUser) return onRequireAuth();
    const res = await apiFetch<{ going: boolean; rsvpCount: number }>(`/api/events/${eventId}/rsvp`, { method: 'POST' });
    setEvents((prev) =>
      prev.map((ev) => (ev.id === eventId ? { ...ev, isGoing: res.going, rsvpCount: res.rsvpCount } : ev))
    );
  };

  // Friend actions
  const handleRespondFriend = async (reqId: string, accept: boolean) => {
    await apiFetch(`/api/friends/${reqId}/respond`, {
      method: 'POST',
      body: JSON.stringify({ accept }),
    });
    if (accept) {
      flashSuccess('Új HóBarát kapcsolat létrejött! (+5 HóCoin, +10 HóPont)');
      onProgressUpdated();
    }
    loadTabData('friends');
  };

  // Tree actions
  const handleTreeClick = (e: MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const xPct = Math.round(((e.clientX - rect.left) / rect.width) * 100);
    const yPct = Math.round(((e.clientY - rect.top) / rect.height) * 100);
    setOrnamentPos({
      x: Math.max(20, Math.min(80, xPct)),
      y: Math.max(18, Math.min(82, yPct)),
    });
  };

  const handlePlaceOrnament = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser) return onRequireAuth();
    try {
      const res = await apiFetch<{ ornament: TreeOrnament }>('/api/tree/ornaments', {
        method: 'POST',
        body: JSON.stringify({
          kind: ornamentKind,
          color: ornamentColor,
          message: ornamentMessage,
          posX: ornamentPos.x,
          posY: ornamentPos.y,
        }),
      });
      setOrnaments((prev) => [res.ornament, ...prev]);
      setOrnamentMessage('');
      flashSuccess('Dísz felakasztva a HóKarácsonyfára! (+10 HóCoin, +15 HóPont)');
      onProgressUpdated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Nem sikerült elhelyezni a díszt.');
    }
  };

  const handleRemoveOrnament = async (id: string) => {
    await apiFetch(`/api/tree/ornaments/${id}`, { method: 'DELETE' });
    setOrnaments((prev) => prev.filter((o) => o.id !== id));
    if (selectedOrnament?.id === id) setSelectedOrnament(null);
  };

  // New 8 community handlers
  const handleJoinSnowTeam = async (team: 'Jegesek' | 'Hópihék') => {
    if (!currentUser) return onRequireAuth();
    try {
      await apiFetch('/api/community/snowbattle/join', {
        method: 'POST',
        body: JSON.stringify({ team }),
      });
      flashSuccess(`Csatlakoztál a(z) ${team} csapatához!`);
      loadTabData('snowbattle');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Hiba a csapatválasztásnál.');
    }
  };

  const handleThrowSnowball = async () => {
    if (!currentUser) return onRequireAuth();
    setThrowingSnowball(true);
    setErrorMsg('');
    try {
      const res = await apiFetch<{ pointsScored: number }>('/api/community/snowbattle/throw', { method: 'POST' });
      flashSuccess(`Találat! +${res.pointsScored} Hócsata pont a csapatodnak (+2 HóCoin, +4 HóPont)!`);
      onProgressUpdated();
      loadTabData('snowbattle');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Nem sikerült dobni.');
    } finally {
      setThrowingSnowball(false);
    }
  };

  const handlePostVip = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser) return onRequireAuth();
    if (!vipPostText.trim()) return;
    try {
      await apiFetch('/api/community/vip', {
        method: 'POST',
        body: JSON.stringify({ content: vipPostText }),
      });
      setVipPostText('');
      flashSuccess('VIP üzenet közzétéve! (+5 HóCoin, +10 HóPont)');
      onProgressUpdated();
      loadTabData('vip');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Hiba a VIP posztoláskor.');
    }
  };

  const handleFestivalCheckin = async (activityKey: string) => {
    if (!currentUser) return onRequireAuth();
    try {
      const res = await apiFetch<{ coinsAwarded: number; pointsAwarded: number }>('/api/community/festival/checkin', {
        method: 'POST',
        body: JSON.stringify({ activityKey }),
      });
      flashSuccess(`Fesztivál részvétel rögzítve! (+${res.coinsAwarded} HóCoin, +${res.pointsAwarded} HóPont)`);
      onProgressUpdated();
      loadTabData('festival');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Nem sikerült bejelentkezni a programra.');
    }
  };

  const handleCreateCollab = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser) return onRequireAuth();
    try {
      await apiFetch('/api/community/collabs', {
        method: 'POST',
        body: JSON.stringify({ title: collabTitle, description: collabDesc }),
      });
      setCollabTitle('');
      setCollabDesc('');
      flashSuccess('Közös videóprojekt elindítva! (+10 HóCoin, +15 HóPont)');
      onProgressUpdated();
      loadTabData('collabs');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Hiba a projekt létrehozásakor.');
    }
  };

  const handleToggleCollabJoin = async (collabId: string) => {
    if (!currentUser) return onRequireAuth();
    try {
      const res = await apiFetch<{ joined: boolean }>(`/api/community/collabs/${collabId}/join`, {
        method: 'POST',
        body: JSON.stringify({ roleNote: collabRoleNote }),
      });
      flashSuccess(res.joined ? 'Csatlakoztál a közös videóprojekthez!' : 'Kiléptél a projektből.');
      onProgressUpdated();
      loadTabData('collabs');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Hiba történt.');
    }
  };

  const handleCreateFanClub = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser) return onRequireAuth();
    try {
      await apiFetch('/api/community/fanclubs', {
        method: 'POST',
        body: JSON.stringify({ name: fanClubName, description: fanClubDesc }),
      });
      setFanClubName('');
      setFanClubDesc('');
      flashSuccess('Rajongói klub létrehozva! (+10 HóCoin, +15 HóPont)');
      onProgressUpdated();
      loadTabData('fanclubs');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Hiba történt.');
    }
  };

  const handleJoinFanClub = async (clubId: string) => {
    if (!currentUser) return onRequireAuth();
    try {
      await apiFetch(`/api/community/fanclubs/${clubId}/join`, { method: 'POST' });
      loadTabData('fanclubs');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Hiba történt.');
    }
  };

  const openFanClubWall = async (fc: FanClubItem) => {
    setActiveFanClub(fc);
    try {
      const res = await apiFetch<{ messages: FanClubMessage[] }>(`/api/community/fanclubs/${fc.id}/messages`);
      setFanClubMessages(res.messages);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Nem sikerült betölteni az üzenőfalat.');
    }
  };

  const handlePostFanClubMessage = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser) return onRequireAuth();
    if (!activeFanClub || !fanClubMsgText.trim()) return;
    try {
      await apiFetch(`/api/community/fanclubs/${activeFanClub.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({ message: fanClubMsgText }),
      });
      setFanClubMsgText('');
      onProgressUpdated();
      openFanClubWall(activeFanClub);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Nem sikerült elküldeni.');
    }
  };

  const TABS: { id: CommunityTab; label: string }[] = [
    { id: 'wall', label: 'HóTér' },
    { id: 'snowbattle', label: 'Hócsata' },
    { id: 'championship', label: 'Heti bajnokság' },
    { id: 'creator_month', label: 'Hónap videósa' },
    { id: 'vip', label: 'VIP klub' },
    { id: 'challenge', label: 'Kihívásgenerátor' },
    { id: 'festival', label: 'Hófesztivál' },
    { id: 'collabs', label: 'Közös videók' },
    { id: 'fanclubs', label: 'Rajongói klubok' },
    { id: 'tree', label: 'HóKarácsonyfa' },
    { id: 'clubs', label: 'HóKlubok' },
    { id: 'stories', label: 'HóSztori' },
    { id: 'polls', label: 'HóKérdés' },
    { id: 'duels', label: 'HóPárbaj' },
    { id: 'events', label: 'HóEsemények' },
    { id: 'friends', label: 'HóBarát' },
  ];

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 pb-24 lg:pb-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-white flex items-center gap-2.5">
            <Sparkles className="h-6 w-6 text-sky-400" />
            <span>Közösségi Élmények</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Közösségi fal, klubok, szavazások, kihívások, események és a közös HóKarácsonyfa
          </p>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`min-h-[42px] shrink-0 rounded-xl px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === t.id
                ? 'bg-sky-500 text-slate-950'
                : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B172A] text-slate-600 dark:text-slate-300 hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {statusMsg && (
        <div className="rounded-2xl border border-sky-400/40 bg-sky-500/15 px-4 py-3 text-xs font-medium text-sky-100">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div role="alert" className="rounded-2xl border border-rose-500/40 bg-rose-500/15 px-4 py-3 text-xs text-rose-200">
          {errorMsg}
        </div>
      )}

      {/* ==================== HÓTÉR ==================== */}
      {tab === 'wall' && (
        <div className="space-y-5">
          <form onSubmit={handlePostWall} className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/90 p-5 space-y-3">
            <textarea
              rows={3}
              value={wallText}
              onChange={(e) => setWallText(e.target.value)}
              placeholder={
                currentUser
                  ? 'Írj egy téli gondolatot, ünnepi üzenetet a HóTér közösségi falra...'
                  : 'Jelentkezz be a HóTér posztoláshoz...'
              }
              className="w-full rounded-2xl border border-slate-300 dark:border-slate-700 bg-slate-900/90 p-3.5 text-sm text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 text-xs text-slate-700 dark:text-slate-200 hover:border-sky-400">
                <ImagePlus className="h-4 w-4 text-sky-400" />
                <span>{wallImage ? wallImage.name : 'Kép csatolása'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => setWallImage(e.target.files?.[0] ?? null)}
                />
              </label>

              <button
                type="submit"
                disabled={wallSubmitting}
                className="min-h-[42px] rounded-xl bg-sky-500 px-5 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
              >
                {wallSubmitting ? 'Közzététel...' : 'Közzététel a HóTéren'}
              </button>
            </div>
          </form>

          {posts.length === 0 ? (
            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-[#0B172A]/70 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Még nincs bejegyzés a HóTéren. Írd meg az első ünnepi üzenetet!
            </div>
          ) : (
            <div className="space-y-4">
              {posts.map((p) => (
                <article key={p.id} className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/90 p-5 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => onOpenUserProfile(p.authorUsername)}
                      className="flex items-center gap-3 text-left"
                    >
                      <AvatarWithFrame
                        avatarUrl={p.authorAvatar}
                        username={p.authorUsername}
                        frameId={p.authorFrame}
                        size="md"
                      />
                      <div>
                        <p className="text-sm font-semibold text-white">@{p.authorUsername}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">{formatHuDate(p.createdAt)}</p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleLikeWallPost(p.id)}
                      className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold ${
                        p.isLiked
                          ? 'border-rose-400/50 bg-rose-500/15 text-rose-300'
                          : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-sky-400'
                      }`}
                    >
                      <Heart className={`h-4 w-4 ${p.isLiked ? 'fill-rose-400 text-rose-400' : ''}`} />
                      <span className="tabular-nums">{p.likesCount}</span>
                    </button>
                  </div>
                  {p.content && <p className="text-sm text-slate-100 whitespace-pre-line">{p.content}</p>}
                  {p.mediaUrl && (
                    <img
                      src={p.mediaUrl}
                      alt="Közösségi bejegyzés"
                      referrerPolicy="no-referrer"
                      className="max-h-96 w-full rounded-2xl object-cover border border-slate-800"
                    />
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================== HÓKARÁCSONYFA ==================== */}
      {tab === 'tree' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 rounded-3xl border border-sky-400/20 bg-gradient-to-b from-[#08172E] to-[#061020] p-5 flex flex-col items-center">
            <div className="flex w-full items-center justify-between mb-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <TreePine className="h-5 w-5 text-emerald-400" />
                <span>Közös HóKarácsonyfa ({ornaments.length} dísz)</span>
              </div>
              <span className="text-xs text-sky-300">Kattints a fára a hely kijelöléséhez</span>
            </div>

            <svg
              viewBox="0 0 400 460"
              onClick={handleTreeClick}
              className="w-full max-w-md cursor-crosshair select-none drop-shadow-[0_12px_36px_rgba(56,189,248,0.2)]"
            >
              <defs>
                <radialGradient id="treeGlow" cx="50%" cy="45%" r="55%">
                  <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#060D1A" stopOpacity="0" />
                </radialGradient>
                <linearGradient id="pineTier" x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#1E5F5B" />
                  <stop offset="100%" stopColor="#0D3639" />
                </linearGradient>
              </defs>

              <circle cx="200" cy="220" r="185" fill="url(#treeGlow)" />
              {/* Trunk */}
              <rect x="176" y="382" width="48" height="52" rx="6" fill="#5C3A21" />
              <ellipse cx="200" cy="436" rx="125" ry="14" fill="#1E3A5F" opacity="0.55" />

              {/* Tree tiers */}
              <polygon points="200,155 62,386 338,386" fill="url(#pineTier)" stroke="#7DD3FC" strokeOpacity="0.25" />
              <polygon points="200,98 86,298 314,298" fill="url(#pineTier)" stroke="#7DD3FC" strokeOpacity="0.3" />
              <polygon points="200,48 122,205 278,205" fill="url(#pineTier)" stroke="#7DD3FC" strokeOpacity="0.35" />

              {/* Garland curves */}
              <path d="M 138 175 Q 200 205 262 175" fill="none" stroke="#BAE6FD" strokeWidth="2.5" strokeDasharray="5 6" opacity="0.7" />
              <path d="M 105 268 Q 200 305 295 268" fill="none" stroke="#FDE68A" strokeWidth="2.5" strokeDasharray="5 6" opacity="0.7" />
              <path d="M 78 355 Q 200 392 322 355" fill="none" stroke="#BAE6FD" strokeWidth="2.5" strokeDasharray="5 6" opacity="0.7" />

              {/* Top Star */}
              <polygon
                points="200,14 209,34 230,36 214,50 218,70 200,60 182,70 186,50 170,36 191,34"
                fill="#FBBF24"
                stroke="#FEF3C7"
                strokeWidth="1.5"
              />

              {/* Target Placement Marker */}
              <circle
                cx={ornamentPos.x * 4}
                cy={ornamentPos.y * 4.6}
                r="11"
                fill="none"
                stroke="#38BDF8"
                strokeWidth="2"
                strokeDasharray="3 3"
              />

              {/* Community Ornaments */}
              {ornaments.map((o) => {
                const cx = o.posX * 4;
                const cy = o.posY * 4.6;
                const isSelected = selectedOrnament?.id === o.id;
                return (
                  <g
                    key={o.id}
                    onClick={(ev) => {
                      ev.stopPropagation();
                      setSelectedOrnament(o);
                    }}
                    className="cursor-pointer"
                  >
                    <circle
                      cx={cx}
                      cy={cy}
                      r={isSelected ? 13 : 10}
                      fill={o.color}
                      stroke={isSelected ? '#FFFFFF' : '#0F172A'}
                      strokeWidth={isSelected ? 2.5 : 1.5}
                    />
                    <circle cx={cx - 3} cy={cy - 3} r="2.5" fill="#FFFFFF" opacity="0.65" />
                  </g>
                );
              })}
            </svg>

            {selectedOrnament && (
              <div className="mt-4 w-full rounded-2xl border border-sky-400/30 bg-slate-900/90 p-4 flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-xs text-sky-300 font-semibold">
                    @{selectedOrnament.authorUsername} · {selectedOrnament.kind}
                  </p>
                  <p className="text-sm text-white">
                    {selectedOrnament.message || 'Ünnepi dísz üzenet nélkül'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{formatHuDate(selectedOrnament.createdAt)}</p>
                </div>
                {(currentUser?.id === selectedOrnament.userId ||
                  ['owner', 'admin', 'moderator'].includes(currentUser?.role ?? '')) && (
                  <button
                    type="button"
                    onClick={() => handleRemoveOrnament(selectedOrnament.id)}
                    className="rounded-lg p-2 text-rose-400 hover:bg-rose-500/15"
                    aria-label="Dísz levétele"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            )}
          </div>

          <form
            onSubmit={handlePlaceOrnament}
            className="lg:col-span-5 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/90 p-6 space-y-4"
          >
            <h3 className="font-display text-lg font-bold text-white">Akassz fel egy díszt!</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Kijelölt pozíció: <span className="font-mono text-sky-300">{ornamentPos.x}%, {ornamentPos.y}%</span> · Minden díszítés +10 HóCoint és +15 HóPontot ér!
            </p>

            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1.5">Dísz típusa</label>
              <div className="flex flex-wrap gap-2">
                {ORNAMENT_KINDS.map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setOrnamentKind(k)}
                    className={`min-h-[38px] rounded-xl px-3 text-xs font-medium capitalize ${
                      ornamentKind === k ? 'bg-sky-500 text-slate-950 font-semibold' : 'bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {k}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1.5">Szín</label>
              <div className="flex items-center gap-3">
                {ORNAMENT_COLORS.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    onClick={() => setOrnamentColor(c.value)}
                    title={c.name}
                    className={`h-9 w-9 rounded-full border-2 transition-transform ${
                      ornamentColor === c.value ? 'border-white scale-110' : 'border-slate-300 dark:border-slate-700'
                    }`}
                    style={{ backgroundColor: c.value }}
                  />
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1.5">Ünnepi jókívánság (opcionális)</label>
              <input
                type="text"
                maxLength={120}
                value={ornamentMessage}
                onChange={(e) => setOrnamentMessage(e.target.value)}
                placeholder="Boldog téli ünnepeket mindenkinek!"
                className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-sm text-white focus:border-sky-400 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              className="w-full h-12 rounded-xl bg-sky-500 text-slate-950 font-semibold text-sm hover:bg-sky-400"
            >
              Dísz elhelyezése a fán
            </button>
          </form>
        </div>
      )}

      {/* ==================== HÓKLUBOK ==================== */}
      {tab === 'clubs' && (
        <div className="space-y-6">
          {selectedClub ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between rounded-3xl border border-sky-400/25 bg-white dark:bg-[#0B172A] p-5">
                <div>
                  <h3 className="font-display text-xl font-bold text-white">{selectedClub.name}</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {selectedClub.category} · {selectedClub.membersCount} tag · Alapító: @{selectedClub.ownerUsername}
                  </p>
                  {selectedClub.description && <p className="mt-2 text-sm text-slate-700 dark:text-slate-200">{selectedClub.description}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedClub(null)}
                  className="h-10 rounded-xl border border-slate-300 dark:border-slate-700 px-4 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-800"
                >
                  Vissza a klubokhoz
                </button>
              </div>

              <form onSubmit={handlePostClubWall} className="flex gap-2">
                <input
                  type="text"
                  value={clubWallText}
                  onChange={(e) => setClubWallText(e.target.value)}
                  placeholder="Üzenet írása a klub falára..."
                  className="flex-1 h-12 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B172A] px-4 text-sm text-white focus:border-sky-400 focus:outline-none"
                />
                <button
                  type="submit"
                  className="h-12 rounded-xl bg-sky-500 px-5 text-xs font-semibold text-slate-950 hover:bg-sky-400"
                >
                  Küldés
                </button>
              </form>

              <div className="space-y-3">
                {clubPosts.length === 0 ? (
                  <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">Még nincs bejegyzés ebben a klubban.</p>
                ) : (
                  clubPosts.map((p) => (
                    <div key={p.id} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/90 p-4 space-y-2">
                      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-white">@{p.authorUsername}</span>
                        <span>{formatHuDate(p.createdAt)}</span>
                      </div>
                      <p className="text-sm text-slate-100">{p.content}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : (
            <>
              <form onSubmit={handleCreateClub} className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/90 p-5 space-y-3">
                <h3 className="text-sm font-bold text-white">Új HóKlub alapítása</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    value={clubName}
                    onChange={(e) => setClubName(e.target.value)}
                    placeholder="Klub neve (pl. Síelők Klubja)"
                    className="h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-sm text-white"
                  />
                  <input
                    type="text"
                    value={clubCat}
                    onChange={(e) => setClubCat(e.target.value)}
                    placeholder="Kategória"
                    className="h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-sm text-white"
                  />
                </div>
                <input
                  type="text"
                  value={clubDesc}
                  onChange={(e) => setClubDesc(e.target.value)}
                  placeholder="Rövid leírás a klub céljáról..."
                  className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-sm text-white"
                />
                <button
                  type="submit"
                  className="h-11 rounded-xl bg-sky-500 px-5 text-xs font-semibold text-slate-950 hover:bg-sky-400"
                >
                  Klub létrehozása
                </button>
              </form>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {clubs.map((c) => (
                  <div key={c.id} className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/90 p-5 flex flex-col justify-between gap-4">
                    <div>
                      <div className="flex items-center justify-between text-xs text-sky-300">
                        <span>{c.category}</span>
                        <span className="tabular-nums">{c.membersCount} tag</span>
                      </div>
                      <h4 className="mt-1 font-display text-lg font-bold text-white">{c.name}</h4>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{c.description || 'Közösségi téli klub'}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openClubWall(c)}
                        className="flex-1 h-10 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-white hover:border-sky-400"
                      >
                        Klubfal megnyitása
                      </button>
                      <button
                        type="button"
                        onClick={() => handleJoinClub(c.id)}
                        className={`h-10 rounded-xl px-4 text-xs font-semibold ${
                          c.isMember ? 'border border-sky-400/50 text-sky-300' : 'bg-sky-500 text-slate-950'
                        }`}
                      >
                        {c.isMember ? 'Kilépés' : 'Csatlakozás'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* ==================== HÓSZTORI ==================== */}
      {tab === 'stories' && (
        <div className="space-y-6">
          <form onSubmit={handleCreateStory} className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/90 p-5 space-y-3">
            <h3 className="text-sm font-bold text-white">24 órás HóSztori közzététele</h3>
            <input
              type="text"
              value={storyText}
              onChange={(e) => setStoryText(e.target.value)}
              placeholder="Mit csinálsz ma a hóban?"
              className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-sm text-white"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <select
                  value={storyTheme}
                  onChange={(e) => setStoryTheme(e.target.value)}
                  className="h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs text-white"
                >
                  <option value="winter">Téli kék háttér</option>
                  <option value="aurora">Sarki fény háttér</option>
                  <option value="festive">Ünnepi sötétkék</option>
                </select>
                <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 px-3 text-xs text-slate-700 dark:text-slate-200">
                  <ImagePlus className="h-4 w-4 text-sky-400" />
                  <span>{storyImage ? storyImage.name : 'Kép'}</span>
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => setStoryImage(e.target.files?.[0] ?? null)} />
                </label>
              </div>
              <button type="submit" className="h-10 rounded-xl bg-sky-500 px-5 text-xs font-semibold text-slate-950">
                Sztori megosztása
              </button>
            </div>
          </form>

          {stories.length === 0 ? (
            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-[#0B172A]/70 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Jelenleg nincs aktív 24 órás HóSztori.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {stories.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => handleOpenStory(s)}
                  className="relative aspect-[9/14] overflow-hidden rounded-2xl border border-sky-400/30 bg-gradient-to-b from-sky-900/60 to-[#081223] p-4 text-left flex flex-col justify-between"
                >
                  {s.mediaUrl && (
                    <img
                      src={s.mediaUrl}
                      alt={s.authorUsername}
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 h-full w-full object-cover opacity-75"
                    />
                  )}
                  <div className="relative z-10 flex items-center gap-2">
                    <AvatarWithFrame avatarUrl={s.authorAvatar} username={s.authorUsername} size="sm" />
                    <span className="text-xs font-semibold text-white drop-shadow">@{s.authorUsername}</span>
                  </div>
                  <div className="relative z-10">
                    {s.textContent && <p className="text-xs font-medium text-white line-clamp-4 drop-shadow">{s.textContent}</p>}
                    <p className="mt-1 text-[10px] text-sky-200 tabular-nums">{s.viewsCount} megtekintés</p>
                  </div>
                </button>
              ))}
            </div>
          )}

          {activeStory && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4">
              <div className="relative w-full max-w-sm aspect-[9/16] rounded-3xl overflow-hidden border border-sky-400/40 bg-gradient-to-b from-sky-900 to-[#060D1A] p-5 flex flex-col justify-between">
                {activeStory.mediaUrl && (
                  <img
                    src={activeStory.mediaUrl}
                    alt={activeStory.authorUsername}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                )}
                <div className="relative z-10 flex items-center justify-between">
                  <span className="text-sm font-bold text-white drop-shadow">@{activeStory.authorUsername}</span>
                  <button
                    type="button"
                    onClick={() => setActiveStory(null)}
                    className="rounded-full bg-black/50 p-2 text-white"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
                <div className="relative z-10 rounded-2xl bg-black/55 p-4 backdrop-blur-md">
                  <p className="text-sm text-white">{activeStory.textContent}</p>
                  <p className="mt-1 text-[11px] text-sky-300">
                    {formatHuDate(activeStory.createdAt)} · {activeStory.viewsCount} megtekintés
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== HÓKÉRDÉS ==================== */}
      {tab === 'polls' && (
        <div className="space-y-6">
          <form onSubmit={handleCreatePoll} className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/90 p-5 space-y-3">
            <h3 className="text-sm font-bold text-white">Új HóKérdés szavazás</h3>
            <input
              type="text"
              required
              value={pollQuestion}
              onChange={(e) => setPollQuestion(e.target.value)}
              placeholder="Mi a kérdésed a közösséghez?"
              className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-sm text-white"
            />
            <div className="space-y-2">
              {pollOptions.map((opt, idx) => (
                <input
                  key={idx}
                  type="text"
                  value={opt}
                  onChange={(e) => {
                    const copy = [...pollOptions];
                    copy[idx] = e.target.value;
                    setPollOptions(copy);
                  }}
                  placeholder={`${idx + 1}. válaszlehetőség`}
                  className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-xs text-white"
                />
              ))}
            </div>
            <div className="flex items-center justify-between">
              {pollOptions.length < 5 ? (
                <button
                  type="button"
                  onClick={() => setPollOptions((prev) => [...prev, ''])}
                  className="inline-flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300"
                >
                  <Plus className="h-4 w-4" />
                  <span>Új opció</span>
                </button>
              ) : (
                <span />
              )}
              <button type="submit" className="h-10 rounded-xl bg-sky-500 px-5 text-xs font-semibold text-slate-950">
                Szavazás indítása
              </button>
            </div>
          </form>

          <div className="space-y-4">
            {polls.map((poll) => (
              <div key={poll.id} className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/90 p-5 space-y-3">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>@{poll.authorUsername}</span>
                  <span className="tabular-nums">{poll.totalVotes} szavazat</span>
                </div>
                <h4 className="font-display text-base font-bold text-white">{poll.question}</h4>
                <div className="space-y-2">
                  {poll.options.map((opt, idx) => {
                    const pct = poll.totalVotes > 0 ? Math.round((opt.votes / poll.totalVotes) * 100) : 0;
                    const chosen = poll.myVote === idx;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleVotePoll(poll.id, idx)}
                        className={`relative w-full overflow-hidden rounded-xl border p-3 text-left text-xs transition-colors ${
                          chosen ? 'border-sky-400 bg-sky-500/15' : 'border-slate-300 dark:border-slate-700 bg-white/90 dark:bg-slate-900/80 hover:border-sky-400/50'
                        }`}
                      >
                        <div
                          className="absolute inset-y-0 left-0 bg-sky-500/20 transition-all"
                          style={{ width: `${pct}%` }}
                        />
                        <div className="relative z-10 flex items-center justify-between font-medium text-white">
                          <span>{opt.label}</span>
                          <span className="font-mono tabular-nums text-sky-300">{pct}% ({opt.votes})</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================== HÓPÁRBAJ ==================== */}
      {tab === 'duels' && (
        <div className="space-y-6">
          <form onSubmit={handleCreateDuel} className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/90 p-5 space-y-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Flame className="h-4 w-4 text-amber-400" />
              <span>Új HóPárbaj kihívás</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={duelTitle}
                onChange={(e) => setDuelTitle(e.target.value)}
                placeholder="Kihívás címe (pl. Legszebb hóember)"
                className="h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-sm text-white"
              />
              <input
                type="text"
                value={duelTag}
                onChange={(e) => setDuelTag(e.target.value)}
                placeholder="Hashtag (pl. hóember)"
                className="h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-sm text-white"
              />
            </div>
            <input
              type="text"
              value={duelDesc}
              onChange={(e) => setDuelDesc(e.target.value)}
              placeholder="Kihívás szabályai röviden..."
              className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-sm text-white"
            />
            <button type="submit" className="h-10 rounded-xl bg-sky-500 px-5 text-xs font-semibold text-slate-950">
              Kihívás indítása
            </button>
          </form>

          <div className="space-y-4">
            {duels.map((d) => (
              <div key={d.id} className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/90 p-5 space-y-4">
                <div>
                  <p className="text-xs text-sky-400">#{d.hashtag} · Indította: @{d.creatorUsername}</p>
                  <h4 className="font-display text-lg font-bold text-white mt-0.5">{d.title}</h4>
                  {d.description && <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{d.description}</p>}
                </div>

                <div className="space-y-2">
                  {d.entries.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/80 px-4 py-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-sky-300">@{entry.authorUsername}</p>
                        <p className="text-sm text-white">{entry.entryText}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleVoteDuel(d.id, entry.id)}
                        className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold ${
                          d.myVoteEntryId === entry.id
                            ? 'bg-sky-500 text-slate-950'
                            : 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-sky-400'
                        }`}
                      >
                        <Vote className="h-4 w-4" />
                        <span className="tabular-nums">{entry.votesCount}</span>
                      </button>
                    </div>
                  ))}
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={entryTexts[d.id] ?? ''}
                    onChange={(e) => setEntryTexts((prev) => ({ ...prev, [d.id]: e.target.value }))}
                    placeholder="Nevezz be egy ötlettel vagy válasszal..."
                    className="flex-1 h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() => handleSubmitDuelEntry(d.id)}
                    className="h-10 rounded-xl border border-sky-400/50 px-4 text-xs font-semibold text-sky-300 hover:bg-sky-500/15"
                  >
                    Nevezés
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================== HÓESEMÉNYEK ==================== */}
      {tab === 'events' && (
        <div className="space-y-6">
          <form onSubmit={handleCreateEvent} className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/90 p-5 space-y-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Calendar className="h-4 w-4 text-sky-400" />
              <span>Új közös téli esemény (HóNaptár)</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                value={eventTitle}
                onChange={(e) => setEventTitle(e.target.value)}
                placeholder="Esemény címe"
                className="h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-sm text-white"
              />
              <input
                type="datetime-local"
                required
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                className="h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-xs text-white"
              />
              <input
                type="text"
                required
                value={eventLocation}
                onChange={(e) => setEventLocation(e.target.value)}
                placeholder="Helyszín (pl. Városligeti Jégpálya)"
                className="h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-sm text-white"
              />
            </div>
            <input
              type="text"
              value={eventDesc}
              onChange={(e) => setEventDesc(e.target.value)}
              placeholder="Program részletei..."
              className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-sm text-white"
            />
            <button type="submit" className="h-10 rounded-xl bg-sky-500 px-5 text-xs font-semibold text-slate-950">
              Esemény közzététele
            </button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {events.map((ev) => (
              <div key={ev.id} className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/90 p-5 space-y-3">
                <div className="flex items-center justify-between text-xs text-sky-300">
                  <span>{new Date(ev.eventDate).toLocaleString('hu-HU')}</span>
                  <span className="tabular-nums">{ev.rsvpCount} résztvevő</span>
                </div>
                <h4 className="font-display text-lg font-bold text-white">{ev.title}</h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-sky-400" />
                  <span>{ev.location}</span>
                </p>
                {ev.description && <p className="text-xs text-slate-500 dark:text-slate-400">{ev.description}</p>}
                <button
                  type="button"
                  onClick={() => handleRsvp(ev.id)}
                  className={`w-full h-11 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 ${
                    ev.isGoing
                      ? 'border border-sky-400/60 bg-sky-500/15 text-sky-300'
                      : 'bg-sky-500 text-slate-950 hover:bg-sky-400'
                  }`}
                >
                  {ev.isGoing ? <Check className="h-4 w-4" /> : <Users className="h-4 w-4" />}
                  <span>{ev.isGoing ? 'Részt veszek (visszavonás)' : 'Részt veszek'}</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================== HÓBARÁT ==================== */}
      {tab === 'friends' && (
        <div className="space-y-6">
          {!currentUser ? (
            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/90 p-10 text-center space-y-4">
              <p className="text-sm text-slate-600 dark:text-slate-300">Jelentkezz be a HóBarát kapcsolatok kezeléséhez.</p>
              <button
                type="button"
                onClick={onRequireAuth}
                className="h-11 rounded-xl bg-sky-500 px-6 text-xs font-semibold text-slate-950"
              >
                Bejelentkezés
              </button>
            </div>
          ) : friendships.length === 0 ? (
            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/80 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Még nincsenek HóBarát kapcsolataid. Nyiss meg egy profilt a keresőből, és küldj HóBarát jelölést!
            </div>
          ) : (
            <div className="space-y-4">
              {friendships
                .filter((f) => f.status === 'pending' && f.direction === 'incoming')
                .map((f) => (
                  <div
                    key={f.id}
                    className="rounded-2xl border border-sky-400/30 bg-white dark:bg-[#0B172A] p-4 flex items-center justify-between gap-3"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenUserProfile(f.friendUsername)}
                      className="flex items-center gap-3 text-left"
                    >
                      <AvatarWithFrame avatarUrl={f.friendAvatar} username={f.friendUsername} frameId={f.friendFrame} />
                      <div>
                        <p className="text-sm font-semibold text-white">@{f.friendUsername}</p>
                        <p className="text-xs text-sky-300">Bejövő HóBarát jelölés</p>
                      </div>
                    </button>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleRespondFriend(f.id, true)}
                        className="h-10 rounded-xl bg-sky-500 px-4 text-xs font-semibold text-slate-950"
                      >
                        Elfogadás
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRespondFriend(f.id, false)}
                        className="h-10 rounded-xl border border-slate-300 dark:border-slate-700 px-3 text-xs text-slate-600 dark:text-slate-300"
                      >
                        Elutasítás
                      </button>
                    </div>
                  </div>
                ))}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {friendships
                  .filter((f) => f.status === 'accepted')
                  .map((f) => (
                    <div
                      key={f.id}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/90 p-4 flex items-center justify-between gap-3"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenUserProfile(f.friendUsername)}
                        className="flex items-center gap-3 text-left"
                      >
                        <AvatarWithFrame
                          avatarUrl={f.friendAvatar}
                          username={f.friendUsername}
                          frameId={f.friendFrame}
                        />
                        <div>
                          <p className="text-sm font-semibold text-white">@{f.friendUsername}</p>
                          <p className="text-xs text-emerald-300 flex items-center gap-1">
                            <UserCheck className="h-3.5 w-3.5" />
                            <span>HóBarát</span>
                          </p>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onMessageUser({ id: f.friendId, username: f.friendUsername, avatarUrl: f.friendAvatar })
                        }
                        className="h-10 rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 text-xs font-medium text-sky-300 hover:border-sky-400"
                      >
                        Üzenet
                      </button>
                    </div>
                  ))}
              </div>

              {friendships
                .filter((f) => f.status === 'pending' && f.direction === 'outgoing')
                .map((f) => (
                  <div
                    key={f.id}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-[#0B172A]/60 p-4 flex items-center justify-between"
                  >
                    <span className="text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2">
                      <UserPlus className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                      Függőben lévő jelölés: @{f.friendUsername}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRespondFriend(f.id, false)}
                      className="text-xs text-rose-400 hover:underline"
                    >
                      Visszavonás
                    </button>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {/* ==================== HÓCSATA ==================== */}
      {tab === 'snowbattle' && (
        <div className="space-y-6">
          <div className="rounded-3xl border border-sky-400/25 bg-gradient-to-br from-[#0B1B34] to-[#081223] p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-bold text-white flex items-center gap-2">
                  <Snowflake className="h-5 w-5 text-sky-400" />
                  <span>Hócsata Aréna: Jegesek vs Hópihék</span>
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                  Válassz csapatot, dobj hógolyót (5 mp töltési idő), és gyűjts pontokat a csapatodnak!
                </p>
              </div>
              {snowBattle?.myPlayer && (
                <div className="rounded-2xl border border-sky-400/35 bg-sky-500/10 px-4 py-2 text-right">
                  <p className="text-[11px] text-sky-300">Csapatod: {snowBattle.myPlayer.team}</p>
                  <p className="font-mono text-sm font-bold text-white tabular-nums">
                    {snowBattle.myPlayer.score} pont · {snowBattle.myPlayer.throwsCount} dobás
                  </p>
                </div>
              )}
            </div>

            {snowBattle && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {snowBattle.teams.map((t) => {
                  const isMine = snowBattle.myPlayer?.team === t.name;
                  return (
                    <div
                      key={t.name}
                      className={`rounded-2xl border p-5 space-y-3 ${
                        isMine ? 'border-sky-400 bg-sky-500/15' : 'border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/70'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-display text-lg font-bold text-white">{t.name}</span>
                        <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">{t.members} játékos</span>
                      </div>
                      <p className="font-mono text-3xl font-bold text-sky-300 tabular-nums">{t.totalScore} pont</p>
                      <button
                        type="button"
                        onClick={() => handleJoinSnowTeam(t.name as 'Jegesek' | 'Hópihék')}
                        className={`w-full h-11 rounded-xl text-xs font-semibold ${
                          isMine
                            ? 'border border-sky-400/60 text-sky-200'
                            : 'bg-sky-500 text-slate-950 hover:bg-sky-400'
                        }`}
                      >
                        {isMine ? 'Aktív csapatod' : `Csatlakozás: ${t.name}`}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex justify-center pt-1">
              <button
                type="button"
                disabled={throwingSnowball}
                onClick={handleThrowSnowball}
                className="inline-flex h-12 items-center gap-2 rounded-xl bg-sky-500 px-8 text-sm font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-50 shadow-lg shadow-sky-500/20"
              >
                <Snowflake className="h-5 w-5" />
                <span>{throwingSnowball ? 'Dobás...' : 'Hógolyó dobása! (+2 HóCoin)'}</span>
              </button>
            </div>
          </div>

          <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/90 divide-y divide-slate-800/70">
            <div className="p-4 text-sm font-bold text-white">Legjobb Hócsata harcosok</div>
            {!snowBattle || snowBattle.topPlayers.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">Még senki nem dobott hógolyót. Légy te az első!</p>
            ) : (
              snowBattle.topPlayers.map((p, idx) => (
                <button
                  key={p.userId}
                  type="button"
                  onClick={() => onOpenUserProfile(p.username)}
                  className="w-full px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-900/60 text-left"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-6 font-mono text-xs font-bold text-sky-400">#{idx + 1}</span>
                    <AvatarWithFrame avatarUrl={p.avatarUrl} username={p.username} size="sm" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-white">@{p.username}</span>
                        <UserIdentityBadges role={p.role} compact />
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {p.team} · {p.throwsCount} dobás
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-sm font-bold text-sky-300 tabular-nums">{p.score} pt</span>
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {/* ==================== HETI BAJNOKSÁG ==================== */}
      {tab === 'championship' && (
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/90 divide-y divide-slate-800/70">
          <div className="p-5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Trophy className="h-5 w-5 text-amber-400" />
              <div>
                <h2 className="font-display text-lg font-bold text-white">Heti Bajnokság (7 napos ranglista)</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">Videók (25 pt), kedvelések (6 pt), kommentek (3 pt) és Hócsata alapján</p>
              </div>
            </div>
          </div>
          {championship.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">Még nincs bajnoki pontszám erre a hétre.</p>
          ) : (
            championship.map((c) => (
              <button
                key={c.userId}
                type="button"
                onClick={() => onOpenUserProfile(c.username)}
                className="w-full px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-900/60 text-left"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-7 font-mono text-sm font-bold text-amber-300 tabular-nums">#{c.position}</span>
                  <AvatarWithFrame avatarUrl={c.avatarUrl} username={c.username} frameId={c.equippedFrame} size="md" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-white truncate">@{c.username}</span>
                      <UserIdentityBadges role={c.role} compact />
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {c.weeklyVideos} videó · {c.weeklyLikes} lájk · {c.weeklyComments} komment · {c.battleScore} csata
                    </p>
                  </div>
                </div>
                <span className="font-mono text-sm font-bold text-sky-300 tabular-nums shrink-0">
                  {c.championshipScore} pt
                </span>
              </button>
            ))
          )}
        </div>
      )}

      {/* ==================== HÓNAP VIDEÓSA ==================== */}
      {tab === 'creator_month' && (
        <div className="space-y-5">
          {!creatorMonth?.creator ? (
            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/80 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Még nincs kiválasztott Hónap Videósa. Tölts fel videót és gyűjts kedveléseket!
            </div>
          ) : (
            <>
              <div className="rounded-3xl border border-amber-400/30 bg-gradient-to-r from-[#0C1D38] via-[#102546] to-[#0B172A] p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <AvatarWithFrame
                      avatarUrl={creatorMonth.creator.avatarUrl}
                      username={creatorMonth.creator.username}
                      frameId={creatorMonth.creator.equippedFrame}
                      size="xl"
                    />
                    <div>
                      <p className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
                        <Crown className="h-4 w-4" />
                        <span>
                          {creatorMonth.creator.isOwnerPicked ? 'Tulajdonos által kiemelt alkotó' : 'A Hónap Vezető Videósa'}
                        </span>
                      </p>
                      <div className="flex items-center gap-2 flex-wrap mt-1">
                        <button
                          type="button"
                          onClick={() => onOpenUserProfile(creatorMonth.creator!.username)}
                          className="font-display text-2xl font-bold text-white hover:text-sky-300"
                        >
                          @{creatorMonth.creator.username}
                        </button>
                        <UserIdentityBadges role={creatorMonth.creator.role} />
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 max-w-xl">
                        {creatorMonth.creator.bio || 'Kiemelkedő közösségi alkotó a HóTikTokon.'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenUserProfile(creatorMonth.creator!.username)}
                    className="h-10 rounded-xl bg-amber-400 px-5 text-xs font-bold text-slate-950 hover:bg-amber-300"
                  >
                    Profil megnyitása
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[
                    { label: 'Videók', val: creatorMonth.creator.videosCount },
                    { label: 'Megtekintések', val: creatorMonth.creator.totalViews },
                    { label: 'Kedvelések', val: creatorMonth.creator.totalLikes },
                    { label: 'Követők', val: creatorMonth.creator.followersCount },
                  ].map((s) => (
                    <div key={s.label} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/70 p-3.5">
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{s.label}</p>
                      <p className="font-mono text-xl font-bold text-white tabular-nums mt-1">
                        {formatCompactCount(s.val)}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {creatorMonth.topVideos.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {creatorMonth.topVideos.map((v) => (
                    <div key={v.id} className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-950">
                      <div className="aspect-[9/16] relative">
                        {v.thumbnailUrl ? (
                          <img src={v.thumbnailUrl} alt={v.description} className="h-full w-full object-cover" />
                        ) : (
                          <video src={v.videoUrl} muted className="h-full w-full object-cover" />
                        )}
                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 p-2.5">
                          <p className="text-xs text-white line-clamp-2">{v.description || 'Videó'}</p>
                          <p className="text-[10px] font-mono text-sky-300 mt-1">{formatCompactCount(v.viewsCount)} megtekintés</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ==================== VIP KLUB ==================== */}
      {tab === 'vip' && (
        <div className="space-y-5">
          {!currentUser ? (
            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/90 p-10 text-center space-y-4">
              <Lock className="mx-auto h-8 w-8 text-amber-400" />
              <p className="text-sm text-slate-600 dark:text-slate-300">Jelentkezz be a VIP Téli Klub megtekintéséhez!</p>
              <button
                type="button"
                onClick={onRequireAuth}
                className="h-11 rounded-xl bg-sky-500 px-6 text-xs font-semibold text-slate-950"
              >
                Bejelentkezés
              </button>
            </div>
          ) : vipState && !vipState.hasAccess ? (
            <div className="rounded-3xl border border-amber-400/30 bg-white/90 dark:bg-[#0B172A]/90 p-8 text-center space-y-3">
              <Crown className="mx-auto h-10 w-10 text-amber-400" />
              <h3 className="font-display text-xl font-bold text-white">Exkluzív VIP Téli Klub</h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 max-w-lg mx-auto">{vipState.requirementText}</p>
            </div>
          ) : (
            <>
              <form onSubmit={handlePostVip} className="rounded-3xl border border-amber-400/30 bg-white/90 dark:bg-[#0B172A]/90 p-5 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                  <Crown className="h-4 w-4" />
                  <span>VIP Téli Szalon — Exkluzív közösségi fal</span>
                </div>
                <textarea
                  rows={2}
                  value={vipPostText}
                  onChange={(e) => setVipPostText(e.target.value)}
                  placeholder="Írj egy exkluzív VIP bejegyzést a többi VIP tagnak..."
                  className="w-full rounded-2xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 text-sm text-white"
                />
                <button
                  type="submit"
                  className="h-10 rounded-xl bg-amber-400 px-5 text-xs font-bold text-slate-950 hover:bg-amber-300"
                >
                  Közzététel a VIP Klubban
                </button>
              </form>

              <div className="space-y-3">
                {(vipState?.posts ?? []).length === 0 ? (
                  <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">Még nincs VIP bejegyzés.</p>
                ) : (
                  vipState?.posts.map((p) => (
                    <div key={p.id} className="rounded-2xl border border-amber-400/20 bg-white/90 dark:bg-[#0B172A]/90 p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenUserProfile(p.username)}
                          className="flex items-center gap-2.5 text-left"
                        >
                          <AvatarWithFrame avatarUrl={p.avatarUrl} username={p.username} frameId={p.equippedFrame} size="sm" />
                          <span className="text-sm font-semibold text-white">@{p.username}</span>
                          <UserIdentityBadges role={p.role} compact />
                        </button>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">{formatHuDate(p.createdAt)}</span>
                      </div>
                      <p className="text-sm text-slate-100 whitespace-pre-line">{p.content}</p>
                    </div>
                  ))
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* ==================== KIHÍVÁSGENERÁTOR ==================== */}
      {tab === 'challenge' && (
        <div className="space-y-5">
          <div className="rounded-3xl border border-sky-400/30 bg-gradient-to-br from-[#0B1B34] to-[#0B172A] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-bold text-white flex items-center gap-2">
                  <Dice5 className="h-5 w-5 text-sky-400" />
                  <span>Téli Videós Kihívásgenerátor</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Sorsolj egy kreatív témát a következő HóTikTok videódhoz!</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (challengeIdeas.length > 0) {
                    setPickedChallenge(challengeIdeas[Math.floor(Math.random() * challengeIdeas.length)]);
                  }
                }}
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-sky-500 px-5 text-xs font-bold text-slate-950 hover:bg-sky-400"
              >
                <Dice5 className="h-4 w-4" />
                <span>Új ötlet sorsolása</span>
              </button>
            </div>

            {pickedChallenge && (
              <div className="rounded-2xl border border-sky-400/40 bg-sky-500/10 p-5 space-y-2">
                <div className="flex items-center justify-between text-xs text-sky-300 font-semibold">
                  <span>{pickedChallenge.category}</span>
                  <span>#{pickedChallenge.hashtag}</span>
                </div>
                <h3 className="font-display text-lg font-bold text-white">{pickedChallenge.title}</h3>
                <p className="text-sm text-slate-700 dark:text-slate-200">{pickedChallenge.prompt}</p>
                <p className="text-xs text-amber-300 pt-1">Tipp: {pickedChallenge.rewardHint}</p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {challengeIdeas.map((idea) => (
              <div key={idea.title} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/90 p-5 space-y-2">
                <div className="flex items-center justify-between text-[11px] text-sky-300 font-semibold">
                  <span>{idea.category}</span>
                  <span>#{idea.hashtag}</span>
                </div>
                <h4 className="font-display text-base font-bold text-white">{idea.title}</h4>
                <p className="text-xs text-slate-600 dark:text-slate-300">{idea.prompt}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================== HÓFESZTIVÁL ==================== */}
      {tab === 'festival' && (
        <div className="space-y-5">
          <div className="rounded-3xl border border-sky-400/25 bg-gradient-to-r from-[#0B1E38] to-[#0B172A] p-6">
            <h2 className="font-display text-xl font-bold text-white flex items-center gap-2">
              <Award className="h-5 w-5 text-amber-400" />
              <span>{festival?.eventTitle || 'Téli Hófesztivál'}</span>
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
              Jelentkezz be az ünnepi fesztiválállomásokra a közösségi jutalmakért!
              {festival?.eventUntil && ` · Időpontig: ${new Date(festival.eventUntil).toLocaleString('hu-HU')}`}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(festival?.activities ?? []).map((act) => (
              <div key={act.key} className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/90 p-5 space-y-3 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between text-xs text-sky-300">
                    <span>+{act.coins} HóCoin · +{act.points} HóPont</span>
                    <span className="tabular-nums text-slate-500 dark:text-slate-400">{act.totalParticipants} résztvevő</span>
                  </div>
                  <h3 className="font-display text-lg font-bold text-white mt-1">{act.title}</h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{act.description}</p>
                </div>
                <button
                  type="button"
                  disabled={act.checkedIn}
                  onClick={() => handleFestivalCheckin(act.key)}
                  className={`h-11 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 ${
                    act.checkedIn
                      ? 'border border-emerald-400/40 bg-emerald-500/10 text-emerald-300'
                      : 'bg-sky-500 text-slate-950 hover:bg-sky-400'
                  }`}
                >
                  {act.checkedIn && <Check className="h-4 w-4" />}
                  <span>{act.checkedIn ? 'Teljesítve ezen a fesztiválon' : 'Részvétel és jutalom begyűjtése'}</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================== KÖZÖS VIDEÓK ==================== */}
      {tab === 'collabs' && (
        <div className="space-y-6">
          <form onSubmit={handleCreateCollab} className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/90 p-5 space-y-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Film className="h-4 w-4 text-sky-400" />
              <span>Új közös videóprojekt (Kollaboráció)</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={collabTitle}
                onChange={(e) => setCollabTitle(e.target.value)}
                placeholder="Projekt címe (pl. Téli montázs 2026)"
                className="h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-sm text-white"
              />
              <input
                type="text"
                value={collabRoleNote}
                onChange={(e) => setCollabRoleNote(e.target.value)}
                placeholder="Saját szereped csatlakozáskor (pl. Vágó, Szereplő)"
                className="h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-sm text-white"
              />
            </div>
            <input
              type="text"
              required
              value={collabDesc}
              onChange={(e) => setCollabDesc(e.target.value)}
              placeholder="Mit készítetek közösen? (min. 8 karakter)"
              className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-sm text-white"
            />
            <button type="submit" className="h-10 rounded-xl bg-sky-500 px-5 text-xs font-semibold text-slate-950">
              Projekt meghirdetése
            </button>
          </form>

          <div className="space-y-4">
            {collabs.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">Még nincs közös videóprojekt.</p>
            ) : (
              collabs.map((c) => (
                <div key={c.id} className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/90 p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs text-sky-300">
                        Vezető: @{c.creatorUsername} · {c.participantsCount} résztvevő
                      </p>
                      <h4 className="font-display text-lg font-bold text-white">{c.title}</h4>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleCollabJoin(c.id)}
                      className={`h-10 rounded-xl px-4 text-xs font-semibold ${
                        c.isJoined
                          ? 'border border-sky-400/50 text-sky-300'
                          : 'bg-sky-500 text-slate-950 hover:bg-sky-400'
                      }`}
                    >
                      {c.isJoined ? 'Kilépés a projektből' : 'Csatlakozás'}
                    </button>
                  </div>
                  <p className="text-sm text-slate-600 dark:text-slate-300">{c.description}</p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {c.participants.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => onOpenUserProfile(p.username)}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/80 px-2.5 py-1 text-[11px] text-slate-700 dark:text-slate-200 hover:border-sky-400"
                      >
                        @{p.username} <span className="text-slate-500 dark:text-slate-400">({p.roleNote})</span>
                      </button>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ==================== RAJONGÓI KLUBOK ==================== */}
      {tab === 'fanclubs' && (
        <div className="space-y-6">
          {activeFanClub ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between rounded-3xl border border-sky-400/25 bg-white dark:bg-[#0B172A] p-5">
                <div>
                  <h3 className="font-display text-xl font-bold text-white">{activeFanClub.name}</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Alapító: @{activeFanClub.creatorUsername} · {activeFanClub.membersCount} tag
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveFanClub(null)}
                  className="h-10 rounded-xl border border-slate-300 dark:border-slate-700 px-4 text-xs text-slate-700 dark:text-slate-200"
                >
                  Vissza a klubokhoz
                </button>
              </div>

              <form onSubmit={handlePostFanClubMessage} className="flex gap-2">
                <input
                  type="text"
                  value={fanClubMsgText}
                  onChange={(e) => setFanClubMsgText(e.target.value)}
                  placeholder="Üzenet írása a rajongói klub falára..."
                  className="flex-1 h-12 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B172A] px-4 text-sm text-white"
                />
                <button type="submit" className="h-12 rounded-xl bg-sky-500 px-5 text-xs font-semibold text-slate-950">
                  Küldés
                </button>
              </form>

              <div className="space-y-3">
                {fanClubMessages.length === 0 ? (
                  <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">Még nincs üzenet ebben a rajongói klubban.</p>
                ) : (
                  fanClubMessages.map((m) => (
                    <div key={m.id} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/90 p-4 space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-white flex items-center gap-2">
                          @{m.username}
                          <UserIdentityBadges role={m.role} compact />
                        </span>
                        <span className="text-slate-500 dark:text-slate-400">{formatHuDate(m.createdAt)}</span>
                      </div>
                      <p className="text-sm text-slate-700 dark:text-slate-200">{m.message}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : (
            <>
              <form onSubmit={handleCreateFanClub} className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/90 p-5 space-y-3">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Heart className="h-4 w-4 text-rose-400" />
                  <span>Új Rajongói Klub indítása</span>
                </h3>
                <input
                  type="text"
                  required
                  value={fanClubName}
                  onChange={(e) => setFanClubName(e.target.value)}
                  placeholder="Rajongói klub neve"
                  className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-sm text-white"
                />
                <input
                  type="text"
                  value={fanClubDesc}
                  onChange={(e) => setFanClubDesc(e.target.value)}
                  placeholder="Rövid bemutató..."
                  className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-sm text-white"
                />
                <button type="submit" className="h-10 rounded-xl bg-sky-500 px-5 text-xs font-semibold text-slate-950">
                  Rajongói klub létrehozása
                </button>
              </form>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {fanClubs.map((fc) => (
                  <div key={fc.id} className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/90 p-5 space-y-3 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between text-xs text-sky-300">
                        <span>Alapító: @{fc.creatorUsername}</span>
                        <span className="tabular-nums">{fc.membersCount} rajongó</span>
                      </div>
                      <h4 className="font-display text-lg font-bold text-white mt-1">{fc.name}</h4>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{fc.description || 'Közösségi rajongói klub'}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openFanClubWall(fc)}
                        className="flex-1 h-10 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-white hover:border-sky-400 inline-flex items-center justify-center gap-1.5"
                      >
                        <MessageSquare className="h-3.5 w-3.5" />
                        <span>Üzenőfal</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleJoinFanClub(fc.id)}
                        className={`h-10 rounded-xl px-4 text-xs font-semibold ${
                          fc.isMember ? 'border border-sky-400/50 text-sky-300' : 'bg-sky-500 text-slate-950'
                        }`}
                      >
                        {fc.isMember ? 'Kilépés' : 'Csatlakozás'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
