import type { VehicleCandidate } from "@/types/sos";
import { formatTime } from "@/lib/format";

export function vehicleIcon(label: string): string {
  const l = label.toLowerCase();
  if (l.includes("ambulan")) return "ambulance";
  if (l.includes("pjr") || l.includes("polisi") || l.includes("patwal")) return "shield";
  if (l.includes("towing") || l.includes("derek")) return "truck";
  if (l.includes("rescue")) return "life-buoy";
  return "truck";
}

/** Warna teks status pelacakan kandidat (handoff §10.2). */
export function trackTone(status: string): { cls: string; text: string } {
  const s = status.toUpperCase();
  if (s.includes("ARRIVAL_CONFIRMED")) return { cls: "green", text: "Kedatangan terkonfirmasi" };
  if (s.includes("ARRIVED_PENDING")) return { cls: "amber", text: "Tiba, menunggu konfirmasi" };
  if (s.includes("HEADING") || s.includes("MAYBE")) return { cls: "amber", text: "Kemungkinan menuju SOS" };
  if (s.includes("NEARBY")) return { cls: "amber", text: "Kandidat terdekat" };
  return { cls: "gray", text: "Terpantau" };
}

/** Confidence 0..100 → { level, display 0..1 }. */
export function confidenceTone(score: number): { cls: string; display: string } {
  const norm = score / 100;
  const cls = norm >= 0.8 ? "green" : norm >= 0.5 ? "amber" : "red";
  return { cls, display: norm.toFixed(2) };
}

const EVENT_MAP: Record<string, { label: string; color: string }> = {
  TRACKING_STARTED: { label: "Tracking dimulai", color: "var(--st-gray)" },
  NEAREST_CANDIDATE_FOUND: { label: "Kandidat terdekat ditemukan", color: "var(--st-blue)" },
  NEARBY_CANDIDATE: { label: "Kandidat terdekat ditemukan", color: "var(--st-blue)" },
  MAYBE_HEADING: { label: "Kemungkinan menuju SOS", color: "var(--sem-amber)" },
  VEHICLE_ARRIVED_PENDING: { label: "Tiba, menunggu konfirmasi", color: "var(--sem-amber)" },
  ARRIVAL_CONFIRMED: { label: "Kedatangan terkonfirmasi", color: "var(--sem-green)" }
};

export function timelineEvent(eventType: string): { label: string; color: string } {
  return (
    EVENT_MAP[eventType] || {
      label: eventType.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase()),
      color: "var(--st-gray)"
    }
  );
}

export function primaryFirst(candidates: VehicleCandidate[]): VehicleCandidate[] {
  return [...candidates].sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || b.confidence_score - a.confidence_score);
}

/* ============================================================
   Model tahap insiden SOS (dipakai stepper detail tiket & timeline
   vertikal panel Peta). Satu sumber logika agar wording konsisten.
   ============================================================ */

export type StageState = "done" | "active" | "pending" | "muted";

export interface SosStage {
  key: string;
  label: string;
  /** Status ringkas untuk pill stepper horizontal. */
  short: string;
  /** Kalimat status detail untuk banner / timeline vertikal. */
  detail: string;
  /** Jam peristiwa (bila ada) untuk timeline vertikal. */
  time: string;
  state: StageState;
}

/** Data minimum tiket SOS untuk membangun tahap (kompatibel SosTicketDetail & SosTicket peta). */
export interface SosStageInput {
  ai_origin?: boolean;
  ticket_status?: number;
  dispatched_at?: string | null;
  completed_at?: string | null;
  created_at?: string | null;
  response_summary?: {
    response_status?: string;
    arrival_confirmed_at?: string | null;
    handling_started_at?: string | null;
    primary_vehicle_label?: string | null;
  } | null;
}

const EN_ROUTE_STATUSES = ["NEARBY_CANDIDATE", "LIKELY_HEADING_TO_SOS", "ARRIVED_PENDING_CONFIRMATION"];

