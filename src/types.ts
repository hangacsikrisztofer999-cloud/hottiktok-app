export const VIDEO_CATEGORIES = [
  'Mind',
  'Téli sportok',
  'Természet',
  'Zene',
  'Humor',
  'Mindennapok',
  'Gasztro',
  'Művészet',
  'Egyéb',
] as const;

export type VideoCategory = (typeof VIDEO_CATEGORIES)[number];

export type UserRole =
  | 'owner'
  | 'head_admin'
  | 'admin'
  | 'moderator'
  | 'helper_moderator'
  | 'editor'
  | 'user';

export interface AdminPermissions {
  can_manage_users: boolean;
  can_delete_videos: boolean;
  can_moderate_comments: boolean;
  can_manage_bans: boolean;
  can_manage_reports: boolean;
  can_grant_badges: boolean;
  can_send_system_messages: boolean;
  can_send_global_announcements: boolean;
  can_edit_moderation: boolean;
  can_view_settings: boolean;
  can_edit_settings: boolean;
  can_manage_admins: boolean;
}

export interface UserBadge {
  id: string;
  name: string;
  description?: string;
  color?: string;
  icon?: string;
  isRare?: boolean;
  isTemporary?: boolean;
  expiresAt?: string | null;
  note?: string;
  isCustom?: boolean;
}

export interface RankInfo {
  name: string;
  level: number;
  nextAt: number | null;
}

export interface User {
  id: string;
  username: string;
  email: string;
  bio: string;
  avatarUrl: string;
  coverUrl?: string;
  role: UserRole;
  emailVerified: boolean;
  termsAcceptedAt: string;
  isBanned: boolean;
  banUntil?: string | null;
  isLocked?: boolean;
  isVerifiedCreator?: boolean;
  isPremium?: boolean;
  premiumPlan?: string | null;
  premiumUntil?: string | null;
  warningsCount?: number;
  hocoins?: number;
  hopoints?: number;
  equippedFrame?: string;
  profileBg?: string;
  videoFrame?: string;
  snowProfileTheme?: string;
  badges?: UserBadge[];
  rank?: RankInfo;
  showOnlineStatus?: boolean;
  allowDms?: boolean;
  privateProfile?: boolean;
  profileVisibility?: 'public' | 'friends' | 'private';
  videosVisibility?: 'public' | 'friends' | 'private';
  whoCanDm?: 'everyone' | 'friends' | 'nobody';
  whoCanFriend?: 'everyone' | 'mutual_friends' | 'nobody';
  whoVisitsRoom?: 'public' | 'friends' | 'private';
  whoVisitsWorld?: 'public' | 'friends' | 'private';
  discoverableInFriends?: boolean;
  interests?: string[];
  createdAt: string;
}

export interface VideoItem {
  id: string;
  userId: string;
  authorUsername: string;
  authorAvatar: string;
  authorFrame?: string;
  authorRole?: UserRole;
  authorVideoFrame?: string;
  authorIsVerifiedCreator?: boolean;
  authorIsPremium?: boolean;
  authorBadges?: UserBadge[];
  videoUrl: string;
  thumbnailUrl: string;
  description: string;
  hashtags: string[];
  category: string;
  viewsCount: number;
  likesCount: number;
  commentsCount: number;
  isLikedByMe: boolean;
  isBookmarkedByMe?: boolean;
  isFollowingAuthor: boolean;
  replyToCommentId: string | null;
  replyToVideoId: string | null;
  replyToCommentText: string | null;
  replyToUsername: string | null;
  parentVideoId?: string | null;
  chainRootId?: string | null;
  featuredUntil?: string | null;
  isFeatured?: boolean;
  createdAt: string;
}

export interface VideoChainNode {
  id: string;
  userId: string;
  authorUsername: string;
  authorAvatar: string;
  authorRole: UserRole;
  videoUrl: string;
  thumbnailUrl: string;
  description: string;
  category: string;
  viewsCount: number;
  likesCount: number;
  commentsCount: number;
  parentVideoId: string | null;
  chainRootId: string | null;
  createdAt: string;
}

export interface VideoReplyPreview {
  id: string;
  thumbnailUrl: string;
  videoUrl: string;
  authorUsername: string;
}

