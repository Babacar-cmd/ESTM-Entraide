export const MAX_VERCEL_FILE_BYTES = 3 * 1024 * 1024;
export const MAX_VERCEL_JSON_BYTES = Math.floor(4.1 * 1024 * 1024);

export interface UploadPayload {
  name: string;
  data_base64: string;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiFetch<T = unknown>(
  url: string,
  options: { method?: string; body?: unknown } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const init: RequestInit = {
    method: options.method || 'GET',
    credentials: 'include',
    cache: 'no-store',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  };
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    throw new ApiError('Impossible de joindre le serveur (connexion interrompue ou requête trop volumineuse).', 0);
  }
  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = {};
    }
  }
  if (!res.ok) {
    if (res.status === 413) {
      throw new ApiError(
        String(data.error || 'Fichier ou envoi trop volumineux (3 Mo max par envoi). Réduis la taille du fichier.'),
        413
      );
    }
    if (res.status === 502 || res.status === 504) {
      throw new ApiError(
        String(
          data.error ||
            `Le serveur a mis trop de temps à répondre (${res.status}). Vérifie la connexion PostgreSQL (Neon) sur Vercel puis réessaie.`
        ),
        res.status
      );
    }
    throw new ApiError(String(data.error || `Erreur réseau (${res.status})`), res.status);
  }
  return data as T;
}

