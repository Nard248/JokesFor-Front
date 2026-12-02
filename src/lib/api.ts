import type { ContentSelection } from '@/features/discovery/selection'
import type { EditorialStatus, OriginCountry } from './jokeProvenance'
import { api } from './axios'

// Auth types
export interface User {
  pk: number
  username: string
  email: string
  first_name: string
  last_name: string
  /** ISO 'YYYY-MM-DD' date of birth — populated by the backend /auth/user/ endpoint (Work-Stream B). Null/absent until then. */
  date_of_birth?: string | null
}

export interface LoginCredentials {
  email: string
  password: string
}

export interface RegisterCredentials {
  email: string
  password1: string
  password2: string
  date_of_birth: string // ISO 'YYYY-MM-DD' — backend enforces the under-13 block
}

export interface AuthResponse {
  access: string
  refresh: string
  user: User
}

/** Gated-mode registration response (EMAIL_VERIFICATION_REQUIRED on): no session yet. */
export interface EmailVerificationPending {
  detail: string
  email: string
}

export interface VerifyEmailRequest {
  email: string
  code: string
}

export interface VerifyEmailResponse {
  user: User
}

export interface GoogleAuthRequest {
  code: string
  /** Optional — backend may use this to override its env var (django-allauth's
   * SocialLoginSerializer accepts it). Send it from the frontend so origin-aware
   * OAuth works on localhost without backend changes. */
  redirect_uri?: string
  /** ISO 'YYYY-MM-DD'. Required for NEW Google users (COPPA age gate). Omitted
   * on the first exchange; sent when resubmitting after a `dob_required` 400.
   * Returning/linked users never need it. */
  date_of_birth?: string
}

export interface PasswordResetRequest {
  email: string
}

export interface PasswordResetConfirmRequest {
  uid: string
  token: string
  new_password1: string
  new_password2: string
}

export interface PasswordChangeRequest {
  old_password: string
  new_password1: string
  new_password2: string
}

/**
 * Body for DELETE /users/me/ (UserAccountDeleteView).
 *
 * The backend re-auth gate is branch-dependent:
 *   - Accounts WITH a usable password → `password` is required and verified.
 *   - OAuth / unusable-password accounts → must send `confirm: "DELETE"`.
 * The SPA can't tell which branch applies (the User payload carries no
 * has_usable_password flag), so we send BOTH: the backend uses whichever its
 * branch needs and ignores the other.
 */
export interface AccountDeleteRequest {
  password?: string
  confirm?: string
}

export interface UpdateUserRequest {
  username?: string
  first_name?: string
  last_name?: string
}

// Auth API
export const authApi = {
  login: (credentials: LoginCredentials) =>
    api.post<AuthResponse>('/auth/login/', credentials),

  register: (credentials: RegisterCredentials) =>
    api.post<AuthResponse | EmailVerificationPending>('/auth/registration/', credentials),

  logout: () =>
    api.post('/auth/logout/'),

  googleAuth: (payload: GoogleAuthRequest) =>
    api.post<AuthResponse>('/auth/google/', payload),

  getUser: () =>
    api.get<User>('/auth/user/'),

  updateUser: (patch: UpdateUserRequest) =>
    api.patch<User>('/auth/user/', patch),

  refreshToken: () =>
    api.post<{ access: string }>('/auth/token/refresh/'),

  verifyToken: (token: string) =>
    api.post<Record<string, never>>('/auth/token/verify/', { token }),

  passwordChange: (payload: PasswordChangeRequest) =>
    api.post<{ detail: string }>('/auth/password/change/', payload),

  passwordReset: (payload: PasswordResetRequest) =>
    api.post<{ detail: string }>('/auth/password/reset/', payload),

  passwordResetConfirm: (payload: PasswordResetConfirmRequest) =>
    api.post<{ detail: string }>('/auth/password/reset/confirm/', payload),

  verifyEmail: (payload: VerifyEmailRequest) =>
    api.post<VerifyEmailResponse>('/auth/verify-email/', payload),

  resendVerification: (email: string) =>
    api.post<{ detail: string }>('/auth/resend-verification/', { email }),

  // ── Account (GDPR) ──
  // DELETE /users/me/ — irreversible hard delete (UserAccountDeleteView).
  // Returns 204 No Content on success.
  deleteAccount: (payload: AccountDeleteRequest) =>
    api.delete<void>('/users/me/', { data: payload }),

  // GET /users/me/data-export/ — synchronous GDPR export (DataExportView).
  // Responds with a zipped JSON file (application/zip attachment) — read as a blob.
  dataExport: () =>
    api.get<Blob>('/users/me/data-export/', { responseType: 'blob' }),
}

// Joke types (from backend models)
//
// VOCABULARY: per the Pivot Plan P1 (2026-05-09 backend handout), every
// joke response includes BOTH legacy (`tones`, `context_tags`) AND new
// (`categories`, `themes`) field names. They're synonyms — backend
// guarantees both are present indefinitely. Existing consumers can keep
// using legacy names; new consumers should prefer new names.
//
// P10 polish: knock-knock format jokes now include `lines: string[]`
// for alternating-bubble UI.
export interface JokeTaxon {
  id: number
  name: string
  slug: string
}

