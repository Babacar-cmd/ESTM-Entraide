import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Pool } from 'pg';
import zlib from 'zlib';
import { flushQueuedPushNotifications } from './webPushModel.ts';

export type UserRole = 'admin' | 'manager' | 'staff' | 'student';
export type UserStatus = 'active' | 'suspended' | 'banned' | 'graduated';
export type DeskType = 'accueil' | 'communication';

export interface DbUser {
  id: number;
  email: string;
  name: string;
  password_hash: string;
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
  min_session_ts?: number;
  kairos_id?: string;
  created_at: number;
  last_login: number | null;
}

export interface ClassRosterEntry {
  email: string;
  kairos_id: string;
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

export interface DbPushSubscription {
  id: string;
  user_id: number;
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  user_agent?: string;
  created_at: number;
  updated_at: number;
}

export interface DbStoredFile {
  id: string;
  owner_type: 'resource' | 'message' | 'shop' | 'journal' | 'figure' | 'vote_photo' | 'vote_pdf' | 'logo';
  owner_id: number | string;
  user_id: number;
  name: string;
  ext: string;
  mime: string;
  kind: 'image' | 'video' | 'doc';
  size: number;
  data_base64: string;
  created_at: number;
}

export interface DbState {
  seq: Record<string, number>;
  users: DbUser[];
  filieres: Array<{ code: string; name: string; sort: number }>;
  promotions: Array<{
    code: string;
    level: string;
    filiere: string;
    name: string;
    logo: string;
    sort: number;
    max_students?: number;
    allowed_emails?: string[];
  }>;
  classes: Array<{
    id: number;
    promo: string;
    name: string;
    sort: number;
    max_students?: number;
    roster?: ClassRosterEntry[];
  }>;
  subjects: Array<{
    id: number;
    name: string;
    description: string;
    hue: number;
    sort: number;
    level: string;
    semester?: string;
  }>;
  user_subjects: Array<{ user_id: number; subject_id: number; kind: 'need' | 'help' }>;
  posts: Array<{
    id: number;
    user_id: number;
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
  }>;
  replies: Array<{ id: number; post_id: number; user_id: number; body: string; created_at: number }>;
  likes: Array<{ user_id: number; target_type: string; target_id: number }>;
  workgroups: Array<{
    id: number;
    name: string;
    subject_id: number | null;
    goal: string;
    deadline: string;
    teams_url?: string;
    owner_id: number;
    level: string;
    visibility: 'open' | 'private';
    created_at: number;
  }>;
  group_members: Array<{ group_id: number; user_id: number; joined_at: number }>;
  group_invites: Array<{ group_id: number; user_id: number; invited_by: number; created_at: number }>;
  tasks: Array<{ id: number; group_id: number; text: string; done: number; created_at: number }>;
  messages: Array<{ id: number; scope: string; user_id: number; body: string; created_at: number }>;
  shop_items: Array<{
    id: number;
    user_id: number;
    title: string;
    body: string;
    price: string;
    whatsapp: string;
    created_at: number;
    expires_at: number;
  }>;
  shop_likes: Array<{ item_id: number; user_id: number }>;
  journal_posts: Array<{
    id: number;
    title: string;
    category: 'annonce' | 'actualite' | 'associative' | 'estudiantine';
    body: string;
    created_at: number;
    author_id: number;
  }>;
  figures: Array<{
    id: number;
    name: string;
    role: string;
    category: 'prof' | 'admin' | 'alumni';
    quote: string;
    created_at: number;
    author_id: number;
  }>;
  vote_elections: Array<{ id: number; title: string; status: 'draft' | 'open' | 'closed'; proclaimed: number; created_at: number; opened_at?: number }>;
  vote_candidates: Array<{ id: number; election_id: number; name: string; klass: string; slogan: string; program: string; created_at: number }>;
  vote_voters: Array<{ election_id: number; user_id: number; voted_at: number }>;
  vote_ballots: Array<{ token: string; election_id: number; candidate_id: number }>;
  guichet_threads: Array<{
    id: number;
    user_id: number;
    desk: DeskType;
    subject: string;
    status: 'open' | 'progress' | 'done';
    last_from: 'student' | 'staff';
    created_at: number;
    updated_at: number;
  }>;
  guichet_msgs: Array<{
    id: number;
    thread_id: number;
    user_id: number;
    from_staff: number;
    body: string;
    created_at: number;
    edited_at: number;
    cancelled_at: number;
  }>;
  guichet_hidden: Array<{ thread_id: number; user_id: number }>;
  guichet_faq: Array<{
    id: number;
    desk: DeskType;
    question: string;
    answer: string;
    author_id: number;
    created_at: number;
    edited_at: number;
    deleted_at: number;
    deleted_by: number;
  }>;
  faq_history: Array<{ id: number; faq_id: number; question: string; answer: string; by_id: number; at: number }>;
  sugg_msgs: Array<{ id: number; user_id: number; from_admin: number; body: string; created_at: number; seen: number; cancelled_at: number }>;
  sugg_clear: Array<{ owner_id: number; viewer_id: number; upto_id: number }>;
  sugg_arch: Array<{ owner_id: number; at: number }>;
  mentoring_threads: Array<{
    id: number;
    licence_user_id: number;
    master_user_id: number;
    subject: string;
    status: 'open' | 'answered';
    last_from: 'licence' | 'master';
    created_at: number;
    updated_at: number;
  }>;
  mentoring_msgs: Array<{
    id: number;
    thread_id: number;
    user_id: number;
    from_role: 'licence' | 'master';
    body: string;
    created_at: number;
  }>;
  events: Array<{ id: number; title: string; place: string; note: string; starts_at: number; author_id: number; reminded: number; created_at: number }>;
  team_tasks: Array<{
    id: number;
    title: string;
    note: string;
    assignee_id: number;
    due: string;
    status: 'todo' | 'doing' | 'done';
    author_id: number;
    created_at: number;
    done_at: number;
  }>;
  notifications: Array<{ id: number; user_id: number; kind: string; title: string; body: string; url: string; created_at: number; read_at: number; n: number }>;
  notif_once: Array<{ k: string; created_at: number }>;
  survey_resp: Array<{ user_id: number; promo: string; answers: Record<string, unknown>; created_at: number; updated_at: number }>;
  password_resets: Array<{ user_id: number; code_hash: string; code_plain: string; attempts: number; created_at: number; expires_at: number }>;
  email_verifications: Array<{
    email: string;
    code_hash: string;
    attempts: number;
    send_count: number;
    created_at: number;
    last_sent_at: number;
    expires_at: number;
  }>;
  security_log: Array<{ id: number; ts: number; ip: string; kind: string; detail: string; user_id: number }>;
  audit_log: Array<{ id: number; actor_id: number; actor_name: string; promo: string; action: string; detail: string; created_at: number }>;
  ai_chat: Array<{
    id: number;
    user_id: number;
    role: 'user' | 'assistant';
    body: string;
    created_at: number;
    meta?: AiChatMeta;
  }>;
  ai_usage: Array<{ user_id: number; day: string; n: number }>;
  year_archives: Array<{ id: number; year: string; next_year: string; closed_at: number; admin_id: number; n_pass: number; n_rep: number; n_grad: number }>;
  year_students: Array<{
    id: number;
    archive_id: number;
    user_id: number;
    name: string;
    email: string;
    from_promo: string;
    from_name: string;
    from_class: string;
    outcome: 'pass' | 'rep' | 'grad';
    to_promo: string;
    to_name: string;
    from_role: UserRole;
    from_status: UserStatus;
  }>;
  login_attempts: Array<{ ip: string; ts: number }>;
  push_subscriptions?: DbPushSubscription[];
  settings: Record<string, string>;
  files: DbStoredFile[];
}

export const LEVELS: Record<string, string> = {
  L1: 'Licence 1',
  L2: 'Licence 2',
  L3: 'Licence 3',
  M1: 'Master 1',
  M2: 'Master 2',
};

export const DESKS: Record<DeskType, string> = {
  accueil: 'Accueil et orientation',
  communication: 'Communication',
};

export const ADM = 'ADM';

export function normalizeSubjectSemester(raw: unknown): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  const m = /^(?:sem(?:estre)?\s*)?(10|[1-9])$/i.exec(s) || /^S(10|[1-9])$/i.exec(s);
  if (m) return `S${m[1]}`;
  if (/^(annuel|tous|all)$/i.test(s)) return '';
  return s.slice(0, 24);
}

