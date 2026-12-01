/* ============================================================
   Suara notifikasi berulang (howler). Memutar `soundUrl` setiap
   `intervalMs` selama `active` true (mis. masih ada notifikasi
   belum di-dismiss), lalu berhenti. Satu Howl per URL dibagi
   seluruh app. Browser memblokir autoplay sampai ada interaksi
   pengguna — Howler auto-unlock setelah klik pertama (login dsb.).
   ============================================================ */

import { useEffect, useRef } from "react";
import { Howl } from "howler";

const howls = new Map<string, Howl>();
function getHowl(url: string): Howl {
  let h = howls.get(url);
  if (!h) {
    h = new Howl({ src: [url], volume: 0.5, preload: true });
    howls.set(url, h);
  }
  return h;
}

/** Putar sebuah suara sekali (mis. tombol pratinjau di pengaturan). */
export function playOnce(url: string): void {
  try {
    getHowl(url).play();
  } catch {
    /* abaikan bila diblokir */
  }
}

/**
 * Putar `soundUrl` berulang selama `active`. `intervalMs` = jeda antar bunyi.
 * Mengganti `soundUrl` saat aktif akan beralih ke suara baru pada ping berikut.
 */
export function useAlertSound(active: boolean, soundUrl: string, intervalMs = 6000): void {
  const timerRef = useRef<number | null>(null);
  const urlRef = useRef(soundUrl);
  urlRef.current = soundUrl;

  useEffect(() => {
    const clear = () => {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
    if (!active) {
      clear();
      return;
    }
    const ping = () => {
      try {
        getHowl(urlRef.current).play();
      } catch {
        /* abaikan bila diblokir */
      }
    };
    ping();
    timerRef.current = window.setInterval(ping, intervalMs);
    return clear;
  }, [active, intervalMs]);
}
