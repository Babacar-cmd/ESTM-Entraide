import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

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
  created_at: number;
  last_login: number | null;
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
  classes: Array<{ id: number; promo: string; name: string; sort: number }>;
  subjects: Array<{ id: number; name: string; description: string; hue: number; sort: number; level: string }>;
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
  ai_chat: Array<{ id: number; user_id: number; role: 'user' | 'assistant'; body: string; created_at: number }>;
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

const KV_KEY = 'estm_entraide_db_v1';
const KV_CHUNK_CHARS = 450_000;

function stripEnvQuotes(val: string | undefined): string {
  const s = (val || '').trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1).trim();
  }
  return s;
}

function parseUpstashRestFromRedisUrl(rawUrl: string | undefined): { url: string; token: string } | null {
  const cleaned = stripEnvQuotes(rawUrl);
  if (!cleaned || !/^rediss?:\/\//i.test(cleaned)) return null;
  try {
    const parsed = new URL(cleaned);
    const host = parsed.hostname;
    const token = decodeURIComponent(parsed.password || '');
    if (!host || !token) return null;
    if (!host.endsWith('.upstash.io') && !host.includes('upstash')) return null;
    return { url: `https://${host}`, token };
  } catch {
    return null;
  }
}

function resolveKvConfig(): { url: string; token: string } {
  const pairs: Array<[string | undefined, string | undefined]> = [
    [process.env.KV_REST_API_URL, process.env.KV_REST_API_TOKEN],
    [process.env.UPSTASH_REDIS_REST_URL, process.env.UPSTASH_REDIS_REST_TOKEN],
    [process.env.STORAGE_REST_API_URL, process.env.STORAGE_REST_API_TOKEN],
  ];

  for (const [key, val] of Object.entries(process.env)) {
    if (!val) continue;
    if (key.endsWith('_KV_REST_API_URL')) {
      const prefix = key.slice(0, -'_KV_REST_API_URL'.length);
      pairs.push([val, process.env[`${prefix}_KV_REST_API_TOKEN`]]);
    } else if (key.endsWith('_UPSTASH_REDIS_REST_URL')) {
      const prefix = key.slice(0, -'_UPSTASH_REDIS_REST_URL'.length);
      pairs.push([val, process.env[`${prefix}_UPSTASH_REDIS_REST_TOKEN`]]);
    } else if (key.endsWith('_REST_API_URL')) {
      const prefix = key.slice(0, -'_REST_API_URL'.length);
      pairs.push([val, process.env[`${prefix}_REST_API_TOKEN`]]);
    }
  }

  for (const [rawUrl, rawToken] of pairs) {
    const url = stripEnvQuotes(rawUrl).replace(/\/+$/, '');
    const token = stripEnvQuotes(rawToken);
    if (url && token && /^https?:\/\//i.test(url)) {
      return { url, token };
    }
  }

  const redisCandidates = [
    process.env.KV_URL,
    process.env.UPSTASH_REDIS_URL,
    process.env.REDIS_URL,
    ...Object.entries(process.env)
      .filter(([k]) => k.endsWith('_KV_URL') || k.endsWith('_REDIS_URL'))
      .map(([, v]) => v),
  ];
  for (const candidate of redisCandidates) {
    const derived = parseUpstashRestFromRedisUrl(candidate);
    if (derived) return derived;
  }

  return { url: '', token: '' };
}

export function isKvConfigured(): boolean {
  const { url, token } = resolveKvConfig();
  return Boolean(url && token);
}

export function isServerlessRuntime(): boolean {
  return Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NETLIFY);
}

