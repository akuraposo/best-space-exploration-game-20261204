// Tiny WebAudio bleeps: jump whoosh, survey ping, event sting, win fanfare. No files, no
// network — everything is synthesized. Audio starts only after a user gesture.
export function createAudio() {
  let context = null;
  let muted = false;

  function ensure() {
    if (context) return context;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return null;
      context = new AudioContext();
    } catch {
      return null;
    }
    return context;
  }

  function tone(freq, dur, type, gain, when) {
    const ctx = ensure();
    if (!ctx || muted) return;
    try {
      const osc = ctx.createOscillator();
      const amp = ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.value = freq;
      amp.gain.setValueAtTime(gain || 0.06, ctx.currentTime + (when || 0));
      amp.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + (when || 0) + dur);
      osc.connect(amp);
      amp.connect(ctx.destination);
      osc.start(ctx.currentTime + (when || 0));
      osc.stop(ctx.currentTime + (when || 0) + dur + 0.02);
    } catch {
      // Audio is decoration; never let it break the game.
    }
  }

  return {
    unlock() {
      const ctx = ensure();
      if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    jump() {
      tone(220, 0.28, 'sine', 0.05);
      tone(440, 0.28, 'sine', 0.04, 0.08);
    },
    survey() {
      tone(880, 0.12, 'sine', 0.05);
      tone(1320, 0.18, 'sine', 0.04, 0.1);
    },
    event() {
      tone(330, 0.16, 'triangle', 0.06);
      tone(247, 0.22, 'triangle', 0.05, 0.12);
    },
    choice() {
      tone(660, 0.1, 'sine', 0.05);
    },
    win() {
      [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.3, 'sine', 0.05, i * 0.12));
    },
    lost() {
      [392, 330, 262, 196].forEach((f, i) => tone(f, 0.35, 'triangle', 0.05, i * 0.14));
    },
  };
}