export function defaultSubjectsFor(level: string): Array<[string, string, number]> {
  switch (level) {
    case 'L1':
      return [
        ['Algorithmique et programmation', 'Bases de la programmation, variables, boucles, fonctions.', 0],
        ['Architecture des ordinateurs', 'Matériel, systèmes de numération, circuits logiques.', 1],
        ['Mathématiques', 'Analyse, algèbre, logique.', 7],
        ['Introduction aux bases de données', 'Tables, SQL de base, modèle relationnel.', 2],
        ['Web : HTML et CSS', 'Structure et style des pages web.', 3],
        ['Anglais', 'Anglais général et technique.', 4],
        ['Communication et méthodologie', 'Techniques de travail, expression écrite et orale.', 5],
      ];
    case 'L2':
      return [
        ['Programmation orientée objet', 'Java, classes, héritage, interfaces.', 1],
        ['Bases de données', 'Modélisation, SQL, procédures.', 2],
        ['Réseaux informatiques', 'Modèles OSI et TCP/IP, adressage, routage.', 3],
        ["Systèmes d'exploitation", 'Linux, processus, mémoire, fichiers.', 4],
        ['Développement web', 'JavaScript, TypeScript, API.', 0],
        ['Mathématiques et statistiques', 'Probabilités, statistiques, graphes.', 7],
        ['Anglais', 'Anglais technique et présentations.', 5],
      ];
    case 'M1':
      return [
        ['Architecture logicielle', "Microservices, patrons d'architecture, qualité du code.", 0],
        ['Cloud computing et virtualisation', 'Cloud public et privé, conteneurs, orchestration.', 1],
        ['Sécurité des systèmes et réseaux', "Audit, cryptographie, détection d'intrusion.", 2],
        ['Big data et bases de données avancées', 'Entrepôts de données, NoSQL, traitement massif.', 3],
        ['Intelligence artificielle', 'Apprentissage automatique, réseaux de neurones.', 4],
        ['Méthodologie de la recherche', "État de l'art, rédaction scientifique, citations.", 5],
        ['Anglais professionnel', 'Anglais technique, réunions, présentations.', 6],
      ];
    case 'M2':
      return [
        ["Mémoire de fin d'études", 'Choix du sujet, plan, rédaction, soutenance.', 0],
        ['Stage et insertion professionnelle', 'Recherche de stage, rapport, CV et entretiens.', 1],
        ['DevOps et intégration continue', 'CI/CD, automatisation, supervision.', 2],
        ['Cybersécurité avancée', "Tests d'intrusion, gouvernance, conformité.", 3],
        ['Gestion de projet et management', 'Pilotage, budget, équipes, méthodes agiles.', 4],
        ['Entrepreneuriat et innovation', "Création d'entreprise, modèle économique.", 5],
        ['Anglais professionnel', 'Anglais technique, soutenance, communication.', 6],
      ];
    default:
      return [
        ['Développement web', 'HTML, CSS, JavaScript, frameworks et API.', 0],
        ['Programmation orientée objet', 'Java, classes, héritage, design patterns.', 1],
        ['Bases de données', 'Modélisation, SQL, optimisation, NoSQL.', 2],
        ['Réseaux', 'Modèles OSI et TCP/IP, routage, commutation, adressage.', 3],
        ['Administration système', 'Linux, Windows Server, services, scripts.', 4],
        ['Génie logiciel', 'UML, méthodes agiles, tests, architecture.', 5],
        ['Sécurité informatique', 'Cryptographie, pare-feu, audit, bonnes pratiques.', 6],
        ['Mathématiques et algorithmique', 'Probabilités, graphes, complexité.', 7],
        ['Anglais et communication', 'Anglais technique, rédaction, présentations.', 0],
        ['Gestion de projet', 'Planification, suivi, mémoire et stage.', 1],
      ];
  }
}

const PRESERVED_FILIERES: Array<{ code: string; name: string; sort: number }> = [
  { code: 'GLAR', name: 'Génie logiciel et administration réseaux', sort: 1 },
  { code: 'RTC', name: 'Réseaux, télécommunications et cybersécurité', sort: 2 },
  { code: 'CIM', name: 'Communication, informatique et multimédia', sort: 3 },
  { code: 'GEER', name: 'Génie électrique et énergies renouvelables', sort: 4 },
  { code: 'GESTION', name: 'Management et gestion des entreprises', sort: 5 },
];