export interface CommentItem {
  id: string;
  videoId: string;
  userId: string;
  authorUsername: string;
  authorAvatar: string;
  authorRole?: UserRole;
  authorIsVerifiedCreator?: boolean;
  authorBadges?: UserBadge[];
  parentCommentId: string | null;
  content: string;
  stickerId?: string;
  stickerUrl?: string;
  likesCount: number;
  isLikedByMe: boolean;
  videoReplies: VideoReplyPreview[];
  createdAt: string;
}

export interface PublicProfile {
  id: string;
  username: string;
  bio: string;
  avatarUrl: string;
  coverUrl?: string;
  role?: UserRole;
  equippedFrame?: string;
  profileBg?: string;
  videoFrame?: string;
  snowProfileTheme?: string;
  isVerifiedCreator?: boolean;
  isPremium?: boolean;
  premiumPlan?: string | null;
  warningsCount?: number;
  hopoints?: number;
  hocoins?: number;
  rank?: RankInfo;
  badges?: UserBadge[];
  isOnline?: boolean;
  privateProfile?: boolean;
  profileVisibility?: string;
  whoVisitsRoom?: string;
  whoVisitsWorld?: string;
  interests?: string[];
  favoriteSnowflake?: { id: string; name: string; color: string; rarity: string } | null;
  createdAt: string;
  followersCount: number;
  followingCount: number;
  totalLikesReceived: number;
  isFollowing: boolean;
  isBlocked: boolean;
  isMuted: boolean;
  friendshipStatus?: string;
}

export interface SiteThemeConfig {
  accentHue: number;
  accentSaturation: number;
  bgLight: string;
  bgDark: string;
  surfaceLight: string;
  surfaceDark: string;
  textLight: string;
  textDark: string;
  fontDisplay: string;
  fontSans: string;
  radius: number;
  scale: number;
}

export interface SiteAuthPanelConfig {
  headline: string;
  subtitle: string;
  loginButton: string;
  registerButton: string;
  width: number;
  radius: number;
  accent: string;
  backgroundImage: string;
  glassOpacity: number;
}

export interface SiteNavConfigItem {
  id: string;
  label: string;
  visible: boolean;
}

export interface SiteConfig {
  theme: SiteThemeConfig;
  authPanel: SiteAuthPanelConfig;
  nav: SiteNavConfigItem[];
  updatedAt: string | null;
  scheduledPublishAt?: string | null;
}

export interface NotificationItem {
  id: string;
  type: string;
  entityId: string | null;
  message: string;
  isRead: boolean;
  actorId: string;
  actorUsername: string;
  actorAvatar: string;
  createdAt: string;
}

export interface ConversationItem {
  partnerId: string;
  partnerUsername: string;
  partnerAvatar: string;
  partnerFrame?: string;
  isVerifiedCreator?: boolean;
  isOnline?: boolean;
  lastSeenAt?: string | null;
  isArchived?: boolean;
  isMuted?: boolean;
  lastMessage: string;
  lastMessageAt: string;
  unreadCount: number;
}

export interface MessengerContact {
  id: string;
  username: string;
  avatarUrl: string;
  equippedFrame?: string;
  isVerifiedCreator?: boolean;
  isFriend: boolean;
  isOnline: boolean;
  lastSeenAt?: string | null;
}

export interface MessageReaction {
  emoji: string;
  count: number;
  byMe: boolean;
}

export interface DirectMessage {
  id: string;
  senderId: string;
  receiverId: string;
  content: string;
  mediaUrl?: string;
  mediaType?: string;
  attachmentName?: string;
  attachmentSize?: number;
  durationSec?: number;
  replyToId?: string | null;
  replyPreview?: string | null;
  forwardedFromId?: string | null;
  reactions?: MessageReaction[];
  isRead: boolean;
  deliveredAt?: string | null;
  readAt?: string | null;
  editedAt?: string | null;
  isDeleted?: boolean;
  createdAt: string;
}

export interface ChatGroupItem {
  id: string;
  name: string;
  description: string;
  avatarUrl?: string;
  ownerId: string;
  membersCount: number;
  lastMessage: string;
  createdAt: string;
}

