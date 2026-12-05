/* ============================================================
   Klien data "Alert Incident AI" (deteksi insiden dari CCTV).

   Stream TERPISAH dari SOS — sumber datanya endpoint baru
   /api/incident-alerts (BUKAN /api/sos-alerts). Item sudah
   difilter scope cabang oleh server. Semua butuh bearer token.

   Catatan `confidence`: di modul ini 0..1 (tampilkan *100 %),
   BEDA dari smart-response SOS yang memakai 0..100.
   ============================================================ */

import { api, getToken, BASE_URL } from "@/lib/api";

/** Jenis insiden yang dideteksi AI. */
export type IncidentType = "macet" | "berhenti" | "orang" | "pemeliharaan" | "antrean";

export interface IncidentCamera {
  id: string | number;
  cctv_name: string | null;
  cctv_url: string | null;
  antmedia_id: string | null;
  stream_play_url: string | null;
}

export interface IncidentAlert {
  incident_id: number;
  rev: number;
  type: IncidentType;
  label: string | null;
  cam_id: string | null;
  cam_name: string | null;
  ruas: string | null;
  branch_id: number | null;
  branch_code: string | null;
  branch_name: string | null;
  /** 0..1 — tampilkan dikali 100 sebagai persen. */
  confidence: number | null;
  n_vehicles: number | null;
  reasons: string[];
  started_at: string | null;
  last_seen_at: string | null;
  has_thumb: boolean;
  thumb_url: string | null;
  /** Gambar kedua (opsional) — belum dipakai (tak ada endpoint). */
  has_foto?: boolean;
  /** Potongan video deteksi (opsional) — diisi backend bila tersedia. */
  has_clip?: boolean;
  clip_url?: string | null;
  webhook_sent_at: string | null;
  camera: IncidentCamera | null;
  /** Status aksi operator (diisi backend incident-ai-action). */
  verified?: boolean;
  verdict?: IncidentVerdict | null;
  escalated?: boolean;
  escalation_ref?: string | null;
}

/** Label jenis insiden (Bahasa Indonesia). */
export const INCIDENT_TYPE_LABEL: Record<IncidentType, string> = {
  macet: "Macet",
  berhenti: "Kendaraan Berhenti",
  orang: "Orang di Jalur",
  pemeliharaan: "Pemeliharaan",
  antrean: "Antrean Gerbang"
};

/** Ikon Lucide per jenis insiden (sejajar primitif Icon repo). */
export const INCIDENT_TYPE_ICON: Record<IncidentType, string> = {
  macet: "traffic-cone",
  berhenti: "car-front",
  orang: "person-standing",
  pemeliharaan: "wrench",
  antrean: "fence"
};

export function incidentTypeLabel(type: string | null | undefined): string {
  if (!type) return "Insiden";
  return INCIDENT_TYPE_LABEL[type as IncidentType] ?? type;
}

export function incidentTypeIcon(type: string | null | undefined): string {
  if (!type) return "alert-triangle";
  return INCIDENT_TYPE_ICON[type as IncidentType] ?? "alert-triangle";
}

/** Nama tampil kartu: label kustom bila ada, selain itu label jenis. */
export function incidentTitle(a: IncidentAlert): string {
  const l = a.label?.trim();
  if (!l) return incidentTypeLabel(a.type);
  const ln = l.toLowerCase();
  // Abaikan label yang hanya mengulang nama jenis (mis. type "antrean" label "antrean")
  // agar judul kartu memakai label berbahasa Indonesia yang rapi.
  if (ln === String(a.type || "").toLowerCase() || ln === incidentTypeLabel(a.type).toLowerCase()) {
    return incidentTypeLabel(a.type);
  }
  return l;
}

/**
 * Objek terdeteksi (mis. "bus", "mobil", "truk") sebagai info sekunder —
 * dikembalikan hanya bila `label` ada dan berbeda dari label jenis, agar jenis
 * kejadian (Macet/Kendaraan Berhenti/…) tetap jadi judul utama.
 */
export function detectedLabel(a: IncidentAlert): string | null {
  const l = a.label?.trim();
  if (!l) return null;
  const ln = l.toLowerCase();
  if (ln === incidentTypeLabel(a.type).toLowerCase() || ln === String(a.type || "").toLowerCase()) return null;
  return l;
}

/** Confidence 0..1 → persen bulat (mis. 0.82 → 82). `null` → null. */
export function confidencePercent(confidence: number | null | undefined): number | null {
  if (confidence == null || Number.isNaN(confidence)) return null;
  return Math.round(confidence * 100);
}

/** Ambil daftar alert deteksi AI aktif (REST, sudah difilter scope cabang). */
export async function getIncidentAlerts(): Promise<IncidentAlert[]> {
  const data = await api.get<IncidentAlert[]>("/incident-alerts");
  return Array.isArray(data) ? data : [];
}

/**
 * Ambil satu insiden AI berdasarkan id (untuk media di detail tiket eskalasi).
 * Tetap mengembalikan insiden walau sudah dieskalasi/menua. null bila gagal/404.
 */
export async function fetchIncidentById(id: number): Promise<IncidentAlert | null> {
  if (!Number.isInteger(id) || id <= 0) return null;
  try {
    return await api.get<IncidentAlert>(`/incident-alerts/${id}`);
  } catch {
    return null;
  }
}

export interface IncidentHistoryParams {
  from: string; // YYYY-MM-DD
  to: string; // YYYY-MM-DD (inklusif)
  types?: IncidentType[];
  page?: number;
  perPage?: number;
}