const PRESERVED_PROMOTIONS: Array<{
  code: string;
  level: string;
  filiere: string;
  name: string;
  logo: string;
  sort: number;
}> = [
  { code: 'L1-GLAR', level: 'L1', filiere: 'GLAR', name: 'L1 GLAR', logo: '/assets/aistudio/L1-GLAR-84f80985_40d0b7ec.jpg', sort: 1 },
  { code: 'L1-RTC', level: 'L1', filiere: 'RTC', name: 'L1 RTC', logo: '/assets/aistudio/L1-RTC-4593de36_40d0b7ec.jpg', sort: 2 },
  { code: 'L1-CIM', level: 'L1', filiere: 'CIM', name: 'L1 CIM', logo: '/assets/aistudio/L1-CIM-2afdc7c8_40d0b7ec.jpg', sort: 3 },
  { code: 'L1-GEER', level: 'L1', filiere: 'GEER', name: 'L1 GEER', logo: '/assets/aistudio/L1-GEER-e6cbe0ae_40d0b7ec.jpg', sort: 4 },
  { code: 'L1-GESTION', level: 'L1', filiere: 'GESTION', name: 'L1 GESTION', logo: '/assets/aistudio/L1-GESTION-94221006_40d0b7ec.jpg', sort: 5 },
  { code: 'L2-GLAR', level: 'L2', filiere: 'GLAR', name: 'L2 GLAR', logo: '/assets/aistudio/L2-GLAR-35870d57_40d0b7ec.jpg', sort: 6 },
  { code: 'L2-RTC', level: 'L2', filiere: 'RTC', name: 'L2 RTC', logo: '/assets/aistudio/L2-RTC-6faf39e4_40d0b7ec.jpg', sort: 7 },
  { code: 'L2-CIM', level: 'L2', filiere: 'CIM', name: 'L2 CIM', logo: '/assets/aistudio/L2-CIM-f6d32b73_40d0b7ec.jpg', sort: 8 },
  { code: 'L2-GEER', level: 'L2', filiere: 'GEER', name: 'L2 GEER', logo: '/assets/aistudio/L2-GEER-5deeac65_40d0b7ec.jpg', sort: 9 },
  { code: 'L2-GESTION', level: 'L2', filiere: 'GESTION', name: 'L2 GESTION', logo: '/assets/aistudio/L2-GESTION-e484f44c_40d0b7ec.jpg', sort: 10 },
  { code: 'L3', level: 'L3', filiere: 'GLAR', name: 'L3 GLAR A&B', logo: '/assets/aistudio/L3-c11e6bb5_40d0b7ec.jpg', sort: 11 },
  { code: 'L3-RTC', level: 'L3', filiere: 'RTC', name: 'L3 RTC', logo: '/assets/aistudio/L3-RTC-db04fdc0_40d0b7ec.jpg', sort: 12 },
  { code: 'L3-CIM', level: 'L3', filiere: 'CIM', name: 'L3 CIM', logo: '/assets/aistudio/L3-CIM-2ffef102_40d0b7ec.jpg', sort: 13 },
  { code: 'L3-GEER', level: 'L3', filiere: 'GEER', name: 'L3 GEER', logo: '/assets/aistudio/L3-GEER-b0f6f4b2_40d0b7ec.jpg', sort: 14 },
  { code: 'L3-GESTION', level: 'L3', filiere: 'GESTION', name: 'L3 GESTION', logo: '/assets/aistudio/L3-GESTION-4fd5abe2_40d0b7ec.jpg', sort: 15 },
  { code: 'M1-GLAR', level: 'M1', filiere: 'GLAR', name: 'M1 GLAR', logo: '/assets/aistudio/M1-GLAR-76cefc74_40d0b7ec.jpg', sort: 16 },
  { code: 'M1-GEER', level: 'M1', filiere: 'GEER', name: 'M1 GEER', logo: '/assets/aistudio/M1-GEER-347a4144_40d0b7ec.jpg', sort: 17 },
  { code: 'M2-GLAR', level: 'M2', filiere: 'GLAR', name: 'M2 GLAR', logo: '/assets/aistudio/M2-GLAR-72325726_40d0b7ec.jpg', sort: 18 },
  { code: 'M2-GEER', level: 'M2', filiere: 'GEER', name: 'M2 GEER', logo: '/assets/aistudio/M2-GEER-dc84d5ea_40d0b7ec.jpg', sort: 19 },
];

const FILIERE_LOGO_ALIASES: Record<string, string> = {
  RT: 'RTC',
  RESEAU: 'RTC',
  TELECOM: 'RTC',
  GL: 'GLAR',
  INFO: 'GLAR',
  INFORMATIQUE: 'GLAR',
  COM: 'CIM',
  MULTIMEDIA: 'CIM',
  ELEC: 'GEER',
  ENERGIE: 'GEER',
  GEST: 'GESTION',
  MANAGEMENT: 'GESTION',
};

export function resolveDefaultPromoLogo(level: string, filiere: string, name?: string, code?: string): string {
  const normCode = String(code || '').trim().toUpperCase();
  const normLevel = String(level || '').trim().toUpperCase();
  const rawFiliere = String(filiere || '').trim().toUpperCase();
  const canonFiliere = FILIERE_LOGO_ALIASES[rawFiliere] || rawFiliere;
  const normName = String(name || '').trim().toUpperCase();

  if (normCode) {
    const byCode = PRESERVED_PROMOTIONS.find((p) => p.code.toUpperCase() === normCode);
    if (byCode) return byCode.logo;
  }

  if (normLevel && canonFiliere) {
    const byExact = PRESERVED_PROMOTIONS.find((p) => p.level === normLevel && p.filiere === canonFiliere);
    if (byExact) return byExact.logo;
  }

  if (normName) {
    for (const [alias, target] of Object.entries(FILIERE_LOGO_ALIASES)) {
      if (normName.includes(alias) || normName.includes(target)) {
        const byAliasLevel = PRESERVED_PROMOTIONS.find((p) => p.level === normLevel && p.filiere === target);
        if (byAliasLevel) return byAliasLevel.logo;
      }
    }
  }

  if (canonFiliere) {
    const byFiliere = PRESERVED_PROMOTIONS.find((p) => p.filiere === canonFiliere);
    if (byFiliere) return byFiliere.logo;
  }

  if (normLevel) {
    const byLevel = PRESERVED_PROMOTIONS.find((p) => p.level === normLevel);
    if (byLevel) return byLevel.logo;
  }

  return '/assets/aistudio/estm-logo_6eb15306.webp';
}

export function backfillPromoLogos(state: DbState): boolean {
  let changed = false;
  if (!Array.isArray(state.promotions)) return false;
  for (const p of state.promotions) {
    const validLogo =
      typeof p.logo === 'string' &&
      (p.logo.startsWith('/assets/') || p.logo.startsWith('data:') || p.logo.startsWith('/api/files/'));
    if (!validLogo) {
      p.logo = resolveDefaultPromoLogo(p.level, p.filiere, p.name, p.code);
      changed = true;
    }
  }
  return changed;
}