export interface JokeMediaItem {
  kind: 'image' | 'video' | 'audio'
  /** Absent/undefined when the joke is LOCKED — the backend withholds URLs server-side. */
  url?: string | null
  poster_url?: string | null
  width?: number | null
  height?: number | null
  duration_ms?: number | null
  is_gif?: boolean
}

export interface Joke {
  id: number
  text: string
  setup: string | null
  punchline: string | null
  /** Compatibility flag for server-withheld content. Current free-reading
   * responses return false. If true, never render missing/withheld payoff
   * fields or media; purchasing a subscription is not an access workaround. */
  is_locked?: boolean
  /** P10: array of dialogue lines for `format=knock-knock` jokes; null otherwise.
   * Optional in the type since legacy mock fixtures pre-date this field. */
  lines?: string[] | null
  format: { id: number; name: string; slug: string }
  age_rating: { id: number; name: string; slug: string; min_age: number }
  /** Legacy: "how the joke feels" */
  tones: JokeTaxon[]
  /** P1 synonym for `tones`. Optional in type for legacy fixtures; backend always returns it. */
  categories?: JokeTaxon[]
  /** Legacy: "what the joke is about" */
  context_tags: JokeTaxon[]
  /** P1 synonym for `context_tags`. Optional in type for legacy fixtures. */
  themes?: JokeTaxon[]
  culture_tags: JokeTaxon[]
  countries?: { id?: number; code: string; name: string; native_name: string }[]
  cultural_note?: string
  /** 'legacy' | 'generated' | 'ai_screened' | 'native_reviewed' — `generated` is never served. */
  editorial_status?: EditorialStatus | (string & {})
  /** The joke's nationality/origin (NOT what it is about). Absent on older payloads. */
  origin_country?: OriginCountry | null
  language: { id: number; name: string; code: string; native_name?: string }
  source: string
  share_image_url: string | null
  /** Rich-media attachments (image/video/audio jokes). Absent for text-only formats. */
  media?: JokeMediaItem[]
  created_at: string
}

export interface PaginatedResponse<T> {
  count: number
  next: string | null
  previous: string | null
  results: T[]
}

export interface JokeSearchParams {
  q?: string
  joke_format?: string  // Note: joke_format not format (DRF conflict)
  age_rating?: string
  tones?: string
  context_tags?: string
  /** P1 synonyms — backend accepts either name. */
  categories?: string
  themes?: string
  culture_tags?: string
  language?: string
  country?: string
  page?: number
  page_size?: number
  /** P2 — filter by vibe slug; resolves to format/theme/category constraints server-side. */
  vibe?: string
  /** Default ordering is relevance when q is set; otherwise -created_at. */
  ordering?: string
}

// Jokes API
export const jokesApi = {
  search: (params: JokeSearchParams, signal?: AbortSignal) =>
    api.get<PaginatedResponse<Joke>>('/jokes/', { params, signal }),

  getById: (id: number) =>
    api.get<Joke>(`/jokes/${id}/`),

  getRandom: (params?: Partial<ContentSelection>) =>
    api.get<Joke>('/jokes/random/', { params }),

  rate: (jokeId: number, rating: 1 | -1) =>
    api.post(`/jokes/${jokeId}/rate/`, { rating }),

  getMyRating: (jokeId: number) =>
    api.get<{ rating: number | null; joke_score: number }>(`/jokes/${jokeId}/my-rating/`),
}

// Daily joke API
export const dailyJokeApi = {
  getToday: (params?: Partial<ContentSelection>) =>
    // `issue_label` ("Vol. I · No. 042") is returned by the backend; optional so
    // the mock/older fixtures without it still type-check.
    api.get<{ joke: Joke; date: string; issue_label?: string }>('/daily-jokes/today/', { params }),

  // The backend returns a bare (unpaginated) list; auth required.
  getHistory: (params?: Partial<ContentSelection>) =>
    api.get<Array<{ joke: Joke; date: string }> | PaginatedResponse<{ joke: Joke; date: string }>>('/daily-jokes/history/', { params }),
}

// ─────────────────────────────────────────────────────────────────────────
// Deprecated daily-read quota compatibility
//
// GET /jokes/daily-reads/ is retained for older clients; current servers return an
// unlimited state for every reader. New reading surfaces do not consume it.
// ─────────────────────────────────────────────────────────────────────────

export interface DailyReadsStatus {
  /** Deprecated quota; current servers return null for everyone. */
  limit: number | null
  /** Distinct reveals used today, or null for unlimited. */
  used: number | null
  /** Reveals remaining today, or null for unlimited. */
  remaining: number | null
  /** True once the free cap is exhausted. Always false for unlimited. */
  over: boolean
  /** ISO timestamp of the next reset (next midnight UTC). */
  reset_at: string
}

export const dailyReadsApi = {
  get: () => api.get<DailyReadsStatus>('/jokes/daily-reads/'),
}

