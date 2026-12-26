export type UserRole = 'admin' | 'manager' | 'staff' | 'student';
export type UserStatus = 'active' | 'suspended' | 'banned' | 'graduated';
export type DeskType = 'accueil' | 'communication';

export interface User {
  id: number;
  email: string;
  name: string;
  role: UserRole;
  bio: string;
  klass: string;
  level: string;
  filiere: string;
  status: UserStatus;
  status_reason: string;
  status_until: number;
  must_change_password: number;
  journal_poster: number;
  staff_role: DeskType | '';
  staff_ok: number;
  pending_approval?: number;
  kairos_id?: string;
  created_at: number;
  last_login: number | null;
}

export interface Filiere {
  code: string;
  name: string;
  sort: number;
}

export interface ClassQuotaSummary {
  max_students: number;
  registered_count: number;
  remaining_slots: number | null;
  roster_count: number;
}

export interface Promotion {
  code: string;
  level: string;
  filiere: string;
  name: string;
  logo: string;
  sort: number;
  classes: string[];
  max_students?: number;
  registered_count?: number;
  remaining_slots?: number | null;
  roster_count?: number;
  class_quotas?: Record<string, ClassQuotaSummary>;
}

export interface Subject {
  id: number;
  name: string;
  description: string;
  hue: number;
  sort: number;
  level: string;
  semester?: string;
}

export interface UploadedFile {
  id: string;
  owner_type: 'resource' | 'message' | 'shop' | 'journal' | 'figure' | 'vote_photo' | 'vote_pdf' | 'logo';
  owner_id: number | string;
  user_id: number;
  name: string;
  ext: string;
  mime: string;
  kind: 'image' | 'video' | 'doc';
  size: number;
  created_at: number;
}

export interface Reply {
  id: number;
  post_id: number;
  user_id: number;
  user_name: string;
  user_klass: string;
  body: string;
  created_at: number;
  likes_count: number;
  liked: boolean;
}

export interface Post {
  id: number;
  user_id: number;
  user_name: string;
  user_klass: string;
  type: 'question' | 'discussion' | 'resource';
  subject_id: number | null;
  title: string;
  body: string;
  url: string;
  solved: number;
  accepted_reply_id: number | null;
  pinned: number;
  level: string;
  created_at: number;
  replies_count: number;
  likes_count: number;
  liked: boolean;
  files?: UploadedFile[];
  replies?: Reply[];
}

export interface Message {
  id: number;
  scope: string;
  user_id: number;
  user_name: string;
  user_klass: string;
  body: string;
  created_at: number;
  files?: UploadedFile[];
}

export interface Workgroup {
  id: number;
  name: string;
  subject_id: number | null;
  goal: string;
  deadline: string;
  owner_id: number;
  owner_name: string;
  level: string;
  visibility: 'open' | 'private';
  teams_url?: string;
  created_at: number;
  members: Array<{ id: number; name: string; klass: string; teams_email?: string }>;
  invited_ids: number[];
  tasks: Array<{ id: number; group_id: number; text: string; done: number; created_at: number }>;
  is_member: boolean;
  is_invited: boolean;
}

export interface ShopItem {
  id: number;
  user_id: number;
  user_name: string;
  owner_level: string;
  title: string;
  body: string;
  price: string;
  whatsapp: string;
  created_at: number;
  expires_at: number;
  likes_count: number;
  liked: boolean;
  files: UploadedFile[];
}

export interface JournalPost {
  id: number;
  title: string;
  category: 'annonce' | 'actualite' | 'associative' | 'estudiantine';
  body: string;
  created_at: number;
  author_id: number;
  author_name: string;
  files: UploadedFile[];
}

export interface FigureItem {
  id: number;
  name: string;
  role: string;
  category: 'prof' | 'admin' | 'alumni';
  quote: string;
  created_at: number;
  author_id: number;
  photo_id: string | null;
}

export interface VoteCandidate {
  id: number;
  election_id: number;
  name: string;
  klass: string;
  slogan: string;
  program: string;
  created_at: number;
  photo_id: string | null;
  pdf_file: UploadedFile | null;
  votes?: number;
}

export interface VoteElection {
  id: number;
  title: string;
  status: 'draft' | 'open' | 'closed';
  proclaimed: number;
  created_at: number;
  candidates: VoteCandidate[];
  has_voted: boolean;
  eligible_count: number;
  voted_count: number;
  blank_count: number | null;
  by_level: Array<{ level: string; total: number; done: number }>;
  voters_list?: Array<{ name: string; email?: string; kairos_id?: string; promo: string; klass: string; voted_at: number }>;
}