export function createInitialDbState(): DbState {
  const now = Math.floor(Date.now() / 1000);
  const classes: DbState['classes'] = [];
  const subjects: DbState['subjects'] = [];
  const settings: Record<string, string> = {
    signup_open: '1',
    signup_code: '',
    survey_open: '1',
    ai_on: '1',
    ai_limit: '15',
    academic_year: currentAcademicYearDefault(),
    session_epoch: '0',
    session_secret: crypto.randomBytes(32).toString('hex'),
  };

  let cid = 1;
  let sid = 1;

  for (const [n, d, h] of [
    ['Accueil et orientation', 'Inscriptions, orientation, accueil des étudiants', 0],
    ['Communication', 'Actualités, événements, réseaux', 2],
    ["Vie de l'école", 'Organisation et coordination', 4],
  ] as Array<[string, string, number]>) {
    subjects.push({ id: sid++, name: n, description: d, hue: h, sort: sid, level: ADM });
  }

  for (const p of PRESERVED_PROMOTIONS) {
    classes.push({ id: cid++, promo: p.code, name: 'A', sort: 1 });
    if (p.code === 'L3') {
      classes.push({ id: cid++, promo: p.code, name: 'B', sort: 2 });
    }
    for (const [n, d, h] of defaultSubjectsFor(p.level)) {
      subjects.push({ id: sid++, name: n, description: d, hue: h, sort: sid, level: p.code });
    }
    settings[`announcement_${p.code}`] =
      p.code === 'L3'
        ? 'Bienvenue sur la plateforme commune de L3 GLAR A et B. Pose tes questions, rejoins les salons de tes matières et monte un groupe de travail. Pour du code, entoure-le de trois accents graves (```).'
        : `Bienvenue dans l'espace ${p.name}. Pose tes questions, rejoins les salons de tes matières et monte un groupe de travail.`;
  }

  return {
    seq: {
      users: 1,
      classes: cid,
      subjects: sid,
      posts: 1,
      replies: 1,
      workgroups: 1,
      tasks: 1,
      messages: 1,
      shop_items: 1,
      journal_posts: 2,
      figures: 1,
      vote_elections: 1,
      vote_candidates: 1,
      guichet_threads: 1,
      guichet_msgs: 1,
      guichet_faq: 3,
      faq_history: 1,
      sugg_msgs: 1,
      mentoring_threads: 1,
      mentoring_msgs: 1,
      events: 2,
      team_tasks: 1,
      notifications: 1,
      security_log: 1,
      audit_log: 1,
      ai_chat: 1,
      year_archives: 1,
      year_students: 1,
    },
    users: [],
    filieres: [...PRESERVED_FILIERES],
    promotions: [...PRESERVED_PROMOTIONS],
    classes,
    subjects,
    user_subjects: [],
    posts: [],
    replies: [],
    likes: [],
    workgroups: [],
    group_members: [],
    group_invites: [],
    tasks: [],
    messages: [],
    shop_items: [],
    shop_likes: [],
    journal_posts: [
      {
        id: 1,
        title: "Bienvenue sur ESTM Entraide PWA",
        category: 'annonce',
        body: "Toutes les promotions (L1, L2, L3, M1 et M2) disposent désormais de leur espace d'entraide, de leurs salons par matière, des groupes de travail, du Guichet ESTM et du Vote Numérique, installable sur téléphone et ordinateur.",
        created_at: now,
        author_id: 0,
      },
    ],
    figures: [],
    vote_elections: [],
    vote_candidates: [],
    vote_voters: [],
    vote_ballots: [],
    guichet_threads: [],
    guichet_msgs: [],
    guichet_hidden: [],
    guichet_faq: [
      {
        id: 1,
        desk: 'accueil',
        question: 'Comment obtenir une attestation de scolarité ou un relevé de notes ?',
        answer:
          "Envoie une demande via le Guichet « Accueil et orientation » en précisant ton nom complet, ta promotion et ta classe. Le secrétariat t'indiquera le créneau de retrait.",
        author_id: 0,
        created_at: now,
        edited_at: 0,
        deleted_at: 0,
        deleted_by: 0,
      },
      {
        id: 2,
        desk: 'communication',
        question: 'Comment proposer une actualité associative ou un événement étudiant ?',
        answer:
          "Écris au Guichet « Communication » avec les détails de ton événement (date, lieu, affiche) pour qu'il soit relayé dans le Journal ESTM et l'Agenda.",
        author_id: 0,
        created_at: now,
        edited_at: 0,
        deleted_at: 0,
        deleted_by: 0,
      },
    ],
    faq_history: [],
    sugg_msgs: [],
    sugg_clear: [],
    sugg_arch: [],
    mentoring_threads: [],
    mentoring_msgs: [],
    events: [
      {
        id: 1,
        title: 'Permanence d’orientation & vie étudiante',
        place: 'Campus ESTM Dakar — Hall principal',
        note: 'Questions sur les inscriptions, les filières et la vie associative.',
        starts_at: now + 3 * 86400,
        author_id: 0,
        reminded: 0,
        created_at: now,
      },
    ],
    team_tasks: [],
    notifications: [],
    notif_once: [],
    survey_resp: [],
    password_resets: [],
    email_verifications: [],
    security_log: [],
    audit_log: [],
    ai_chat: [],
    ai_usage: [],
    year_archives: [],
    year_students: [],
    login_attempts: [],
    push_subscriptions: [],
    settings,
    files: [],
  };
}

function currentAcademicYearDefault(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = d.getMonth() + 1;
  const start = m >= 9 ? y : y - 1;
  return `${start}-${start + 1}`;
}

const PG_STORE_ROW_ID = 'main';
const DB_READ_TTL_MS = 4000;

function stripEnvQuotes(val: string | undefined): string {
  const s = (val || '').trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1).trim();
  }
  return s;
}

function resolvePostgresUrl(): string {
  const directCandidates: Array<string | undefined> = [
    process.env.DATABASE_URL,
    process.env.POSTGRES_URL,
    process.env.POSTGRES_PRISMA_URL,
    process.env.NEON_DATABASE_URL,
    process.env.STORAGE_DATABASE_URL,
    process.env.STORAGE_POSTGRES_URL,
    process.env.STORAGE_URL,
    process.env.STORAGE_PRISMA_URL,
    process.env.DATABASE_URL_UNPOOLED,
    process.env.POSTGRES_URL_NON_POOLING,
    process.env.STORAGE_URL_NON_POOLING,
  ];

  const dynamicPooled: string[] = [];
  const dynamicOther: string[] = [];
  const dynamicUnpooled: string[] = [];
  for (const [key, val] of Object.entries(process.env)) {
    if (!val) continue;
    const cleaned = stripEnvQuotes(val);
    if (!/^postgres(?:ql)?:\/\//i.test(cleaned)) continue;
    const upperKey = key.toUpperCase();
    if (upperKey.includes('READ_ONLY') || upperKey.includes('REPLICA')) continue;
    if (upperKey.includes('UNPOOLED') || upperKey.includes('NON_POOLING') || upperKey.includes('NO_SSL')) {
      dynamicUnpooled.push(cleaned);
    } else if (
      upperKey.endsWith('_DATABASE_URL') ||
      upperKey.endsWith('_POSTGRES_URL') ||
      upperKey.endsWith('_URL')
    ) {
      dynamicPooled.push(cleaned);
    } else {
      dynamicOther.push(cleaned);
    }
  }

  for (const raw of [...directCandidates, ...dynamicPooled, ...dynamicOther, ...dynamicUnpooled]) {
    const cleaned = stripEnvQuotes(raw);
    if (cleaned && /^postgres(?:ql)?:\/\//i.test(cleaned)) {
      return cleaned;
    }
  }

  // Fallback: assemble connection URI from granular PGHOST / *_PGHOST variables if present
  const prefixes = [''];
  for (const key of Object.keys(process.env)) {
    const m = key.match(/^([A-Z0-9_]+_)PGHOST$/);
    if (m && !prefixes.includes(m[1])) {
      prefixes.push(m[1]);
    }
  }
  for (const prefix of prefixes) {
    const host = stripEnvQuotes(process.env[`${prefix}PGHOST`]);
    const user = stripEnvQuotes(process.env[`${prefix}PGUSER`]);
    const password = stripEnvQuotes(process.env[`${prefix}PGPASSWORD`]);
    const database = stripEnvQuotes(process.env[`${prefix}PGDATABASE`]);
    const port = stripEnvQuotes(process.env[`${prefix}PGPORT`]) || '5432';
    if (host && user && password && database) {
      return `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}:${port}/${encodeURIComponent(database)}?sslmode=require`;
    }
  }

  return '';
}

export function isPostgresConfigured(): boolean {
  return Boolean(resolvePostgresUrl());
}

export function isServerlessRuntime(): boolean {
  return Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NETLIFY);
}

