/* ============================================================
   Suara "tick" singkat untuk insiden baru yang masuk ke papan.
   Disintesis via Web Audio (oscillator) — tak perlu berkas aset,
   dan hanya sekali bunyi per pemicu. AudioContext di-unlock pada
   interaksi pengguna pertama (kebijakan autoplay browser), sejalan
   dengan auto-unlock Howler di useAlertSound.
   ============================================================ */

let ctx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  if (!ctx) ctx = new AC();
  return ctx;
}

if (typeof window !== "undefined") {
  const unlock = () => {
    getCtx()
      ?.resume()
      .catch(() => undefined);
  };
  // Sekali-pakai: resume context pada gestur pertama, lalu lepas listener.
  const opts = { once: true } as AddEventListenerOptions;
  window.addEventListener("pointerdown", unlock, opts);
  window.addEventListener("keydown", unlock, opts);
}

/** Putar satu "tick" pendek (± 55 ms). Diam bila Web Audio tak tersedia/terkunci. */
export function playTick(volume = 0.22): void {
  const c = getCtx();
  if (!c) return;
  if (c.state === "suspended") c.resume().catch(() => undefined);
  const now = c.currentTime;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = "square";
  osc.frequency.setValueAtTime(1650, now);
  gain.gain.setValueAtTime(0, now);
  gain.gain.linearRampToValueAtTime(volume, now + 0.001);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
  osc.connect(gain).connect(c.destination);
  osc.start(now);
  osc.stop(now + 0.06);
}
