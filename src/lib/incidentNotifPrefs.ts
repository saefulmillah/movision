/* ============================================================
   Preferensi notifikasi Insiden AI (SOS): jenis apa saja yang
   memunculkan notifikasi, dan suara per jenis. Disimpan lokal
   (localStorage) & reaktif lintas komponen via CustomEvent.
   ============================================================ */

import { useEffect, useState } from "react";
import type { IncidentType } from "@/lib/incidentAlerts";
import chimeUrl from "@/assets/sounds/chime.wav";
import dingUrl from "@/assets/sounds/ding.wav";
import urgentUrl from "@/assets/sounds/urgent.wav";
import softUrl from "@/assets/sounds/soft.wav";

export type SoundKey = "chime" | "ding" | "urgent" | "soft";

/** Pilihan suara notifikasi (key → label + berkas). */
export const SOUND_OPTIONS: Array<{ key: SoundKey; label: string; url: string }> = [
  { key: "chime", label: "Chime (dua nada)", url: chimeUrl },
  { key: "ding", label: "Ding (bel)", url: dingUrl },
  { key: "urgent", label: "Urgent (tiga nada)", url: urgentUrl },
  { key: "soft", label: "Soft (lembut)", url: softUrl }
];

export function soundUrl(key: SoundKey): string {
  return (SOUND_OPTIONS.find((s) => s.key === key) ?? SOUND_OPTIONS[0]).url;
}

export const INCIDENT_TYPES: IncidentType[] = ["macet", "berhenti", "orang", "pemeliharaan"];

export interface IncidentNotifPrefs {
  /** Master suara on/off. */
  soundEnabled: boolean;
  /** Per jenis: munculkan notifikasi? */
  enabled: Record<IncidentType, boolean>;
  /** Per jenis: suara yang dipakai. */
  sound: Record<IncidentType, SoundKey>;
}

export const DEFAULT_NOTIF_PREFS: IncidentNotifPrefs = {
  soundEnabled: true,
  enabled: { macet: true, berhenti: true, orang: true, pemeliharaan: true },
  sound: { macet: "urgent", berhenti: "chime", orang: "ding", pemeliharaan: "soft" }
};

const STORAGE_KEY = "tollsentra.incidentNotifPrefs";
const EVENT = "incident-notif-prefs-changed";

export function loadNotifPrefs(): IncidentNotifPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<IncidentNotifPrefs>;
      return {
        soundEnabled: p.soundEnabled ?? DEFAULT_NOTIF_PREFS.soundEnabled,
        enabled: { ...DEFAULT_NOTIF_PREFS.enabled, ...(p.enabled ?? {}) },
        sound: { ...DEFAULT_NOTIF_PREFS.sound, ...(p.sound ?? {}) }
      };
    }
  } catch {
    /* fallback default */
  }
  return { ...DEFAULT_NOTIF_PREFS, enabled: { ...DEFAULT_NOTIF_PREFS.enabled }, sound: { ...DEFAULT_NOTIF_PREFS.sound } };
}

export function saveNotifPrefs(p: IncidentNotifPrefs): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
  } catch {
    /* abaikan bila storage diblokir */
  }
  window.dispatchEvent(new CustomEvent(EVENT));
}

/** Hook reaktif: baca prefs & update bila berubah (di tab ini atau tab lain). */
export function useIncidentNotifPrefs(): [IncidentNotifPrefs, (p: IncidentNotifPrefs) => void] {
  const [prefs, setPrefs] = useState<IncidentNotifPrefs>(loadNotifPrefs);

  useEffect(() => {
    const sync = () => setPrefs(loadNotifPrefs());
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  return [prefs, saveNotifPrefs];
}