export function isPersistentStorageConfigured(): boolean {
  if (isPostgresConfigured()) return true;
  return !isServerlessRuntime();
}

function resolveLocalDbPath(): string {
  const preferredDir = path.resolve(process.cwd(), 'data');
  try {
    if (!fs.existsSync(preferredDir)) {
      fs.mkdirSync(preferredDir, { recursive: true });
    }
    fs.accessSync(preferredDir, fs.constants.W_OK);
    return path.join(preferredDir, 'estm-db.json');
  } catch {
    return path.join('/tmp', 'estm-db.json');
  }
}

const LOCAL_DB_PATH = resolveLocalDbPath();
let cachedDb: DbState | null = null;
let cachedDbRev: string | null = null;
let lastDbFetchAt = 0;
let loadPromise: Promise<DbState> | null = null;

let pgPool: Pool | null = null;
let pgPoolUrl = '';
let pgSchemaReady = false;
let pgSchemaPromise: Promise<void> | null = null;

const cachedFileB64Map = new Map<string, string>();
const syncedFileIds = new Set<string>();
let forceFileSyncCleanup = true;

function sanitizePgErrorMessage(err: unknown): string {
  const raw = String((err as Error)?.message || 'erreur de connexion PostgreSQL');
  return raw.replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, 'postgresql://***');
}

function getPgPool(): Pool {
  const url = resolvePostgresUrl();
  if (!url) throw new Error('Base PostgreSQL non configurée');
  if (pgPool && pgPoolUrl === url) return pgPool;

  let isLocal = false;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    const sslMode = (parsed.searchParams.get('sslmode') || '').toLowerCase();
    isLocal =
      sslMode === 'disable' ||
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1';
  } catch {
    isLocal = false;
  }

  pgPool = new Pool({
    connectionString: url,
    max: 3,
    idleTimeoutMillis: 15000,
    connectionTimeoutMillis: 9000,
    ssl: isLocal ? false : { rejectUnauthorized: false },
  });
  pgPool.on('error', (err) => {
    console.error('[PG] pool error:', sanitizePgErrorMessage(err));
  });
  pgPoolUrl = url;
  pgSchemaReady = false;
  pgSchemaPromise = null;
  return pgPool;
}

async function ensurePgSchema(pool: Pool): Promise<void> {
  if (pgSchemaReady) return;
  if (!pgSchemaPromise) {
    pgSchemaPromise = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS estm_store (
          id TEXT PRIMARY KEY,
          rev TEXT NOT NULL,
          payload BYTEA NOT NULL,
          updated_at BIGINT NOT NULL
        );
      `);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS estm_files (
          id TEXT PRIMARY KEY,
          data BYTEA NOT NULL
        );
      `);
      pgSchemaReady = true;
    })().finally(() => {
      pgSchemaPromise = null;
    });
  }
  await pgSchemaPromise;
}

async function pgGet(): Promise<{ state: DbState; rev: string } | null> {
  const pool = getPgPool();
  await ensurePgSchema(pool);
  const res = await pool.query<{ rev: string; payload: Buffer }>(
    'SELECT rev, payload FROM estm_store WHERE id = $1',
    [PG_STORE_ROW_ID]
  );
  if (res.rows.length === 0) return null;

  const row = res.rows[0];
  const jsonStr = zlib.gunzipSync(row.payload).toString('utf-8');
  const parsed = JSON.parse(jsonStr) as Partial<DbState>;
  if (!parsed || !Array.isArray(parsed.users)) return null;

  const state = parsed as DbState;
  state.files = Array.isArray(state.files) ? state.files : [];

  const missingIds: string[] = [];
  for (const f of state.files) {
    if (f.data_base64) {
      cachedFileB64Map.set(f.id, f.data_base64);
    } else {
      const hit = cachedFileB64Map.get(f.id);
      if (hit !== undefined) {
        f.data_base64 = hit;
      } else {
        missingIds.push(f.id);
      }
    }
  }

  if (missingIds.length > 0) {
    const filesRes = await pool.query<{ id: string; data: Buffer }>(
      'SELECT id, data FROM estm_files WHERE id = ANY($1::text[])',
      [missingIds]
    );
    const fetchedById = new Map<string, string>();
    for (const fr of filesRes.rows) {
      const b64 = fr.data.toString('base64');
      fetchedById.set(fr.id, b64);
      cachedFileB64Map.set(fr.id, b64);
    }
    for (const f of state.files) {
      if (!f.data_base64) {
        f.data_base64 = fetchedById.get(f.id) || '';
      }
    }
  }

  syncedFileIds.clear();
  for (const f of state.files) {
    if (f.data_base64) {
      syncedFileIds.add(f.id);
    }
  }
  forceFileSyncCleanup = false;
  return { state, rev: row.rev };
}

