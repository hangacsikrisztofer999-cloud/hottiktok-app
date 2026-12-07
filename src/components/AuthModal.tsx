import { useState, type FormEvent, type ChangeEvent } from 'react';
import { motion } from 'motion/react';
import { Camera, CheckCircle2, Download, Eye, EyeOff, KeyRound, Lock, Mail, ShieldCheck, User as UserIcon, X } from 'lucide-react';
import { apiFetch, setAuthToken } from '../api';
import type { PlatformState, SiteAuthPanelConfig, User } from '../types';
import { HoTikTokLogo } from './HoTikTokLogo';
import { TermsText } from './TermsText';
import { Snowflake } from 'lucide-react';

export type AuthMode = 'login' | 'register' | 'verify_email' | 'forgot' | 'appeal';

interface AuthModalProps {
  initialMode?: AuthMode;
  onClose?: () => void;
  onSuccess: (user: User, token?: string) => void;
  currentUser?: User | null;
  platformState?: PlatformState;
  authPanel?: SiteAuthPanelConfig;
}

const MODAL_FLAKES = Array.from({ length: 16 }, (_, i) => ({
  id: i,
  left: `${(i * 7 + 4) % 96}%`,
  delay: `${(i % 5) * 0.6}s`,
  duration: `${5 + (i % 4) * 1.4}s`,
  size: i % 3 === 0 ? 6 : 4,
}));