/**
 * Bangun 4 tahap insiden untuk TIKET yang sudah di-dispatch:
 * Deteksi/Lapor → Verifikasi/Dispatch → Penanganan → Selesai.
 * Tahap Penanganan bergerak: menunggu unit (b) → menuju lokasi (c) → ditangani (d).
 * Sub-status "menunggu dispatch" (a) tidak dipakai di sini (tiket pasti sudah dispatch).
 */
export function buildSosStages(t: SosStageInput): SosStage[] {
  const ai = Boolean(t.ai_origin);
  const completed = t.ticket_status === 2;
  const inHandling = t.ticket_status === 3;
  const rs = t.response_summary?.response_status ?? "";
  const arrived = Boolean(t.response_summary?.arrival_confirmed_at) || rs === "ARRIVAL_CONFIRMED";
  const enRoute = EN_ROUTE_STATUSES.includes(rs);
  const unit = t.response_summary?.primary_vehicle_label || "";

  // Tahap 3 — Penanganan (dinamis).
  let handleShort: string;
  let handleDetail: string;
  let handleState: StageState;
  if (completed) {
    handleShort = "Selesai";
    handleDetail = "Penanganan oleh petugas telah selesai";
    handleState = "done";
  } else if (arrived || inHandling) {
    handleShort = "Ditangani";
    handleDetail = "Sedang dalam penanganan petugas";
    handleState = "active";
  } else if (enRoute) {
    handleShort = "Menuju lokasi";
    handleDetail = unit
      ? `Kendaraan petugas (${unit}) sedang menuju lokasi insiden`
      : "Kendaraan petugas sedang menuju lokasi insiden";
    handleState = "pending";
  } else {
    handleShort = "Menunggu unit";
    handleDetail = "Menunggu kendaraan petugas datang";
    handleState = "pending";
  }

  return [
    {
      key: "detect",
      label: ai ? "Deteksi AI" : "Lapor SOS",
      short: formatTime(t.created_at) || (ai ? "Terdeteksi" : "Dilaporkan"),
      detail: ai ? "Insiden terdeteksi otomatis oleh AI CCTV" : "Laporan darurat diterima dari warga",
      time: formatTime(t.created_at),
      state: "done"
    },
    {
      key: "verify",
      label: ai ? "Verifikasi Operator" : "Dispatch Unit",
      short: formatTime(t.dispatched_at) || (ai ? "Terverifikasi" : "Ditugaskan"),
      detail: ai ? "Insiden diverifikasi operator & dieskalasi ke SOS" : "Unit petugas ditugaskan ke lokasi",
      time: formatTime(t.dispatched_at),
      state: "done"
    },
    {
      key: "handle",
      label: "Penanganan",
      short: handleShort,
      detail: handleDetail,
      time: formatTime(t.response_summary?.handling_started_at),
      state: handleState
    },
    completed
      ? {
          key: "done",
          label: "Selesai",
          short: formatTime(t.completed_at) || "Selesai",
          detail: "Tiket selesai dan ditutup",
          time: formatTime(t.completed_at),
          state: "done"
        }
      : { key: "done", label: "Selesai", short: "Belum", detail: "Belum selesai", time: "", state: "muted" }
  ];
}

/**
 * Tahap untuk SOS DARURAT yang belum di-dispatch (panel Peta): hanya Lapor →
 * Menunggu dispatch. Di sinilah sub-status (a) muncul secara alami.
 */
export function buildSosNewStages(createdAt?: string | null): SosStage[] {
  return [
    {
      key: "report",
      label: "Lapor SOS",
      short: formatTime(createdAt) || "Dilaporkan",
      detail: "Laporan darurat diterima dari warga",
      time: formatTime(createdAt),
      state: "done"
    },
    {
      key: "dispatch",
      label: "Dispatch",
      short: "Menunggu",
      detail: "Menunggu dispatch unit petugas",
      time: "",
      state: "pending"
    }
  ];
}

/** Tahap yang sedang jadi fokus (untuk banner "status saat ini"). */
export function currentStage(stages: SosStage[]): SosStage {
  return (
    stages.find((s) => s.state === "active") ??
    stages.find((s) => s.state === "pending") ??
    stages[stages.length - 1]
  );
}