async function pgSet(state: DbState): Promise<void> {
  const pool = getPgPool();
  await ensurePgSchema(pool);

  const files = Array.isArray(state.files) ? state.files : [];
  const currentIds = files.map((f) => f.id);
  const currentIdSet = new Set(currentIds);

  const filesToWrite = files.filter(
    (f) => f.data_base64 && (forceFileSyncCleanup || !syncedFileIds.has(f.id))
  );
  const hadDeletedFiles =
    forceFileSyncCleanup || Array.from(syncedFileIds).some((id) => !currentIdSet.has(id));

  const metaState: DbState = {
    ...state,
    files: files.map((f) => ({ ...f, data_base64: '' })),
  };
  const payload = zlib.gzipSync(Buffer.from(JSON.stringify(metaState), 'utf-8'), { level: 4 });
  const nextRev = `${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
  const updatedAt = Math.floor(Date.now() / 1000);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    for (const f of filesToWrite) {
      const buf = Buffer.from(f.data_base64, 'base64');
      await client.query(
        'INSERT INTO estm_files (id, data) VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data',
        [f.id, buf]
      );
    }

    if (hadDeletedFiles) {
      if (currentIds.length === 0) {
        await client.query('DELETE FROM estm_files');
      } else {
        await client.query('DELETE FROM estm_files WHERE NOT (id = ANY($1::text[]))', [currentIds]);
      }
    }

    await client.query(
      `INSERT INTO estm_store (id, rev, payload, updated_at)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (id) DO UPDATE
         SET rev = EXCLUDED.rev,
             payload = EXCLUDED.payload,
             updated_at = EXCLUDED.updated_at`,
      [PG_STORE_ROW_ID, nextRev, payload, updatedAt]
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  for (const id of Array.from(syncedFileIds)) {
    if (!currentIdSet.has(id)) {
      syncedFileIds.delete(id);
      cachedFileB64Map.delete(id);
    }
  }
  for (const f of files) {
    if (f.data_base64) {
      syncedFileIds.add(f.id);
      cachedFileB64Map.set(f.id, f.data_base64);
    }
  }
  forceFileSyncCleanup = false;
  cachedDbRev = nextRev;
}

function createStorageError(message: string): Error & { status: number } {
  const err = new Error(message) as Error & { status: number };
  err.status = 503;
  return err;
}

export async function getDb(options?: { fresh?: boolean }): Promise<DbState> {
  const pgReady = isPostgresConfigured();
  if (cachedDb && !pgReady) return cachedDb;
  if (cachedDb && !options?.fresh && Date.now() - lastDbFetchAt < DB_READ_TTL_MS) {
    return cachedDb;
  }
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    if (pgReady) {
      if (cachedDb && cachedDbRev && !options?.fresh) {
        try {
          const pool = getPgPool();
          await ensurePgSchema(pool);
          const revRes = await pool.query<{ rev: string }>(
            'SELECT rev FROM estm_store WHERE id = $1',
            [PG_STORE_ROW_ID]
          );
          if (revRes.rows[0]?.rev && revRes.rows[0].rev === cachedDbRev) {
            lastDbFetchAt = Date.now();
            return cachedDb;
          }
        } catch {
          // Fall through to full read / retry
        }
      }

      let lastErr: unknown = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const loaded = await pgGet();
          if (loaded) {
            const backfilled = backfillPromoLogos(loaded.state);
            cachedDb = loaded.state;
            cachedDbRev = loaded.rev;
            lastDbFetchAt = Date.now();
            if (backfilled) {
              await saveDb(cachedDb);
            }
            return cachedDb;
          }
          const freshState = createInitialDbState();
          cachedDb = freshState;
          await saveDb(freshState);
          return freshState;
        } catch (ex) {
          lastErr = ex;
          console.error(`[PG] read attempt ${attempt + 1} failed:`, sanitizePgErrorMessage(ex));
          if (attempt === 0) {
            await new Promise((r) => setTimeout(r, 200));
          }
        }
      }
      if (cachedDb) return cachedDb;
      throw createStorageError(
        `Impossible de lire la base PostgreSQL (${sanitizePgErrorMessage(lastErr)}). Réessaie dans un instant.`
      );
    }

    try {
      if (fs.existsSync(LOCAL_DB_PATH)) {
        const raw = fs.readFileSync(LOCAL_DB_PATH, 'utf-8');
        const parsed = JSON.parse(raw) as DbState;
        if (parsed && Array.isArray(parsed.users)) {
          const backfilled = backfillPromoLogos(parsed);
          cachedDb = parsed;
          if (backfilled) {
            await saveDb(cachedDb);
          }
          return cachedDb;
        }
      }
    } catch {
      // Create fresh DB
    }

    cachedDb = createInitialDbState();
    await saveDb(cachedDb);
    return cachedDb;
  })();

  try {
    return await loadPromise;
  } finally {
    loadPromise = null;
  }
}

export async function saveDb(
  state: DbState,
  options?: { strict?: boolean; skipPushFlush?: boolean }
): Promise<void> {
  const prevCached = cachedDb;
  cachedDb = state;
  lastDbFetchAt = Date.now();
  const pgReady = isPostgresConfigured();
  if (!pgReady) {
    if (options?.strict && isServerlessRuntime()) {
      cachedDb = prevCached;
      throw createStorageError(
        'Base de données PostgreSQL (Neon) non configurée sur Vercel. Connecte Neon dans Vercel Storage (DATABASE_URL / POSTGRES_URL) puis redéploie.'
      );
    }
    const serialized = JSON.stringify(state);
    try {
      const tmp = `${LOCAL_DB_PATH}.${process.pid}.${Date.now()}.tmp`;
      fs.writeFileSync(tmp, serialized, 'utf-8');
      fs.renameSync(tmp, LOCAL_DB_PATH);
    } catch {
      // Read-only fs on serverless without Postgres
    }
    if (!options?.skipPushFlush) {
      const pruned = await flushQueuedPushNotifications(state).catch(() => false);
      if (pruned) {
        await saveDb(state, { ...options, skipPushFlush: true });
      }
    }
    return;
  }
  try {
    await pgSet(state);
    lastDbFetchAt = Date.now();
  } catch (ex) {
    const detail = sanitizePgErrorMessage(ex);
    console.error('[PG] save failed:', detail);
    if (options?.strict) {
      cachedDb = prevCached;
      throw createStorageError(
        `Impossible d'enregistrer les données dans PostgreSQL (${detail}). Vérifie la connexion Neon (DATABASE_URL) sur Vercel.`
      );
    }
  }
  if (!options?.skipPushFlush) {
    const pruned = await flushQueuedPushNotifications(state).catch(() => false);
    if (pruned) {
      await saveDb(state, { ...options, skipPushFlush: true });
    }
  }
}

export function replaceDbCache(state: DbState): void {
  cachedDb = state;
  cachedDbRev = null;
  cachedFileB64Map.clear();
  syncedFileIds.clear();
  forceFileSyncCleanup = true;
  lastDbFetchAt = Date.now();
}