export function AuthModal({ initialMode = 'login', onClose, onSuccess, currentUser, platformState, authPanel }: AuthModalProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const christmasOn = platformState?.christmasThemeEnabled !== false;
  const snowAnimOn = christmasOn && platformState?.snowLoginAnim !== false;
  const registrationEnabled = platformState?.registrationEnabled !== false;
  const heroTitle = platformState?.authHeroTitle || 'Örülünk, hogy itt vagy!';
  const christmasGreeting = platformState?.authChristmasGreeting || 'Boldog karácsonyt! 🎄';
  const authSubtitle = authPanel?.subtitle || platformState?.authSubtitle || 'Csatlakozz a HóTikTok közösségéhez!';
  const panelStyle = authPanel
    ? {
        maxWidth: `${authPanel.width}px`,
        borderRadius: `${authPanel.radius}px`,
        backgroundImage: authPanel.backgroundImage
          ? `linear-gradient(rgba(6,13,26,${authPanel.glassOpacity / 100}), rgba(6,13,26,${authPanel.glassOpacity / 100})), url(${authPanel.backgroundImage})`
          : undefined,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }
    : undefined;

  // Login state
  const [identifier, setIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [showBanAppealHint, setShowBanAppealHint] = useState(false);

  // Register state
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [showRegConfirm, setShowRegConfirm] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string>('');

  // Public suspended account appeal state
  const [appealIdentifier, setAppealIdentifier] = useState('');
  const [appealPassword, setAppealPassword] = useState('');
  const [appealReason, setAppealReason] = useState('');
  const [appealDetails, setAppealDetails] = useState('');

  // Email verification state
  const [verifyCode, setVerifyCode] = useState('');
  const [devCodeHint, setDevCodeHint] = useState('');
  const [pendingUser, setPendingUser] = useState<User | null>(currentUser ?? null);
  const [pendingToken, setPendingToken] = useState<string | undefined>(undefined);

  // Forgot / Reset state
  const [resetEmail, setResetEmail] = useState('');
  const [resetStep, setResetStep] = useState<'request' | 'confirm'>('request');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newPasswordConfirm, setNewPasswordConfirm] = useState('');

  const handleAvatarChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError('A profilkép mérete legfeljebb 5 MB lehet.');
      return;
    }
    setAvatarFile(file);
    setAvatarPreview(URL.createObjectURL(file));
    setError('');
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setShowBanAppealHint(false);
    setLoading(true);
    try {
      const data = await apiFetch<{ token: string; user: User }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password: loginPassword, rememberMe }),
      });
      setAuthToken(data.token);
      // Hitelesítő adatok mentése a böngésző jelszókezelőjébe (PWA újratelepítés után is megmarad)
      try {
        if ('credentials' in navigator && typeof (window as any).PasswordCredential !== 'undefined') {
          const cred = new (window as any).PasswordCredential({
            id: identifier,
            password: loginPassword,
            name: data.user?.username || identifier,
          });
          await navigator.credentials.store(cred);
        }
      } catch {
        // ignore
      }
      onSuccess(data.user, data.token);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sikertelen bejelentkezés.';
      setError(msg);
      if (msg.toLowerCase().includes('felfüggeszt') || msg.toLowerCase().includes('zárolva')) {
        setShowBanAppealHint(true);
        setAppealIdentifier(identifier);
      }
    } finally {
      setLoading(false);
    }
  };

  const handlePublicAppeal = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      const res = await apiFetch<{ id: string; message: string }>('/api/appeals/public-ban-appeal', {
        method: 'POST',
        body: JSON.stringify({
          identifier: appealIdentifier,
          password: appealPassword,
          reason: appealReason,
          details: appealDetails,
        }),
      });
      setInfo(res.message);
      setAppealPassword('');
      setAppealReason('');
      setAppealDetails('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nem sikerült beküldeni a fellebbezést.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');

    if (!termsAccepted) {
      setError('A regisztrációhoz kötelező elolvasni és elfogadni a felhasználási szabályzatot.');
      return;
    }
    if (password !== confirmPassword) {
      setError('A megadott két jelszó nem egyezik.');
      return;
    }

    setLoading(true);
    try {
      const fd = new FormData();
      fd.append('username', username);
      fd.append('email', email);
      fd.append('password', password);
      fd.append('confirmPassword', confirmPassword);
      fd.append('termsAccepted', 'true');
      if (avatarFile) {
        fd.append('avatar', avatarFile);
      }

      const data = await apiFetch<{
        token: string;
        user: User;
        verificationNotice?: string;
        devVerificationCode?: string;
      }>('/api/auth/register', {
        method: 'POST',
        body: fd,
      });

      setAuthToken(data.token);
      // Hitelesítő adatok mentése a böngésző jelszókezelőjébe
      try {
        if ('credentials' in navigator && typeof (window as any).PasswordCredential !== 'undefined') {
          const cred = new (window as any).PasswordCredential({
            id: username,
            password: password,
            name: data.user?.username || username,
          });
          await navigator.credentials.store(cred);
        }
      } catch {
        // ignore
      }
      setPendingToken(data.token);
      setPendingUser(data.user);
      setInfo(data.verificationNotice || 'Sikeres regisztráció! Erősítsd meg az e-mail-címedet.');
      if (data.devVerificationCode) {
        setDevCodeHint(data.devVerificationCode);
      }
      setMode('verify_email');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Regisztrációs hiba történt.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyEmail = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await apiFetch('/api/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ code: verifyCode }),
      });
      if (pendingUser) {
        onSuccess({ ...pendingUser, emailVerified: true }, pendingToken);
      } else if (currentUser) {
        onSuccess({ ...currentUser, emailVerified: true });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Hibás megerősítő kód.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendCode = async () => {
    setError('');
    setLoading(true);
    try {
      const data = await apiFetch<{ message: string; devVerificationCode?: string }>('/api/auth/resend-verification', {
        method: 'POST',
      });
      setInfo(data.message);
      if (data.devVerificationCode) setDevCodeHint(data.devVerificationCode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nem sikerült új kódot kérni.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotRequest = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      const data = await apiFetch<{ message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: resetEmail }),
      });
      setInfo(data.message);
      setResetStep('confirm');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Hiba történt a kérés során.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetConfirm = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      const data = await apiFetch<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({
          email: resetEmail,
          code: resetCode,
          newPassword,
          confirmPassword: newPasswordConfirm,
        }),
      });
      setInfo(data.message);
      setMode('login');
      setIdentifier(resetEmail);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sikertelen jelszó-visszaállítás.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-md overflow-y-auto">
      {snowAnimOn && (
        <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
          {MODAL_FLAKES.map((flake) => (
            <motion.span
              key={flake.id}
              initial={{ y: -24, opacity: 0.25 }}
              animate={{ y: '105vh', opacity: [0.25, 0.85, 0.25] }}
              transition={{
                duration: 6 + (flake.id % 4) * 1.3,
                delay: (flake.id % 5) * 0.55,
                repeat: Infinity,
                ease: 'linear',
              }}
              style={{ left: flake.left, width: flake.size, height: flake.size }}
              className="absolute top-0 rounded-full bg-white/80 shadow-[0_0_8px_rgba(255,255,255,0.75)]"
            />
          ))}
        </div>
      )}

      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        style={panelStyle}
        className={`relative z-10 w-full max-w-4xl overflow-hidden rounded-3xl border bg-gradient-to-br from-[#0D1E38] via-[#0B172A] to-[#0A1426] shadow-2xl grid grid-cols-1 lg:grid-cols-12 my-auto ${
          christmasOn
            ? 'border-sky-300/35 shadow-[0_20px_60px_rgba(14,165,233,0.22)]'
            : 'border-sky-400/20'
        }`}
      >
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Bezárás"
            className="absolute right-4 top-4 z-20 flex h-11 w-11 items-center justify-center rounded-xl bg-slate-900/75 border border-white/10 text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        )}

        {/* Left alpine artwork panel */}
        <div className="relative hidden lg:flex lg:col-span-5 flex-col justify-between p-8 overflow-hidden bg-[#060D1A] border-r border-white/10">
          <img
            src="/src/assets/images/winter_alpine_backdrop_1796332765135.jpg"
            alt="Havas alpesi csúcsok éjjel"
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover opacity-80"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#060D1A] via-[#08162E]/55 to-[#060D1A]/80" />
          <div className="relative z-10 flex items-center justify-between gap-2">
            <HoTikTokLogo size={40} inverted />
            {christmasOn && (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-md">
                <Snowflake className="h-3.5 w-3.5 text-sky-200" />
                <span>Téli Ünnep</span>
              </span>
            )}
          </div>
          <div className="relative z-10 space-y-3 rounded-2xl border border-white/15 bg-white/10 p-5 backdrop-blur-md">
            <h2 className="font-display text-2xl font-bold text-white leading-snug text-balance">
              {heroTitle}
            </h2>
            {christmasOn && (
              <p className="text-base font-bold text-sky-200">
                {christmasGreeting}
              </p>
            )}
            <p className="text-sm text-white/90 leading-relaxed">
              {authSubtitle}
            </p>
          </div>
        </div>

        {/* Right form panel */}
        <div className="lg:col-span-7 p-6 sm:p-8 max-h-[90vh] overflow-y-auto">
          <div className="flex items-center justify-between mb-4 lg:hidden">
            <HoTikTokLogo size={32} inverted />
            {christmasOn && (
              <span className="inline-flex items-center gap-1 rounded-lg border border-sky-300/30 bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-sky-100">
                <Snowflake className="h-3.5 w-3.5 text-sky-300" />
                <span>Ünnepi dizájn</span>
              </span>
            )}
          </div>

          {/* Welcome banner visible across mobile and desktop */}
          {mode !== 'verify_email' && mode !== 'forgot' && (
            <div
              className={`mb-5 rounded-2xl border p-4 ${
                christmasOn
                  ? 'border-sky-300/30 bg-gradient-to-r from-white/12 via-sky-500/15 to-white/5'
                  : 'border-slate-700/80 bg-slate-900/70'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-lg sm:text-xl font-bold text-white">{heroTitle}</h2>
                {christmasOn && (
                  <span className="text-sm font-bold text-sky-200">{christmasGreeting}</span>
                )}
              </div>
              <p className="text-xs sm:text-sm text-sky-100/90 mt-1">{authSubtitle}</p>
            </div>
          )}

          {mode !== 'verify_email' && (
            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-900/90 border border-slate-800 mb-5 w-fit max-w-full overflow-x-auto">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className={`px-4 py-2 text-sm font-medium rounded-lg transition-all whitespace-nowrap min-h-[44px] ${
                  mode === 'login' ? 'bg-sky-500 text-slate-950 font-semibold shadow-md shadow-sky-500/20' : 'text-slate-300 hover:text-white'
                }`}
              >
                Bejelentkezés
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                }}
                className={`px-4 py-2 text-sm font-medium rounded-lg transition-all whitespace-nowrap min-h-[44px] ${
                  mode === 'register' ? 'bg-sky-500 text-slate-950 font-semibold shadow-md shadow-sky-500/20' : 'text-slate-300 hover:text-white'
                }`}
              >
                Regisztráció
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('forgot');
                  setError('');
                }}
                className={`px-4 py-2 text-sm font-medium rounded-lg transition-all whitespace-nowrap min-h-[44px] ${
                  mode === 'forgot' ? 'bg-sky-500 text-slate-950 font-semibold shadow-md shadow-sky-500/20' : 'text-slate-300 hover:text-white'
                }`}
              >
                Elfelejtett jelszó
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('appeal');
                  setError('');
                }}
                className={`px-4 py-2 text-sm font-medium rounded-lg transition-all whitespace-nowrap min-h-[44px] ${
                  mode === 'appeal' ? 'bg-amber-400 text-slate-950 font-semibold shadow-md' : 'text-slate-300 hover:text-white'
                }`}
              >
                Fellebbezés
              </button>
            </div>
          )}

          {error && (
            <div role="alert" className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200 space-y-2">
              <p>{error}</p>
              {showBanAppealHint && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('appeal');
                    setError('');
                  }}
                  className="inline-flex items-center rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-300"
                >
                  Felfüggesztés elleni fellebbezés benyújtása
                </button>
              )}
            </div>
          )}
          {info && (
            <div className="mb-4 rounded-xl border border-sky-400/40 bg-sky-500/10 px-4 py-3 text-sm text-sky-200">
              {info}
            </div>
          )}

          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <h3 className="font-display text-lg font-bold text-white">
                  {authPanel?.headline || 'Üdvözlünk újra a HóTikTokon!'}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">Lépj be a saját havas világodba!</p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">E-mail-cím vagy felhasználónév</label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="nev@pelda.hu vagy felhasznalonev"
                    className="w-full h-12 rounded-2xl border border-slate-700 bg-slate-900/80 pl-10 pr-4 text-sm text-white placeholder:text-slate-500 shadow-inner focus:border-sky-400 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Jelszó</label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <input
                    type={showLoginPassword ? 'text' : 'password'}
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full h-12 rounded-2xl border border-slate-700 bg-slate-900/80 pl-10 pr-12 text-sm text-white placeholder:text-slate-500 shadow-inner focus:border-sky-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPassword((s) => !s)}
                    aria-label="Jelszó megjelenítése"
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center text-slate-400 hover:text-white"
                  >
                    {showLoginPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-600 bg-slate-900/80 accent-sky-400"
                />
                Emlékezz rám (bejelentkezve maradok az eszköz újraindítása után is)
              </label>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-12 rounded-2xl bg-gradient-to-r from-sky-400 to-cyan-300 hover:from-sky-300 hover:to-cyan-200 text-slate-950 font-bold text-sm shadow-lg shadow-sky-500/20 transition-all active:scale-[0.99] disabled:opacity-60"
              >
                {loading ? 'Bejelentkezés...' : authPanel?.loginButton || 'Bejelentkezés'}
              </button>
            </form>
          )}

          {mode === 'register' && (
            !registrationEnabled ? (
              <div className="rounded-2xl border border-amber-400/35 bg-amber-500/10 p-6 text-center space-y-2">
                <h3 className="font-display text-lg font-bold text-white">A regisztráció jelenleg szünetel</h3>
                <p className="text-xs text-amber-100 leading-relaxed">
                  Az adminisztrátor ideiglenesen felfüggesztette az új fiókok létrehozását. Ha már van fiókod, jelentkezz be!
                </p>
              </div>
            ) : (
              <form onSubmit={handleRegister} className="space-y-4">
                <div>
                  <h3 className="font-display text-lg font-bold text-white">Örülünk, hogy itt vagy!</h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Hozd létre a saját HóTikTok-fiókodat, és fedezd fel a közösség havas világát!
                  </p>
                </div>

                {/* Avatar upload */}
                <div className="flex items-center gap-4">
                  <label className="relative flex h-16 w-16 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full border-2 border-dashed border-sky-400/50 bg-slate-900 hover:border-sky-400 transition-colors">
                    {avatarPreview ? (
                      <img src={avatarPreview} alt="Profilkép előnézet" className="h-full w-full object-cover" />
                    ) : (
                      <Camera className="h-6 w-6 text-sky-400" />
                    )}
                    <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={handleAvatarChange} className="hidden" />
                  </label>
                  <div className="text-xs text-slate-300">
                    <p className="font-medium text-white">Profilkép feltöltése (opcionális)</p>
                    <p className="text-slate-400">JPG, PNG vagy WEBP (max. 5 MB)</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">Felhasználónév</label>
                    <div className="relative">
                      <UserIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                      <input
                        type="text"
                        required
                        minLength={3}
                        maxLength={24}
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="pl. jegkiraly"
                        className="w-full h-11 rounded-2xl border border-slate-700 bg-slate-900/80 pl-9 pr-3 text-sm text-white placeholder:text-slate-500 shadow-inner focus:border-sky-400 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">E-mail-cím</label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="nev@pelda.hu"
                        className="w-full h-11 rounded-2xl border border-slate-700 bg-slate-900/80 pl-9 pr-3 text-sm text-white placeholder:text-slate-500 shadow-inner focus:border-sky-400 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">Jelszó (min. 8 karakter)</label>
                    <div className="relative">
                      <input
                        type={showRegPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full h-11 rounded-2xl border border-slate-700 bg-slate-900/80 pl-3.5 pr-11 text-sm text-white placeholder:text-slate-500 shadow-inner focus:border-sky-400 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegPassword((s) => !s)}
                        aria-label="Jelszó megjelenítése"
                        className="absolute right-1 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center text-slate-400 hover:text-white"
                      >
                        {showRegPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">Jelszó megerősítése</label>
                    <div className="relative">
                      <input
                        type={showRegConfirm ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full h-11 rounded-2xl border border-slate-700 bg-slate-900/80 pl-3.5 pr-11 text-sm text-white placeholder:text-slate-500 shadow-inner focus:border-sky-400 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegConfirm((s) => !s)}
                        aria-label="Jelszó megerősítés megjelenítése"
                        className="absolute right-1 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center text-slate-400 hover:text-white"
                      >
                        {showRegConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Mandatory Full Terms of Service & Privacy Policy acceptance */}
                <div className="rounded-2xl border border-slate-700/80 bg-slate-950/70 p-4">
                  <div className="max-h-36 overflow-y-auto pr-2">
                    <TermsText />
                  </div>
                  <label className="mt-3 pt-3 border-t border-slate-800 flex items-start gap-3 cursor-pointer select-none min-h-[44px]">
                    <input
                      type="checkbox"
                      checked={termsAccepted}
                      onChange={(e) => setTermsAccepted(e.target.checked)}
                      className="mt-0.5 h-5 w-5 rounded border-slate-600 bg-slate-900 text-sky-500 focus:ring-sky-400 shrink-0"
                    />
                    <span className="text-xs text-slate-200 leading-snug">
                      Adatvédelmi feltételek elfogadása: elolvastam és elfogadom a teljes felhasználási szabályzatot és
                      adatvédelmi feltételeket, és tudomásul veszem az elfogadás időpontjának rögzítését.
                    </span>
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={loading || !termsAccepted}
                  className="w-full h-12 rounded-2xl bg-gradient-to-r from-sky-400 to-cyan-300 hover:from-sky-300 hover:to-cyan-200 text-slate-950 font-bold text-sm shadow-lg shadow-sky-500/20 transition-all active:scale-[0.99] disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  {loading ? 'Regisztráció folyamatban...' : authPanel?.registerButton || 'Regisztráció'}
                </button>
              </form>
            )
          )}

          {mode === 'verify_email' && (
            <form onSubmit={handleVerifyEmail} className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-400">
                  <ShieldCheck className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="font-display text-xl font-bold text-white">E-mail-cím megerősítése</h3>
                  <p className="text-xs text-slate-400">Add meg a 6 jegyű megerősítő kódot a fiókod aktiválásához.</p>
                </div>
              </div>

              {devCodeHint && (
                <div className="rounded-xl border border-sky-400/30 bg-sky-950/60 px-4 py-3 text-xs text-sky-200">
                  <p className="font-semibold text-white mb-0.5">Előnézeti e-mail kód (SMTP nincs beállítva):</p>
                  <p>
                    A megerősítő kódod: <span className="font-mono text-sm font-bold text-sky-300">{devCodeHint}</span>
                  </p>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">6 jegyű megerősítő kód</label>
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={verifyCode}
                  onChange={(e) => setVerifyCode(e.target.value)}
                  placeholder="123456"
                  className="w-full h-12 rounded-xl border border-slate-700 bg-slate-900/80 px-4 font-mono text-lg tracking-widest text-white placeholder:text-slate-600 focus:border-sky-400 focus:outline-none"
                />
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 h-12 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm transition-colors flex items-center justify-center gap-2"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {loading ? 'Ellenőrzés...' : 'E-mail megerősítése'}
                </button>
                <button
                  type="button"
                  onClick={handleResendCode}
                  disabled={loading}
                  className="h-12 px-4 rounded-xl border border-slate-700 text-slate-300 hover:bg-slate-800 hover:text-white text-sm font-medium transition-colors"
                >
                  Új kód kérése
                </button>
              </div>

              {pendingUser && (
                <button
                  type="button"
                  onClick={() => onSuccess(pendingUser, pendingToken)}
                  className="w-full text-center text-xs text-slate-400 hover:text-sky-300 py-2"
                >
                  Folytatás most, megerősítés később a profilban
                </button>
              )}
            </form>
          )}

          {mode === 'forgot' && (
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-400">
                  <KeyRound className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-display text-xl font-bold text-white">Elfelejtett jelszó</h3>
                  <p className="text-xs text-slate-400">Állíts be új jelszót a visszaállító kód segítségével.</p>
                </div>
              </div>

              {resetStep === 'request' ? (
                <form onSubmit={handleForgotRequest} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">Regisztrált e-mail-cím</label>
                    <input
                      type="email"
                      required
                      value={resetEmail}
                      onChange={(e) => setResetEmail(e.target.value)}
                      placeholder="nev@pelda.hu"
                      className="w-full h-12 rounded-xl border border-slate-700 bg-slate-900/80 px-4 text-sm text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full h-12 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm transition-colors"
                  >
                    {loading ? 'Kérés küldése...' : 'Visszaállító kód kérése'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleResetConfirm} className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">6 jegyű visszaállító kód</label>
                    <input
                      type="text"
                      required
                      maxLength={6}
                      value={resetCode}
                      onChange={(e) => setResetCode(e.target.value)}
                      placeholder="123456"
                      className="w-full h-11 rounded-xl border border-slate-700 bg-slate-900/80 px-4 font-mono text-white focus:border-sky-400 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">Új jelszó (min. 8 karakter)</label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full h-11 rounded-xl border border-slate-700 bg-slate-900/80 px-4 text-sm text-white focus:border-sky-400 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">Új jelszó megerősítése</label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={newPasswordConfirm}
                      onChange={(e) => setNewPasswordConfirm(e.target.value)}
                      className="w-full h-11 rounded-xl border border-slate-700 bg-slate-900/80 px-4 text-sm text-white focus:border-sky-400 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full h-12 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm transition-colors"
                  >
                    {loading ? 'Mentés...' : 'Új jelszó mentése'}
                  </button>
                </form>
              )}
            </div>
          )}

          {mode === 'appeal' && (
            <form onSubmit={handlePublicAppeal} className="space-y-4">
              <div>
                <h3 className="font-display text-lg font-bold text-white">Felfüggesztés vagy zárolás elleni fellebbezés</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Ha a fiókodat felfüggesztették vagy zárolták, itt közvetlenül kérheted a moderátoroktól az ügy felülvizsgálatát.
                </p>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Felhasználónév vagy e-mail-cím</label>
                <input
                  type="text"
                  required
                  value={appealIdentifier}
                  onChange={(e) => setAppealIdentifier(e.target.value)}
                  placeholder="nev@pelda.hu vagy felhasznalonev"
                  className="w-full h-11 rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 text-sm text-white focus:border-sky-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Fiókjelszó (azonosításhoz)</label>
                <input
                  type="password"
                  required
                  value={appealPassword}
                  onChange={(e) => setAppealPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full h-11 rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 text-sm text-white focus:border-sky-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Fellebbezés indoka (min. 5 karakter)</label>
                <input
                  type="text"
                  required
                  minLength={5}
                  value={appealReason}
                  onChange={(e) => setAppealReason(e.target.value)}
                  placeholder="Miért kéred a feloldást?"
                  className="w-full h-11 rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 text-sm text-white focus:border-sky-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Részletes indoklás (opcionális)</label>
                <textarea
                  rows={3}
                  value={appealDetails}
                  onChange={(e) => setAppealDetails(e.target.value)}
                  placeholder="Írd le a körülményeket a moderátori csapattal..."
                  className="w-full rounded-xl border border-slate-700 bg-slate-900/80 p-3 text-sm text-white focus:border-sky-400 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full h-12 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm"
              >
                {loading ? 'Küldés...' : 'Fellebbezés elküldése'}
              </button>
            </form>
          )}

          {/* Letöltés link – bárhonnan elérhető */}
          <div className="mt-4 pt-4 border-t border-slate-800/80 text-center">
            <a
              href="/letoltes"
              className="inline-flex items-center gap-2 text-xs text-sky-300 hover:text-sky-200 transition-colors"
            >
              <Download className="h-3.5 w-3.5" />
              App letöltése telefonra (PWA)
            </a>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