export interface GroupMemberItem {
  id: string;
  username: string;
  avatarUrl: string;
  role: string;
  isOnline: boolean;
}

export interface GroupMessageItem {
  id: string;
  senderId: string;
  senderUsername: string;
  senderAvatar: string;
  content: string;
  mediaUrl?: string;
  mediaType?: string;
  attachmentName?: string;
  attachmentSize?: number;
  durationSec?: number;
  replyToId?: string | null;
  replyPreview?: string | null;
  forwardedFromId?: string | null;
  reactions?: MessageReaction[];
  editedAt?: string | null;
  isDeleted?: boolean;
  createdAt: string;
}

export interface CallLogItem {
  id: string;
  callerId: string;
  callerUsername: string;
  calleeId: string;
  calleeUsername: string;
  callType: 'audio' | 'video' | string;
  status: string;
  durationSec: number;
  createdAt: string;
}

export interface VoiceRoomItem {
  id: string;
  creatorId: string;
  creatorUsername: string;
  creatorAvatar: string;
  title: string;
  description: string;
  isPrivate: boolean;
  notesCount: number;
  membersCount: number;
  createdAt: string;
}

export interface VoiceRoomNote {
  id: string;
  userId: string;
  authorUsername: string;
  authorAvatar: string;
  audioUrl: string;
  durationSec: number;
  caption: string;
  createdAt: string;
}

export interface LiveRoomItem {
  id: string;
  hostId: string;
  hostUsername: string;
  hostAvatar: string;
  title: string;
  topic: string;
  isPrivate: boolean;
  maxParticipants: number;
  participantsCount: number;
  createdAt: string;
}

export interface LiveRoomParticipant {
  userId: string;
  username: string;
  avatarUrl: string;
  role: 'host' | 'moderator' | 'speaker' | string;
  isMuted: boolean;
}

export interface FriendDiscoveryCandidate {
  id: string;
  username: string;
  avatarUrl: string;
  bio: string;
  equippedFrame?: string;
  role: UserRole;
  isVerifiedCreator: boolean;
  isPremium: boolean;
  interests: string[];
  mutualInterests: string[];
  mutualFriendsCount: number;
  friendshipId: string | null;
  friendshipStatus: 'none' | 'accepted' | 'pending_outgoing' | 'pending_incoming';
  canSendFriendRequest: boolean;
}

export interface VirtualRoomItem {
  id: string;
  kind: string;
  label: string;
  x: number;
  y: number;
  scale: number;
}

export interface VirtualRoomData {
  userId: string;
  ownerUsername: string;
  ownerAvatar?: string;
  theme: 'cabin' | 'ice_palace' | 'aurora_loft' | 'nordic' | string;
  wallColor: string;
  floorStyle: 'wood' | 'ice' | 'carpet' | 'stone' | string;
  bgStyle: 'snowfall' | 'aurora' | 'fireplace_glow' | 'starlight' | string;
  items: VirtualRoomItem[];
  privacy: 'public' | 'friends' | 'private' | string;
  updatedAt: string;
}

export interface SnowWorldElement {
  id: string;
  kind: string;
  label: string;
  x: number;
  y: number;
  note: string;
}

export interface SnowWorldData {
  userId: string;
  ownerUsername: string;
  ownerAvatar?: string;
  worldName: string;
  weather: 'snowfall' | 'blizzard' | 'aurora' | 'clear' | string;
  timeOfDay: 'day' | 'sunset' | 'night' | string;
  elements: SnowWorldElement[];
  privacy: 'public' | 'friends' | 'private' | string;
  updatedAt: string;
}

export interface PetAccessory {
  id: string;
  name: string;
  unlockLevel: number;
}

export interface VirtualPetData {
  userId: string;
  species: 'arctic_fox' | 'penguin' | 'polar_bear' | 'reindeer' | 'snow_owl' | string;
  name: string;
  hunger: number;
  thirst: number;
  hygiene: number;
  energy: number;
  mood: number;
  xp: number;
  level: number;
  equippedAccessory: string;
  unlockedAccessories: string[];
  lastCareAt: string;
  lastDailyCareDate: string | null;
  createdAt: string;
  accessoriesCatalog: PetAccessory[];
}