// ─────────────────────────────────────────────────────────────────────────
// Deprecated reveal compatibility endpoint — new clients do not consume a quota.
//
// POST /jokes/{id}/reveal/ returns an unlimited compatibility response for
// anonymous readers and 204 for authenticated readers. It does not spend reads.
// ─────────────────────────────────────────────────────────────────────────
export const revealApi = {
  post: (jokeId: number) => api.post<DailyReadsStatus>(`/jokes/${jokeId}/reveal/`),
}

// Collections API
export interface Collection {
  id: number
  name: string
  is_default: boolean
  joke_count: number
  created_at: string
}

export interface SavedJoke {
  id: number
  joke: Joke
  collection: number
  note: string | null
  saved_at: string
}

export const collectionsApi = {
  list: () =>
    api.get<PaginatedResponse<Collection>>('/collections/'),

  create: (name: string) =>
    api.post<Collection>('/collections/', { name }),

  update: (id: number, name: string) =>
    api.patch<Collection>(`/collections/${id}/`, { name }),

  delete: (id: number) =>
    api.delete(`/collections/${id}/`),

  getJokes: (collectionId: number) =>
    api.get<PaginatedResponse<SavedJoke>>(`/collections/${collectionId}/jokes/`),
}

export const savedJokesApi = {
  list: () =>
    api.get<PaginatedResponse<SavedJoke>>('/saved-jokes/'),

  save: (jokeId: number, collectionId?: number | null, note?: string) => {
    // Omit `collection` unless a real id is given — the backend rejects a 0/null
    // PK (no such Collection). A bare { joke } saves to the user's library.
    const body: { joke: number; collection?: number; note?: string } = { joke: jokeId }
    if (collectionId) body.collection = collectionId
    if (note) body.note = note
    return api.post<SavedJoke>('/saved-jokes/', body)
  },

  unsave: (savedJokeId: number) =>
    api.delete(`/saved-jokes/${savedJokeId}/`),

  search: (params: JokeSearchParams) =>
    api.get<PaginatedResponse<SavedJoke>>('/saved-jokes/search/', { params }),
}

// ─────────────────────────────────────────────────────────────────────────
// Endpoint methods below are wired to real backend per the API handoff,
// but the corresponding adapters in src/lib/api-adapter.ts default to mocks
// until each feature's response shape is confirmed in production.
//
// To opt a feature into real-API mode at build time, set the corresponding
// VITE_USE_REAL_* env var in the workflow + .env.example. The adapter
// reads it and routes through these methods instead of the mock.
//
// TODO when shapes confirmed:
//   - Replace the broad `unknown` return types below with proper interfaces.
//   - Update mock-data.ts shapes to match where they diverge.
//   - Flip the relevant adapter to real-API by default.
// ─────────────────────────────────────────────────────────────────────────

// Favorites — backend POST/GET/DELETE under /favorites/, plus stats.
export interface FavoriteJokeDTO {
  id: number
  joke: Joke
  favorited_at: string
}

export const favoritesApi = {
  list: (params?: { tones?: string; page?: number }) =>
    api.get<PaginatedResponse<FavoriteJokeDTO>>('/favorites/', { params }),

  add: (jokeId: number) => api.post<FavoriteJokeDTO>('/favorites/', { joke: jokeId }),

  remove: (favoriteId: number) => api.delete(`/favorites/${favoriteId}/`),

  // Backend returns snake_case; adapter maps to camelCase.
  stats: () =>
    api.get<{ total_count: number; top_tone: string | null; this_week_count: number }>('/favorites/stats/'),
}

// Drafts — user's in-progress submissions.
export interface DraftJokeDTO {
  id: number
  text: string
  setup: string | null
  punchline: string | null
  format: { id: number; name: string; slug: string } | null
  age_rating: { id: number; name: string; slug: string } | null
  status: 'draft' | 'submitted' | 'approved' | 'rejected'
  created_at: string
  updated_at: string
}

export const draftsApi = {
  list: () => api.get<PaginatedResponse<DraftJokeDTO>>('/jokes/my-drafts/'),

  get: (id: number) => api.get<DraftJokeDTO>(`/jokes/my-drafts/${id}/`),

  // POST /jokes/submit/ creates a new draft (per handoff). Adjust if backend
  // adds a separate POST /jokes/my-drafts/ endpoint later.
  create: (data: Partial<DraftJokeDTO>) => api.post<DraftJokeDTO>('/jokes/submit/', data),

  update: (id: number, data: Partial<DraftJokeDTO>) =>
    api.patch<DraftJokeDTO>(`/jokes/my-drafts/${id}/`, data),

  submit: (id: number) => api.post<DraftJokeDTO>(`/jokes/my-drafts/${id}/submit/`),

  delete: (id: number) => api.delete(`/jokes/my-drafts/${id}/`),
}