export function isPersistentStorageConfigured(): boolean {
  if (isKvConfigured()) return true;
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
const KV_REV_KEY = `${KV_KEY}:rev`;
const KV_READ_TTL_MS = 4000;
let cachedDb: DbState | null = null;
let cachedDbRev: string | null = null;
let lastKvFetchAt = 0;
let loadPromise: Promise<DbState> | null = null;
let activeChunkMeta: { writeId: string; chunks: number } | null = null;
let hasPurgedLegacyChunks = false;

async function kvRawGet(key: string): Promise<string | null> {
  const { url, token } = resolveKvConfig();
  if (!url || !token) throw new Error('KV non configuré');
  const res = await fetch(`${url}/get/${encodeURIComponent(key)}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`KV get HTTP ${res.status}${errText ? `: ${errText.slice(0, 160)}` : ''}`);
  }
  const json = (await res.json()) as { result?: unknown };
  if (json.result === null || json.result === undefined) return null;
  return typeof json.result === 'string' ? json.result : JSON.stringify(json.result);
}

async function kvRawSet(key: string, value: string): Promise<void> {
  const { url, token } = resolveKvConfig();
  if (!url || !token) throw new Error('KV non configuré');
  const res = await fetch(`${url}/set/${encodeURIComponent(key)}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'text/plain; charset=utf-8',
    },
    body: value,
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`KV set HTTP ${res.status}${errText ? `: ${errText.slice(0, 160)}` : ''}`);
  }
}

async function kvRawDel(keys: string[]): Promise<number> {
  if (keys.length === 0) return 0;
  const { url, token } = resolveKvConfig();
  if (!url || !token) return 0;
  let deleted = 0;
  for (let i = 0; i < keys.length; i += 200) {
    const batch = keys.slice(i, i + 200);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(['DEL', ...batch]),
        signal: AbortSignal.timeout(4000),
      });
      if (res.ok) {
        const json = (await res.json()) as { result?: unknown };
        deleted += Number(json.result || 0);
      }
    } catch {
      // Best-effort cleanup
    }
  }
  return deleted;
}

async function kvScanKeys(pattern: string): Promise<string[]> {
  const { url, token } = resolveKvConfig();
  if (!url || !token) return [];
  let cursor = '0';
  const keys: string[] = [];
  for (let iter = 0; iter < 40; iter++) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(['SCAN', cursor, 'MATCH', pattern, 'COUNT', 1000]),
        signal: AbortSignal.timeout(4000),
      });
      if (!res.ok) break;
      const json = (await res.json()) as { result?: [string | number, string[]] };
      const pair = json.result;
      if (!Array.isArray(pair) || pair.length < 2) break;
      if (Array.isArray(pair[1])) {
        keys.push(...pair[1]);
      }
      cursor = String(pair[0] ?? '0');
      if (cursor === '0') break;
    } catch {
      break;
    }
  }
  return keys;
}

async function getLiveChunkWriteIdFromKv(): Promise<string | null> {
  try {
    const raw = await kvRawGet(KV_KEY);
    if (!raw) return null;
    let parsed: unknown = JSON.parse(raw);
    if (typeof parsed === 'string') parsed = JSON.parse(parsed);
    if (!parsed || typeof parsed !== 'object') return null;
    const env = parsed as Record<string, unknown>;
    if (env.v === 2 && env.encoding === 'gzip-base64-chunks' && typeof env.writeId === 'string') {
      return env.writeId;
    }
    return null;
  } catch {
    return activeChunkMeta?.writeId || null;
  }
}

async function purgeOrphanedKvChunks(keepWriteId: string | null): Promise<number> {
  const allChunkKeys = await kvScanKeys(`${KV_KEY}:c:*`);
  if (allChunkKeys.length === 0) return 0;
  const keepPrefix = keepWriteId ? `${KV_KEY}:c:${keepWriteId}:` : null;
  const toDelete = keepPrefix ? allChunkKeys.filter((k) => !k.startsWith(keepPrefix)) : allChunkKeys;
  if (toDelete.length === 0) return 0;
  const deleted = await kvRawDel(toDelete);
  console.log(`[KV] purged ${deleted}/${toDelete.length} orphaned chunk(s)`);
  return deleted;
}

function isKvQuotaError(err: unknown): boolean {
  const msg = String((err as Error)?.message || '');
  return /quota|capacity|oom|maxmemory|exceeded/i.test(msg);
}