export interface SnowflakeItem {
  id: string;
  name: string;
  description: string;
  rarity: 'common' | 'rare' | 'epic' | 'legendary' | 'seasonal' | string;
  icon: string;
  color: string;
  unlockHint: string;
  earned: boolean;
  earnedAt: string | null;
  isFavorite: boolean;
}

export interface SecretIslandTreasure {
  id: string;
  title: string;
  clue: string;
  found: boolean;
}

export interface SecretIslandItem {
  id: string;
  name: string;
  description: string;
  biome: string;
  riddle: string;
  requirementType: string;
  requirementValue: number;
  requirementMet: boolean;
  rewardCoins: number;
  rewardSnowflakeId: string | null;
  unlocked: boolean;
  unlockedAt: string | null;
  completed: boolean;
  coopPartnerUsername: string | null;
  cluesFound: string[];
  treasures: SecretIslandTreasure[];
}

export interface QuestItem {
  key: string;
  title: string;
  description: string;
  category: 'napi' | 'heti' | 'esemény' | string;
  difficulty: 'könnyű' | 'közepes' | 'nehéz' | string;
  periodKey: string;
  progress: number;
  target: number;
  rewardCoins: number;
  rewardPoints: number;
  claimed: boolean;
}

export interface MysteryRoomPuzzle {
  step: number;
  title: string;
  prompt: string;
  hint: string;
}

export interface MysteryRoomItem {
  id: string;
  creatorUsername: string;
  title: string;
  description: string;
  theme: string;
  difficulty: string;
  isOfficial: boolean;
  rewardCoins: number;
  rewardSnowflakeId: string | null;
  puzzlesCount: number;
  puzzles: MysteryRoomPuzzle[];
  createdAt: string;
}

export interface MysterySessionItem {
  id: string;
  roomId: string;
  roomTitle: string;
  coopPartnerUsername: string | null;
  solvedSteps: number[];
  status: 'active' | 'completed' | string;
  startedAt: string;
  completedAt: string | null;
  elapsedSec: number;
}

export interface WellbeingTopic {
  id: string;
  title: string;
  subtitle: string;
  reflectionPrompt: string;
  exerciseTitle: string;
  exerciseSteps: string[];
}

export interface WellbeingGoal {
  id: string;
  topicId: string;
  title: string;
  isCompleted: boolean;
  targetDate: string | null;
  createdAt: string;
}

export interface WellbeingJournalEntry {
  id: string;
  topicId: string;
  mood: string;
  content: string;
  createdAt: string;
}

export interface CreatorAnalyticsData {
  period: string;
  summary: {
    videosCount: number;
    totalViews: number;
    totalLikes: number;
    totalComments: number;
    totalChainContinuations: number;
    totalFollowers: number;
    followersPeriod: number;
    followersPrevPeriod: number;
    likesPeriod: number;
    likesPrevPeriod: number;
    supportsCount: number;
    totalCoinsSupported: number;
    totalNetHufSupported: number;
  };
  followerSeries: { date: string; label: string; newFollowers: number; cumulative: number }[];
  videos: {
    id: string;
    description: string;
    category: string;
    viewsCount: number;
    likesCount: number;
    commentsCount: number;
    chainContinuations: number;
    isChainNode: boolean;
    createdAt: string;
  }[];
}

export interface PrivacySettingsState {
  profileVisibility: 'public' | 'friends' | 'private';
  videosVisibility: 'public' | 'friends' | 'private';
  whoCanDm: 'everyone' | 'friends' | 'nobody';
  whoCanFriend: 'everyone' | 'mutual_friends' | 'nobody';
  whoVisitsRoom: 'public' | 'friends' | 'private';
  whoVisitsWorld: 'public' | 'friends' | 'private';
  showOnlineStatus: boolean;
  allowDms: boolean;
  privateProfile: boolean;
  discoverableInFriends: boolean;
  consents: {
    analytics: boolean;
    friendRecommendations: boolean;
    newsletterUpdates: boolean;
  };
  notifications: {
    followers: boolean;
    messages: boolean;
    comments: boolean;
    gifts: boolean;
    announcements: boolean;
    pushEnabled: boolean;
  };
}

export interface SearchUserItem {
  id: string;
  username: string;
  avatarUrl: string;
  equippedFrame?: string;
  isVerifiedCreator?: boolean;
  bio: string;
  followersCount: number;
}

