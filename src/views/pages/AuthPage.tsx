import { ArrowLeft, Eye, EyeOff, KeyRound, Mail, Moon, ShieldCheck, Sun, UserPlus } from 'lucide-react';
import { useAuthController } from '../../controllers/useAuthController';
import { DESK_LABELS } from '../../models/apiClient';
import type { AppBootstrap, DeskType } from '../../models/types';
import { PWAInstallButton } from '../components/PWAInstallButton';

export function AuthPage({
  bootstrap,
  theme,
  onToggleTheme,
  onSuccess,
  onToast,
}: {
  bootstrap: AppBootstrap;
  theme: 'light' | 'dark' | 'auto';
  onToggleTheme: () => void;
  onSuccess: (nextBootstrap?: AppBootstrap) => Promise<void>;
  onToast: (msg: string, type?: 'ok' | 'err') => void;
}) {
  const auth = useAuthController({ bootstrap, onSuccess, onToast });

  return (
    <div className="min-h-[100dvh] flex flex-col justify-between px-3.5 py-4 sm:px-6 sm:py-5 md:px-8">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-end gap-3">
        <div className="flex items-center gap-2">
          <PWAInstallButton compact />
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Changer de thème"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--line-2)] bg-[var(--paper)] text-[var(--ink-2)] hover:text-[var(--blue)] transition-colors cursor-pointer"
            title={`Thème : ${theme}`}
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </header>

      <main className="mx-auto my-4 sm:my-6 grid w-full max-w-6xl items-center gap-6 lg:gap-8 lg:grid-cols-12">
        {/* Left animated portrait stage */}
        <section className="lg:col-span-6 min-w-0 space-y-4 sm:space-y-5">
          <div>
            <span className="inline-block rounded-lg bg-[var(--blue-soft)] px-2.5 py-1 text-xs font-bold text-[var(--blue)]">
              Campus numérique ESTM
            </span>
            <h1 className="mt-2.5 sm:mt-3 font-display text-3xl min-[400px]:text-4xl font-extrabold tracking-tight text-[var(--ink)] sm:text-5xl">
              ESTM Entraide
            </h1>
            <p className="mt-2 sm:mt-2.5 max-w-xl text-sm sm:text-base leading-relaxed text-[var(--ink-2)]">
              Un espace pour poser tes questions, partager les ressources, monter des groupes de travail, joindre le
              Guichet et participer aux votes étudiants.
            </p>
          </div>

          <div
            ref={auth.stageRef}
            onPointerMove={auth.handleStageMove}
            onPointerLeave={auth.handleStageLeave}
            className="estm-stage px-2.5 pt-14 sm:px-6 sm:pt-16"
          >
            <div className="estm-stage-aurora" aria-hidden="true" />
            <div className="estm-stage-sweep" aria-hidden="true" />

            <div className="estm-orbit estm-orbit-3" aria-hidden="true">
              <span className="estm-orbit-dot" />
            </div>
            <div className="estm-orbit estm-orbit-1" aria-hidden="true">
              <span className="estm-orbit-dot" />
            </div>
            <div className="estm-orbit estm-orbit-2" aria-hidden="true">
              <span className="estm-orbit-dot" />
            </div>

            <span className="estm-spk" style={{ top: '22%', left: '12%', animationDelay: '0s' }} aria-hidden="true" />
            <span className="estm-spk" style={{ top: '28%', right: '11%', animationDelay: '0.9s', width: 10, height: 10 }} aria-hidden="true" />
            <span className="estm-spk" style={{ top: '52%', left: '49%', animationDelay: '1.6s', width: 14, height: 14 }} aria-hidden="true" />
            <span className="estm-spk" style={{ bottom: '24%', left: '7%', animationDelay: '2.2s', width: 9, height: 9 }} aria-hidden="true" />
            <span className="estm-spk" style={{ bottom: '28%', right: '8%', animationDelay: '1.2s', width: 11, height: 11 }} aria-hidden="true" />

            <div className="absolute inset-x-3 top-3 z-20 flex items-center justify-between gap-2">
              <div className="rounded-xl bg-white/95 px-2 sm:px-2.5 py-1 sm:py-1.5 shadow-sm backdrop-blur-xs shrink-0">
                <img src="/assets/aistudio/estm-logo_6eb15306.webp" alt="ESTM" className="h-4 sm:h-5 w-auto" />
              </div>
              <div className="rounded-lg bg-white/15 border border-white/20 px-2 sm:px-2.5 py-1 text-[10px] sm:text-[11px] font-semibold text-white backdrop-blur-xs truncate max-w-[175px] sm:max-w-none">
                {bootstrap.promotions.length} promotions actives
              </div>
            </div>

            <div className="estm-stage-crew">
              <div className="estm-hero-slot w-[46%] max-w-[235px]">
                <div className="estm-halo estm-halo-boy" aria-hidden="true" />
                <div className="estm-aura-ring" aria-hidden="true" />
                <div className="estm-floor-glow" aria-hidden="true" />
                <img
                  src="/assets/garcon-cutout.png"
                  alt="Étudiant ESTM"
                  referrerPolicy="no-referrer"
                  className="estm-fig estm-fig-boy h-48 min-[400px]:h-56 sm:h-72 w-auto object-contain select-none"
                />
              </div>
              <div className="estm-hero-slot w-[46%] max-w-[235px]">
                <div className="estm-halo estm-halo-girl" aria-hidden="true" />
                <div className="estm-aura-ring estm-aura-ring-girl" aria-hidden="true" />
                <div className="estm-floor-glow" aria-hidden="true" />
                <img
                  src="/assets/fille-cutout.png"
                  alt="Étudiante ESTM"
                  referrerPolicy="no-referrer"
                  className="estm-fig estm-fig-girl h-48 min-[400px]:h-56 sm:h-72 w-auto object-contain select-none"
                />
              </div>
            </div>
          </div>

          <div className="hidden sm:flex flex-wrap items-center gap-2 pt-1">
            {bootstrap.promotions.slice(0, 8).map((p) => (
              <div
                key={p.code}
                className="flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--paper)] px-2.5 py-1.5"
              >
                {p.logo && (
                  <img
                    src={p.logo}
                    alt={p.name}
                    className="h-5 w-5 rounded-md object-cover"
                    referrerPolicy="no-referrer"
                  />
                )}
                <span className="text-[11px] font-semibold text-[var(--ink-2)]">{p.name}</span>
              </div>
            ))}
          </div>
        </section>

        {/* Right card: First-Run Clean Install OR Auth Modes */}
        <section className="lg:col-span-6 min-w-0">
          <div className="estm-card p-4 min-[400px]:p-6 sm:p-7 shadow-lg">
            {!bootstrap.installed ? (
              <div className="space-y-4">
                <div className="flex items-center gap-2.5 text-[var(--blue)]">
                  <ShieldCheck className="h-5 w-5" />
                  <h2 className="font-display text-xl font-bold text-[var(--ink)]">
                    Initialiser la plateforme ESTM
                  </h2>
                </div>

                <div className="rounded-xl border border-[var(--line)] bg-[var(--blue-soft)]/50 px-3.5 py-2.5 text-xs text-[var(--ink-2)]">
                  Base vierge prête à l’emploi : les {bootstrap.promotions.length} promotions, filières, matières et la
                  FAQ officielle sont déjà structurées. Crée simplement le compte administrateur principal.
                </div>

                {bootstrap.persistent_storage_configured === false && (
                  <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200 space-y-1">
                    <div className="font-bold text-amber-700 dark:text-amber-300">
                      Base PostgreSQL (Neon) non configurée sur cet environnement Vercel
                    </div>
                    <p>
                      Connecte <strong>Neon (PostgreSQL)</strong> depuis Vercel Storage (variables{' '}
                      <code>DATABASE_URL</code> / <code>POSTGRES_URL</code>) pour Production et Preview, puis relance un
                      redéploiement afin de conserver les données.
                    </p>
                  </div>
                )}

                {auth.err && (
                  <div className="rounded-xl bg-[var(--bad-soft)] p-3 text-xs font-semibold text-[var(--bad)]">{auth.err}</div>
                )}

                <form onSubmit={auth.handleInstall} noValidate className="space-y-4">
                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-[var(--ink)]">Nom complet</label>
                    <input
                      className="estm-input"
                      required
                      value={auth.instName}
                      onChange={(e) => auth.setInstName(e.target.value)}
                      placeholder="Ex. Administrateur ESTM"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-[var(--ink)]">Adresse e-mail admin</label>
                    <input
                      className="estm-input"
                      type="email"
                      required
                      value={auth.instEmail}
                      onChange={(e) => auth.setInstEmail(e.target.value)}
                      placeholder="admin@gmail.com"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-[var(--ink)]">
                      Identifiant Kairos <span className="text-[11px] font-normal text-[var(--ink-3)]">(facultatif)</span>
                    </label>
                    <input
                      className="estm-input font-mono"
                      type="text"
                      value={auth.instKairosId}
                      onChange={(e) => auth.setInstKairosId(e.target.value)}
                      placeholder="Ex. 3505185"
                      autoComplete="off"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-[var(--ink)]">
                      Mot de passe (8 caractères min.)
                    </label>
                    <input
                      className="estm-input"
                      type="password"
                      required
                      value={auth.instPw}
                      onChange={(e) => auth.setInstPw(e.target.value)}
                      placeholder="••••••••"
                    />
                  </div>
                  <button type="submit" disabled={auth.busy} className="estm-btn-primary w-full py-3 text-sm cursor-pointer">
                    {auth.busy ? 'Installation...' : "Installer et ouvrir l'espace admin"}
                  </button>
                </form>
              </div>
            ) : auth.mode === 'login' ? (
              <form onSubmit={auth.handleLogin} noValidate className="space-y-4">
                <div>
                  <h2 className="font-display text-2xl font-bold text-[var(--ink)]">Connexion</h2>
                  <p className="text-xs text-[var(--ink-3)]">Accède à ton espace ESTM Entraide</p>
                </div>

                {auth.info && (
                  <div className="rounded-xl bg-[var(--ok-soft)] p-3 text-xs font-semibold text-[var(--ok)]">{auth.info}</div>
                )}

                {auth.err && (
                  <div className="rounded-xl bg-[var(--bad-soft)] p-3 text-xs font-semibold text-[var(--bad)]">{auth.err}</div>
                )}

                <div>
                  <label className="mb-1.5 block text-xs font-bold text-[var(--ink)]">
                    Adresse e-mail <span className="text-[var(--bad)]">*</span>
                  </label>
                  <input
                    className="estm-input"
                    type="email"
                    required
                    value={auth.email}
                    onChange={(e) => auth.setEmail(e.target.value)}
                    placeholder="prenom.nom@exemple.com"
                    autoComplete="email"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-bold text-[var(--ink)]">
                    Identifiant Kairos <span className="text-[11px] font-normal text-[var(--ink-3)]">(requis pour les étudiants)</span>
                  </label>
                  <input
                    className="estm-input font-mono"
                    type="text"
                    value={auth.loginKairosId}
                    onChange={(e) => auth.setLoginKairosId(e.target.value)}
                    placeholder="Ex. 202401234"
                    autoComplete="off"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-bold text-[var(--ink)]">
                    Mot de passe <span className="text-[var(--bad)]">*</span>
                  </label>
                  <div className="relative">
                    <input
                      className="estm-input pr-10"
                      type={auth.showPw ? 'text' : 'password'}
                      required
                      value={auth.password}
                      onChange={(e) => auth.setPassword(e.target.value)}
                      autoComplete="current-password"
                    />
                    <button
                      type="button"
                      onClick={() => auth.setShowPw((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--ink-3)] hover:text-[var(--ink)] cursor-pointer"
                    >
                      {auth.showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <label className="flex min-h-[36px] items-center gap-2 font-medium text-[var(--ink-2)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={auth.remember}
                      onChange={(e) => auth.setRemember(e.target.checked)}
                      className="h-4 w-4 rounded accent-[var(--blue)]"
                    />
                    <span>Rester connecté</span>
                  </label>

                  <button
                    type="button"
                    onClick={() => {
                      auth.setErr('');
                      auth.setInfo('');
                      auth.setMode('forgot');
                    }}
                    className="font-semibold text-[var(--blue)] hover:underline underline-offset-2 cursor-pointer"
                  >
                    Mot de passe oublié ?
                  </button>
                </div>

                <div className="flex flex-wrap gap-2.5 pt-1">
                  <button
                    type="submit"
                    disabled={auth.busy}
                    className="estm-btn-primary min-h-[44px] flex-1 min-[380px]:flex-initial px-6 py-2.5 text-sm whitespace-nowrap cursor-pointer"
                  >
                    {auth.busy ? 'Connexion...' : 'Se connecter'}
                  </button>
                  {bootstrap.signup_open && (
                    <button
                      type="button"
                      onClick={() => {
                        auth.setErr('');
                        auth.setInfo('');
                        auth.setMode('register');
                      }}
                      className="inline-flex min-h-[44px] flex-1 min-[380px]:flex-initial items-center justify-center gap-1.5 rounded-xl border border-[var(--line-2)] px-5 py-2.5 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--paper-2)] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <UserPlus className="h-4 w-4" />
                      <span>Créer mon compte</span>
                    </button>
                  )}
                </div>
              </form>
            ) : auth.mode === 'register' ? (
              auth.regStep === 'form' ? (
                <form onSubmit={auth.handleRegisterRequestCode} noValidate className="space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-xl font-bold text-[var(--ink)]">Créer mon compte</h2>
                      <p className="text-xs text-[var(--ink-3)]">Rejoins ta promotion ou un pôle administratif</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        auth.setErr('');
                        auth.setInfo('');
                        auth.setRegStep('form');
                        auth.setMode('login');
                      }}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--blue)] whitespace-nowrap cursor-pointer"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" /> Connexion
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2 rounded-xl bg-[var(--paper-2)] p-1">
                    <button
                      type="button"
                      onClick={() => {
                        auth.setErr('');
                        auth.setRegKind('student');
                      }}
                      className={`rounded-lg py-2 text-xs font-bold cursor-pointer transition-colors ${
                        auth.regKind === 'student' ? 'bg-[var(--paper)] text-[var(--blue)] shadow-xs' : 'text-[var(--ink-2)]'
                      }`}
                    >
                      Étudiant(e)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        auth.setErr('');
                        auth.setRegKind('staff');
                      }}
                      className={`rounded-lg py-2 text-xs font-bold cursor-pointer transition-colors ${
                        auth.regKind === 'staff' ? 'bg-[var(--paper)] text-[var(--blue)] shadow-xs' : 'text-[var(--ink-2)]'
                      }`}
                    >
                      Responsable (Pôle)
                    </button>
                  </div>

                  {auth.info && (
                    <div className="rounded-xl bg-[var(--ok-soft)] p-3 text-xs font-semibold text-[var(--ok)]">{auth.info}</div>
                  )}

                  {auth.err && (
                    <div className="rounded-xl bg-[var(--bad-soft)] p-3 text-xs font-semibold text-[var(--bad)]">{auth.err}</div>
                  )}

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-bold">Prénom & Nom</label>
                      <input
                        className="estm-input"
                        required
                        value={auth.regName}
                        onChange={(e) => auth.setRegName(e.target.value)}
                        placeholder="Ex. Awa Diop"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold">Adresse e-mail</label>
                      <input
                        className="estm-input"
                        type="email"
                        required
                        value={auth.regEmail}
                        onChange={(e) => auth.setRegEmail(e.target.value)}
                        placeholder="prenom.nom@exemple.com"
                      />
                    </div>
                  </div>

                  {auth.regKind === 'student' ? (
                    (() => {
                      const promoClasses = auth.selectedPromo?.classes || [];
                      return (
                        <div className="space-y-2.5">
                          <div>
                            <label className="mb-1 block text-xs font-bold">
                              Identifiant Kairos <span className="text-[var(--bad)]">*</span>
                            </label>
                            <input
                              className="estm-input font-mono"
                              required
                              value={auth.regKairosId}
                              onChange={(e) => auth.setRegKairosId(e.target.value)}
                              placeholder="Ex. 202401234"
                            />
                          </div>
                          <div className={`grid gap-3 ${promoClasses.length > 1 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
                            <div>
                              <label className="mb-1 block text-xs font-bold">Niveau</label>
                              <select
                                className="estm-input"
                                value={auth.regLevel}
                                onChange={(e) => {
                                  auth.setRegLevel(e.target.value);
                                  auth.setRegFiliere('');
                                  auth.setRegPromo('');
                                  auth.setRegKlass('');
                                }}
                              >
                                {auth.levelOptions.map(([lvl, label]) => (
                                  <option key={lvl} value={lvl}>
                                    {label}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="mb-1 block text-xs font-bold">Promotion / Filière</label>
                              <select
                                className="estm-input"
                                value={auth.selectedPromo?.code || ''}
                                onChange={(e) => {
                                  auth.setRegPromo(e.target.value);
                                  auth.setRegKlass('');
                                }}
                              >
                                {auth.matchingPromos.map((p) => (
                                  <option key={p.code} value={p.code}>
                                    {p.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                            {promoClasses.length > 1 && (
                              <div>
                                <label className="mb-1 block text-xs font-bold">Classe</label>
                                <select
                                  className="estm-input"
                                  value={promoClasses.includes(auth.regKlass) ? auth.regKlass : promoClasses[0]}
                                  onChange={(e) => auth.setRegKlass(e.target.value)}
                                >
                                  {promoClasses.map((cl) => (
                                    <option key={cl} value={cl}>
                                      Classe {cl}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}
                          </div>
                          <div className="rounded-xl bg-[var(--paper-2)] px-3 py-2 text-[11px] font-medium text-[var(--ink-2)]">
                            {promoClasses.length > 1
                              ? 'Renseigne l’identifiant Kairos, l’adresse e-mail et la classe enregistrés par l’administration.'
                              : 'Renseigne l’identifiant Kairos et l’adresse e-mail enregistrés par l’administration.'}
                          </div>
                        </div>
                      );
                    })()
                  ) : (
                    <div>
                      <label className="mb-1 block text-xs font-bold">Pôle administratif</label>
                      <select
                        className="estm-input"
                        value={auth.regDesk}
                        onChange={(e) => auth.setRegDesk(e.target.value as DeskType)}
                      >
                        {Object.entries(DESK_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                      <p className="mt-1 text-[11px] text-[var(--ink-3)]">
                        Les responsables (Accueil & orientation, Communication) attendent ensuite la validation de l’administrateur.
                      </p>
                    </div>
                  )}

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-bold">Mot de passe (8 car. min, lettre + chiffre)</label>
                      <input
                        className="estm-input"
                        type="password"
                        required
                        value={auth.regPw}
                        onChange={(e) => auth.setRegPw(e.target.value)}
                        placeholder="••••••••"
                      />
                    </div>
                    {bootstrap.signup_code_required && (
                      <div>
                        <label className="mb-1 block text-xs font-bold">Code d’inscription</label>
                        <input
                          className="estm-input"
                          required
                          value={auth.regSignupCode}
                          onChange={(e) => auth.setRegSignupCode(e.target.value)}
                          placeholder="Code donné par l'école"
                        />
                      </div>
                    )}
                  </div>

                  {bootstrap.smtp_enabled ? (
                    <p className="text-[11px] text-[var(--ink-3)]">
                      Un code de vérification à 6 chiffres sera envoyé automatiquement à ton adresse e-mail.
                    </p>
                  ) : (
                    <p className="text-[11px] text-[var(--ink-3)]">
                      Le système vérifie tes informations auprès de ta classe, puis ton compte sera activé après validation de l’administrateur.
                    </p>
                  )}

                  <button type="submit" disabled={auth.busy} className="estm-btn-primary w-full py-2.5 text-sm cursor-pointer">
                    {auth.busy
                      ? bootstrap.smtp_enabled
                        ? 'Envoi du code...'
                        : 'Vérification...'
                      : "S'inscrire"}
                  </button>
                </form>
              ) : (
                <form onSubmit={auth.handleRegister} noValidate className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="flex items-center gap-2 font-display text-xl font-bold text-[var(--ink)]">
                        <Mail className="h-5 w-5 text-[var(--blue)]" /> Vérifier ton e-mail
                      </h2>
                      <p className="text-xs text-[var(--ink-3)]">Étape 2 sur 2 · Finalisation de l’inscription</p>
                    </div>
                    <button
                      type="button"
                      onClick={auth.handleRegisterBackToEdit}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--blue)] cursor-pointer"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" /> Modifier
                    </button>
                  </div>

                  {auth.info && (
                    <div className="rounded-xl bg-[var(--ok-soft)] p-3 text-xs font-semibold text-[var(--ok)]">{auth.info}</div>
                  )}

                  {auth.err && (
                    <div className="rounded-xl bg-[var(--bad-soft)] p-3 text-xs font-semibold text-[var(--bad)]">{auth.err}</div>
                  )}

                  <div className="rounded-xl border border-[var(--line)] bg-[var(--paper-2)] p-3 text-xs text-[var(--ink-2)]">
                    Adresse à confirmer :{' '}
                    <span className="font-bold text-[var(--ink)]">{auth.regEmail.trim().toLowerCase()}</span>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-[var(--ink)]">
                      Code de vérification à 6 chiffres
                    </label>
                    <input
                      className="estm-input text-center font-mono text-lg sm:text-xl font-bold tracking-[0.25em] sm:tracking-[0.35em]"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      required
                      value={auth.regVerificationCode}
                      onChange={(e) => auth.setRegVerificationCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="••••••"
                    />
                    <p className="mt-1.5 text-[11px] text-[var(--ink-3)]">
                      Vérifie aussi le dossier Courrier indésirable / Spam de ta boîte e-mail. Ce code expire dans
                      15 minutes.
                    </p>
                  </div>

                  <button type="submit" disabled={auth.busy} className="estm-btn-primary w-full py-2.5 text-sm cursor-pointer">
                    {auth.busy ? 'Finalisation...' : 'Finaliser mon inscription'}
                  </button>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                    <button
                      type="button"
                      disabled={auth.busy || auth.regResendCooldown > 0}
                      onClick={auth.handleRegisterResend}
                      className="font-semibold text-[var(--blue)] underline underline-offset-2 cursor-pointer disabled:opacity-50 disabled:no-underline disabled:cursor-not-allowed"
                    >
                      {auth.regResendCooldown > 0
                        ? `Renvoyer le code (${auth.regResendCooldown} s)`
                        : 'Renvoyer un nouveau code'}
                    </button>
                    <button
                      type="button"
                      onClick={auth.handleRegisterBackToEdit}
                      className="font-semibold text-[var(--ink-2)] hover:text-[var(--ink)] cursor-pointer"
                    >
                      Changer d’adresse e-mail
                    </button>
                  </div>
                </form>
              )
            ) : auth.mode === 'forgot' ? (
              <form onSubmit={auth.handleForgot} noValidate className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 font-display text-xl font-bold">
                    <KeyRound className="h-5 w-5 text-[var(--blue)] shrink-0" /> Mot de passe oublié
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      auth.setErr('');
                      auth.setInfo('');
                      auth.setMode('login');
                    }}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--blue)] whitespace-nowrap cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" /> Retour
                  </button>
                </div>
                <p className="text-sm leading-relaxed text-[var(--ink-2)]">
                  Indique ton adresse e-mail. Un code de réinitialisation à 6 chiffres te sera envoyé automatiquement, et
                  l’administrateur recevra une notification pour t’assister en cas de besoin.
                </p>
                {auth.err && (
                  <div className="rounded-xl bg-[var(--bad-soft)] p-3 text-xs font-semibold text-[var(--bad)]">{auth.err}</div>
                )}
                <input
                  className="estm-input"
                  type="email"
                  required
                  value={auth.forgotEmail}
                  onChange={(e) => auth.setForgotEmail(e.target.value)}
                  placeholder="prenom.nom@exemple.com"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="submit"
                    disabled={auth.busy}
                    className="estm-btn-primary min-h-[44px] flex-1 min-[380px]:flex-initial px-5 py-2.5 text-sm whitespace-nowrap cursor-pointer"
                  >
                    {auth.busy ? 'Envoi en cours...' : 'Recevoir mon code'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      auth.setErr('');
                      auth.setMode('reset');
                    }}
                    className="min-h-[44px] flex-1 min-[380px]:flex-initial rounded-xl border border-[var(--line-2)] px-4 py-2.5 text-sm font-semibold hover:bg-[var(--paper-2)] whitespace-nowrap cursor-pointer"
                  >
                    J’ai déjà un code
                  </button>
                </div>
              </form>
            ) : auth.mode === 'reset' ? (
              <form onSubmit={auth.handleReset} noValidate className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-xl font-bold">Réinitialiser le mot de passe</h2>
                  <button
                    type="button"
                    onClick={() => {
                      auth.setErr('');
                      auth.setInfo('');
                      auth.setMode('login');
                    }}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--blue)] cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" /> Retour
                  </button>
                </div>
                {auth.info && (
                  <div className="rounded-xl bg-[var(--ok-soft)] p-3 text-xs font-semibold text-[var(--ok)]">{auth.info}</div>
                )}
                {auth.err && (
                  <div className="rounded-xl bg-[var(--bad-soft)] p-3 text-xs font-semibold text-[var(--bad)]">{auth.err}</div>
                )}
                <div>
                  <label className="mb-1 block text-xs font-bold">Adresse e-mail du compte</label>
                  <input
                    className="estm-input"
                    type="email"
                    required
                    value={auth.forgotEmail}
                    onChange={(e) => auth.setForgotEmail(e.target.value)}
                    placeholder="prenom.nom@exemple.com"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold">Code à 6 chiffres reçu</label>
                  <input
                    className="estm-input text-center font-mono text-lg font-bold tracking-[0.3em]"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={auth.resetCode}
                    onChange={(e) => auth.setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="••••••"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold">Nouveau mot de passe (8 caractères min.)</label>
                  <input
                    className="estm-input"
                    type="password"
                    required
                    value={auth.resetPw}
                    onChange={(e) => auth.setResetPw(e.target.value)}
                    placeholder="Lettre + chiffre requis"
                  />
                </div>
                <button type="submit" disabled={auth.busy} className="estm-btn-primary w-full py-2.5 text-sm cursor-pointer">
                  {auth.busy ? 'Validation...' : 'Enregistrer le mot de passe'}
                </button>
              </form>
            ) : (
              <form onSubmit={auth.handleEmailUpdate} noValidate className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-2 font-display text-xl font-bold">
                    <Mail className="h-5 w-5 text-[var(--blue)]" /> Mettre à jour mon e-mail
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      auth.setErr('');
                      auth.setInfo('');
                      auth.setEmailPw('');
                      auth.setMode('login');
                    }}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--blue)] cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" /> Retour
                  </button>
                </div>
                {auth.info && (
                  <div className="rounded-xl bg-[var(--blue-soft)] p-3 text-xs font-semibold text-[var(--blue)]">{auth.info}</div>
                )}
                {auth.err && (
                  <div className="rounded-xl bg-[var(--bad-soft)] p-3 text-xs font-semibold text-[var(--bad)]">{auth.err}</div>
                )}
                <div>
                  <label className="mb-1 block text-xs font-bold">Ancienne adresse</label>
                  <input className="estm-input opacity-75" type="email" value={auth.oldEmail} disabled />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold">Nouvelle adresse e-mail</label>
                  <input
                    className="estm-input"
                    type="email"
                    required
                    value={auth.newEmail}
                    onChange={(e) => auth.setNewEmail(e.target.value)}
                    placeholder="prenom.nom@exemple.com"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold">Confirme l’adresse e-mail</label>
                  <input
                    className="estm-input"
                    type="email"
                    required
                    value={auth.confirmEmail}
                    onChange={(e) => auth.setConfirmEmail(e.target.value)}
                    placeholder="prenom.nom@exemple.com"
                  />
                </div>
                <button type="submit" disabled={auth.busy} className="estm-btn-primary w-full py-2.5 text-sm cursor-pointer">
                  {auth.busy ? 'Mise à jour...' : 'Valider et me connecter'}
                </button>
              </form>
            )}
          </div>
        </section>
      </main>

      <footer className="mx-auto w-full max-w-6xl px-2 pt-4 text-center text-[11px] sm:text-xs text-[var(--ink-3)]">
        ESTM Entraide · École Supérieure de Technologies et de Management — Dakar
      </footer>
    </div>
  );
}