async function kvGet(): Promise<DbState | null> {
  if (!isKvConfigured()) return null;
  const raw = await kvRawGet(KV_KEY);
  if (!raw) return null;

  let parsed: unknown = JSON.parse(raw);
  if (typeof parsed === 'string') {
    parsed = JSON.parse(parsed);
  }
  if (!parsed || typeof parsed !== 'object') return null;

  const envelope = parsed as Record<string, unknown>;
  if (envelope.v === 2 && envelope.encoding === 'gzip-base64' && typeof envelope.data === 'string') {
    activeChunkMeta = null;
    const jsonStr = zlib.gunzipSync(Buffer.from(envelope.data, 'base64')).toString('utf-8');
    const state = JSON.parse(jsonStr) as Partial<DbState>;
    return state && Array.isArray(state.users) ? (state as DbState) : null;
  }

  if (
    envelope.v === 2 &&
    envelope.encoding === 'gzip-base64-chunks' &&
    typeof envelope.writeId === 'string' &&
    typeof envelope.chunks === 'number' &&
    envelope.chunks > 0 &&
    envelope.chunks <= 200
  ) {
    activeChunkMeta = { writeId: envelope.writeId, chunks: envelope.chunks };
    const parts = new Array<string>(envelope.chunks);
    for (let i = 0; i < envelope.chunks; i += 4) {
      const batch = Array.from({ length: Math.min(4, envelope.chunks - i) }, (_, offset) => i + offset);
      await Promise.all(
        batch.map(async (idx) => {
          const chunk = await kvRawGet(`${KV_KEY}:c:${envelope.writeId}:${idx}`);
          if (chunk === null) {
            throw new Error(`KV missing chunk ${idx} of ${envelope.chunks}`);
          }
          parts[idx] = chunk;
        })
      );
    }
    const jsonStr = zlib.gunzipSync(Buffer.from(parts.join(''), 'base64')).toString('utf-8');
    const state = JSON.parse(jsonStr) as Partial<DbState>;
    return state && Array.isArray(state.users) ? (state as DbState) : null;
  }

  if (!Array.isArray((parsed as Partial<DbState>).users)) {
    return null;
  }
  return parsed as DbState;
}