// User profile — extends the basic User from /auth/user/ with profile fields.
// TODO: confirm exact shape from /users/me/profile/ — listed activity/achievements
// shapes are speculative.
export interface UserProfileDTO {
  pk: number
  username: string
  email: string
  first_name: string
  last_name: string
  bio?: string | null
  avatar_url?: string | null
  joined_at?: string
  streak_days?: number
  /** Public identity (settable via PATCH). `name`/`username` are the resolved
   * public-facing values; `display_name`/`handle` are the raw chosen fields. */
  name?: string
  display_name?: string
  handle?: string | null
}

export interface ActivityItemDTO {
  id: number
  type: 'save' | 'submit' | 'rate' | 'share' | 'achievement'
  description: string
  created_at: string
}

export interface AchievementDTO {
  id: number
  name: string
  description: string
  icon: string | null
  earned_at: string | null
}

export const profileApi = {
  get: () => api.get<UserProfileDTO>('/users/me/profile/'),

  update: (patch: Partial<UserProfileDTO>) =>
    api.patch<UserProfileDTO>('/users/me/profile/', patch),

  activity: (limit?: number) =>
    api.get<PaginatedResponse<ActivityItemDTO>>('/users/me/activity/', { params: { limit } }),

  achievements: () => api.get<PaginatedResponse<AchievementDTO>>('/users/me/achievements/'),
}

// Preferences — separate from /auth/user/ profile fields.
// Two endpoint paths exist in the handoff: /users/me/preferences/ and
// /preferences/me/. Both wired here; pick one per backend convention.
export interface PreferencesDTO {
  tones?: string[]
  /** P1 synonym for `tones`. Both write paths accepted; new wins on conflict. */
  categories?: string[]
  age_rating?: string
  languages?: string[]
  humor_types?: string[]
  /** P1 synonyms */
  preferred_themes?: string[]
  preferred_categories?: string[]
  notifications?: {
    daily_joke?: boolean
    trending_alerts?: boolean
    collection_updates?: boolean
    email_digest?: boolean
  }
  privacy?: {
    public_profile?: boolean
    show_activity?: boolean
    share_analytics?: boolean
  }
  theme?: 'light' | 'dark' | 'system'
  /** P8: scheduling for the daily-joke ritual. */
  notification_enabled?: boolean
  notification_time?: string
  notification_days?: string[]
  streak_saver_enabled?: boolean
  /** Set true when /preferences/complete-onboarding/ is called (or directly here). */
  onboarding_completed?: boolean
}

export const preferencesApi = {
  get: () => api.get<PreferencesDTO>('/users/me/preferences/'),

  update: (patch: Partial<PreferencesDTO>) =>
    api.patch<PreferencesDTO>('/users/me/preferences/', patch),

  // /preferences/complete-onboarding/ is a one-shot flag; idempotent.
  completeOnboarding: () => api.post<{ detail: string }>('/preferences/complete-onboarding/'),
}

// Trending — verified backend shapes (jokes/views.py + serializers.py).
export interface TrendingJokeDTO {
  rank: number
  joke: Joke
  likes: number
  shares: number
  comments: number
  trending_since: string
}

export interface TrendingTagDTO {
  name: string
  slug: string
  count: number
  growth_percent: number
}

export interface RisingTagDTO {
  name: string
  slug: string
  growth_percent: number
}

export const trendingApi = {
  jokes: (period?: string, selection?: Partial<ContentSelection>) =>
    api.get<PaginatedResponse<TrendingJokeDTO>>('/jokes/trending/', { params: { period, ...selection } }),

  tags: () => api.get<{ results: TrendingTagDTO[] }>('/tags/trending/'),

  risingTags: () => api.get<{ results: RisingTagDTO[] }>('/tags/rising/'),

  themes: () => api.get<{ results: string[] }>('/themes/popular/'),

  jokesters: (limit?: number) =>
    api.get<{ results: TopJokesterDTO[] }>('/users/top-jokesters/', { params: { limit } }),
}

// P10: top-jokester rows include 2 vibe pills.
export interface TopJokesterDTO {
  id: number
  name: string
  username: string
  avatar_url?: string | null
  punchline_count: number
  rank: number
  top_vibes: { slug: string; label: string; icon: string }[]
}

// ─────────────────────────────────────────────────────────────────────────
// P2 — Vibes (humor fingerprint)
// 12 catalog vibes; user picks 3-12 during onboarding.
// ─────────────────────────────────────────────────────────────────────────

export interface Vibe {
  slug: string
  label: string
  subtitle: string
  icon: string
  swatch_bg: string
  swatch_fg: string
  order: number
}

export interface UserVibe {
  vibe: Vibe
  weight: number
  created_at: string
}

export const vibesApi = {
  /** Catalog of all active vibes — no pagination. Cache for the session. */
  list: () => api.get<Vibe[]>('/vibes/'),

  /** Single vibe lookup. */
  get: (slug: string) => api.get<Vibe>(`/vibes/${slug}/`),

  /** Current user's selected vibes. */
  myVibes: () => api.get<UserVibe[]>('/users/me/vibes/'),

  /** Replace user's vibe selection atomically. Min 3, max 12. */
  setMyVibes: (slugs: string[]) =>
    api.put<UserVibe[]>('/users/me/vibes/', { slugs }),
}

