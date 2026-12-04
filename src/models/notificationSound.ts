const SOUND_PREF_KEY = 'estm_notif_sound';

let audioCtx: AudioContext | null = null;
let unlockListenersAttached = false;
let pendingPlay = false;

function getAudioContextClass(): (new () => AudioContext) | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    AudioContext?: new () => AudioContext;
    webkitAudioContext?: new () => AudioContext;
  };
  return win.AudioContext || win.webkitAudioContext || null;
}

function getOrCreateContext(): AudioContext | null {
  const Ctx = getAudioContextClass();
  if (!Ctx) return null;
  if (!audioCtx || audioCtx.state === 'closed') {
    try {
      audioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  return audioCtx;
}

function renderChime(ctx: AudioContext): void {
  const now = ctx.currentTime;
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.32, now);
  master.connect(ctx.destination);

  const playNote = (freq: number, startOffset: number, duration: number, peakGain: number) => {
    const osc = ctx.createOscillator();
    const oscHarmonic = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now + startOffset);

    oscHarmonic.type = 'triangle';
    oscHarmonic.frequency.setValueAtTime(freq * 2, now + startOffset);

    const harmonicGain = ctx.createGain();
    harmonicGain.gain.setValueAtTime(0.18, now + startOffset);

    gain.gain.setValueAtTime(0.0001, now + startOffset);
    gain.gain.exponentialRampToValueAtTime(peakGain, now + startOffset + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);

    osc.connect(gain);
    oscHarmonic.connect(harmonicGain);
    harmonicGain.connect(gain);
    gain.connect(master);

    osc.start(now + startOffset);
    oscHarmonic.start(now + startOffset);
    osc.stop(now + startOffset + duration + 0.02);
    oscHarmonic.stop(now + startOffset + duration + 0.02);
  };

  // Deux notes claires et agréables (Mi5 -> La5)
  playNote(659.25, 0, 0.24, 0.85);
  playNote(880, 0.13, 0.36, 0.95);
}

export function isNotificationSoundEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  return localStorage.getItem(SOUND_PREF_KEY) !== '0';
}

export function setNotificationSoundEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(SOUND_PREF_KEY, enabled ? '1' : '0');
  if (enabled) {
    unlockAudioContext();
  }
}

export function unlockAudioContext(): void {
  const ctx = getOrCreateContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    ctx
      .resume()
      .then(() => {
        if (pendingPlay && isNotificationSoundEnabled()) {
          pendingPlay = false;
          renderChime(ctx);
        }
      })
      .catch(() => {});
  } else if (pendingPlay && isNotificationSoundEnabled()) {
    pendingPlay = false;
    renderChime(ctx);
  }
}

export function initNotificationAudioUnlock(): () => void {
  if (typeof document === 'undefined' || unlockListenersAttached) {
    return () => {};
  }
  unlockListenersAttached = true;
  const onGesture = () => unlockAudioContext();
  document.addEventListener('pointerdown', onGesture, { passive: true });
  document.addEventListener('keydown', onGesture, { passive: true });
  document.addEventListener('touchstart', onGesture, { passive: true });
  return () => {
    unlockListenersAttached = false;
    document.removeEventListener('pointerdown', onGesture);
    document.removeEventListener('keydown', onGesture);
    document.removeEventListener('touchstart', onGesture);
  };
}

export function playNotificationSound(force = false): void {
  if (!force && !isNotificationSoundEnabled()) return;
  const ctx = getOrCreateContext();
  if (!ctx) return;
  if (ctx.state === 'running') {
    try {
      renderChime(ctx);
      pendingPlay = false;
    } catch {
      // Ignore WebAudio playback error
    }
    return;
  }
  pendingPlay = true;
  ctx
    .resume()
    .then(() => {
      if (ctx.state === 'running' && pendingPlay) {
        pendingPlay = false;
        renderChime(ctx);
      }
    })
    .catch(() => {});
}
