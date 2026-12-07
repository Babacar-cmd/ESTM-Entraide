import React, { useEffect, useState } from 'react';
import {
  Award,
  ChevronLeft,
  ChevronRight,
  Clock,
  Heart,
  MessageCircle,
  Newspaper,
  Plus,
  Share2,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { ago, apiFetch, filesToPayloads, imageFileToUploadPayload, waDisplay } from '../../models/apiClient';
import { EmptyState, FileAttachments, FilePicker, MarkdownBody } from '../components/UiPrimitives';
import type { AppBootstrap, FigureItem, JournalPost, ShopItem } from '../../models/types';

export function BoutiquePage({
  bootstrap,
  selectedItemId,
  onToast,
}: {
  bootstrap: AppBootstrap;
  selectedItemId?: number | null;
  onToast: (msg: string, type?: 'ok' | 'err') => void;
}) {
  const [items, setItems] = useState<ShopItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showNew, setShowNew] = useState(false);

  const [title, setTitle] = useState('');
  const [price, setPrice] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [body, setBody] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ items: ShopItem[] }>('/api/boutique');
      setItems(res.items);
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (!loading && selectedItemId) {
      const el = document.getElementById(`item-${selectedItemId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  }, [loading, selectedItemId, items.length]);

  const createItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payloads = await filesToPayloads(files, 4);
      await apiFetch('/api/boutique', {
        method: 'POST',
        body: { title, price, whatsapp, body, files: payloads },
      });
      setShowNew(false);
      setTitle('');
      setPrice('');
      setWhatsapp('');
      setBody('');
      setFiles([]);
      onToast('Annonce publiée pour 24h.');
      await load();
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    } finally {
      setSaving(false);
    }
  };

  const shareItem = async (item: ShopItem) => {
    const shareUrl = `${window.location.origin}/?page=boutique#item-${item.id}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: item.title, text: item.price || item.body, url: shareUrl });
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      onToast('Lien copié dans le presse-papiers.');
    } catch {
      onToast(shareUrl);
    }
  };

  const me = bootstrap.user!;
  const isStaff = me.role === 'staff';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-[var(--ink)]">Étudiants Entrepreneurs</h1>
          <p className="text-sm text-[var(--ink-2)]">
            Produits, créations et services proposés par les étudiants pendant 24h.
          </p>
        </div>
        {!isStaff && (
          <button
            type="button"
            onClick={() => setShowNew((v) => !v)}
            className="estm-btn-primary inline-flex items-center gap-1.5 px-4 py-2.5 text-sm cursor-pointer"
          >
            <Plus className="h-4 w-4" /> Publier une annonce
          </button>
        )}
      </div>

      {showNew && (
        <form onSubmit={createItem} className="estm-card p-5 space-y-3.5">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-bold">Produit / Service</label>
              <input
                className="estm-input"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex. Jus de bissap maison / Dépannage PC"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">Prix</label>
              <input
                className="estm-input"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="Ex. 2 500 FCFA"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">WhatsApp (+221...)</label>
              <input
                className="estm-input"
                required
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                placeholder="77 123 45 67"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold">Description</label>
            <textarea className="estm-input min-h-[75px]" value={body} onChange={(e) => setBody(e.target.value)} />
          </div>
          <FilePicker
            files={files}
            onChange={setFiles}
            accept="image/*,video/*"
            max={4}
            label="Ajouter photos ou vidéos (obligatoire, 4 max)"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNew(false)}
              className="rounded-xl border border-[var(--line-2)] px-4 py-2 text-sm font-semibold cursor-pointer"
            >
              Annuler
            </button>
            <button type="submit" disabled={saving} className="estm-btn-primary px-5 py-2 text-sm cursor-pointer">
              {saving ? 'Publication...' : 'Publier (24h)'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="estm-card h-48 animate-pulse" />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<ShoppingBag className="h-6 w-6" />}
          title="Aucune annonce active"
          hint="Les annonces expirent automatiquement après 24 heures."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {items.map((item) => {
            const leftSec = Math.max(0, item.expires_at - Math.floor(Date.now() / 1000));
            const leftHrs = Math.max(1, Math.ceil(leftSec / 3600));
            return (
              <article
                key={item.id}
                id={`item-${item.id}`}
                className={`estm-card min-w-0 p-4 sm:p-5 space-y-3 ${
                  selectedItemId === item.id ? 'ring-2 ring-[var(--blue)] border-[var(--blue)]' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {item.price && (
                        <span className="rounded-lg bg-[var(--gold-soft)] px-2.5 py-0.5 text-xs font-extrabold text-[var(--s7)]">
                          {item.price}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--ink-3)] tabular-nums">
                        <Clock className="h-3 w-3" /> {leftHrs}h restantes
                      </span>
                    </div>
                    <h3 className="mt-1.5 font-display text-lg font-bold text-[var(--ink)] break-words">{item.title}</h3>
                    <p className="text-xs text-[var(--ink-3)] truncate">
                      {item.user_name} {item.owner_level ? `· ${item.owner_level}` : ''}
                    </p>
                  </div>
                  {(item.user_id === me.id || me.role === 'admin') && (
                    <button
                      type="button"
                      onClick={async () => {
                        const prev = items;
                        setItems((cur) => cur.filter((x) => x.id !== item.id));
                        try {
                          await apiFetch(`/api/boutique/${item.id}`, { method: 'DELETE' });
                        } catch (ex) {
                          setItems(prev);
                          onToast((ex as Error).message, 'err');
                        }
                      }}
                      className="shrink-0 p-1 text-[var(--bad)] cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {item.body && <MarkdownBody text={item.body} />}
                <FileAttachments files={item.files} />

                <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-[var(--line)]">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        const prev = items;
                        const nextLiked = !item.liked;
                        setItems((cur) =>
                          cur.map((x) =>
                            x.id === item.id
                              ? {
                                  ...x,
                                  liked: nextLiked,
                                  likes_count: Math.max(0, x.likes_count + (nextLiked ? 1 : -1)),
                                }
                              : x
                          )
                        );
                        try {
                          await apiFetch(`/api/boutique/${item.id}/like`, { method: 'POST' });
                        } catch (ex) {
                          setItems(prev);
                          onToast((ex as Error).message, 'err');
                        }
                      }}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-[var(--paper-2)] px-3 py-1.5 text-xs font-semibold cursor-pointer"
                    >
                      <Heart className={`h-3.5 w-3.5 ${item.liked ? 'fill-rose-500 text-rose-500' : ''}`} />
                      {item.likes_count}
                    </button>
                    <button
                      type="button"
                      onClick={() => shareItem(item)}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-[var(--paper-2)] px-3 py-1.5 text-xs font-semibold cursor-pointer"
                    >
                      <Share2 className="h-3.5 w-3.5" /> Partager
                    </button>
                  </div>
                  <a
                    href={`https://wa.me/${item.whatsapp}?text=${encodeURIComponent(`Bonjour, je viens d'ESTM Entraide pour : ${item.title}`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[40px] w-full min-[420px]:w-auto max-w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    <MessageCircle className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">WhatsApp ({waDisplay(item.whatsapp)})</span>
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

const JOURNAL_CATS: Record<JournalPost['category'], string> = {
  annonce: 'Annonce',
  actualite: 'Actualité',
  associative: 'Vie associative',
  estudiantine: 'Vie estudiantine',
};

export function JournalPage({
  bootstrap,
  onToast,
}: {
  bootstrap: AppBootstrap;
  onToast: (msg: string, type?: 'ok' | 'err') => void;
}) {
  const [items, setItems] = useState<JournalPost[]>([]);
  const [cat, setCat] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [showNew, setShowNew] = useState(false);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<JournalPost['category']>('actualite');
  const [body, setBody] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ items: JournalPost[] }>('/api/journal');
      setItems(res.items);
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const me = bootstrap.user!;
  const canPost = me.role === 'admin' || (me.role === 'staff' && me.staff_ok === 1) || me.journal_poster === 1;

  const publish = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payloads = await filesToPayloads(files, 3);
      await apiFetch('/api/journal', {
        method: 'POST',
        body: { title, category, body, files: payloads },
      });
      setTitle('');
      setBody('');
      setFiles([]);
      setShowNew(false);
      onToast('Article publié dans le Journal ESTM.');
      await load();
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    } finally {
      setSaving(false);
    }
  };

  const visible = cat === 'all' ? items : items.filter((i) => i.category === cat);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-[var(--ink)]">Journal ESTM</h1>
          <p className="text-sm text-[var(--ink-2)]">Actualités de l’école, annonces et vie du campus.</p>
        </div>
        {canPost && (
          <button
            type="button"
            onClick={() => setShowNew((v) => !v)}
            className="estm-btn-primary inline-flex items-center gap-1.5 px-4 py-2.5 text-sm cursor-pointer"
          >
            <Plus className="h-4 w-4" /> Publier un article
          </button>
        )}
      </div>

      {showNew && (
        <form onSubmit={publish} className="estm-card p-5 space-y-3.5">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-bold">Titre</label>
              <input className="estm-input" required value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">Rubrique</label>
              <select
                className="estm-input"
                value={category}
                onChange={(e) => setCategory(e.target.value as JournalPost['category'])}
              >
                {Object.entries(JOURNAL_CATS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <textarea
            className="estm-input min-h-[100px]"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Texte de l'article..."
          />
          <FilePicker files={files} onChange={setFiles} accept="image/*,video/*" max={3} label="Photos / Vidéos" />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNew(false)}
              className="rounded-xl border border-[var(--line-2)] px-4 py-2 text-sm font-semibold cursor-pointer"
            >
              Annuler
            </button>
            <button type="submit" disabled={saving} className="estm-btn-primary px-5 py-2 text-sm cursor-pointer">
              {saving ? 'Publication...' : 'Publier'}
            </button>
          </div>
        </form>
      )}

      <div className="estm-no-scrollbar flex gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible">
        <button
          type="button"
          onClick={() => setCat('all')}
          className={`min-h-[36px] shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-bold whitespace-nowrap cursor-pointer ${
            cat === 'all' ? 'bg-[var(--blue)] text-white' : 'estm-card text-[var(--ink-2)]'
          }`}
        >
          Tout
        </button>
        {Object.entries(JOURNAL_CATS).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => setCat(k)}
            className={`min-h-[36px] shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-bold whitespace-nowrap cursor-pointer ${
              cat === k ? 'bg-[var(--blue)] text-white' : 'estm-card text-[var(--ink-2)]'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="estm-card h-48 animate-pulse" />
      ) : visible.length === 0 ? (
        <EmptyState icon={<Newspaper className="h-6 w-6" />} title="Aucun article dans cette rubrique" />
      ) : (
        <div className="space-y-4">
          {visible.map((p) => (
            <article key={p.id} className="estm-card min-w-0 p-4 sm:p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="inline-block rounded-lg bg-[var(--blue-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--blue)]">
                    {JOURNAL_CATS[p.category]}
                  </span>
                  <h2 className="mt-1.5 font-display text-lg sm:text-xl font-bold text-[var(--ink)] break-words">{p.title}</h2>
                  <p className="text-xs text-[var(--ink-3)]">
                    {p.author_name} · {ago(p.created_at)}
                  </p>
                </div>
                {(me.role === 'admin' || p.author_id === me.id) && (
                  <button
                    type="button"
                    onClick={async () => {
                      const prev = items;
                      setItems((cur) => cur.filter((x) => x.id !== p.id));
                      try {
                        await apiFetch(`/api/journal/${p.id}`, { method: 'DELETE' });
                      } catch (ex) {
                        setItems(prev);
                        onToast((ex as Error).message, 'err');
                      }
                    }}
                    className="shrink-0 p-1 text-[var(--bad)] cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
              {p.body && <MarkdownBody text={p.body} />}
              <FileAttachments files={p.files} />
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

const FIG_CATS: Record<FigureItem['category'], string> = {
  prof: 'Professeurs',
  admin: 'Administration',
  alumni: 'Alumni',
};

export function FiguresPage({
  bootstrap,
  onToast,
}: {
  bootstrap: AppBootstrap;
  onToast: (msg: string, type?: 'ok' | 'err') => void;
}) {
  const [items, setItems] = useState<FigureItem[]>([]);
  const [cat, setCat] = useState<string>('all');
  const [activeIdx, setActiveIdx] = useState(0);
  const [loading, setLoading] = useState(true);
  const [showNew, setShowNew] = useState(false);

  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [category, setCategory] = useState<FigureItem['category']>('prof');
  const [quote, setQuote] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ items: FigureItem[] }>('/api/figures');
      setItems(res.items);
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const me = bootstrap.user!;
  const canManage = me.role === 'admin' || (me.role === 'staff' && me.staff_ok === 1);

  const filtered = cat === 'all' ? items : items.filter((f) => f.category === cat);
  const safeIdx = filtered.length > 0 ? activeIdx % filtered.length : 0;
  const active = filtered[safeIdx] || null;

  const publish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!photo) {
      onToast('Photo requise.', 'err');
      return;
    }
    setSaving(true);
    try {
      const photoPayload = await imageFileToUploadPayload(photo);
      await apiFetch('/api/figures', {
        method: 'POST',
        body: { name, role, category, quote, photo: photoPayload },
      });
      setShowNew(false);
      setName('');
      setRole('');
      setQuote('');
      setPhoto(null);
      onToast('Figure publiée.');
      await load();
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-[var(--ink)]">Figures ESTM</h1>
          <p className="text-sm text-[var(--ink-2)]">Professeurs, administration et alumni qui inspirent l’école.</p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => setShowNew((v) => !v)}
            className="estm-btn-primary inline-flex items-center gap-1.5 px-4 py-2.5 text-sm cursor-pointer"
          >
            <Plus className="h-4 w-4" /> Ajouter un portrait
          </button>
        )}
      </div>

      {showNew && (
        <form onSubmit={publish} className="estm-card p-5 space-y-3.5">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-bold">Nom complet</label>
              <input className="estm-input" required value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">Fonction / Promo</label>
              <input className="estm-input" value={role} onChange={(e) => setRole(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">Catégorie</label>
              <select
                className="estm-input"
                value={category}
                onChange={(e) => setCategory(e.target.value as FigureItem['category'])}
              >
                {Object.entries(FIG_CATS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <textarea
            className="estm-input min-h-[70px]"
            value={quote}
            onChange={(e) => setQuote(e.target.value)}
            placeholder="Citation ou message aux étudiants..."
          />
          <div>
            <label className="mb-1 block text-xs font-bold">Portrait (image)</label>
            <input
              type="file"
              accept="image/*"
              required
              onChange={(e) => setPhoto(e.target.files?.[0] || null)}
              className="max-w-full text-xs"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNew(false)}
              className="rounded-xl border border-[var(--line-2)] px-4 py-2 text-sm font-semibold cursor-pointer"
            >
              Annuler
            </button>
            <button type="submit" disabled={saving} className="estm-btn-primary px-5 py-2 text-sm cursor-pointer">
              {saving ? 'Enregistrement...' : 'Publier'}
            </button>
          </div>
        </form>
      )}

      <div className="estm-no-scrollbar flex gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible">
        <button
          type="button"
          onClick={() => {
            setCat('all');
            setActiveIdx(0);
          }}
          className={`min-h-[36px] shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-bold whitespace-nowrap cursor-pointer ${
            cat === 'all' ? 'bg-[var(--blue)] text-white' : 'estm-card text-[var(--ink-2)]'
          }`}
        >
          Tous
        </button>
        {Object.entries(FIG_CATS).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => {
              setCat(k);
              setActiveIdx(0);
            }}
            className={`min-h-[36px] shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-bold whitespace-nowrap cursor-pointer ${
              cat === k ? 'bg-[var(--blue)] text-white' : 'estm-card text-[var(--ink-2)]'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="estm-card h-64 animate-pulse" />
      ) : !active ? (
        <EmptyState
          icon={<Award className="h-6 w-6" />}
          title="Aucun portrait publié"
          hint="Les portraits des professeurs, membres de l’administration et alumni apparaîtront ici."
        />
      ) : (
        <div className="space-y-4">
          <div className="estm-card p-4 sm:p-6 grid gap-5 sm:gap-6 md:grid-cols-12 items-center">
            <div className="md:col-span-5 flex justify-center">
              {active.photo_id ? (
                <img
                  src={`/api/files/${active.photo_id}`}
                  alt={active.name}
                  className="h-60 w-48 min-[400px]:h-72 min-[400px]:w-60 max-w-full rounded-2xl object-cover border border-[var(--line)] shadow-md"
                />
              ) : (
                <div className="h-60 w-48 min-[400px]:h-72 min-[400px]:w-60 max-w-full rounded-2xl bg-[var(--paper-2)]" />
              )}
            </div>
            <div className="md:col-span-7 min-w-0 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-lg bg-[var(--gold-soft)] px-2.5 py-1 text-xs font-bold text-[var(--s7)]">
                  {FIG_CATS[active.category]}
                </span>
                {(me.role === 'admin' || active.author_id === me.id) && (
                  <button
                    type="button"
                    onClick={async () => {
                      const prev = items;
                      setItems((cur) => cur.filter((x) => x.id !== active.id));
                      try {
                        await apiFetch(`/api/figures/${active.id}`, { method: 'DELETE' });
                      } catch (ex) {
                        setItems(prev);
                        onToast((ex as Error).message, 'err');
                      }
                    }}
                    className="shrink-0 p-1 text-[var(--bad)] cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
              <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[var(--ink)] break-words">{active.name}</h2>
              {active.role && <p className="text-sm font-semibold text-[var(--blue)]">{active.role}</p>}
              {active.quote && (
                <blockquote className="rounded-xl bg-[var(--paper-2)] p-3.5 sm:p-4 text-sm italic text-[var(--ink-2)] break-words">
                  « {active.quote} »
                </blockquote>
              )}

              {filtered.length > 1 && (
                <div className="flex items-center gap-3 pt-2">
                  <button
                    type="button"
                    aria-label="Portrait précédent"
                    onClick={() => setActiveIdx((i) => (i - 1 + filtered.length) % filtered.length)}
                    className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-[var(--line-2)] p-2 hover:bg-[var(--paper-2)] cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="font-mono text-xs font-semibold text-[var(--ink-3)] tabular-nums">
                    {safeIdx + 1} / {filtered.length}
                  </span>
                  <button
                    type="button"
                    aria-label="Portrait suivant"
                    onClick={() => setActiveIdx((i) => (i + 1) % filtered.length)}
                    className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-[var(--line-2)] p-2 hover:bg-[var(--paper-2)] cursor-pointer"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
          </div>

          {filtered.length > 1 && (
            <div className="grid grid-cols-2 min-[420px]:grid-cols-3 gap-2.5 sm:grid-cols-4 md:grid-cols-6">
              {filtered.map((fig, idx) => (
                <button
                  key={fig.id}
                  type="button"
                  onClick={() => setActiveIdx(idx)}
                  className={`estm-card min-w-0 p-2 text-left cursor-pointer transition-all ${
                    idx === safeIdx ? 'ring-2 ring-[var(--blue)]' : 'opacity-75 hover:opacity-100'
                  }`}
                >
                  {fig.photo_id && (
                    <img
                      src={`/api/files/${fig.photo_id}`}
                      alt={fig.name}
                      className="h-24 w-full rounded-lg object-cover"
                    />
                  )}
                  <div className="mt-1.5 text-xs font-bold truncate">{fig.name}</div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