// ─────────────────────────────────────────────────────────────────────────
// Mystery Box — free discovery; null quotas mean unlimited
// ─────────────────────────────────────────────────────────────────────────

export interface MysteryBoxStatus {
  rolls_used_today: number
  rolls_remaining_today: number | null
  max_per_day: number | null
}

export interface MysteryBoxRollResponse {
  joke: Joke
  rolls_remaining_today: number | null
  /** Optional: which vibe the joke was pulled from (null if global pool fallback). */
  source_vibe: { slug: string; label: string } | null
}

export const mysteryBoxApi = {
  status: () => api.get<MysteryBoxStatus>('/mystery-box/status/'),

  /** 200 with joke OR 429 (cap reached) OR 404 (pool exhausted). */
  roll: (params?: Partial<ContentSelection>) => api.post<MysteryBoxRollResponse>('/mystery-box/roll/', undefined, { params }),
}

// ─────────────────────────────────────────────────────────────────────────
// P4 — Reactions (4-emoji)
// ─────────────────────────────────────────────────────────────────────────

export type ReactionSlug = 'lol' | 'crying' | 'hmm' | 'eyeroll'

export interface ReactionCounts {
  lol: number
  crying: number
  hmm: number
  eyeroll: number
}

export interface ReactionResponse {
  my_reaction: ReactionSlug | null
  counts: ReactionCounts
}

export const reactionsApi = {
  /** Toggle off if same, switch if different. Returns updated state. */
  react: (jokeId: number, reaction: ReactionSlug) =>
    api.post<ReactionResponse>(`/jokes/${jokeId}/react/`, { reaction }),

  /** Get current reaction state — useful for hydrating the joke detail. */
  get: (jokeId: number) =>
    api.get<ReactionResponse>(`/jokes/${jokeId}/reactions/`),
}

// ─────────────────────────────────────────────────────────────────────────
// Shares — records a real share for creator analytics (shares_breakdown).
// `platform` is the surface the user shared to ('copy' for a link/text copy).
// Fire-and-forget from the UI; never block the clipboard action on it.
// ─────────────────────────────────────────────────────────────────────────

export type SharePlatform = 'copy' | 'twitter' | 'whatsapp' | 'facebook' | 'other'

export const sharesApi = {
  share: (jokeId: number, platform: SharePlatform = 'copy') =>
    api.post(`/jokes/${jokeId}/share/`, { platform }),
}

// ─────────────────────────────────────────────────────────────────────────
// P5 — Activity log + recently-viewed
// Every authenticated GET /jokes/{id}/ logs a JokeView automatically.
// Pass ?source= so the backend knows the surface for analytics.
// ─────────────────────────────────────────────────────────────────────────

export type JokeSource = 'daily' | 'search' | 'explore' | 'mystery' | 'pack' | 'saved' | 'share' | 'other'

export interface RecentlyViewedItem {
  joke: Joke
  viewed_at: string
  source: JokeSource | null
}

export const activityApi = {
  recentlyViewed: (limit?: number) =>
    api.get<RecentlyViewedItem[]>('/users/me/recently-viewed/', { params: { limit } }),
}

// ─────────────────────────────────────────────────────────────────────────
// P6 — Streak (daily commitment with forgiveness)
// ─────────────────────────────────────────────────────────────────────────

export type StreakDayStatus = 'read' | 'frozen' | 'missed' | 'pending'

export interface StreakDay {
  date: string
  status: StreakDayStatus
}

export interface StreakState {
  current_count: number
  longest_count: number
  last_active_date: string | null
  freeze_days_available: number
  freezes_used_total: number
  started_at: string | null
  /** Last 14 days of activity for the streak rail visualization. */
  last_14_days: StreakDay[]
  /** True when the user hasn't read today and it's past 8 PM UTC. */
  streak_at_risk_today: boolean
}

export const streakApi = {
  get: () => api.get<StreakState>('/users/me/streak/'),

  /** Manually use a freeze day (vacation mode). 400 if none available. */
  freeze: () => api.post<StreakState>('/users/me/streak/freeze/'),

  /** Undo today's accidental freeze. 400 if today wasn't frozen. */
  unfreeze: () => api.post<StreakState>('/users/me/streak/freeze/remove/'),
}

// ─────────────────────────────────────────────────────────────────────────
// P7 — Joke Packs (editorial bundles)
// ─────────────────────────────────────────────────────────────────────────

export interface PackProgress {
  last_read_entry: number
  total_entries: number
  completed_at: string | null
  started_at: string
}

export interface JokePack {
  slug: string
  title: string
  subtitle: string
  description: string
  cover_color: string
  is_featured: boolean
  joke_count: number
  publish_at: string
  expires_at: string | null
  /** Null for anonymous or new-to-pack users. */
  user_progress: PackProgress | null
}

export interface JokePackEntry {
  order: number
  joke: Joke
}

export interface JokePackDetail extends JokePack {
  jokes: JokePackEntry[]
}