export interface AdminStats {
  totalUsers: number;
  verifiedUsers: number;
  bannedUsers: number;
  totalVideos: number;
  totalViews: number;
  totalLikes: number;
  totalComments: number;
  openReports: number;
  resolvedReports?: number;
  bannedWordsCount: number;
  openTickets?: number;
  warningsCount?: number;
  totalCoinsInCirculation?: number;
}

export interface AdminUserItem extends User {
  banReason: string;
  videosCount: number;
  followersCount: number;
}

export interface AdminReportItem {
  id: string;
  reporterUsername: string;
  targetType: 'video' | 'comment' | 'user' | 'message' | 'voice_room' | 'live_room' | 'chain' | string;
  targetId: string;
  targetPreview: string;
  reason: string;
  details: string;
  category?: string;
  priority?: 'low' | 'normal' | 'high' | 'urgent' | string;
  modNote?: string;
  assignedTo?: string | null;
  status: 'open' | 'in_progress' | 'resolved' | 'dismissed';
  createdAt: string;
}

export interface ModTaskItem {
  id: string;
  title: string;
  description: string;
  assignedTo: string;
  assigneeUsername: string;
  assigneeRole: UserRole;
  assignedByUsername: string;
  priority: 'low' | 'normal' | 'high' | 'urgent' | string;
  status: 'open' | 'in_progress' | 'done';
  dueAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminCommentItem {
  id: string;
  videoId: string;
  userId: string;
  authorUsername: string;
  content: string;
  videoDescription: string;
  createdAt: string;
}

export interface BannedWordItem {
  id: string;
  word: string;
  createdAt: string;
}

export interface ShopItem {
  id: string;
  type: 'frame' | 'gift' | 'profile_bg' | 'video_frame' | 'vip_pass' | 'boost_video';
  name: string;
  description: string;
  price: number;
  imageUrl?: string;
  isConsumable?: boolean;
  isActive?: boolean;
  sortOrder?: number;
}

export interface CoinPackageItem {
  id: string;
  name: string;
  coinsAmount: number;
  bonusCoins: number;
  priceHuf: number;
  salePriceHuf: number | null;
  effectivePriceHuf?: number;
  badgeText: string;
  isActive: boolean;
  sortOrder: number;
}

export interface PromoCodeItem {
  id: string;
  code: string;
  discountPercent: number;
  bonusCoins: number;
  maxUses: number;
  usedCount: number;
  expiresAt: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface SubscriptionPlanItem {
  id: string;
  name: string;
  description: string;
  priceHuf: number;
  priceCoins: number;
  durationDays: number;
  isActive: boolean;
}

export interface AdPlacementItem {
  id: string;
  title: string;
  body: string;
  ctaLabel: string;
  ctaUrl: string;
  placement: 'portal' | 'economy' | string;
  isActive: boolean;
  impressions: number;
  clicks: number;
  createdAt: string;
}

export interface PaymentRecord {
  id: string;
  userId?: string;
  username?: string;
  packageId?: string | null;
  packageName: string;
  provider: string;
  mode: 'test' | 'live' | string;
  isTest: boolean;
  status: 'pending' | 'succeeded' | 'failed' | 'cancelled' | 'refunded' | string;
  currency?: string;
  amountHuf: number;
  feeHuf?: number;
  netHuf?: number;
  coinsAmount: number;
  credited?: boolean;
  payoutStatus?: string;
  failureReason: string;
  createdAt: string;
}

export interface ShopPurchaseRecord {
  id: string;
  itemId: string;
  itemName: string;
  itemType: string;
  coinsSpent: number;
  targetVideoId: string | null;
  createdAt: string;
}

export interface FinanceSummary {
  period: string;
  includeTest: boolean;
  kpis: {
    liveGrossHuf: number;
    liveFeeHuf: number;
    liveNetHuf: number;
    testGrossHuf: number;
    succeededCount: number;
    failedCount: number;
    refundedCount: number;
    refundedHuf: number;
    coinsSold: number;
    totalPurchasesCoins: number;
    popularPackage: string;
    stripeConfigured: boolean;
  };
  payments: PaymentRecord[];
}

export interface NotificationPreferences {
  followers: boolean;
  messages: boolean;
  comments: boolean;
  gifts: boolean;
  payments: boolean;
  announcements: boolean;
  pushEnabled: boolean;
}

export interface LoginLogItem {
  id: string;
  userId: string | null;
  identifier: string;
  ipAddress: string;
  userAgent: string;
  success: boolean;
  failureReason: string;
  createdAt: string;
}

export interface SecurityAlertItem {
  severity: 'high' | 'medium';
  title: string;
  details: string;
}

export interface AnnouncementItem {
  id: string;
  authorUsername: string;
  authorRole?: UserRole;
  title: string;
  body: string;
  kind: string;
  imageUrl?: string;
  isFeatured?: boolean;
  startsAt?: string | null;
  expiresAt?: string | null;
  updatedAt?: string | null;
  createdAt: string;
}

export interface SupportTicketItem {
  id: string;
  userId?: string;
  username?: string;
  kind: string;
  subject: string;
  message: string;
  status: string;
  adminReply: string;
  createdAt: string;
}

export interface PlatformState {
  siteConfig?: SiteConfig;
  snowIntensity: number;
  snowstormActive: boolean;
  auroraEnabled: boolean;
  snowLoginAnim: boolean;
  christmasThemeEnabled: boolean;
  registrationEnabled: boolean;
  coinPurchaseEnabled: boolean;
  coinGiftingEnabled: boolean;
  shopEnabled: boolean;
  paymentMode: 'test' | 'live';
  paymentProvider: 'stripe' | 'simplepay';
  authHeroTitle: string;
  authChristmasGreeting: string;
  authSubtitle: string;
  homeWelcomeText: string;
  decorationConfig?: any;
  decorationSchedule?: any;
  season: 'winter' | 'christmas' | 'aurora' | 'frost' | string;
  snowEventTitle: string;
  snowEventUntil: string;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  maintenanceUntil: string;
  lockUploads: boolean;
  lockComments: boolean;
  lockMessages: boolean;
  dailyGiftCoins: number;
  appName?: string;
  brandSubtitle?: string;
  brandColor?: string;
  minAppVersion?: string;
  currentAppVersion?: string;
  featureCallsEnabled?: boolean;
  featureVoiceEnabled?: boolean;
  featureGroupsEnabled?: boolean;
  featureAdsEnabled?: boolean;
  featurePromosEnabled?: boolean;
  featureSubscriptionsEnabled?: boolean;
  featurePremiumEnabled?: boolean;
  creatorSupportEnabled?: boolean;
  latestAnnouncement?: AnnouncementItem | null;
}

export interface CustomBadgeItem {
  id: string;
  name: string;
  description: string;
  color: string;
  icon: string;
  isTemporary: boolean;
  expiresDays: number | null;
  isRare: boolean;
  isCustom: boolean;
  createdAt: string;
}

export interface AdminLogItem {
  id: string;
  actorId: string;
  actorUsername: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string | null;
  details: string;
  createdAt: string;
}

export interface SystemMessageItem {
  id: string;
  senderUsername: string;
  senderRole: UserRole;
  title: string;
  body: string;
  isGlobal: boolean;
  createdAt: string;
}

export interface EditorPortalPermissions {
  canCreateBlog: boolean;
  canEditBlog: boolean;
  canDeleteBlog: boolean;
  canManagePodcast: boolean;
  canManageNews: boolean;
  canManageAcademy: boolean;
}

export interface AppFeatureItem {
  featureKey: string;
  title: string;
  category: string;
  location: string;
  description: string;
  iconKey: string;
  status: 'active' | 'disabled' | 'in_dev' | 'error';
  requiredRole: string;
  connectedPages: string[];
  routeTab: string;
  isCustomPage: boolean;
  sortOrder: number;
  updatedAt: string;
}

export interface StudioElementStyles {
  bgColor?: string;
  textColor?: string;
  accentColor?: string;
  borderColor?: string;
  borderWidth?: number;
  borderRadius?: number;
  padding?: number;
  marginY?: number;
  fontSize?: number;
  fontWeight?: string;
  textAlign?: 'left' | 'center' | 'right';
  shadow?: 'none' | 'soft' | 'glow' | 'ice3d';
  animation?: 'none' | 'fade' | 'float' | 'pulse_glow' | 'shimmer';
  hoverEffect?: 'none' | 'lift' | 'glow' | 'scale';
  opacity?: number;
  layoutWidth?: 'full' | 'half' | 'third';
}

export interface StudioElementItem {
  id: string;
  pageKey: string;
  region: string;
  elementType: string;
  label: string;
  sortOrder: number;
  isVisible: boolean;
  isPublished?: boolean;
  config: Record<string, unknown>;
  styles: StudioElementStyles;
  draftConfig?: Record<string, unknown>;
  draftStyles?: StudioElementStyles;
  publishedConfig?: Record<string, unknown> | null;
  publishedStyles?: StudioElementStyles | null;
}

export interface StudioPageItem {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  templateKey: string;
  layoutMode: 'stack' | 'grid_2' | 'grid_3' | string;
  backgroundStyle: string;
  iconKey: string;
  isVisibleInMenu: boolean;
  requiredRole: string;
  isPublished?: boolean;
  blocks?: StudioElementItem[];
  draftBlocks?: StudioElementItem[];
  publishedBlocks?: StudioElementItem[];
  pageStyles?: Record<string, unknown>;
  draftPageStyles?: Record<string, unknown>;
  publishedPageStyles?: Record<string, unknown>;
  updatedAt?: string;
}

export interface StudioIconStyle {
  color?: string;
  secondaryColor?: string;
  bgColor?: string;
  size?: number;
  strokeWidth?: number;
  borderRadius?: number;
  shadow?: string;
  glow?: boolean;
  effect3d?: boolean;
  animation?: 'none' | 'float' | 'pulse' | 'spin_slow';
}

export interface StudioIconOverride {
  iconKey: string;
  category: string;
  label: string;
  sourceType: 'builtin' | 'custom_svg' | 'custom_image';
  svgMarkup: string;
  imageUrl: string;
  style?: StudioIconStyle;
  draftStyle?: StudioIconStyle;
  publishedStyle?: StudioIconStyle;
  isPublished?: boolean;
}

export interface StudioMenuItem {
  id: string;
  location: 'sidebar' | 'mobile_bottom' | 'portal' | string;
  label: string;
  iconKey: string;
  targetTab: string;
  badgeText: string;
  requiredRole: string;
  sortOrder: number;
  isVisible?: boolean;
  isCustom: boolean;
  isPublished?: boolean;
}

export interface StudioMediaItem {
  id: string;
  filename: string;
  url: string;
  mimeType: string;
  sizeBytes: number;
  category: string;
  createdAt: string;
}

export interface StudioVersionItem {
  id: string;
  label: string;
  publishedBy: string;
  createdAt: string;
}

export interface StudioThemeConfig {
  primaryColor?: string;
  accentColor?: string;
  cardRadius?: number;
  fontScale?: number;
  snowIntensityOverride?: number;
  glassIntensity?: number;
  icon3dEnabled?: boolean;
}

export interface StudioPublishedState {
  theme: StudioThemeConfig;
  pages: StudioPageItem[];
  elements: StudioElementItem[];
  icons: Record<string, StudioIconOverride>;
  menus: StudioMenuItem[];
  disabledFeatures: string[];
}

export interface MonitorStats {
  errors24h: number;
  dbErrors24h: number;
  apiErrors24h: number;
  avgLatencyMs: number;
  maxLatencyMs: number;
  requests24h: number;
  slowRoutes: { route: string; avgMs: number; maxMs: number; hits: number }[];
  uploads: { ok: number; failed: number };
  pwa: { installs: number; prompts: number; visits: number };
  hourlySeries: { hour: string; requests: number; errors: number; avgMs: number }[];
  recentErrors: { id: string; source: string; message: string; createdAt: string }[];
}

export interface OpsDashboardData {
  os: {
    platform: string;
    arch: string;
    nodeVersion: string;
    uptimeSec: number;
    processMemoryMb: number;
    systemTotalMb: number;
    systemFreeMb: number;
    loadAvg1m: number | null;
    cpuModel: string;
  };
  database: {
    sizeBytes: number;
    tablesCount: number;
    walMode: string;
  };
  storage: {
    uploadsBytes: number;
    uploadsFiles: number;
    backupsBytes: number;
    backupsCount: number;
  };
  realtime: {
    connectedSockets: number;
    onlineUsers: number;
  };
  pwaTelemetry: {
    installEvents: number;
    promptEvents: number;
    inviteVisits: number;
  };
  unmeasurableNote: string;
}

export interface SecurityCenterData {
  events: {
    id: string;
    severity: 'low' | 'medium' | 'high' | 'critical';
    category: string;
    userId: string | null;
    ipAddress: string;
    summary: string;
    details: string;
    createdAt: string;
  }[];
  incidents: {
    id: string;
    title: string;
    severity: string;
    status: string;
    notes: string;
    createdBy: string;
    createdAt: string;
    resolvedAt: string | null;
  }[];
  abuseRules: {
    id: string;
    ruleKey: string;
    title: string;
    threshold: number;
    windowMinutes: number;
    isEnabled: boolean;
    updatedAt: string;
  }[];
  abuseAlerts: {
    id: string;
    ruleKey: string;
    severity: string;
    summary: string;
    details: string;
    status: string;
    createdAt: string;
    resolvedAt: string | null;
  }[];
}

export interface ModShiftItem {
  id: string;
  userId: string;
  username: string;
  role: UserRole;
  avatarUrl: string;
  shiftDate: string;
  startTime: string;
  endTime: string;
  roleLabel: string;
  status: 'scheduled' | 'active' | 'completed' | 'missed';
  notes: string;
  isCurrentlyActive: boolean;
  createdAt: string;
}

export interface AutoModRuleItem {
  id: string;
  name: string;
  pattern: string;
  matchType: 'substring' | 'regex' | 'word';
  severity: 'low' | 'medium' | 'high';
  actionMode: 'flag_review' | 'block_comment';
  isEnabled: boolean;
  createdAt: string;
}

export interface AppealItem {
  id: string;
  userId: string;
  username: string;
  avatarUrl?: string;
  sanctionType: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected' | 'need_info' | 'modified';
  reviewerId: string | null;
  reviewerUsername: string | null;
  reviewerNote: string;
  createdAt: string;
  reviewedAt: string | null;
}

export interface ModPerformanceItem {
  userId: string;
  username: string;
  role: UserRole;
  avatarUrl: string;
  resolvedReports: number;
  dismissedReports: number;
  warningsIssued: number;
  appealsHandled: number;
  totalActions: number;
  completedShifts: number;
}

export interface StickerPackItem {
  id: string;
  userId: string;
  creatorUsername: string;
  title: string;
  description: string;
  isOfficial: boolean;
  isPublic: boolean;
  createdAt: string;
}

export interface StickerItem {
  id: string;
  packId: string;
  packTitle: string;
  userId: string;
  creatorUsername: string;
  name: string;
  imageUrl: string;
  tags: string;
  isOfficial: boolean;
  isFavorite: boolean;
  createdAt: string;
}

export interface ContestEntryItem {
  id: string;
  contestId: string;
  userId: string;
  username: string;
  avatarUrl: string;
  videoId: string | null;
  videoUrl: string;
  thumbnailUrl: string;
  title: string;
  description: string;
  coverUrl: string;
  votesCount: number;
  isWinner: boolean;
  createdAt: string;
}

export interface WeeklyContestItem {
  id: string;
  title: string;
  description: string;
  rules: string;
  coverUrl: string;
  startsAt: string;
  endsAt: string;
  maxEntriesPerUser: number;
  rewardCoins: number;
  rewardBadge: string;
  status: 'upcoming' | 'active' | 'voting' | 'archived';
  winnerUserId: string | null;
  winnerUsername: string | null;
  myEntryCount?: number;
  myVotedEntryId?: string | null;
  entries?: ContestEntryItem[];
  createdAt: string;
}

export interface UserSessionItem {
  idPrefix: string;
  deviceLabel: string;
  ipAddress: string;
  lastActiveAt: string;
  createdAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

export interface DeletionRequestItem {
  id: string;
  reason: string;
  status: 'pending' | 'cancelled' | 'executed';
  scheduledFor: string;
  createdAt: string;
}

