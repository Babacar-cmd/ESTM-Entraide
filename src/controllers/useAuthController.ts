import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, apiFetch } from '../models/apiClient';
import type { AppBootstrap, DeskType } from '../models/types';

export type AuthMode = 'login' | 'register' | 'forgot' | 'reset' | 'email';

export function useAuthController({
  bootstrap,
  onSuccess,
  onToast,
}: {
  bootstrap: AppBootstrap;
  onSuccess: (nextBootstrap?: AppBootstrap) => Promise<void>;
  onToast: (msg: string, type?: 'ok' | 'err') => void;
}) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');
  const [showPw, setShowPw] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);

  // Install state (clean DB setup)
  const [instName, setInstName] = useState('');
  const [instEmail, setInstEmail] = useState('');
  const [instKairosId, setInstKairosId] = useState('');
  const [instPw, setInstPw] = useState('');

  // Login state
  const [email, setEmail] = useState('');
  const [loginKairosId, setLoginKairosId] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);

  // Register state
  const [regKind, setRegKind] = useState<'student' | 'staff'>('student');
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regKairosId, setRegKairosId] = useState('');
  const [regPw, setRegPw] = useState('');
  const [regSignupCode, setRegSignupCode] = useState('');
  const [regLevel, setRegLevel] = useState(bootstrap.promotions[0]?.level || 'L1');
  const [regFiliere, setRegFiliere] = useState('');
  const [regPromo, setRegPromo] = useState('');
  const [regKlass, setRegKlass] = useState('');
  const [regDesk, setRegDesk] = useState<DeskType>('accueil');
  const [regStep, setRegStep] = useState<'form' | 'verify'>('form');
  const [regVerificationCode, setRegVerificationCode] = useState('');
  const [regResendCooldown, setRegResendCooldown] = useState(0);

  // Forgot / Reset / Email update
  const [forgotEmail, setForgotEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [resetPw, setResetPw] = useState('');
  const [oldEmail, setOldEmail] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [confirmEmail, setConfirmEmail] = useState('');
  const [emailPw, setEmailPw] = useState('');

  useEffect(() => {
    if (regResendCooldown <= 0) return;
    const t = window.setTimeout(() => setRegResendCooldown((v) => Math.max(0, v - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [regResendCooldown]);

  const levelOptions = useMemo(() => {
    const map = new Map<string, string>();
    const labels: Record<string, string> = {
      L1: 'Licence 1',
      L2: 'Licence 2',
      L3: 'Licence 3',
      M1: 'Master 1',
      M2: 'Master 2',
    };
    for (const p of bootstrap.promotions) {
      if (!map.has(p.level)) map.set(p.level, labels[p.level] || p.level);
    }
    return Array.from(map.entries());
  }, [bootstrap.promotions]);

  const matchingPromos = useMemo(() => {
    return bootstrap.promotions.filter(
      (p) => p.level === regLevel && (!regFiliere || p.filiere === regFiliere)
    );
  }, [bootstrap.promotions, regLevel, regFiliere]);

  const selectedPromo = useMemo(() => {
    return (
      bootstrap.promotions.find((p) => p.code === regPromo) ||
      matchingPromos[0] ||
      bootstrap.promotions[0]
    );
  }, [bootstrap.promotions, regPromo, matchingPromos]);

  const handleStageMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const ry = ((px - 0.5) * 14).toFixed(2);
    const rx = ((0.5 - py) * 10).toFixed(2);
    el.style.setProperty('--rx', `${rx}deg`);
    el.style.setProperty('--ry', `${ry}deg`);
    el.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`);
    el.style.setProperty('--my', `${(py * 100).toFixed(1)}%`);
  };

  const handleStageLeave = () => {
    const el = stageRef.current;
    if (!el) return;
    el.style.setProperty('--rx', '0deg');
    el.style.setProperty('--ry', '0deg');
    el.style.setProperty('--mx', '50%');
    el.style.setProperty('--my', '45%');
  };

  const BASIC_EMAIL_MSG = 'Veuillez saisir une adresse e-mail valide.';
  const GENERIC_LOGIN_MSG = 'Identifiants invalides. Vérifie tes informations et réessaie.';
  const GENERIC_REGISTER_MSG =
    'Impossible de valider ton inscription avec ces informations. Vérifie ton adresse e-mail, ton identifiant Kairos et ta classe ou contacte l’administration.';

  const isBasicEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
  const isValidEmail = (v: string) => {
    const clean = v.trim().toLowerCase();
    if (!clean || clean.length > 120 || clean.includes('..')) return false;
    const at = clean.indexOf('@');
    if (at <= 0) return false;
    const local = clean.slice(0, at);
    const domain = clean.slice(at + 1);
    if ((domain === 'gmail.com' || domain === 'googlemail.com') && local.includes('+')) return false;
    return /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i.test(
      clean
    );
  };

  const handleInstall = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    if (!isBasicEmail(instEmail)) {
      setErr(BASIC_EMAIL_MSG);
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; bootstrap?: AppBootstrap }>('/api/install', {
        method: 'POST',
        body: { name: instName, email: instEmail, kairos_id: instKairosId, password: instPw },
      });
      onToast('Plateforme installée et administrateur créé.');
      await onSuccess(res.bootstrap);
    } catch (ex) {
      if (ex instanceof ApiError && ex.status === 409) {
        setMode('login');
        setErr('');
        setInfo('La plateforme est déjà installée. Connecte-toi avec tes identifiants.');
        await onSuccess({ ...bootstrap, installed: true });
        return;
      }
      setErr((ex as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setInfo('');
    if (!isBasicEmail(email) || !password) {
      setErr(GENERIC_LOGIN_MSG);
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        require_email_update?: boolean;
        email?: string;
        bootstrap?: AppBootstrap;
      }>('/api/auth/login', {
        method: 'POST',
        body: { email, kairos_id: loginKairosId, password, remember },
      });
      if (res.require_email_update) {
        setOldEmail(res.email || email);
        setEmailPw(password);
        setNewEmail('');
        setConfirmEmail('');
        setInfo('Mets à jour ton adresse e-mail avec une adresse valide.');
        setMode('email');
        return;
      }
      await onSuccess(res.bootstrap);
    } catch (ex) {
      setErr((ex as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const buildRegisterPayload = () => {
    const promoCode = selectedPromo?.code || '';
    const classes = selectedPromo?.classes || [];
    const klassVal =
      classes.length > 1 ? (classes.includes(regKlass) ? regKlass : classes[0]) : classes[0] || '';
    return {
      kind: regKind,
      name: regName,
      email: regEmail,
      kairos_id: regKairosId,
      password: regPw,
      signup_code: regSignupCode,
      promo: promoCode,
      klass: klassVal,
      desk: regDesk,
    };
  };

  const validateRegisterClientFields = (): string | null => {
    if (regName.trim().length < 2) {
      return 'Indique ton prénom et ton nom.';
    }
    if (regPw.length < 8 || !/[a-zA-Z]/.test(regPw) || !/[0-9]/.test(regPw)) {
      return 'Le mot de passe doit contenir au moins 8 caractères, dont une lettre et un chiffre.';
    }
    if (bootstrap.signup_code_required && !regSignupCode.trim()) {
      return "Code d'inscription requis.";
    }
    if (regKind === 'staff') {
      if (!isValidEmail(regEmail)) return BASIC_EMAIL_MSG;
      return null;
    }
    if (!isValidEmail(regEmail) || regKairosId.trim().length < 2) {
      return GENERIC_REGISTER_MSG;
    }
    return null;
  };

  const requestRegisterCode = async () => {
    setErr('');
    setInfo('');
    const fieldErr = validateRegisterClientFields();
    if (fieldErr) {
      setErr(fieldErr);
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; message?: string }>('/api/auth/register/send-code', {
        method: 'POST',
        body: buildRegisterPayload(),
      });
      setRegStep('verify');
      setRegVerificationCode('');
      setRegResendCooldown(60);
      setInfo(
        res.message ||
          `Un code à 6 chiffres vient d'être envoyé à ${regEmail.trim().toLowerCase()}. Saisis-le ci-dessous pour finaliser ton inscription.`
      );
      onToast('Code de vérification envoyé par e-mail.');
    } catch (ex) {
      setErr((ex as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleRegisterRequestCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setInfo('');

    const fieldErr = validateRegisterClientFields();
    if (fieldErr) {
      setErr(fieldErr);
      return;
    }

    if (bootstrap.smtp_enabled) {
      await requestRegisterCode();
      return;
    }

    setBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; bootstrap?: AppBootstrap }>('/api/auth/register', {
        method: 'POST',
        body: buildRegisterPayload(),
      });
      onToast(
        regKind === 'staff'
          ? 'Demande enregistrée. En attente de validation par l’administrateur.'
          : 'Compte créé ! En attente de validation par l’administration.'
      );
      await onSuccess(res.bootstrap);
    } catch (ex) {
      setErr((ex as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleRegisterResend = async () => {
    if (busy || regResendCooldown > 0) return;
    await requestRegisterCode();
  };

  const handleRegisterBackToEdit = () => {
    setErr('');
    setInfo('');
    setRegVerificationCode('');
    setRegStep('form');
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    const fieldErr = validateRegisterClientFields();
    if (fieldErr) {
      setErr(fieldErr);
      return;
    }
    const cleanCode = regVerificationCode.trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      setErr('Saisis le code de vérification à 6 chiffres reçu par e-mail.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; bootstrap?: AppBootstrap }>('/api/auth/register', {
        method: 'POST',
        body: {
          ...buildRegisterPayload(),
          verification_code: cleanCode,
        },
      });
      setRegStep('form');
      setRegVerificationCode('');
      onToast('Compte créé avec succès.');
      await onSuccess(res.bootstrap);
    } catch (ex) {
      setErr((ex as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setInfo('');
    if (!isBasicEmail(forgotEmail)) {
      setErr(BASIC_EMAIL_MSG);
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; mail_sent?: boolean; message: string }>('/api/auth/forgot', {
        method: 'POST',
        body: { email: forgotEmail },
      });
      setInfo(res.message);
      setMode('reset');
      onToast(
        res.mail_sent
          ? 'Code envoyé par e-mail et administrateur notifié.'
          : 'Demande transmise à l’administrateur.'
      );
    } catch (ex) {
      setErr((ex as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    if (!isBasicEmail(forgotEmail)) {
      setErr(BASIC_EMAIL_MSG);
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; bootstrap?: AppBootstrap }>('/api/auth/reset', {
        method: 'POST',
        body: { email: forgotEmail, code: resetCode, password: resetPw },
      });
      onToast('Mot de passe mis à jour.');
      await onSuccess(res.bootstrap);
    } catch (ex) {
      setErr((ex as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleEmailUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    if (!isValidEmail(newEmail)) {
      setErr(BASIC_EMAIL_MSG);
      return;
    }
    if (newEmail.trim().toLowerCase() !== confirmEmail.trim().toLowerCase()) {
      setErr('Les deux adresses e-mail ne sont pas identiques.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; bootstrap?: AppBootstrap }>('/api/auth/email-update', {
        method: 'POST',
        body: { email_old: oldEmail, email_new: newEmail, password: emailPw },
      });
      onToast('Adresse e-mail mise à jour.');
      await onSuccess(res.bootstrap);
    } catch (ex) {
      setErr((ex as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return {
    mode,
    setMode,
    busy,
    err,
    setErr,
    info,
    setInfo,
    showPw,
    setShowPw,
    stageRef,
    handleStageMove,
    handleStageLeave,
    instName,
    setInstName,
    instEmail,
    setInstEmail,
    instKairosId,
    setInstKairosId,
    instPw,
    setInstPw,
    email,
    setEmail,
    loginKairosId,
    setLoginKairosId,
    password,
    setPassword,
    remember,
    setRemember,
    regKind,
    setRegKind,
    regName,
    setRegName,
    regEmail,
    setRegEmail,
    regKairosId,
    setRegKairosId,
    regPw,
    setRegPw,
    regSignupCode,
    setRegSignupCode,
    regLevel,
    setRegLevel,
    setRegFiliere,
    setRegPromo,
    regKlass,
    setRegKlass,
    regDesk,
    setRegDesk,
    regStep,
    setRegStep,
    regVerificationCode,
    setRegVerificationCode,
    regResendCooldown,
    forgotEmail,
    setForgotEmail,
    resetCode,
    setResetCode,
    resetPw,
    setResetPw,
    oldEmail,
    newEmail,
    setNewEmail,
    confirmEmail,
    setConfirmEmail,
    setEmailPw,
    levelOptions,
    matchingPromos,
    selectedPromo,
    handleInstall,
    handleLogin,
    handleRegisterRequestCode,
    handleRegisterResend,
    handleRegisterBackToEdit,
    handleRegister,
    handleForgot,
    handleReset,
    handleEmailUpdate,
  };
}
