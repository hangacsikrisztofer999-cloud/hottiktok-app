import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  Archive,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Compass,
  Edit3,
  Film,
  GraduationCap,
  HeartHandshake,
  HelpCircle,
  Image as ImageIcon,
  LifeBuoy,
  Lock,
  MapPin,
  Megaphone,
  Mic,
  Play,
  Radio,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { apiFetch, formatCompactCount, formatHuDate } from '../api';
import type { AdPlacementItem, AnnouncementItem, PlatformState, SupportTicketItem, User, VideoItem } from '../types';
import { HoIcon } from './HoIcon';

export type PortalSubpage =
  | 'announcements'
  | 'cinema'
  | 'blog'
  | 'podcast'
  | 'map'
  | 'academy'
  | 'archive'
  | 'live'
  | 'support'
  | 'wellbeing'
  | 'rules';

interface ExplorePortalViewProps {
  currentUser: User | null;
  platformState?: PlatformState;
  initialSubpage?: PortalSubpage | null;
  onRequireAuth: () => void;
  onOpenVideo: (videoId: string, list: VideoItem[]) => void;
  onProgressUpdated: () => void;
  onOpenWellbeing?: () => void;
}

interface PortalPermissionsState {
  can_edit_blog: boolean;
  can_edit_announcements: boolean;
  can_edit_podcast: boolean;
  can_edit_academy: boolean;
  can_edit_map: boolean;
  can_edit_archive: boolean;
}

interface BlogPostItem {
  id: string;
  userId: string;
  authorUsername: string;
  authorAvatar: string;
  authorRole: string;
  title: string;
  summary: string;
  content: string;
  category: string;
  coverUrl: string;
  status: string;
  updatedAt: string | null;
  createdAt: string;
}

interface PodcastItem {
  id: string;
  authorUsername: string;
  authorAvatar: string;
  title: string;
  description: string;
  audioUrl: string;
  coverUrl: string;
  category: string;
  durationText: string;
  playsCount: number;
  createdAt: string;
}

interface PlaceItem {
  id: string;
  authorUsername: string;
  name: string;
  city: string;
  description: string;
  category: string;
  zone: string;
  icon: string;
  isFeatured: boolean;
  createdAt: string;
}

interface LessonItem {
  id: string;
  authorUsername: string;
  title: string;
  summary: string;
  content: string;
  level: string;
  category: string;
  completed: boolean;
  createdAt: string;
}

interface LiveStreamItem {
  id: string;
  userId: string;
  authorUsername: string;
  authorAvatar: string;
  title: string;
  scheduledFor: string;
  status: string;
  createdAt: string;
}

const VIRTUAL_MAP_ZONES = [
  { id: 'Összes', label: 'Minden Zóna', desc: 'A HóTikTok összes virtuális téli találkozóhelye.' },
  { id: 'Főterület', label: 'Havas Főtér', desc: 'Központi karácsonyfa, közös beszélgetések és köszöntők.' },
  { id: 'Jégpalota', label: 'Kristály Jégpalota', desc: 'Kreatív stúdió, művészeti kihívások és fényshow zóna.' },
  { id: 'Adventi Vásár', label: 'Adventi Vásár', desc: 'Ajándékozás, HóCoin piac és ünnepi közösségi standok.' },
  { id: 'Szánkóvölgy', label: 'Havas Szánkóvölgy', desc: 'Téli kihívások, hógolyócsaták és játékos közösségi terek.' },
];

const WELLBEING_TOPICS_10 = [
  { id: 'stressz', title: '1. Téli feszültség és stressz oldása', body: 'Rövid légzési rutinok és napvégi lelassulás a túlterheltség csökkentésére.' },
  { id: 'onbizalom', title: '2. Önbizalom és önelfogadás', body: 'Az összehasonlítás elengedése és a saját kis napi sikerek tudatosítása.' },
  { id: 'magany', title: '3. Téli magány és kapcsolódás', body: 'Biztonságos közösségi kapcsolódás és apró kezdeményezések mások felé.' },
  { id: 'alvas', title: '4. Pihenés és digitális egyensúly', body: 'Képernyőszünetek, esti lecsendesedés és nyugodt alvási szokások.' },
  { id: 'hatarok', title: '5. Egészséges online határok', body: 'Hogyan mondjunk nemet, és hogyan védjük a saját lelki terünket online.' },
  { id: 'bantalmazas', title: '6. Online bántalmazás kezelése', body: 'Tiltás, némítás, jelentés és érzelmi eltávolodás bántó kommentek esetén.' },
  { id: 'teljesitmeny', title: '7. Teljesítménykényszer elengedése', body: 'A kreativitás öröme lájkszámok és elvárások nélkül.' },
  { id: 'csalad', title: '8. Ünnepi családi és baráti feszültségek', body: 'Higgadt kommunikáció és belső nyugalom ünnepi időszakokban.' },
  { id: 'hala', title: '9. Napi hála és pozitív fókusz', body: 'Naponta 3 apró jó dolog rögzítése privát naplóban.' },
  { id: 'segitseg', title: '10. Mikor érdemes szakemberhez fordulni?', body: 'Tájékoztató útmutató arról, hogyan kérjünk valódi pszichológiai vagy orvosi segítséget.' },
];

const COMMUNITY_RULES_9 = [
  { id: '1', title: '1. Korhatár és valós fiókhasználat', body: 'A HóTikTokot 14 éven felüliek használhatják. Tilos mások nevében regisztrálni vagy megtévesztő fiókot fenntartani.' },
  { id: '2', title: '2. Zaklatás és gyűlöletbeszéd tilalma', body: 'Zéró tolerancia vonatkozik a zaklatásra, fenyegetésre, megfélemlítésre, gyűlöletkeltésre és személyeskedő támadásokra.' },
  { id: '3', title: '3. Kiskorúak és biztonság védelme', body: 'Tilos minden kiskorúakat veszélyeztető vagy kizsákmányoló tartalom, illetve az ilyen jellegű kommunikáció.' },
  { id: '4', title: '4. Szellemi tulajdon és saját alkotások', body: 'Csak olyan videót, képet, hanganyagot és matricát tölts fel, amelynek közlésére jogosult vagy.' },
  { id: '5', title: '5. Adatvédelem és személyes adatok tilalma', body: 'Tilos mások privát adatait, telefonszámát, lakcímét vagy bizalmas üzeneteit engedély nélkül közzétenni.' },
  { id: '6', title: '6. Spam, csalás és manipuláció elleni szabály', body: 'Tilos a szavazat-manipuláció, több fiókos visszaélés, kéretlen reklámáradat és adathalászat.' },
  { id: '7', title: '7. HóMessenger és HóÉlő közösségi normák', body: 'Privát és csoportos üzenetekben, valamint hang- és élő szobákban is kötelező a kölcsönös tisztelet.' },
  { id: '8', title: '8. Moderáció, szankciók és fellebbezés', body: 'A szabályszegések figyelmeztetést, tartalomtörlést vagy felfüggesztést vonnak maguk után. Minden felhasználónak joga van fellebbezni a Bizalmi Központban.' },
  { id: '9', title: '9. Tulajdonosi és szerkesztői jogkörök', body: 'A HóBlog cikkeket kizárólag a Tulajdonos és a feljogosított Szerkesztők írhatnak; a rendszerbiztonságot a Tulajdonosi Központ felügyeli.' },
];