export function nextId(db: DbState, table: string): number {
  const cur = db.seq[table] ?? 1;
  db.seq[table] = cur + 1;
  return cur;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function normalizeRestoredDbState(candidate: Partial<DbState>): DbState {
  const base = createInitialDbState();
  const merged: DbState = {
    ...base,
    ...candidate,
    seq: { ...base.seq, ...(candidate.seq || {}) },
    settings: { ...base.settings, ...(candidate.settings || {}) },
    email_verifications: Array.isArray(candidate.email_verifications) ? candidate.email_verifications : [],
    push_subscriptions: Array.isArray(candidate.push_subscriptions) ? candidate.push_subscriptions : [],
    mentoring_threads: Array.isArray(candidate.mentoring_threads) ? candidate.mentoring_threads : [],
    mentoring_msgs: Array.isArray(candidate.mentoring_msgs) ? candidate.mentoring_msgs : [],
  };

  // Preserve built-in promotion logos or resolve matching logo if missing
  merged.promotions = (merged.promotions || []).map((p) => ({
    ...p,
    logo:
      p.logo && (p.logo.startsWith('/assets/') || p.logo.startsWith('data:') || p.logo.startsWith('/api/'))
        ? p.logo
        : resolveDefaultPromoLogo(p.level, p.filiere, p.name, p.code),
    max_students: typeof p.max_students === 'number' && p.max_students > 0 ? Math.floor(p.max_students) : 0,
    allowed_emails: Array.isArray(p.allowed_emails)
      ? Array.from(new Set(p.allowed_emails.map((e) => String(e || '').trim().toLowerCase()).filter(Boolean)))
      : [],
  }));

  merged.classes = (merged.classes || []).map((c) => {
    const cleanRoster: ClassRosterEntry[] = [];
    const seenEmails = new Set<string>();
    const seenKairos = new Set<string>();
    for (const entry of Array.isArray(c.roster) ? c.roster : []) {
      const email = String(entry?.email || '').trim().toLowerCase();
      const kairos = normalizeKairosId(entry?.kairos_id);
      if (!email || !kairos) continue;
      const canon = canonicalEmail(email);
      if (seenEmails.has(canon) || seenKairos.has(kairos)) continue;
      seenEmails.add(canon);
      seenKairos.add(kairos);
      cleanRoster.push({ email, kairos_id: kairos });
    }
    return {
      ...c,
      max_students: typeof c.max_students === 'number' && c.max_students > 0 ? Math.floor(c.max_students) : 0,
      roster: cleanRoster,
    };
  });

  merged.subjects = (merged.subjects || []).map((s) => ({
    ...s,
    semester: normalizeSubjectSemester(s?.semester),
  }));

  // Ensure sequential counters are strictly above max existing numeric IDs
  const seqTables: Array<[string, Array<{ id?: number }>]> = [
    ['users', merged.users],
    ['classes', merged.classes],
    ['subjects', merged.subjects],
    ['posts', merged.posts],
    ['replies', merged.replies],
    ['workgroups', merged.workgroups],
    ['tasks', merged.tasks],
    ['messages', merged.messages],
    ['shop_items', merged.shop_items],
    ['journal_posts', merged.journal_posts],
    ['figures', merged.figures],
    ['vote_elections', merged.vote_elections],
    ['vote_candidates', merged.vote_candidates],
    ['guichet_threads', merged.guichet_threads],
    ['guichet_msgs', merged.guichet_msgs],
    ['guichet_faq', merged.guichet_faq],
    ['faq_history', merged.faq_history],
    ['sugg_msgs', merged.sugg_msgs],
    ['mentoring_threads', merged.mentoring_threads],
    ['mentoring_msgs', merged.mentoring_msgs],
    ['events', merged.events],
    ['team_tasks', merged.team_tasks],
    ['notifications', merged.notifications],
    ['security_log', merged.security_log],
    ['audit_log', merged.audit_log],
    ['ai_chat', merged.ai_chat],
    ['year_archives', merged.year_archives],
    ['year_students', merged.year_students],
  ];
  for (const [key, rows] of seqTables) {
    let maxId = 0;
    for (const r of rows || []) {
      if (typeof r?.id === 'number' && r.id > maxId) maxId = r.id;
    }
    if ((merged.seq[key] ?? 1) <= maxId) {
      merged.seq[key] = maxId + 1;
    }
  }
  return merged;
}

export function verifyPassword(password: string, stored: string): boolean {
  if (!stored) return false;
  // Support imported PHP password_hash() bcrypt hashes ($2y$, $2b$, $2a$)
  if (stored.startsWith('$2y$') || stored.startsWith('$2b$') || stored.startsWith('$2a$') || stored.startsWith('$2x$')) {
    try {
      const normalized = stored.startsWith('$2y$') || stored.startsWith('$2x$') ? `$2a$${stored.slice(4)}` : stored;
      return bcrypt.compareSync(password, normalized);
    } catch {
      return false;
    }
  }
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const actual = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export function sessionSecret(db: DbState): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET !== 'CHANGE_ME_LONG_RANDOM_SECRET') {
    return process.env.SESSION_SECRET;
  }
  if (!db.settings.session_secret) {
    db.settings.session_secret = crypto.randomBytes(32).toString('hex');
  }
  return db.settings.session_secret;
}

export function signSessionToken(uid: number, pwv: string, t0: number, secret: string): string {
  const payload = `${uid}.${pwv}.${t0}`;
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string, secret: string): { uid: number; pwv: string; t0: number } | null {
  const parts = token.split('.');
  if (parts.length !== 4) return null;
  const [uidStr, pwv, t0Str, sig] = parts;
  const payload = `${uidStr}.${pwv}.${t0Str}`;
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  const uid = Number(uidStr);
  const t0 = Number(t0Str);
  if (!Number.isInteger(uid) || !Number.isInteger(t0)) return null;
  return { uid, pwv, t0 };
}

export function passwordVersion(passwordHash: string): string {
  return crypto.createHash('sha256').update(passwordHash).digest('hex').slice(0, 16);
}

export function canonicalEmail(email: string): string {
  const norm = email.trim().toLowerCase();
  const at = norm.indexOf('@');
  if (at <= 0) return norm;
  const local = norm.slice(0, at);
  const domain = norm.slice(at + 1);
  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    const base = local.split('+')[0].replace(/\./g, '');
    return `${base}@gmail.com`;
  }
  return norm;
}

export function hasGmailPlusAlias(email: string): boolean {
  const norm = email.trim().toLowerCase();
  const at = norm.indexOf('@');
  if (at <= 0) return false;
  const local = norm.slice(0, at);
  const domain = norm.slice(at + 1);
  return (domain === 'gmail.com' || domain === 'googlemail.com') && local.includes('+');
}

export function normalizeKairosId(raw: unknown): string {
  return String(raw || '').trim().toUpperCase().replace(/\s+/g, '');
}

export function isValidRosterEmail(email: string): boolean {
  const norm = email.trim().toLowerCase();
  if (!norm || norm.length > 120 || norm.includes('..')) return false;
  if (hasGmailPlusAlias(norm)) return false;
  return /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i.test(
    norm
  );
}

