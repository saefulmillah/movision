/* ============================================================
   Preferensi notifikasi Insiden AI (SOS): jenis apa saja yang
   memunculkan notifikasi, dan suara per jenis. Disimpan lokal
   (localStorage) & reaktif lintas komponen via CustomEvent.
   ============================================================ */

import type { IncidentType } from "@/lib/incidentAlerts";
import { api } from "@/lib/api";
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

export const INCIDENT_TYPES: IncidentType[] = ["macet", "berhenti", "orang", "pemeliharaan", "antrean"];

/**
 * Tingkat gangguan notifikasi (mengatur perilaku toast & suara):
 * - `siaga`  : toast bertahan sampai ditutup + suara berulang (petugas Senkom).
 * - `standar`: toast hilang otomatis + suara sekali.
 * - `senyap` : tanpa toast & suara, hanya badge lonceng.
 * - `auto`   : ikuti default peran akun.
 */
export type NotifLevel = "auto" | "siaga" | "standar" | "senyap";

export const LEVEL_LABEL: Record<Exclude<NotifLevel, "auto">, string> = {
  siaga: "Siaga penuh",
  standar: "Standar",
  senyap: "Senyap"
};

/** Peran yang default-nya Siaga penuh (petugas Senkom). Lainnya default Senyap. */
const SIAGA_ROLES = ["operator_sos"];

/** Default tingkat notifikasi berdasar peran efektif akun. */
export function defaultLevelForRoles(roles: string[] | undefined | null): Exclude<NotifLevel, "auto"> {
  return roles?.some((r) => SIAGA_ROLES.includes(r)) ? "siaga" : "senyap";
}

/** Tingkat efektif: "auto" diselesaikan menjadi tingkat default peran. */
export function resolveNotifLevel(level: NotifLevel, roleDefault: Exclude<NotifLevel, "auto">): Exclude<NotifLevel, "auto"> {
  return level === "auto" ? roleDefault : level;
}

export interface IncidentNotifPrefs {
  /** Tingkat gangguan: auto (ikuti peran) / siaga / standar / senyap. */
  level: NotifLevel;
  /** Master suara on/off. */
  soundEnabled: boolean;
  /** Per jenis: munculkan notifikasi? */
  enabled: Record<IncidentType, boolean>;
  /** Per jenis: suara yang dipakai. */
  sound: Record<IncidentType, SoundKey>;
}

export const DEFAULT_NOTIF_PREFS: IncidentNotifPrefs = {
  level: "auto",
  soundEnabled: true,
  enabled: { macet: true, berhenti: true, orang: true, pemeliharaan: true, antrean: true },
  sound: { macet: "urgent", berhenti: "chime", orang: "ding", pemeliharaan: "soft", antrean: "chime" }
};

const STORAGE_KEY = "tollsentra.incidentNotifPrefs";

/** Lengkapi sebagian preferensi menjadi bentuk kanonik (merge dengan default). */
export function coercePrefs(p: Partial<IncidentNotifPrefs> | null | undefined): IncidentNotifPrefs {
  const src = p ?? {};
  return {
    level: src.level ?? DEFAULT_NOTIF_PREFS.level,
    soundEnabled: src.soundEnabled ?? DEFAULT_NOTIF_PREFS.soundEnabled,
    enabled: { ...DEFAULT_NOTIF_PREFS.enabled, ...(src.enabled ?? {}) },
    sound: { ...DEFAULT_NOTIF_PREFS.sound, ...(src.sound ?? {}) }
  };
}

/* Sumber kebenaran = backend. localStorage dipakai sebagai cache agar nilai
   instan saat buka & tetap jalan bila backend sesaat tak terjangkau. */

export function loadNotifPrefsCache(): IncidentNotifPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return coercePrefs(JSON.parse(raw) as Partial<IncidentNotifPrefs>);
  } catch {
    /* fallback default */
  }
  return coercePrefs(null);
}

export function saveNotifPrefsCache(p: IncidentNotifPrefs): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
  } catch {
    /* abaikan bila storage diblokir */
  }
}

export interface NotifPrefsResult {
  prefs: IncidentNotifPrefs;
  roleDefaultLevel: Exclude<NotifLevel, "auto">;
  hasOverride: boolean;
}

interface NotifPrefsPayload {
  prefs: Partial<IncidentNotifPrefs>;
  role_default_level?: string;
  has_override?: boolean;
}

function toResult(d: NotifPrefsPayload): NotifPrefsResult {
  const rd = d.role_default_level;
  return {
    prefs: coercePrefs(d.prefs),
    roleDefaultLevel: rd === "siaga" || rd === "standar" || rd === "senyap" ? rd : "senyap",
    hasOverride: Boolean(d.has_override)
  };
}

/** Ambil preferensi efektif + tingkat default peran dari backend. */
export async function fetchNotifPrefs(): Promise<NotifPrefsResult> {
  return toResult(await api.get<NotifPrefsPayload>("/notif-prefs"));
}

/** Simpan override milik user; kembalikan preferensi tersimpan (ternormalisasi). */
export async function putNotifPrefs(prefs: IncidentNotifPrefs): Promise<NotifPrefsResult> {
  return toResult(await api.put<NotifPrefsPayload>("/notif-prefs", prefs));
}