export interface GuichetThread {
  id: number;
  user_id: number;
  student_name: string;
  student_level: string;
  student_klass: string;
  desk: DeskType;
  subject: string;
  status: 'open' | 'progress' | 'done';
  last_from: 'student' | 'staff';
  created_at: number;
  updated_at: number;
  messages?: Array<{
    id: number;
    thread_id: number;
    user_id: number;
    author_name: string;
    from_staff: number;
    body: string;
    created_at: number;
    edited_at: number;
    cancelled_at: number;
  }>;
}

export interface GuichetFaq {
  id: number;
  desk: DeskType;
  question: string;
  answer: string;
  author_id: number;
  author_name: string;
  created_at: number;
  edited_at: number;
  deleted_at: number;
  deleted_by_name?: string;
  history?: Array<{ question: string; answer: string; by_name: string; at: number }>;
}

export interface AgendaEvent {
  id: number;
  title: string;
  place: string;
  note: string;
  starts_at: number;
  author_id: number;
  created_at: number;
}

export interface TeamTask {
  id: number;
  title: string;
  note: string;
  assignee_id: number;
  assignee_name: string;
  due: string;
  status: 'todo' | 'doing' | 'done';
  author_id: number;
  created_at: number;
  done_at: number;
}

export interface NotificationItem {
  id: number;
  user_id: number;
  kind: string;
  title: string;
  body: string;
  url: string;
  created_at: number;
  read_at: number;
  n: number;
}

export interface SuggestionThread {
  owner_id: number;
  owner_name: string;
  owner_level: string;
  owner_klass: string;
  archived: boolean;
  unseen_count: number;
  messages: Array<{
    id: number;
    user_id: number;
    from_admin: number;
    body: string;
    created_at: number;
    seen: number;
    cancelled_at: number;
  }>;
}

export interface AiChatMeta {
  classified_subject?: {
    id: number;
    name: string;
    semester?: string;
    hue: number;
  } | null;
  solved_questions?: Array<{
    id: number;
    title: string;
    subject_name?: string;
    excerpt: string;
    url: string;
  }>;
  resources?: Array<{
    id: number;
    title: string;
    subject_name?: string;
    excerpt: string;
    file_names: string[];
    has_url: boolean;
    url: string;
  }>;
  sources?: Array<{
    label: string;
    kind: 'question' | 'resource';
    ref_url?: string;
  }>;
  is_unknown?: boolean;
  is_exercise_guidance?: boolean;
  mode?: 'ai' | 'direct';
}

export interface AiChatMessage {
  id: number;
  role: 'user' | 'assistant';
  body: string;
  created_at?: number;
  meta?: AiChatMeta;
}

export interface MentoringPerson {
  id: number;
  name: string;
  level: string;
  promo_name: string;
  rank?: number;
  level_label?: string;
  filiere: string;
  klass: string;
  bio: string;
}

export interface MentoringMessage {
  id: number;
  thread_id: number;
  user_id: number;
  from_role: 'licence' | 'master';
  author_name: string;
  body: string;
  created_at: number;
}

export interface MentoringThread {
  id: number;
  licence_user_id: number;
  master_user_id: number;
  role_in_thread?: 'asker' | 'mentor';
  subject: string;
  status: 'open' | 'answered';
  last_from: 'licence' | 'master';
  created_at: number;
  updated_at: number;
  licence_student: MentoringPerson;
  master_student: MentoringPerson;
  messages: MentoringMessage[];
}

export type PageId =
  | 'home'
  | 'help'
  | 'rooms'
  | 'groups'
  | 'resources'
  | 'boutique'
  | 'guichet'
  | 'agenda'
  | 'journal'
  | 'figures'
  | 'vote'
  | 'assistant'
  | 'mentoring'
  | 'suggestions'
  | 'team'
  | 'members'
  | 'notifications'
  | 'sondage'
  | 'profile'
  | 'promo'
  | 'admin'
  | 'annee';

export interface AppBootstrap {
  installed: boolean;
  user: User | null;
  space: string;
  lean_view: boolean;
  academic_year: string;
  signup_open: boolean;
  signup_code_required: boolean;
  microsoft_oauth_enabled?: boolean;
  smtp_enabled?: boolean;
  require_manual_approval?: boolean;
  persistent_storage_configured?: boolean;
  survey_open: boolean;
  ai_enabled: boolean;
  ai_has_key: boolean;
  ai_limit: number;
  unread_notifications: number;
  unread_mentoring?: number;
  latest_notification_ts?: number;
  latest_notification?: {
    id: number;
    title: string;
    body: string;
    url: string;
    created_at: number;
  } | null;
  push_vapid_public_key?: string;
  announcement: string;
  filieres: Filiere[];
  promotions: Promotion[];
  subjects: Subject[];
}