export const packsApi = {
  list: (params?: Partial<ContentSelection>) => api.get<PaginatedResponse<JokePack>>('/packs/', { params }),

  get: (slug: string, params?: Partial<ContentSelection>) => api.get<JokePackDetail>(`/packs/${slug}/`, { params }),

  /** Single featured pack for Today's Weekly Special. 404 if none. */
  featured: (params?: Partial<ContentSelection>) => api.get<JokePackDetail>('/packs/featured/', { params }),

  /** Record progress at entry N. Last entry sets completed_at. */
  recordProgress: (slug: string, entryOrder: number) =>
    api.post<PackProgress>(`/packs/${slug}/progress/`, { entry_order: entryOrder }),

  /** Packs the user has started but not completed (Continue mid-sip surface). */
  inProgress: (params?: Partial<ContentSelection>) => api.get<JokePack[]>('/users/me/packs/in-progress/', { params }),
}

// ─────────────────────────────────────────────────────────────────────────
// P8 — Today Status (replaces 9 AM cron — no scheduled tasks in CR setup)
// ─────────────────────────────────────────────────────────────────────────

export interface TodayStatus {
  daily_joke_due: boolean
  has_read_today: boolean
  today_is_a_notification_day: boolean
  now_past_notification_time: boolean
}

export const todayStatusApi = {
  get: () => api.get<TodayStatus>('/users/me/today-status/'),
}

// ─────────────────────────────────────────────────────────────────────────
// P9 — Insights (taste profile + tomorrow teaser)
// ─────────────────────────────────────────────────────────────────────────

export type TastePeriod = 'month' | 'week' | 'all'

export interface TasteAggregate {
  label: string
  count: number
  slug?: string
}

export interface TasteProfile {
  period: TastePeriod
  jokes_read: number
  jokes_saved: number
  /** Hour of day 0-23, null if no reads yet. */
  peak_read_hour: number | null
  top_vibe: { slug: string; label: string; icon: string } | null
  top_themes: TasteAggregate[]
  top_categories: TasteAggregate[]
  top_formats: TasteAggregate[]
  /** 28 ints — daily reads count for the sparkline. */
  daily_reads_28d: number[]
}

export interface DailyJokeToday {
  id: number
  joke: Joke
  date: string
  /** P9: "Vol. I · No. 042" newspaper-style label. */
  issue_label: string
  delivered_at: string
}

export interface TomorrowTeaser {
  /** 12-word truncated text for the blurred teaser. */
  preview: string
  /** Format slug only — backend returns a plain string (e.g. "anti", "story"). */
  format: string
  issue_label: string
  date: string
}

export const insightsApi = {
  tasteProfile: (period: TastePeriod = 'month') =>
    api.get<TasteProfile>('/users/me/taste-profile/', { params: { period } }),

  /** Replaces existing daily-jokes/today/ shape with the augmented one. */
  todayAugmented: (params?: Partial<ContentSelection>) => api.get<DailyJokeToday>('/daily-jokes/today/', { params }),

  /** Lazy-generates tomorrow's row inline if it doesn't exist yet. */
  tomorrow: (params?: Partial<ContentSelection>) => api.get<TomorrowTeaser>('/daily-jokes/tomorrow/', { params }),
}

// ─────────────────────────────────────────────────────────────────────────
// Joke retrieval with `?source=` for activity logging.
// ─────────────────────────────────────────────────────────────────────────

export const jokeDetailApi = {
  /** Always pass `source` when retrieving a joke from any surface. */
  get: (id: number, source?: JokeSource) =>
    api.get<Joke>(`/jokes/${id}/`, { params: source ? { source } : undefined }),
}

// ─────────────────────────────────────────────────────────────────────────
// Creator Insights — GET /creators/me/insights/?period=month|week|all
// ─────────────────────────────────────────────────────────────────────────

export type InsightsPeriod = 'month' | 'week' | 'all'

export interface CreatorOverview {
  published_jokes: number
  reach: number
  views: number
  /** Share of impressions with a same-reader, same-day open. null when there are no impressions. */
  open_rate?: number | null
  /** Share of views that revealed the punchline. null when there are no views yet (no denominator). */
  payoff_rate: number | null
  reactions: number
  favorites: number
  saves: number
  shares: number
  peak_read_hour: number | null
  daily_reach_28d: number[]
  daily_views_28d?: number[]
  dwell_samples?: number
  followers: number
  follower_growth_28d: number[]
  // Phase-2 read-time telemetry (additive; null until there's enough data).
  /** Average visible dwell sample duration in seconds, not per viewer. */
  avg_read_seconds?: number | null
  /** Fraction of impressions that turned into a real read (dwell ≥ ~1s). */
  read_rate?: number | null
  /** Fraction of story reads that scrolled (near) all the way through. */
  completion_rate?: number | null
}

export interface ReactionBreakdownItem {
  reaction: string
  count: number
}

export interface ShareBreakdownItem {
  platform: string
  count: number
}

export interface SourceMixItem {
  source: string
  count: number
}