async function writeKvSnapshot(state: DbState): Promise<void> {
  const prevMeta = activeChunkMeta;
  const serialized = JSON.stringify(state);
  const gzB64 = zlib.gzipSync(Buffer.from(serialized, 'utf-8'), { level: 4 }).toString('base64');
  const nextRev = `${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;

  if (gzB64.length <= KV_CHUNK_CHARS) {
    await kvRawSet(
      KV_KEY,
      JSON.stringify({ v: 2, encoding: 'gzip-base64', data: gzB64 })
    );
    await kvRawSet(KV_REV_KEY, nextRev).catch(() => {});
    cachedDbRev = nextRev;
    activeChunkMeta = null;
    if (prevMeta) {
      await kvRawDel(
        Array.from({ length: prevMeta.chunks }, (_, idx) => `${KV_KEY}:c:${prevMeta.writeId}:${idx}`)
      );
    }
    return;
  }

  const writeId = nextRev;
  const totalChunks = Math.ceil(gzB64.length / KV_CHUNK_CHARS);
  const writtenKeys: string[] = [];
  try {
    for (let i = 0; i < totalChunks; i += 3) {
      const batch = Array.from({ length: Math.min(3, totalChunks - i) }, (_, offset) => i + offset);
      await Promise.all(
        batch.map(async (idx) => {
          const key = `${KV_KEY}:c:${writeId}:${idx}`;
          const slice = gzB64.slice(idx * KV_CHUNK_CHARS, (idx + 1) * KV_CHUNK_CHARS);
          await kvRawSet(key, slice);
          writtenKeys.push(key);
        })
      );
    }
    await kvRawSet(
      KV_KEY,
      JSON.stringify({ v: 2, encoding: 'gzip-base64-chunks', writeId, chunks: totalChunks })
    );
    await kvRawSet(KV_REV_KEY, nextRev).catch(() => {});
    cachedDbRev = nextRev;
  } catch (err) {
    if (writtenKeys.length > 0) {
      await kvRawDel(writtenKeys);
    }
    throw err;
  }

  activeChunkMeta = { writeId, chunks: totalChunks };
  if (prevMeta && prevMeta.writeId !== writeId) {
    await kvRawDel(
      Array.from({ length: prevMeta.chunks }, (_, idx) => `${KV_KEY}:c:${prevMeta.writeId}:${idx}`)
    );
  }
}

async function kvSet(state: DbState): Promise<void> {
  if (!isKvConfigured()) return;
  try {
    await writeKvSnapshot(state);
    if (!hasPurgedLegacyChunks) {
      hasPurgedLegacyChunks = true;
      await purgeOrphanedKvChunks(activeChunkMeta?.writeId || null);
    }
  } catch (err) {
    if (!isKvQuotaError(err)) {
      throw err;
    }
    const keepWriteId = await getLiveChunkWriteIdFromKv();
    const deleted = await purgeOrphanedKvChunks(keepWriteId);
    hasPurgedLegacyChunks = true;
    if (deleted === 0 && keepWriteId) {
      // No orphaned chunks left; still attempt single retry after cleanup
      throw err;
    }
    await writeKvSnapshot(state);
  }
}

function createStorageError(message: string): Error & { status: number } {
  const err = new Error(message) as Error & { status: number };
  err.status = 503;
  return err;
}

function isUpstashPlanLimitError(err: unknown): boolean {
  const msg = String((err as Error)?.message || '');
  return /Fixed plan limits|upgrade manually|monthly.*limit|daily.*limit|HTTP 403/i.test(msg);
}

export async function getDb(options?: { fresh?: boolean }): Promise<DbState> {
  const kvReady = isKvConfigured();
  if (cachedDb && !kvReady) return cachedDb;
  if (cachedDb && !options?.fresh && Date.now() - lastKvFetchAt < KV_READ_TTL_MS) {
    return cachedDb;
  }
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    if (kvReady) {
      if (cachedDb && cachedDbRev && !options?.fresh) {
        try {
          const remoteRev = await kvRawGet(KV_REV_KEY);
          if (remoteRev && remoteRev === cachedDbRev) {
            lastKvFetchAt = Date.now();
            return cachedDb;
          }
        } catch {
          // Fall through to full read / error reporting
        }
      }

      let lastErr: unknown = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const [fromKv, rev] = await Promise.all([kvGet(), kvRawGet(KV_REV_KEY).catch(() => null)]);
          if (fromKv) {
            cachedDb = fromKv;
            cachedDbRev = rev;
            lastKvFetchAt = Date.now();
            return cachedDb;
          }
          // Key does not exist yet in Redis: seed initial state cleanly
          const freshState = createInitialDbState();
          cachedDb = freshState;
          await saveDb(freshState);
          return freshState;
        } catch (ex) {
          lastErr = ex;
          console.error(`[KV] read attempt ${attempt + 1} failed:`, (ex as Error).message);
          if (isUpstashPlanLimitError(ex)) {
            break;
          }
          if (attempt === 0) {
            await new Promise((r) => setTimeout(r, 150));
          }
        }
      }
      if (cachedDb) return cachedDb;
      if (isUpstashPlanLimitError(lastErr)) {
        throw createStorageError(
          'La base Redis Upstash a atteint la limite de son plan gratuit (HTTP 403). Crée une nouvelle base Redis gratuite sur Vercel Storage / Upstash (puis redéploie), ou mets à niveau le plan sur Upstash Console.'
        );
      }
      throw createStorageError(
        `Impossible de lire la base de données Redis/KV (${(lastErr as Error)?.message || 'erreur réseau'}). Réessaie dans un instant.`
      );
    }

    try {
      if (fs.existsSync(LOCAL_DB_PATH)) {
        const raw = fs.readFileSync(LOCAL_DB_PATH, 'utf-8');
        const parsed = JSON.parse(raw) as DbState;
        if (parsed && Array.isArray(parsed.users)) {
          cachedDb = parsed;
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

export async function saveDb(state: DbState, options?: { strict?: boolean }): Promise<void> {
  const prevCached = cachedDb;
  cachedDb = state;
  lastKvFetchAt = Date.now();
  const kvReady = isKvConfigured();
  if (!kvReady) {
    if (options?.strict && isServerlessRuntime()) {
      cachedDb = prevCached;
      throw createStorageError(
        "Stockage persistant Redis/KV manquant sur cet environnement Vercel. Connecte KV_REST_API_URL et KV_REST_API_TOKEN (ou UPSTASH_REDIS_REST_URL / REDIS_URL) puis redéploie le projet."
      );
    }
    const serialized = JSON.stringify(state);
    try {
      const tmp = `${LOCAL_DB_PATH}.${process.pid}.${Date.now()}.tmp`;
      fs.writeFileSync(tmp, serialized, 'utf-8');
      fs.renameSync(tmp, LOCAL_DB_PATH);
    } catch {
      // Read-only fs on serverless without KV
    }
    return;
  }
  try {
    await kvSet(state);
    lastKvFetchAt = Date.now();
  } catch (ex) {
    const detail = (ex as Error)?.message || 'erreur réseau';
    console.error('[KV] save failed:', detail);
    if (options?.strict) {
      cachedDb = prevCached;
      if (isUpstashPlanLimitError(ex)) {
        throw createStorageError(
          'La base Redis Upstash a atteint la limite de son plan gratuit (HTTP 403). Crée une nouvelle base Redis gratuite sur Vercel Storage / Upstash (puis redéploie), ou mets à niveau le plan sur Upstash Console.'
        );
      }
      throw createStorageError(
        `Impossible d'enregistrer les données dans le stockage persistant Redis/KV (${detail}). Vérifie les variables KV_REST_API_URL / KV_REST_API_TOKEN (avec droit d'écriture) sur Vercel.`
      );
    }
  }
}

export function replaceDbCache(state: DbState): void {
  cachedDb = state;
  cachedDbRev = null;
  lastKvFetchAt = Date.now();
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
  };

  // Preserve built-in promotion logos if imported promos lack valid /assets/ logos
  const preservedLogoByCode = new Map(PRESERVED_PROMOTIONS.map((p) => [p.code, p.logo]));
  merged.promotions = (merged.promotions || []).map((p) => ({
    ...p,
    logo:
      p.logo && (p.logo.startsWith('/assets/') || p.logo.startsWith('data:') || p.logo.startsWith('/api/'))
        ? p.logo
        : preservedLogoByCode.get(p.code) || '',
    max_students: typeof p.max_students === 'number' && p.max_students > 0 ? Math.floor(p.max_students) : 0,
    allowed_emails: Array.isArray(p.allowed_emails)
      ? Array.from(new Set(p.allowed_emails.map((e) => String(e || '').trim().toLowerCase()).filter(Boolean)))
      : [],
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
  const norm = email.trim().toLowerCase();
  return isGmailEmail(norm) || schoolEmailOk(norm) || /^[a-z0-9._%+-]+@estm\.edu\.sn$/.test(norm);
}

export function getPromoQuotaStatus(db: DbState, promoCode: string) {
  const promo = db.promotions.find((p) => p.code === promoCode);
  const maxStudents = Math.max(0, Math.floor(Number(promo?.max_students || 0)));
  const rawAllowed = Array.isArray(promo?.allowed_emails) ? promo.allowed_emails : [];
  const seenCanon = new Set<string>();
  const allowedEmails: string[] = [];
  for (const raw of rawAllowed) {
    const clean = String(raw || '').trim().toLowerCase();
    if (!clean) continue;
    const canon = canonicalEmail(clean);
    if (!seenCanon.has(canon)) {
      seenCanon.add(canon);
      allowedEmails.push(clean);
    }
  }
  const registeredUsers = db.users.filter(
    (u) =>
      (u.role === 'student' || u.role === 'manager') &&
      u.level === promoCode &&
      (u.status === 'active' || u.status === 'suspended')
  );
  const registeredCount = registeredUsers.length;
  const remainingSlots = maxStudents > 0 ? Math.max(0, maxStudents - registeredCount) : 0;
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