export function isGmailEmail(email: string): boolean {
  const norm = email.trim().toLowerCase();
  if (hasGmailPlusAlias(norm)) return false;
  return /^[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?@gmail\.com$/.test(norm) && !norm.includes('..');
}

export function schoolEmailOk(email: string): boolean {
  const norm = email.trim().toLowerCase();
  return /^[a-z0-9._%+-]*(?<![0-9])2[2-6]@estm\.edu\.sn$/.test(norm);
}

export function allowedAccountEmailOk(email: string): boolean {
  return isValidRosterEmail(email);
}

export function getClassQuotaStatus(db: DbState, promoCode: string, className: string) {
  const promoClasses = db.classes
    .filter((c) => c.promo === promoCode)
    .sort((a, b) => a.sort - b.sort || a.id - b.id);
  const normClassName = String(className || '').trim().toUpperCase();
  const cls =
    promoClasses.find((c) => c.name.trim().toUpperCase() === normClassName) ||
    (!normClassName && promoClasses.length === 1 ? promoClasses[0] : undefined);
  const resolvedClassName = cls?.name || className || '';
  const maxStudents = Math.max(0, Math.floor(Number(cls?.max_students || 0)));
  const rawRoster = Array.isArray(cls?.roster) ? cls.roster : [];
  const seenCanon = new Set<string>();
  const seenKairos = new Set<string>();
  const roster: ClassRosterEntry[] = [];
  const byEmailCanon = new Map<string, ClassRosterEntry>();
  const byKairos = new Map<string, ClassRosterEntry>();

  for (const item of rawRoster) {
    const email = String(item?.email || '')
      .replace(/[\u200B-\u200D\uFEFF\s]+/g, '')
      .toLowerCase();
    const kairos = normalizeKairosId(item?.kairos_id);
    if (!isValidRosterEmail(email) || kairos.length < 2) continue;
    const canon = canonicalEmail(email);
    if (seenCanon.has(canon) || seenKairos.has(kairos)) continue;
    seenCanon.add(canon);
    seenKairos.add(kairos);
    const entry: ClassRosterEntry = { email, kairos_id: kairos };
    roster.push(entry);
    byEmailCanon.set(canon, entry);
    byKairos.set(kairos, entry);
  }

  const resolvedNorm = resolvedClassName.trim().toUpperCase();
  const registeredUsers = db.users.filter(
    (u) =>
      (u.role === 'student' || u.role === 'manager') &&
      u.level === promoCode &&
      (promoClasses.length <= 1 || !resolvedNorm || u.klass.trim().toUpperCase() === resolvedNorm) &&
      (u.status === 'active' || u.status === 'suspended')
  );
  const registeredCount = registeredUsers.length;
  const effectiveMax = roster.length > 0 ? roster.length : maxStudents;
  const remainingSlots = effectiveMax > 0 ? Math.max(0, effectiveMax - registeredCount) : 0;

  return {
    cls,
    class_name: resolvedClassName,
    max_students: effectiveMax,
    roster,
    by_email_canon: byEmailCanon,
    by_kairos: byKairos,
    registered_users: registeredUsers,
    registered_count: registeredCount,
    remaining_slots: remainingSlots,
  };
}

export function getPromoQuotaStatus(db: DbState, promoCode: string) {
  const promo = db.promotions.find((p) => p.code === promoCode);
  const promoClasses = db.classes
    .filter((c) => c.promo === promoCode)
    .sort((a, b) => a.sort - b.sort || a.id - b.id);

  let classMaxSum = 0;
  const seenCanon = new Set<string>();
  const allowedEmails: string[] = [];

  for (const c of promoClasses) {
    const cq = getClassQuotaStatus(db, promoCode, c.name);
    classMaxSum += cq.max_students;
    for (const entry of cq.roster) {
      const canon = canonicalEmail(entry.email);
      if (!seenCanon.has(canon)) {
        seenCanon.add(canon);
        allowedEmails.push(entry.email);
      }
    }
  }

  // Fallback to legacy promo-level quota/list only if no class has configured quota/roster yet
  const hasClassConfig = classMaxSum > 0 || allowedEmails.length > 0;
  let maxStudents = classMaxSum;
  if (!hasClassConfig) {
    maxStudents = Math.max(0, Math.floor(Number(promo?.max_students || 0)));
    const rawAllowed = Array.isArray(promo?.allowed_emails) ? promo.allowed_emails : [];
    for (const raw of rawAllowed) {
      const clean = String(raw || '').trim().toLowerCase();
      if (!clean) continue;
      const canon = canonicalEmail(clean);
      if (!seenCanon.has(canon)) {
        seenCanon.add(canon);
        allowedEmails.push(clean);
      }
    }
  }

  const registeredUsers = db.users.filter(
    (u) =>
      (u.role === 'student' || u.role === 'manager') &&
      u.level === promoCode &&
      (u.status === 'active' || u.status === 'suspended')
  );
  const registeredCount = registeredUsers.length;
  const effectiveMax = maxStudents > 0 ? Math.max(maxStudents, allowedEmails.length) : allowedEmails.length;
  const remainingSlots = effectiveMax > 0 ? Math.max(0, effectiveMax - registeredCount) : 0;
  return {
    promo,
    max_students: maxStudents,
    allowed_emails: allowedEmails,
    allowed_canonical_set: seenCanon,
    registered_users: registeredUsers,
    registered_count: registeredCount,
    remaining_slots: remainingSlots,
  };
}

export function validatePassword(p: string): string | null {
  if (p.length < 8) return 'Le mot de passe doit contenir au moins 8 caractères.';
  if (p.length > 200) return 'Le mot de passe est trop long.';
  if (!/[a-zA-Z]/.test(p) || !/[0-9]/.test(p)) {
    return 'Le mot de passe doit contenir au moins une lettre et un chiffre.';
  }
  const weak = new Set([
    '12345678', '123456789', '1234567890', 'password', 'motdepasse', 'azertyui', 'azerty123',
    'qwertyui', 'password1', 'estm1234', 'abcd1234', '00000000', '11111111', 'senegal1',
    'senegal123', 'dakar1234', 'estm2024', 'estm2025', 'estm2026', 'bonjour123', 'iloveyou',
    'welcome1', 'passw0rd', 'motdepasse1', 'qwerty123', 'azertyuiop', '123456789a', 'a1234567', 'abc12345',
  ]);
  if (weak.has(p.toLowerCase()) || /^(.)\1+$/u.test(p)) {
    return 'Ce mot de passe est trop simple. Choisis-en un plus difficile à deviner.';
  }
  return null;
}

export function sanitizeUser(u: DbUser) {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    role: u.role,
    bio: u.bio,
    klass: u.klass,
    level: u.level,
    filiere: u.filiere,
    status: u.status,
    status_reason: u.status_reason,
    status_until: u.status_until,
    must_change_password: u.must_change_password,
    journal_poster: u.journal_poster,
    staff_role: u.staff_role,
    staff_ok: u.staff_ok,
    pending_approval: u.pending_approval ? 1 : 0,
    created_at: u.created_at,
    last_login: u.last_login,
  };
}

export function sanitizeSelfUser(u: DbUser) {
  return {
    ...sanitizeUser(u),
    kairos_id: u.kairos_id || '',
  };
}