export interface TopJokeItem {
  id: number
  content_available?: boolean
  text: string
  views: number
  reactions: number
  saves: number
  shares: number
  /** null when the joke has no views yet (no denominator). */
  payoff_rate: number | null
  // Phase-2 read-time telemetry (additive; null until there's enough data).
  /** Average visible dwell sample duration for this joke, in seconds. */
  avg_read_seconds?: number | null
  /** Fraction of this joke's impressions that became a real read. */
  read_rate?: number | null
  // Wave-2 watch-time telemetry (media jokes only; additive, absent from
  // current prod responses, null until there's enough data).
  /** Average persisted playback segment duration, in seconds. */
  avg_watch_seconds?: number | null
  /** Fraction of watches that reached (near) the end of the media. */
  watch_completion_rate?: number | null
}

export interface AudienceTasteItem {
  label: string
  count: number
  sample_size?: number
}

export interface CreatorAudience {
  sample_size?: number
  minimum_sample_size?: number
  suppressed?: boolean
  top_themes: AudienceTasteItem[]
  top_categories: AudienceTasteItem[]
  top_formats: AudienceTasteItem[]
}

export interface CreatorSuggestion {
  kind: 'peak_hour' | 'what_resonates' | 'consistency'
  title: string
  detail: string
  data: Record<string, unknown>
}

export interface CreatorInsights {
  period: InsightsPeriod
  is_creator: boolean
  overview: CreatorOverview
  reactions_breakdown: ReactionBreakdownItem[]
  shares_breakdown: ShareBreakdownItem[]
  source_mix: SourceMixItem[]
  top_jokes: TopJokeItem[]
  audience: CreatorAudience
  suggestions: CreatorSuggestion[]
  measurement_notes?: Record<string, string>
  sample_coverage?: { eligible_viewers: number; impression_viewers: number; dwell_samples: number; audience_minimum: number }
}

export const creatorInsightsApi = {
  get: (period: InsightsPeriod = 'month') =>
    api.get<CreatorInsights>('/creators/me/insights/', { params: { period } }),
}

// ─────────────────────────────────────────────────────────────────────────
// Public creator profiles + follows
// ─────────────────────────────────────────────────────────────────────────

export interface PublicUser {
  id: number
  display_name: string
  handle: string
  avatar_url?: string | null
}

export interface FollowStatus {
  is_following: boolean
  follower_count: number
}

export interface CreatorProfile {
  id: number
  display_name: string
  handle: string
  avatar_url?: string | null
  published_jokes: number
  follower_count: number
  /** null = anon viewer or self-view */
  is_following: boolean | null
  jokes: Joke[]
  jokes_pagination: { count: number; next: string | null; previous: string | null }
}

export const followsApi = {
  follow: (id: number) => api.post<FollowStatus>(`/follows/${id}/`),
  unfollow: (id: number) => api.delete(`/follows/${id}/`),
  status: (id: number) => api.get<FollowStatus>(`/follows/${id}/status/`),
}

export const creatorProfileApi = {
  get: (id: number) => api.get<CreatorProfile>(`/creators/${id}/profile/`),
}

// ─────────────────────────────────────────────────────────────────────────
// Moderation (Wave 2): report content, block/unblock users
// ─────────────────────────────────────────────────────────────────────────

export const REPORT_REASONS = [
  { value: 'offensive', label: 'Offensive content' },
  { value: 'inappropriate', label: 'Inappropriate for its rating' },
  { value: 'spam', label: 'Spam' },
  { value: 'copyright', label: 'Copyright violation' },
  { value: 'harassment', label: 'Harassment' },
  { value: 'other', label: 'Other' },
] as const

export type ReportReason = (typeof REPORT_REASONS)[number]['value']

export interface ContentReportInput {
  joke: number
  reason: ReportReason
  description?: string
}

export interface BlockedUser {
  id: number
  name: string
  username: string
  avatar_url?: string | null
}

export const moderationApi = {
  report: (data: ContentReportInput) => api.post('/reports/', data),
  block: (userId: number) => api.post(`/users/${userId}/block/`, {}),
  unblock: (userId: number) => api.delete(`/users/${userId}/block/`),
  myBlocks: () => api.get<{ results: BlockedUser[] }>('/users/me/blocks/'),
}

// ─────────────────────────────────────────────────────────────────────────
// In-app notifications (inbox)
// ─────────────────────────────────────────────────────────────────────────

export type NotificationVerb =
  | 'followed_you'
  | 'joke_published'
  | 'joke_removed'
  | 'joke_rejected'
  | 'appeal_resolved'
  /** A theme community activated. `actor`/`joke` are null; `data` carries
   * `{community: slug, name, emoji, role: 'member' | 'creator'}`. */
  | 'community_formed'

export interface NotificationActor {
  id: number
  name: string
  username: string
}

export interface NotificationDTO {
  id: number
  verb: NotificationVerb
  read: boolean
  created_at: string
  actor: NotificationActor | null
  joke: { id: number; preview: string } | null
  /** Verb-specific payload (e.g. takedown reason + appeal deadline, rejection
   * reason, appeal outcome). Optional — absent on notifications created
   * before this field existed, so callers must treat it as possibly missing. */
  data?: Record<string, unknown>
}