const PORTAL_CARDS: {
  id: PortalSubpage;
  num: string;
  title: string;
  desc: string;
  iconKey: string;
}[] = [
  { id: 'announcements', num: '01', title: 'HóKözlemények', desc: 'Hivatalos hírek, karbantartási és ünnepi értesítők.', iconKey: 'notif_announcement' },
  { id: 'cinema', num: '02', title: 'HóMozi', desc: 'Kiemelt téli videók moziszerű rácsnézetben.', iconKey: 'video_play' },
  { id: 'blog', num: '03', title: 'HóBlog', desc: 'Szerkesztői magazin és képes cikkek.', iconKey: 'profile_edit' },
  { id: 'podcast', num: '04', title: 'HóPodcast', desc: 'Téli hanganyagok, borítók és kategóriák.', iconKey: 'msg_voice' },
  { id: 'map', num: '05', title: 'HóTérkép', desc: 'Virtuális közösségi zónák és találkozóhelyek (GPS nélkül).', iconKey: 'nav_portal' },
  { id: 'academy', num: '06', title: 'HóAkadémia', desc: 'Alkotói útmutatók, tippek és teljesíthető leckék.', iconKey: 'game_quest' },
  { id: 'archive', num: '07', title: 'HóArchívum', desc: 'Személyes emlékek, hópelyhek és versenynevezések.', iconKey: 'profile_badge' },
  { id: 'live', num: '08', title: 'HóÉlő', desc: 'Élő és tervezett téli közvetítések menetrendje.', iconKey: 'video_chain' },
  { id: 'support', num: '09', title: 'HóTámogatás', desc: 'Privát ügyfélszolgálati jegyek és hibabejelentés.', iconKey: 'settings_security' },
  { id: 'wellbeing', num: '10', title: 'Lelki támogatás', desc: '10 privát önsegítő téma (nem sürgősségi ellátás).', iconKey: 'world_wellbeing' },
  { id: 'rules', num: '11', title: 'Közösségi szabályzat', desc: 'Kereshető közösségi és biztonsági irányelvek.', iconKey: 'settings_privacy' },
];