export function fileToUploadPayload(file: File): Promise<UploadPayload> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve({
        name: file.name,
        data_base64: String(reader.result || ''),
      });
    };
    reader.onerror = () => reject(new Error(`Impossible de lire ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function isCompressibleRasterImage(file: File): boolean {
  if (file.type === 'image/gif') return false;
  if (file.type.startsWith('image/')) return true;
  return /\.(png|jpe?g|webp|bmp)$/i.test(file.name);
}

export async function imageFileToUploadPayload(
  file: File,
  targetMaxBytes = 280 * 1024
): Promise<UploadPayload> {
  const isRaster = isCompressibleRasterImage(file);
  if (!isRaster || file.size <= targetMaxBytes) {
    if (file.size > MAX_VERCEL_FILE_BYTES) {
      throw new Error(`« ${file.name} » dépasse 3 Mo (limite d’envoi).`);
    }
    return fileToUploadPayload(file);
  }

  try {
    const imgUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Image illisible'));
        el.src = imgUrl;
      });

      const baseName = file.name.replace(/\.[^.]+$/, '') || 'photo';
      const maxTargetDataUrlLen = 550 * 1024;
      let bestDataUrl = '';

      for (const maxDim of [1280, 960]) {
        const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
        const w = Math.max(1, Math.round((img.naturalWidth || maxDim) * scale));
        const h = Math.max(1, Math.round((img.naturalHeight || maxDim) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          if (file.size > MAX_VERCEL_FILE_BYTES) {
            throw new Error(`« ${file.name} » dépasse 3 Mo (limite d’envoi).`);
          }
          return fileToUploadPayload(file);
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);

        for (const q of [0.86, 0.72, 0.58, 0.45]) {
          const dataUrl = canvas.toDataURL('image/jpeg', q);
          bestDataUrl = dataUrl;
          if (dataUrl.length <= maxTargetDataUrlLen) {
            return { name: `${baseName}.jpg`, data_base64: dataUrl };
          }
        }
      }

      if (bestDataUrl && bestDataUrl.length <= MAX_VERCEL_JSON_BYTES) {
        return { name: `${baseName}.jpg`, data_base64: bestDataUrl };
      }
      throw new Error(`L’image « ${file.name} » reste trop volumineuse après compression.`);
    } finally {
      URL.revokeObjectURL(imgUrl);
    }
  } catch (err) {
    if (file.size > MAX_VERCEL_FILE_BYTES) {
      throw err instanceof Error ? err : new Error(`« ${file.name} » dépasse 3 Mo (limite d’envoi).`);
    }
    return fileToUploadPayload(file);
  }
}

export async function filesToPayloads(files: FileList | File[], max = 4): Promise<UploadPayload[]> {
  const arr = Array.from(files).slice(0, max);
  const payloads = await Promise.all(
    arr.map(async (f) => {
      if (isCompressibleRasterImage(f)) {
        return imageFileToUploadPayload(f);
      }
      if (f.size > MAX_VERCEL_FILE_BYTES) {
        throw new Error(`« ${f.name} » dépasse 3 Mo (limite d’envoi).`);
      }
      return fileToUploadPayload(f);
    })
  );
  if (JSON.stringify(payloads).length > MAX_VERCEL_JSON_BYTES) {
    throw new Error('Le total des fichiers dépasse la limite d’envoi (3 Mo max). Réduis leur taille ou envoie-les séparément.');
  }
  return payloads;
}

export function ago(ts: number): string {
  const diff = Math.max(0, Math.floor(Date.now() / 1000) - ts);
  if (diff < 60) return "à l'instant";
  if (diff < 3600) return `il y a ${Math.floor(diff / 60)} min`;
  if (diff < 86400) return `il y a ${Math.floor(diff / 3600)} h`;
  if (diff < 7 * 86400) return `il y a ${Math.floor(diff / 86400)} j`;
  return new Date(ts * 1000).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

export function frDay(ts: number): string {
  return new Date(ts * 1000).toLocaleDateString('fr-FR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

export function frDateTime(ts: number): string {
  return new Date(ts * 1000).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function waDisplay(n: string): string {
  if (n.length === 12 && n.startsWith('221')) {
    return `+221 ${n.slice(3, 5)} ${n.slice(5, 8)} ${n.slice(8, 10)} ${n.slice(10, 12)}`;
  }
  return n ? `+${n}` : '';
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

export const SUBJECT_HEX = [
  '#2a39d4',
  '#0e7c7b',
  '#0d7a5f',
  '#c46a18',
  '#6d3fd1',
  '#1778a8',
  '#b83c63',
  '#b8840a',
];

export const SEMESTER_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'S1', label: 'Semestre 1 (S1)' },
  { value: 'S2', label: 'Semestre 2 (S2)' },
  { value: 'S3', label: 'Semestre 3 (S3)' },
  { value: 'S4', label: 'Semestre 4 (S4)' },
  { value: 'S5', label: 'Semestre 5 (S5)' },
  { value: 'S6', label: 'Semestre 6 (S6)' },
  { value: 'S7', label: 'Semestre 7 (S7)' },
  { value: 'S8', label: 'Semestre 8 (S8)' },
  { value: 'S9', label: 'Semestre 9 (S9)' },
  { value: 'S10', label: 'Semestre 10 (S10)' },
  { value: '', label: 'Annuel / Non précisé' },
];

export function getDefaultSemesterForLevel(level?: string): string {
  switch ((level || '').toUpperCase()) {
    case 'L2':
      return 'S3';
    case 'L3':
      return 'S5';
    case 'M1':
      return 'S1';
    case 'M2':
      return 'S3';
    default:
      return 'S1';
  }
}

export function getOrderedSemestersForLevel(level?: string): Array<{ value: string; label: string }> {
  let preferred: string[] = ['S1', 'S2'];
  switch ((level || '').toUpperCase()) {
    case 'L2':
      preferred = ['S3', 'S4', 'S1', 'S2'];
      break;
    case 'L3':
      preferred = ['S5', 'S6', 'S1', 'S2'];
      break;
    case 'M1':
      preferred = ['S1', 'S2', 'S7', 'S8'];
      break;
    case 'M2':
      preferred = ['S3', 'S4', 'S9', 'S10'];
      break;
    default:
      preferred = ['S1', 'S2'];
      break;
  }
  const byVal = new Map(SEMESTER_OPTIONS.map((o) => [o.value, o]));
  const result: Array<{ value: string; label: string }> = [];
  const used = new Set<string>();
  for (const v of preferred) {
    const item = byVal.get(v);
    if (item && !used.has(v)) {
      result.push(item);
      used.add(v);
    }
  }
  for (const o of SEMESTER_OPTIONS) {
    if (!used.has(o.value)) {
      result.push(o);
      used.add(o.value);
    }
  }
  return result;
}

export function formatSemesterLabel(semester?: string): string {
  const s = (semester || '').trim();
  if (!s) return 'Annuel / Non précisé';
  const match = SEMESTER_OPTIONS.find((o) => o.value === s);
  return match ? match.label : s;
}

export const ROLE_LABELS: Record<string, string> = {
  admin: 'Admin',
  manager: 'Délégué',
  staff: 'Responsable',
  student: 'Étudiant',
};

export const DESK_LABELS: Record<string, string> = {
  accueil: 'Accueil et orientation',
  communication: 'Communication',
};

export function isSafeTeamsUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const u = new URL(url.trim());
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    return host === 'teams.microsoft.com' || host === 'teams.live.com' || host.endsWith('.teams.microsoft.com');
  } catch {
    return false;
  }
}

export function buildTeamsChatUrl(
  emails: string | Array<string | undefined>,
  topicName?: string,
  initialMessage?: string
): string {
  const rawList = Array.isArray(emails) ? emails : [emails];
  const valid = Array.from(
    new Set(
      rawList
        .map((e) => String(e || '').trim().toLowerCase())
        .filter((e) => /^[^\s@]+@estm\.edu\.sn$/.test(e))
    )
  );
  if (valid.length === 0) return '';
  const usersParam = valid.map((e) => encodeURIComponent(e)).join(',');
  const topic =
    topicName && valid.length > 1 ? `&topicName=${encodeURIComponent(topicName.trim().slice(0, 80))}` : '';
  const msg = initialMessage ? `&message=${encodeURIComponent(initialMessage.trim().slice(0, 500))}` : '';
  return `https://teams.microsoft.com/l/chat/0/0?users=${usersParam}${topic}${msg}`;
}