export const notificationsApi = {
  list: () => api.get<PaginatedResponse<NotificationDTO>>('/notifications/'),
  unreadCount: () => api.get<{ count: number }>('/notifications/unread-count/'),
  markRead: () => api.post<{ marked: number }>('/notifications/mark-read/', {}),
}

// ─────────────────────────────────────────────────────────────────────────
// Appeals (Appeals & Notices wave): creator appeal of a takedown/rejection
// ─────────────────────────────────────────────────────────────────────────

export type AppealActionType = 'takedown' | 'rejection'
export type AppealStatus = 'pending' | 'upheld' | 'reversed'

/** Read shape — matches jokes.serializers.AppealSerializer verbatim. */
export interface AppealDTO {
  id: number
  action_type: AppealActionType
  status: AppealStatus
  reason_text: string
  target_type: 'joke' | 'submission'
  target_id: number
  target_preview: string
  created_at: string
  resolved_at: string | null
  resolution_note: string
}

export interface CreateAppealInput {
  joke_id?: number
  submission_id?: number
  reason_text: string
}

export const appealsApi = {
  create: (data: CreateAppealInput) => api.post<AppealDTO>('/appeals/', data),
  myAppeals: () => api.get<PaginatedResponse<AppealDTO>>('/users/me/appeals/'),
}

// ─────────────────────────────────────────────────────────────────────────
// Billing / Subscription
// ─────────────────────────────────────────────────────────────────────────

export interface BillingPlan {
  slug: string
  /** Paid sales require an explicit server confirmation; omitted means unavailable. */
  purchase_available?: boolean
  name: string
  description: string
  interval: 'month' | 'year' | null
  amount_cents: number
  currency: string
  amount_display: string
  features: Record<string, boolean>
  limits: Record<string, number | null>
  sort_order: number
}

export interface MySubscription {
  plan_slug: string
  plan_name: string
  status: 'active' | 'trialing' | 'past_due' | 'canceled' | 'free'
  current_period_end: string | null
  cancel_at_period_end: boolean
  stripe_customer_id: string | null
}

export interface BillingEntitlements {
  plan: string
  features: {
    creator_analytics: boolean
    daily_joke_preview: boolean
    mature_content_addon: boolean
    /** Creator Pro: content workbench + Library write access. */
    creator_content_explorer?: boolean
    /** Creator Pro: CSV export from the content workbench. */
    creator_exports?: boolean
    /** Creator Pro: community audience page (/create/communities). */
    creator_community_insights?: boolean
  }
  limits: {
    mystery_box_rolls_per_day: number | null
    submissions_per_day: number | null
    daily_jokes_per_day: number | null
    daily_joke_history_days: number | null
  }
}

export interface CheckoutSessionResponse {
  url: string
}

export interface PortalSessionResponse {
  url: string
}

export const billingApi = {
  listPlans: () => api.get<BillingPlan[]>('/billing/plans'),
  mySubscription: () => api.get<MySubscription>('/billing/my-subscription'),
  entitlements: () => api.get<BillingEntitlements>('/billing/entitlements'),
  createCheckoutSession: (plan_slug: string) =>
    api.post<CheckoutSessionResponse>('/billing/checkout-session', { plan_slug }),
  createPortalSession: () =>
    api.post<PortalSessionResponse>('/billing/portal-session'),
}

// ─────────────────────────────────────────────────────────────────────────
// Tips (Creator Tips wave): one-off tips on the same env-gated Stripe rails
// as subscriptions — dormant (503 billing_unavailable) until Stripe live-mode.
// ─────────────────────────────────────────────────────────────────────────

/** Fixed tip tiers in cents ($1/$3/$5/$10) — server validates against this allowlist; no arbitrary amounts. */
export const TIP_TIERS = [100, 300, 500, 1000] as const
export type TipTierCents = (typeof TIP_TIERS)[number]

export interface TipCheckoutInput {
  creator_id: number
  joke_id?: number
  amount_cents: number
}

export interface TipCheckoutResponse {
  checkout_url: string
  tip_id: number
}

export interface TipsSummary {
  count: number
  total_cents: number
}

export interface Tip {
  id: number
  creator: number
  joke: number | null
  amount_cents: number
  currency: string
  status: 'pending' | 'succeeded' | 'failed' | 'refunded'
  created_at: string
  completed_at: string | null
}

export const tipsApi = {
  createCheckout: (input: TipCheckoutInput) =>
    api.post<TipCheckoutResponse>('/tips/checkout/', input),
  // Public — no auth required. Returns {count:0, total_cents:0} for an
  // unknown/zero creator rather than 404 (graceful-absent).
  creatorSummary: (creatorId: number) =>
    api.get<TipsSummary>(`/creators/${creatorId}/tips/summary/`),
  // Auth. DRF-paginated: {count, next, previous, results}.
  mySentTips: () => api.get<PaginatedResponse<Tip>>('/users/me/tips/'),
}