export function ExplorePortalView({
  currentUser,
  platformState,
  initialSubpage = null,
  onRequireAuth,
  onOpenVideo,
  onProgressUpdated,
  onOpenWellbeing,
}: ExplorePortalViewProps) {
  const [subpage, setSubpage] = useState<PortalSubpage | null>(initialSubpage);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [portalPerms, setPortalPerms] = useState<PortalPermissionsState>({
    can_edit_blog: false,
    can_edit_announcements: false,
    can_edit_podcast: false,
    can_edit_academy: false,
    can_edit_map: false,
    can_edit_archive: false,
  });

  // Announcements & Ads
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [annKindFilter, setAnnKindFilter] = useState<string>('all');
  const [annOnlyFeatured, setAnnOnlyFeatured] = useState(false);
  const [portalAds, setPortalAds] = useState<AdPlacementItem[]>([]);
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [maintenanceMessage, setMaintenanceMessage] = useState('');

  // Cinema (HóMozi)
  const [cinemaVideos, setCinemaVideos] = useState<VideoItem[]>([]);

  // Blog (Role-gated Editor)
  const [blogPosts, setBlogPosts] = useState<BlogPostItem[]>([]);
  const [editingBlogId, setEditingBlogId] = useState<string | null>(null);
  const [blogTitle, setBlogTitle] = useState('');
  const [blogSummary, setBlogSummary] = useState('');
  const [blogCat, setBlogCat] = useState('HóMagazin');
  const [blogStatus, setBlogStatus] = useState<'published' | 'draft'>('published');
  const [blogContent, setBlogContent] = useState('');
  const [blogCoverFile, setBlogCoverFile] = useState<File | null>(null);

  // Podcasts
  const [podcasts, setPodcasts] = useState<PodcastItem[]>([]);
  const [podCategoryFilter, setPodCategoryFilter] = useState('Mind');
  const [podTitle, setPodTitle] = useState('');
  const [podDesc, setPodDesc] = useState('');
  const [podCat, setPodCat] = useState('Téli beszélgetés');
  const [podDuration, setPodDuration] = useState('');
  const [podFile, setPodFile] = useState<File | null>(null);
  const [podCoverFile, setPodCoverFile] = useState<File | null>(null);
  const [playedIds, setPlayedIds] = useState<Set<string>>(new Set());

  // Virtual Map (no GPS)
  const [places, setPlaces] = useState<PlaceItem[]>([]);
  const [selectedZone, setSelectedZone] = useState('Összes');
  const [placeName, setPlaceName] = useState('');
  const [placeCity, setPlaceCity] = useState('Havas Főtér');
  const [placeCat, setPlaceCat] = useState('Közösségi tér');
  const [placeZone, setPlaceZone] = useState('Főterület');
  const [placeDesc, setPlaceDesc] = useState('');

  // Academy
  const [lessons, setLessons] = useState<LessonItem[]>([]);
  const [lessonTitle, setLessonTitle] = useState('');
  const [lessonSummary, setLessonSummary] = useState('');
  const [lessonLevel, setLessonLevel] = useState('Kezdő');
  const [lessonCategory, setLessonCategory] = useState('Alkotói útmutató');
  const [lessonContent, setLessonContent] = useState('');

  // Archive
  const [archiveData, setArchiveData] = useState<{
    videos: { id: string; description: string; thumbnailUrl: string; videoUrl: string; viewsCount: number; createdAt: string }[];
    posts: { id: string; content: string; mediaUrl: string; createdAt: string }[];
    ornaments: { id: string; kind: string; message: string; createdAt: string }[];
    snowflakes?: { id: string; name: string; rarity: string; color: string; earnedAt: string }[];
    contestEntries?: { id: string; title: string; contestTitle: string; votesCount: number; createdAt: string }[];
  } | null>(null);

  // Live
  const [streams, setStreams] = useState<LiveStreamItem[]>([]);
  const [liveTitle, setLiveTitle] = useState('');
  const [liveDate, setLiveDate] = useState('');
  const [liveStatus, setLiveStatus] = useState<'tervezett' | 'élő'>('tervezett');

  // Support
  const [tickets, setTickets] = useState<SupportTicketItem[]>([]);
  const [ticketKind, setTicketKind] = useState<'support' | 'bug' | 'safety'>('support');
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketMessage, setTicketMessage] = useState('');

  // Wellbeing 10 topics + Rules 9 searchable topics
  const [selectedWellbeingTopicId, setSelectedWellbeingTopicId] = useState<string>(WELLBEING_TOPICS_10[0].id);
  const [rulesSearch, setRulesSearch] = useState('');

  useEffect(() => {
    if (initialSubpage !== undefined && initialSubpage !== null) {
      setSubpage(initialSubpage);
    }
  }, [initialSubpage]);

  useEffect(() => {
    apiFetch<PortalPermissionsState>('/api/portal/permissions')
      .then((p) => setPortalPerms(p))
      .catch(() => {});
  }, [currentUser?.id, currentUser?.role]);

  const flash = (m: string) => {
    setErrorMsg('');
    setStatusMsg(m);
    setTimeout(() => setStatusMsg(''), 3400);
  };

  const loadSubpage = async (t: PortalSubpage) => {
    setErrorMsg('');
    try {
      if (t === 'announcements') {
        const params = new URLSearchParams();
        if (annKindFilter !== 'all') params.set('kind', annKindFilter);
        if (annOnlyFeatured) params.set('featured', '1');
        const [res, adsRes] = await Promise.all([
          apiFetch<{ maintenanceMode: boolean; maintenanceMessage: string; announcements: AnnouncementItem[] }>(
            `/api/announcements?${params.toString()}`
          ),
          !currentUser?.isPremium && platformState?.featureAdsEnabled !== false
            ? apiFetch<{ ads: AdPlacementItem[] }>('/api/ads/active').catch(() => ({ ads: [] }))
            : Promise.resolve({ ads: [] as AdPlacementItem[] }),
        ]);
        setMaintenanceMode(res.maintenanceMode);
        setMaintenanceMessage(res.maintenanceMessage);
        setAnnouncements(res.announcements);
        setPortalAds(adsRes.ads.filter((a) => a.placement === 'portal'));
      } else if (t === 'cinema') {
        const res = await apiFetch<{ videos: VideoItem[] }>('/api/videos?feed=for_you');
        setCinemaVideos(res.videos);
      } else if (t === 'blog') {
        const res = await apiFetch<{ posts: BlogPostItem[] }>('/api/blog');
        setBlogPosts(res.posts);
      } else if (t === 'podcast') {
        const res = await apiFetch<{ podcasts: PodcastItem[] }>('/api/podcasts');
        setPodcasts(res.podcasts);
      } else if (t === 'map') {
        const res = await apiFetch<{ places: PlaceItem[] }>('/api/places');
        setPlaces(res.places);
      } else if (t === 'academy') {
        const res = await apiFetch<{ lessons: LessonItem[] }>('/api/academy');
        setLessons(res.lessons);
      } else if (t === 'archive') {
        if (!currentUser) {
          setArchiveData(null);
          return;
        }
        const res = await apiFetch<typeof archiveData>('/api/archive');
        setArchiveData(res);
      } else if (t === 'live') {
        const res = await apiFetch<{ streams: LiveStreamItem[] }>('/api/live');
        setStreams(res.streams);
      } else if (t === 'support') {
        if (!currentUser) {
          setTickets([]);
          return;
        }
        const res = await apiFetch<{ tickets: SupportTicketItem[] }>('/api/support');
        setTickets(res.tickets);
      }
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Betöltési hiba történt.');
    }
  };

  useEffect(() => {
    if (subpage && subpage !== 'wellbeing' && subpage !== 'rules') {
      void loadSubpage(subpage);
    }
  }, [subpage, currentUser?.id, currentUser?.isPremium, annKindFilter, annOnlyFeatured]);

  const handleSaveBlog = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser) return onRequireAuth();
    try {
      const fd = new FormData();
      fd.append('title', blogTitle);
      fd.append('summary', blogSummary);
      fd.append('category', blogCat);
      fd.append('status', blogStatus);
      fd.append('content', blogContent);
      if (blogCoverFile) fd.append('cover', blogCoverFile);

      if (editingBlogId) {
        await apiFetch(`/api/blog/${editingBlogId}`, { method: 'PUT', body: fd });
        flash('HóBlog cikk frissítve!');
      } else {
        await apiFetch('/api/blog', { method: 'POST', body: fd });
        flash('HóBlog bejegyzés elmentve! (+10 HóCoin, +20 HóPont)');
        onProgressUpdated();
      }
      setEditingBlogId(null);
      setBlogTitle('');
      setBlogSummary('');
      setBlogContent('');
      setBlogCoverFile(null);
      void loadSubpage('blog');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Hiba a cikk mentésekor.');
    }
  };

  const handleDeleteBlog = async (id: string) => {
    try {
      await apiFetch(`/api/blog/${id}`, { method: 'DELETE' });
      flash('Cikk törölve.');
      setBlogPosts((prev) => prev.filter((p) => p.id !== id));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Nem sikerült törölni.');
    }
  };

  const handleUploadPodcast = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser) return onRequireAuth();
    if (!podFile) {
      setErrorMsg('Válassz egy MP3/WAV/OGG hangfájlt!');
      return;
    }
    try {
      const fd = new FormData();
      fd.append('title', podTitle);
      fd.append('description', podDesc);
      fd.append('category', podCat);
      fd.append('durationText', podDuration);
      fd.append('audio', podFile);
      if (podCoverFile) fd.append('cover', podCoverFile);
      await apiFetch('/api/podcasts', { method: 'POST', body: fd });
      setPodTitle('');
      setPodDesc('');
      setPodDuration('');
      setPodFile(null);
      setPodCoverFile(null);
      flash('HóPodcast epizód feltöltve! (+15 HóCoin, +25 HóPont)');
      onProgressUpdated();
      void loadSubpage('podcast');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Hiba a feltöltéskor.');
    }
  };

  const handleTrackPodcastPlay = (id: string) => {
    if (playedIds.has(id)) return;
    setPlayedIds((prev) => new Set(prev).add(id));
    apiFetch(`/api/podcasts/${id}/play`, { method: 'POST' }).catch(() => {});
    setPodcasts((prev) => prev.map((p) => (p.id === id ? { ...p, playsCount: p.playsCount + 1 } : p)));
  };

  const handleAddPlace = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser) return onRequireAuth();
    try {
      await apiFetch('/api/places', {
        method: 'POST',
        body: JSON.stringify({
          name: placeName,
          city: placeCity,
          category: placeCat,
          zone: placeZone,
          description: placeDesc,
        }),
      });
      setPlaceName('');
      setPlaceDesc('');
      flash('Virtuális találkozóhely hozzáadva a HóTérképhez! (+5 HóCoin, +10 HóPont)');
      onProgressUpdated();
      void loadSubpage('map');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Hiba a mentéskor.');
    }
  };

  const handleAddLesson = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser) return onRequireAuth();
    try {
      await apiFetch('/api/academy', {
        method: 'POST',
        body: JSON.stringify({
          title: lessonTitle,
          summary: lessonSummary,
          level: lessonLevel,
          category: lessonCategory,
          content: lessonContent,
        }),
      });
      setLessonTitle('');
      setLessonSummary('');
      setLessonContent('');
      flash('HóAkadémia tananyag közzétéve! (+10 HóCoin, +20 HóPont)');
      onProgressUpdated();
      void loadSubpage('academy');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Hiba a közzétételkor.');
    }
  };

  const handleCompleteLesson = async (id: string) => {
    if (!currentUser) return onRequireAuth();
    await apiFetch(`/api/academy/${id}/complete`, { method: 'POST' });
    flash('Lecke teljesítve! (+5 HóCoin, +10 HóPont)');
    onProgressUpdated();
    setLessons((prev) => prev.map((l) => (l.id === id ? { ...l, completed: true } : l)));
  };

  const handleCreateLive = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser) return onRequireAuth();
    try {
      await apiFetch('/api/live', {
        method: 'POST',
        body: JSON.stringify({ title: liveTitle, scheduledFor: liveDate, status: liveStatus }),
      });
      setLiveTitle('');
      setLiveDate('');
      flash('HóÉlő közvetítés meghirdetve!');
      void loadSubpage('live');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Hiba a meghirdetéskor.');
    }
  };

  const handleSubmitTicket = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser) return onRequireAuth();
    try {
      await apiFetch('/api/support', {
        method: 'POST',
        body: JSON.stringify({ kind: ticketKind, subject: ticketSubject, message: ticketMessage }),
      });
      setTicketSubject('');
      setTicketMessage('');
      flash('Privát támogatási jegyedet rögzítettük!');
      void loadSubpage('support');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Nem sikerült elküldeni.');
    }
  };

  const filteredRules = COMMUNITY_RULES_9.filter(
    (r) =>
      !rulesSearch.trim() ||
      r.title.toLowerCase().includes(rulesSearch.toLowerCase()) ||
      r.body.toLowerCase().includes(rulesSearch.toLowerCase())
  );

  const filteredPlaces =
    selectedZone === 'Összes' ? places : places.filter((p) => (p.zone || 'Főterület') === selectedZone);

  const podCategories = ['Mind', ...Array.from(new Set(podcasts.map((p) => p.category || 'Téli beszélgetés')))];
  const filteredPodcasts =
    podCategoryFilter === 'Mind'
      ? podcasts
      : podcasts.filter((p) => (p.category || 'Téli beszélgetés') === podCategoryFilter);

  const activePortalMeta = PORTAL_CARDS.find((c) => c.id === subpage);

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 pb-24 lg:pb-10 space-y-6">
      {/* Portal Hero Header */}
      <div className="rounded-3xl border border-sky-200/80 dark:border-sky-400/20 bg-white/92 dark:bg-[#0B172A]/90 p-6 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-500/15 border border-sky-400/30">
            <HoIcon iconKey={activePortalMeta?.iconKey || 'nav_portal'} size={28} active />
          </div>
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              {subpage ? activePortalMeta?.title : 'HÓVILÁG PORTÁL'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              {subpage ? activePortalMeta?.desc : 'Minden, ami a HóTikTok világához tartozik.'}
            </p>
          </div>
        </div>

        {subpage && (
          <button
            type="button"
            onClick={() => setSubpage(null)}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-sky-300/60 dark:border-sky-400/30 bg-sky-500/10 px-4 text-xs font-bold text-sky-700 dark:text-sky-200 hover:bg-sky-500/20"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Vissza a HóVilág Portálra</span>
          </button>
        )}
      </div>

      {statusMsg && (
        <div className="rounded-2xl border border-sky-400/40 bg-sky-500/15 px-4 py-3 text-xs font-medium text-sky-800 dark:text-sky-100">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div role="alert" className="rounded-2xl border border-rose-500/40 bg-rose-500/15 px-4 py-3 text-xs text-rose-700 dark:text-rose-200">
          {errorMsg}
        </div>
      )}

      {/* LANDING GRID WITH 11 SUBPAGE CARDS */}
      {!subpage && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {PORTAL_CARDS.map((card) => (
            <button
              key={card.id}
              type="button"
              onClick={() => setSubpage(card.id)}
              className="group text-left rounded-3xl border border-sky-200/80 dark:border-slate-800 bg-white/92 dark:bg-[#0B172A]/90 p-5 space-y-3 shadow-sm hover:border-sky-400 dark:hover:border-sky-400/60 hover:-translate-y-0.5 transition-all"
            >
              <div className="flex items-center justify-between">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-500/10 border border-sky-400/25 group-hover:scale-105 transition-transform">
                  <HoIcon iconKey={card.iconKey} size={24} active />
                </div>
                <span className="font-mono text-xs font-bold text-sky-500 dark:text-sky-400/80 tabular-nums">
                  {card.num}
                </span>
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white group-hover:text-sky-600 dark:group-hover:text-sky-300">
                  {card.title}
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">{card.desc}</p>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* 1. HÓKÖZLEMÉNYEK */}
      {subpage === 'announcements' && (
        <div className="space-y-4">
          {maintenanceMode && (
            <div className="rounded-2xl border border-amber-400/40 bg-amber-500/15 p-4 text-sm text-amber-800 dark:text-amber-100">
              <p className="font-bold">Ütemezett karbantartási tájékoztató</p>
              <p className="text-xs mt-1">{maintenanceMessage || 'A rendszer egyes funkciói frissítés alatt állnak.'}</p>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/85 p-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'all', label: 'Összes' },
                { id: 'info', label: 'Hírek' },
                { id: 'event', label: 'Események' },
                { id: 'update', label: 'Frissítések' },
                { id: 'warning', label: 'Fontos' },
              ].map((k) => (
                <button
                  key={k.id}
                  type="button"
                  onClick={() => setAnnKindFilter(k.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold min-h-[38px] ${
                    annKindFilter === k.id
                      ? 'bg-sky-500 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {k.label}
                </button>
              ))}
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer text-slate-700 dark:text-slate-200 px-2">
              <input
                type="checkbox"
                checked={annOnlyFeatured}
                onChange={(e) => setAnnOnlyFeatured(e.target.checked)}
                className="w-4 h-4 accent-sky-500"
              />
              <span>Csak kiemeltek</span>
            </label>
          </div>

          {portalAds.length > 0 && !currentUser?.isPremium && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {portalAds.map((ad) => (
                <div
                  key={ad.id}
                  className="rounded-2xl border border-amber-400/35 bg-amber-500/10 p-4 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-300">
                      Kiemelt ajánlat
                    </span>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white truncate">{ad.title}</h4>
                    <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">{ad.body}</p>
                  </div>
                  {ad.ctaUrl && (
                    <a
                      href={ad.ctaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => void apiFetch(`/api/ads/${ad.id}/click`, { method: 'POST' }).catch(() => {})}
                      className="shrink-0 px-3.5 py-2 rounded-xl bg-amber-400 text-slate-950 text-xs font-bold hover:bg-amber-300"
                    >
                      {ad.ctaLabel || 'Megnézem'}
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}

          {announcements.length === 0 ? (
            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B172A]/80 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Jelenleg nincs új hivatalos HóKözlemény ebben a szűrésben.
            </div>
          ) : (
            announcements.map((a) => (
              <article
                key={a.id}
                className={`rounded-3xl border p-5 space-y-3 shadow-sm ${
                  a.isFeatured
                    ? 'border-amber-400/50 bg-gradient-to-br from-sky-50 via-white to-amber-50/40 dark:from-[#0E2240] dark:via-[#0B172A] dark:to-[#1C1A29]'
                    : 'border-sky-400/20 bg-white dark:bg-[#0B172A]/90'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-sky-600 dark:text-sky-300">
                  <span className="flex items-center gap-1.5 font-semibold">
                    <Megaphone className="h-4 w-4" />
                    <span>{a.kind}</span>
                    {a.isFeatured && (
                      <span className="ml-1 rounded bg-amber-400/20 border border-amber-400/50 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                        Kiemelt
                      </span>
                    )}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400">
                    {formatHuDate(a.createdAt)} · @{a.authorUsername}
                  </span>
                </div>
                {a.imageUrl && (
                  <img
                    src={a.imageUrl}
                    alt={a.title}
                    className="w-full max-h-72 object-cover rounded-2xl border border-slate-200 dark:border-slate-800"
                  />
                )}
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">{a.title}</h3>
                <p className="text-sm text-slate-700 dark:text-slate-200 whitespace-pre-line">{a.body}</p>
              </article>
            ))
          )}
        </div>
      )}

      {/* 2. HÓMOZI */}
      {subpage === 'cinema' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <Film className="h-5 w-5 text-sky-500 dark:text-sky-400" />
            <span>HóMozi – Kiemelt videós tartalmak</span>
          </div>
          {cinemaVideos.length === 0 ? (
            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B172A]/80 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Még nincs videó a HóMoziban. Töltsd fel az első téli alkotást!
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {cinemaVideos.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => onOpenVideo(v.id, cinemaVideos)}
                  className="group relative aspect-[9/16] overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-left"
                >
                  {v.thumbnailUrl ? (
                    <img
                      src={v.thumbnailUrl}
                      alt={v.description}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover group-hover:scale-105 transition-transform"
                    />
                  ) : (
                    <video src={v.videoUrl} muted playsInline className="h-full w-full object-cover" />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-transparent p-3 flex flex-col justify-end">
                    <p className="text-xs font-semibold text-white truncate">@{v.authorUsername}</p>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">{v.description || v.category}</p>
                    <p className="mt-1 flex items-center gap-1 text-[10px] text-sky-300 tabular-nums">
                      <Play className="h-3 w-3" />
                      <span>{formatCompactCount(v.viewsCount)}</span>
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 3. HÓBLOG (STRICTLY ROLE-GATED TO OWNER OR AUTHORIZED EDITOR) */}
      {subpage === 'blog' && (
        <div className="space-y-6">
          {portalPerms.can_edit_blog ? (
            <form
              onSubmit={handleSaveBlog}
              className="rounded-3xl border border-sky-300/60 dark:border-sky-400/30 bg-white/95 dark:bg-[#0B172A]/95 p-5 space-y-3 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <BookOpen className="h-4 w-4 text-sky-500" />
                  <span>{editingBlogId ? 'HóBlog cikk szerkesztése' : 'Új HóBlog cikk készítése (Szerkesztői Stúdió)'}</span>
                </h3>
                {editingBlogId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingBlogId(null);
                      setBlogTitle('');
                      setBlogSummary('');
                      setBlogContent('');
                    }}
                    className="text-xs text-slate-500 hover:underline"
                  >
                    Szerkesztés megszakítása
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <input
                  type="text"
                  required
                  value={blogTitle}
                  onChange={(e) => setBlogTitle(e.target.value)}
                  placeholder="Cikk címe"
                  className="sm:col-span-2 h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 text-sm"
                />
                <input
                  type="text"
                  value={blogCat}
                  onChange={(e) => setBlogCat(e.target.value)}
                  placeholder="Kategória"
                  className="h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 text-sm"
                />
                <select
                  value={blogStatus}
                  onChange={(e) => setBlogStatus(e.target.value as 'published' | 'draft')}
                  className="h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs font-semibold"
                >
                  <option value="published">Publikált</option>
                  <option value="draft">Piszkozat</option>
                </select>
              </div>

              <input
                type="text"
                value={blogSummary}
                onChange={(e) => setBlogSummary(e.target.value)}
                placeholder="Rövid bevezető összefoglaló..."
                className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 text-sm"
              />

              <textarea
                rows={5}
                required
                value={blogContent}
                onChange={(e) => setBlogContent(e.target.value)}
                placeholder="Cikk teljes szövege..."
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-3.5 text-sm"
              />

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-4 text-xs">
                  <ImageIcon className="h-4 w-4 text-sky-500" />
                  <span>{blogCoverFile ? blogCoverFile.name : 'Borítókép feltöltése (opcionális)'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e: ChangeEvent<HTMLInputElement>) => setBlogCoverFile(e.target.files?.[0] ?? null)}
                  />
                </label>

                <button type="submit" className="min-h-[44px] rounded-xl bg-sky-500 hover:bg-sky-400 px-5 text-xs font-bold text-white">
                  {editingBlogId ? 'Változások mentése' : 'Cikk mentése'}
                </button>
              </div>
            </form>
          ) : (
            <div className="rounded-2xl border border-sky-200 dark:border-slate-800 bg-white/85 dark:bg-[#0B172A]/85 px-4 py-3 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2">
              <Lock className="w-4 h-4 text-sky-500 shrink-0" />
              <span>A HóBlog cikkeit kizárólag a platform Tulajdonosa és a feljogosított Szerkesztők írhatják.</span>
            </div>
          )}

          {blogPosts.length === 0 ? (
            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0B172A]/85 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Még nincs megjelent HóBlog cikk.
            </div>
          ) : (
            <div className="space-y-4">
              {blogPosts.map((b) => (
                <article
                  key={b.id}
                  className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 overflow-hidden shadow-sm"
                >
                  {b.coverUrl && (
                    <img src={b.coverUrl} alt={b.title} className="w-full max-h-64 object-cover" />
                  )}
                  <div className="p-5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-sky-600 dark:text-sky-300">
                      <span>
                        {b.category} · @{b.authorUsername} · {formatHuDate(b.createdAt)}
                        {b.status === 'draft' && (
                          <span className="ml-2 rounded bg-amber-400/20 px-2 py-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-300">
                            Piszkozat
                          </span>
                        )}
                      </span>
                      {portalPerms.can_edit_blog && (currentUser?.role === 'owner' || currentUser?.id === b.userId) && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingBlogId(b.id);
                              setBlogTitle(b.title);
                              setBlogSummary(b.summary);
                              setBlogCat(b.category);
                              setBlogStatus(b.status === 'draft' ? 'draft' : 'published');
                              setBlogContent(b.content);
                            }}
                            className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-300 hover:underline"
                          >
                            <Edit3 className="w-3.5 h-3.5" /> Szerkesztés
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteBlog(b.id)}
                            className="inline-flex items-center gap-1 text-rose-500 hover:underline"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Törlés
                          </button>
                        </div>
                      )}
                    </div>
                    <h4 className="font-display text-xl font-bold text-slate-900 dark:text-white">{b.title}</h4>
                    {b.summary && <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{b.summary}</p>}
                    <p className="text-sm text-slate-700 dark:text-slate-200 whitespace-pre-line leading-relaxed">{b.content}</p>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 4. HÓPODCAST */}
      {subpage === 'podcast' && (
        <div className="space-y-6">
          <form onSubmit={handleUploadPodcast} className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 p-5 space-y-3 shadow-sm">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Mic className="h-4 w-4 text-sky-500" />
              <span>HóPodcast epizód feltöltése</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                value={podTitle}
                onChange={(e) => setPodTitle(e.target.value)}
                placeholder="Epizód címe"
                className="sm:col-span-2 h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 text-sm"
              />
              <input
                type="text"
                value={podCat}
                onChange={(e) => setPodCat(e.target.value)}
                placeholder="Kategória (pl. Téli beszélgetés)"
                className="h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 text-sm"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                value={podDesc}
                onChange={(e) => setPodDesc(e.target.value)}
                placeholder="Miről szól az adás?"
                className="sm:col-span-2 h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 text-sm"
              />
              <input
                type="text"
                value={podDuration}
                onChange={(e) => setPodDuration(e.target.value)}
                placeholder="Időtartam (pl. 12:30)"
                className="h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 text-sm"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 text-xs">
                  <Mic className="h-4 w-4 text-sky-500" />
                  <span>{podFile ? podFile.name : 'Hangfájl (MP3/WAV/OGG)'}</span>
                  <input type="file" accept="audio/*" className="hidden" onChange={(e) => setPodFile(e.target.files?.[0] ?? null)} />
                </label>
                <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 text-xs">
                  <ImageIcon className="h-4 w-4 text-sky-500" />
                  <span>{podCoverFile ? podCoverFile.name : 'Borítókép (opcionális)'}</span>
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => setPodCoverFile(e.target.files?.[0] ?? null)} />
                </label>
              </div>
              <button type="submit" className="min-h-[44px] rounded-xl bg-sky-500 hover:bg-sky-400 px-5 text-xs font-bold text-white">
                Epizód feltöltése
              </button>
            </div>
          </form>

          <div className="flex flex-wrap gap-1.5">
            {podCategories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setPodCategoryFilter(cat)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${
                  podCategoryFilter === cat
                    ? 'bg-sky-500 text-white'
                    : 'bg-white/80 dark:bg-[#0B172A]/80 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="space-y-3">
            {filteredPodcasts.map((pod) => (
              <div
                key={pod.id}
                className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 p-5 flex flex-col sm:flex-row gap-4 shadow-sm"
              >
                {pod.coverUrl ? (
                  <img src={pod.coverUrl} alt={pod.title} className="h-24 w-24 rounded-2xl object-cover shrink-0 border border-slate-200 dark:border-slate-700" />
                ) : (
                  <div className="h-24 w-24 rounded-2xl bg-sky-500/10 border border-sky-400/25 flex items-center justify-center shrink-0">
                    <Mic className="w-8 h-8 text-sky-500" />
                  </div>
                )}
                <div className="flex-1 space-y-2 min-w-0">
                  <div className="flex flex-wrap items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>
                      {pod.category || 'Téli beszélgetés'} · @{pod.authorUsername} · {formatHuDate(pod.createdAt)}
                      {pod.durationText ? ` · ${pod.durationText}` : ''}
                    </span>
                    <span className="tabular-nums text-sky-600 dark:text-sky-300 font-semibold">{pod.playsCount} lejátszás</span>
                  </div>
                  <h4 className="font-display text-base font-bold text-slate-900 dark:text-white">{pod.title}</h4>
                  {pod.description && <p className="text-xs text-slate-600 dark:text-slate-300">{pod.description}</p>}
                  <audio controls src={pod.audioUrl} onPlay={() => handleTrackPodcastPlay(pod.id)} className="w-full" />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 5. HÓTÉRKÉP (VIRTUÁLIS ZÓNÁK — VALÓS HELYADAT / GPS NÉLKÜL) */}
      {subpage === 'map' && (
        <div className="space-y-6">
          <div className="rounded-3xl border border-sky-300/50 dark:border-sky-400/25 bg-gradient-to-br from-sky-50 via-white to-cyan-50 dark:from-[#0C203C] dark:via-[#0B172A] dark:to-[#09182D] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Compass className="w-5 h-5 text-sky-500" />
                  <span>Virtuális HóTikTok Zónatérkép</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Válassz egy virtuális zónát a közösségi találkozópontok felfedezéséhez (valós GPS/helymeghatározás nélkül).
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {VIRTUAL_MAP_ZONES.map((z) => (
                <button
                  key={z.id}
                  type="button"
                  onClick={() => setSelectedZone(z.id)}
                  className={`rounded-2xl border p-3 text-left transition-all min-h-[76px] ${
                    selectedZone === z.id
                      ? 'border-sky-500 bg-sky-500 text-white shadow-md shadow-sky-500/20'
                      : 'border-sky-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/70 text-slate-800 dark:text-slate-200 hover:border-sky-400'
                  }`}
                >
                  <p className="text-xs font-bold">{z.label}</p>
                  <p className={`text-[10px] mt-1 line-clamp-2 ${selectedZone === z.id ? 'text-sky-50' : 'text-slate-500 dark:text-slate-400'}`}>
                    {z.desc}
                  </p>
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleAddPlace} className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 p-5 space-y-3 shadow-sm">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <MapPin className="h-4 w-4 text-sky-500" />
              <span>Virtuális közösségi találkozóhely ajánlása</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                value={placeName}
                onChange={(e) => setPlaceName(e.target.value)}
                placeholder="Találkozópont neve"
                className="h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 text-sm"
              />
              <select
                value={placeZone}
                onChange={(e) => {
                  setPlaceZone(e.target.value);
                  setPlaceCity(e.target.value);
                }}
                className="h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs font-semibold"
              >
                {VIRTUAL_MAP_ZONES.filter((z) => z.id !== 'Összes').map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={placeCat}
                onChange={(e) => setPlaceCat(e.target.value)}
                placeholder="Típus (pl. Alkotói Klub, Téli Zóna)"
                className="h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 text-sm"
              />
            </div>
            <input
              type="text"
              value={placeDesc}
              onChange={(e) => setPlaceDesc(e.target.value)}
              placeholder="Mit lehet itt csinálni a közösséggel?"
              className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 text-sm"
            />
            <button type="submit" className="min-h-[44px] rounded-xl bg-sky-500 hover:bg-sky-400 px-5 text-xs font-bold text-white">
              Virtuális helyszín hozzáadása
            </button>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {filteredPlaces.map((pl) => (
              <div
                key={pl.id}
                className={`rounded-3xl border p-5 space-y-2 shadow-sm ${
                  pl.isFeatured
                    ? 'border-amber-400/50 bg-amber-500/5'
                    : 'border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95'
                }`}
              >
                <div className="flex items-center justify-between text-xs text-sky-600 dark:text-sky-300 font-semibold">
                  <span>{pl.zone || pl.city} · {pl.category}</span>
                  {pl.isFeatured && (
                    <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-300">
                      <Sparkles className="w-3.5 h-3.5" /> Kiemelt zóna
                    </span>
                  )}
                </div>
                <h4 className="font-display text-base font-bold text-slate-900 dark:text-white">{pl.name}</h4>
                <p className="text-xs text-slate-600 dark:text-slate-300">{pl.description}</p>
                <p className="text-[11px] text-slate-500">Ajánlotta: @{pl.authorUsername}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 6. HÓAKADÉMIA */}
      {subpage === 'academy' && (
        <div className="space-y-6">
          <form onSubmit={handleAddLesson} className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 p-5 space-y-3 shadow-sm">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <GraduationCap className="h-4 w-4 text-sky-500" />
              <span>HóAkadémia – Tudás és tippek megosztása</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <input
                type="text"
                required
                value={lessonTitle}
                onChange={(e) => setLessonTitle(e.target.value)}
                placeholder="Útmutató címe"
                className="sm:col-span-2 h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 text-sm"
              />
              <input
                type="text"
                value={lessonCategory}
                onChange={(e) => setLessonCategory(e.target.value)}
                placeholder="Kategória"
                className="h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 text-sm"
              />
              <select
                value={lessonLevel}
                onChange={(e) => setLessonLevel(e.target.value)}
                className="h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs"
              >
                <option value="Kezdő">Kezdő</option>
                <option value="Haladó">Haladó</option>
                <option value="Alkotói tipp">Alkotói tipp</option>
              </select>
            </div>
            <input
              type="text"
              value={lessonSummary}
              onChange={(e) => setLessonSummary(e.target.value)}
              placeholder="Rövid összefoglaló..."
              className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 text-sm"
            />
            <textarea
              rows={3}
              required
              value={lessonContent}
              onChange={(e) => setLessonContent(e.target.value)}
              placeholder="Részletes leírás, lépések..."
              className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-3.5 text-sm"
            />
            <button type="submit" className="min-h-[44px] rounded-xl bg-sky-500 hover:bg-sky-400 px-5 text-xs font-bold text-white">
              Tananyag közzététele
            </button>
          </form>

          <div className="space-y-4">
            {lessons.map((l) => (
              <div key={l.id} className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 p-5 space-y-3 shadow-sm">
                <div className="flex items-center justify-between text-xs text-sky-600 dark:text-sky-300">
                  <span>{l.category} · {l.level} · @{l.authorUsername}</span>
                  {l.completed && (
                    <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-300 font-semibold">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Teljesítve</span>
                    </span>
                  )}
                </div>
                <h4 className="font-display text-lg font-bold text-slate-900 dark:text-white">{l.title}</h4>
                {l.summary && <p className="text-xs text-slate-500 dark:text-slate-400">{l.summary}</p>}
                <p className="text-sm text-slate-700 dark:text-slate-200 whitespace-pre-line">{l.content}</p>
                {!l.completed && (
                  <button
                    type="button"
                    onClick={() => handleCompleteLesson(l.id)}
                    className="min-h-[44px] rounded-xl border border-sky-400/50 px-4 text-xs font-semibold text-sky-600 dark:text-sky-300 hover:bg-sky-500/15"
                  >
                    Lecke teljesítése (+5 HóCoin)
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 7. HÓARCHÍVUM (NON-DESTRUCTIVE ARCHIVE) */}
      {subpage === 'archive' && (
        <div className="space-y-5">
          {!currentUser ? (
            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 p-10 text-center space-y-4">
              <p className="text-sm text-slate-600 dark:text-slate-300">Jelentkezz be a saját HóArchívumod és korábbi emlékeid megtekintéséhez.</p>
              <button type="button" onClick={onRequireAuth} className="min-h-[44px] rounded-xl bg-sky-500 px-6 text-xs font-bold text-white">
                Bejelentkezés
              </button>
            </div>
          ) : archiveData ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 p-5 space-y-3 shadow-sm">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Archive className="h-4 w-4 text-sky-500" />
                  <span>Saját videóemlékeim ({archiveData.videos.length})</span>
                </h3>
                {archiveData.videos.length === 0 ? (
                  <p className="text-xs text-slate-500">Még nincs archivált videód.</p>
                ) : (
                  <div className="space-y-2">
                    {archiveData.videos.map((v) => (
                      <div key={v.id} className="flex items-center justify-between text-xs border-b border-slate-200/70 dark:border-slate-800/70 pb-2 gap-3">
                        <span className="truncate">{v.description || '(leírás nélkül)'}</span>
                        <span className="text-slate-500 dark:text-slate-400 shrink-0">{formatHuDate(v.createdAt)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 p-5 space-y-3 shadow-sm">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">HóTér emlékeim ({archiveData.posts.length})</h3>
                {archiveData.posts.length === 0 ? (
                  <p className="text-xs text-slate-500">Még nincs HóTér bejegyzésed.</p>
                ) : (
                  archiveData.posts.map((p) => (
                    <div key={p.id} className="text-xs border-b border-slate-200/70 dark:border-slate-800/70 pb-2 flex justify-between gap-3">
                      <span>{p.content}</span>
                      <span className="text-slate-500 dark:text-slate-400 shrink-0">{formatHuDate(p.createdAt)}</span>
                    </div>
                  ))
                )}
              </div>

              <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 p-5 space-y-3 shadow-sm">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Gyűjtött hópelyheim ({archiveData.snowflakes?.length ?? 0})</h3>
                {!archiveData.snowflakes?.length ? (
                  <p className="text-xs text-slate-500">Még nincs gyűjtött különleges hópelyhed.</p>
                ) : (
                  archiveData.snowflakes.map((s) => (
                    <div key={s.id} className="text-xs flex justify-between border-b border-slate-200/70 dark:border-slate-800/70 pb-2">
                      <span className="font-semibold">{s.name} ({s.rarity})</span>
                      <span className="text-slate-500 dark:text-slate-400">{formatHuDate(s.earnedAt)}</span>
                    </div>
                  ))
                )}
              </div>

              <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 p-5 space-y-3 shadow-sm">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Versenynevezések ({archiveData.contestEntries?.length ?? 0})</h3>
                {!archiveData.contestEntries?.length ? (
                  <p className="text-xs text-slate-500">Még nincs heti versenynevezésed.</p>
                ) : (
                  archiveData.contestEntries.map((c) => (
                    <div key={c.id} className="text-xs flex justify-between border-b border-slate-200/70 dark:border-slate-800/70 pb-2">
                      <span>{c.title} · {c.contestTitle}</span>
                      <span className="font-mono text-sky-500 tabular-nums">{c.votesCount} szavazat</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : null}
        </div>
      )}

      {/* 8. HÓÉLŐ */}
      {subpage === 'live' && (
        <div className="space-y-6">
          <form onSubmit={handleCreateLive} className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 p-5 space-y-3 shadow-sm">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Radio className="h-4 w-4 text-rose-500" />
              <span>HóÉlő – Tervezett vagy élő közvetítés meghirdetése</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                value={liveTitle}
                onChange={(e) => setLiveTitle(e.target.value)}
                placeholder="Közvetítés témája"
                className="h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 text-sm"
              />
              <input
                type="datetime-local"
                required
                value={liveDate}
                onChange={(e) => setLiveDate(e.target.value)}
                className="h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs"
              />
              <select
                value={liveStatus}
                onChange={(e) => setLiveStatus(e.target.value as 'tervezett' | 'élő')}
                className="h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs"
              >
                <option value="tervezett">Tervezett közvetítés</option>
                <option value="élő">Most élőben</option>
              </select>
            </div>
            <button type="submit" className="min-h-[44px] rounded-xl bg-sky-500 hover:bg-sky-400 px-5 text-xs font-bold text-white">
              Közvetítés kiírása
            </button>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {streams.map((s) => (
              <div key={s.id} className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 p-5 space-y-2 shadow-sm">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-sky-600 dark:text-sky-300">@{s.authorUsername}</span>
                  <span className={s.status === 'élő' ? 'text-rose-500 font-bold' : 'text-amber-600 dark:text-amber-300'}>
                    {s.status === 'élő' ? 'ÉLŐBEN' : 'TERVEZETT'}
                  </span>
                </div>
                <h4 className="font-display text-base font-bold text-slate-900 dark:text-white">{s.title}</h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">Időpont: {new Date(s.scheduledFor).toLocaleString('hu-HU')}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 9. HÓTÁMOGATÁS (PRIVÁT ÜGYFÉLSZOLGÁLATI JEGYEK) */}
      {subpage === 'support' && (
        <div className="space-y-6">
          <form onSubmit={handleSubmitTicket} className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 p-5 space-y-4 shadow-sm">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <LifeBuoy className="h-4 w-4 text-sky-500" />
                <span>HóTámogatás – Privát támogatási jegy beküldése</span>
              </h3>
              <span className="text-[11px] text-emerald-600 dark:text-emerald-300 font-semibold flex items-center gap-1">
                <Lock className="w-3.5 h-3.5" /> Csak te és az adminok látják
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 max-w-md">
              {[
                { id: 'support' as const, label: 'Ügyfélszolgálat' },
                { id: 'bug' as const, label: 'Hibabejelentés' },
                { id: 'safety' as const, label: 'Biztonsági gond' },
              ].map((k) => (
                <button
                  key={k.id}
                  type="button"
                  onClick={() => setTicketKind(k.id)}
                  className={`min-h-[42px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 ${
                    ticketKind === k.id
                      ? 'bg-sky-500 text-white'
                      : 'bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <HelpCircle className="h-3.5 w-3.5" />
                  <span>{k.label}</span>
                </button>
              ))}
            </div>

            <input
              type="text"
              required
              value={ticketSubject}
              onChange={(e) => setTicketSubject(e.target.value)}
              placeholder="Tárgy (pl. Segítségkérés vagy talált hiba)"
              className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 text-sm"
            />
            <textarea
              rows={4}
              required
              value={ticketMessage}
              onChange={(e) => setTicketMessage(e.target.value)}
              placeholder="Írd le részletesen, miben segíthet a HóTikTok csapata..."
              className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-3.5 text-sm"
            />
            <button type="submit" className="min-h-[44px] rounded-xl bg-sky-500 hover:bg-sky-400 px-5 text-xs font-bold text-white">
              Privát jegy beküldése
            </button>
          </form>

          {currentUser && tickets.length > 0 && (
            <div className="space-y-3">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">Saját támogatási jegyeim</h4>
              {tickets.map((t) => (
                <div key={t.id} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-sky-600 dark:text-sky-300 font-semibold">
                      {t.kind === 'bug' ? 'Hibabejelentés' : t.kind === 'safety' ? 'Biztonsági ügy' : 'Ügyfélszolgálat'} · {formatHuDate(t.createdAt)}
                    </span>
                    <span className={t.status === 'closed' ? 'text-emerald-600 dark:text-emerald-300 font-semibold' : 'text-amber-600 dark:text-amber-300 font-semibold'}>
                      {t.status === 'closed' ? 'Megválaszolva / Lezárva' : 'Folyamatban'}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">{t.subject}</p>
                  <p className="text-xs text-slate-600 dark:text-slate-300">{t.message}</p>
                  {t.adminReply && (
                    <div className="mt-2 rounded-xl border border-sky-400/30 bg-sky-500/10 p-3 text-xs text-sky-900 dark:text-sky-100">
                      <span className="font-semibold">Admin válasz:</span> {t.adminReply}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 10. LELKI TÁMOGATÁS (10 PRIVÁT TÉMA + NEM SÜRGŐSSÉGI FIGYELMEZTETÉS) */}
      {subpage === 'wellbeing' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-amber-400/40 bg-amber-500/10 px-4 py-3.5 text-xs text-amber-900 dark:text-amber-100 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-300" />
            <span>
              <strong>Fontos tájékoztatás:</strong> Ez a felület önsegítő és tájékoztató jellegű,{' '}
              <strong>nem sürgősségi ellátás</strong> és nem helyettesíti az orvosi, pszichológiai vagy kríziskezelő szakellátást.
              Sürgős életveszély esetén hívd a 112-t vagy a magyar Lelki Elsősegély Szolgálatot (116-123).
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5 space-y-2">
              {WELLBEING_TOPICS_10.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedWellbeingTopicId(t.id)}
                  className={`w-full text-left rounded-2xl border px-4 py-3 text-xs font-semibold transition-all min-h-[44px] ${
                    selectedWellbeingTopicId === t.id
                      ? 'border-emerald-400 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
                      : 'border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/90 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {t.title}
                </button>
              ))}
            </div>

            <div className="lg:col-span-7 rounded-3xl border border-emerald-400/30 bg-white/95 dark:bg-[#0B172A]/95 p-6 space-y-4 shadow-sm">
              {(() => {
                const chosen = WELLBEING_TOPICS_10.find((t) => t.id === selectedWellbeingTopicId) ?? WELLBEING_TOPICS_10[0];
                return (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-300">
                        <Lock className="w-3.5 h-3.5" /> Privát önsegítő téma
                      </span>
                      {onOpenWellbeing && (
                        <button
                          type="button"
                          onClick={onOpenWellbeing}
                          className="min-h-[40px] rounded-xl bg-emerald-500 hover:bg-emerald-400 px-3.5 text-xs font-bold text-white"
                        >
                          Interaktív napló & légzőgyakorlat
                        </button>
                      )}
                    </div>
                    <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white">{chosen.title}</h3>
                    <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">{chosen.body}</p>
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 p-4 text-xs text-slate-600 dark:text-slate-300 space-y-1.5">
                      <p className="font-bold text-slate-800 dark:text-slate-100">Azonnali rövid lépés mára:</p>
                      <p>Vegyél három mély, nyugodt levegőt, és írj fel a saját privát naplódba egyetlen dolgot, amiért ma kedves lehetsz önmagaddal.</p>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* 11. KÖZÖSSÉGI SZABÁLYZAT (9 KERESHETŐ TÉMAKÖR) */}
      {subpage === 'rules' && (
        <div className="space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={rulesSearch}
              onChange={(e) => setRulesSearch(e.target.value)}
              placeholder="Keresés a 9 közösségi szabályzati témakörben..."
              className="w-full h-11 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 pl-10 pr-4 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {filteredRules.map((rule) => (
              <div
                key={rule.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 p-5 space-y-2 shadow-sm"
              >
                <div className="flex items-center gap-2 text-sky-600 dark:text-sky-300">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">{rule.title}</h3>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{rule.body}</p>
              </div>
            ))}
            {filteredRules.length === 0 && (
              <div className="md:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center text-xs text-slate-500">
                Nincs a keresésnek megfelelő szabályzati témakör.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