export interface IncidentHistoryResult {
  data: IncidentAlert[];
  total: number;
  page: number;
  perPage: number;
  totalPages: number;
}

/** Riwayat insiden AI berdasarkan rentang tanggal (+ jenis opsional), berpaginasi. */
export async function getIncidentHistory(p: IncidentHistoryParams): Promise<IncidentHistoryResult> {
  const qs = new URLSearchParams();
  qs.set("from", p.from);
  qs.set("to", p.to);
  if (p.types && p.types.length) qs.set("types", p.types.join(","));
  qs.set("page", String(p.page ?? 1));
  qs.set("per_page", String(p.perPage ?? 50));
  const res = await api.getWithMeta<IncidentAlert[]>(`/incident-alerts/history?${qs.toString()}`);
  const pg = res.meta?.pagination;
  return {
    data: Array.isArray(res.data) ? res.data : [],
    total: pg?.total ?? 0,
    page: pg?.page ?? (p.page ?? 1),
    perPage: pg?.per_page ?? (p.perPage ?? 50),
    totalPages: pg?.total_pages ?? 1
  };
}

/* ============================================================
   Aksi operator (Fase 2 — butuh endpoint backend baru).

   Backend AID saat ini READ-ONLY (hanya GET list/stream/thumb). UI aksi
   verifikasi & eskalasi sudah disiapkan, tetapi di-gate oleh
   AID_ACTIONS_ENABLED sampai endpoint di bawah tersedia:
     PATCH /api/incident-alerts/:id/verify   { verdict, note? }
     POST  /api/incident-alerts/:id/escalate { note? }
   Nyalakan flag menjadi true setelah backend siap.
   ============================================================ */

/** Vonis verifikasi operator atas sebuah alert AI. */
export type IncidentVerdict = "valid" | "false_positive" | "wrong_class";

/** Metadata verdict untuk UI (label + penjelasan singkat + nada warna). */
export const INCIDENT_VERDICTS: Array<{
  value: IncidentVerdict;
  label: string;
  description: string;
  icon: string;
  tone: "green" | "amber" | "blue";
}> = [
  {
    value: "valid",
    label: "Valid",
    description: "Insiden sesuai deteksi AI (true positive).",
    icon: "circle-check",
    tone: "green"
  },
  {
    value: "false_positive",
    label: "False Positive",
    description: "Tidak terjadi insiden (false positive).",
    icon: "circle-x",
    tone: "amber"
  },
  {
    value: "wrong_class",
    label: "Wrong Class",
    description: "Jenis insiden berbeda dari klasifikasi AI.",
    icon: "replace",
    tone: "blue"
  }
];

/**
 * Flag fitur: aksi verifikasi & eskalasi AID. Backend menyediakan
 *   PATCH /api/incident-alerts/:id/verify   { verdict, note? }
 *   POST  /api/incident-alerts/:id/escalate { note? }
 * (permission incident.alert.act). Aktif.
 */
export const AID_ACTIONS_ENABLED = true;

/** Verifikasi alert (Fase 2). PATCH /incident-alerts/:id/verify. */
export function verifyIncident(
  incidentId: number,
  body: { verdict: IncidentVerdict; note?: string }
): Promise<unknown> {
  return api.patch(`/incident-alerts/${incidentId}/verify`, body);
}

/** Eskalasi alert menjadi tiket SOS (Fase 2). POST /incident-alerts/:id/escalate. */
export function escalateIncident(incidentId: number, body?: { note?: string }): Promise<{ ticket_no?: string }> {
  return api.post(`/incident-alerts/${incidentId}/escalate`, body ?? {});
}

/**
 * Ambil thumbnail sebagai object URL. Endpoint `thumb_url` ber-auth, jadi
 * `<img src>` biasa tak bisa menyertakan bearer — kita fetch blob dengan
 * Authorization lalu buat object URL. Pemanggil wajib URL.revokeObjectURL
 * saat tak dipakai lagi. Mengembalikan null bila gagal / tanpa thumb.
 */
export async function fetchIncidentThumb(thumbUrl: string | null | undefined): Promise<string | null> {
  if (!thumbUrl) return null;
  const token = getToken();
  // thumb_url dari backend berawalan /api (mis. /api/incident-alerts/4048/thumb).
  // Harus mengikuti BASE_URL seperti request lain: saat FE dan backend beda origin
  // (VITE_API_BASE_URL absolut), memakai "/api/..." apa adanya akan menuju origin FE
  // dan ketiban SPA fallback (HTML 200, bukan JPEG). Jadi: pakai apa adanya bila
  // absolut; selain itu buang prefix "/api" lalu gabungkan dengan BASE_URL
  // (BASE_URL sendiri sudah memuat "/api", baik "/api" maupun "https://host/api").
  const url = /^https?:\/\//i.test(thumbUrl)
    ? thumbUrl
    : `${BASE_URL}${thumbUrl.startsWith("/api/") ? thumbUrl.slice(4) : thumbUrl.startsWith("/") ? thumbUrl : `/${thumbUrl}`}`;
  try {
    const res = await fetch(url, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined
    });
    if (!res.ok) return null;
    // Tolak respons non-gambar (mis. SPA fallback HTML dgn status 200) agar tak
    // membungkus HTML jadi blob gambar yang gagal di-render.
    const contentType = res.headers.get("content-type") || "";
    if (contentType && !contentType.toLowerCase().startsWith("image/")) return null;
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}
