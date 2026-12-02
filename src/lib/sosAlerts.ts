/* ============================================================
   Klien "SOS Alert" mentah (panggilan darurat warga) dari
   /api/sos-alerts (BUKAN tiket operator /sos-tickets, BUKAN
   insiden AI /incident-alerts). Ini SOS yang belum/baru masuk:
   status 0 = baru (menunggu dispatch), 1 = dispatched, 3 = ditangani.

   Dipakai untuk notifikasi realtime SOS baru + kartu "menunggu
   penanganan" di worklist + aksi Dispatch. Semua butuh bearer.
   ============================================================ */

import { api } from "@/lib/api";
import type { SosReporter } from "@/types/sos";

/** Kode status SOS mentah (selaras backend sos-ticket.service). */
export const SOS_STATUS = {
  NEW: 0,
  DISPATCHED: 1,
  COMPLETED: 2,
  IN_HANDLING: 3
} as const;

/** Kamera terdekat untuk konteks SOS (jarak + tautan stream). */
export interface SosNearestCamera {
  id: number | string;
  cctv_name: string | null;
  cctv_url: string | null;
  antmedia_id: string | null;
  stream_play_url: string | null;
  distance_km?: number | null;
  distance_meters?: number | null;
}

/** Payload alert SOS mentah dari /sos-alerts (list & stream). */
export interface SosAlert {
  sos_id: number;
  user_id: number | null;
  user: SosReporter | null;
  branch_id: number | null;
  branch_code: string | null;
  branch_name: string | null;
  /** 0=baru, 1=dispatched, 3=ditangani (status "aktif" yang di-stream). */
  status: number;
  latitude: number | null;
  longitude: number | null;
  created_at: string | null;
  nearest_camera_count: number;
  nearest_cameras: SosNearestCamera[];
  primary_camera: SosNearestCamera | null;
}

/** True bila SOS belum ditangani (status baru) → butuh dispatch. */
export function isNewSos(a: SosAlert): boolean {
  return Number(a.status) === SOS_STATUS.NEW;
}

/** Nama pelapor (gabung depan+belakang) atau "—". */
export function reporterName(a: SosAlert): string {
  const u = a.user;
  const name = [u?.first_name, u?.last_name].filter(Boolean).join(" ").trim();
  return name || "Pelapor tak dikenal";
}

/** Label lokasi ringkas: ruas · cabang. */
export function sosPlace(a: SosAlert): string {
  return Array.from(new Set([a.branch_name, a.branch_code].filter(Boolean))).join(" · ") || "—";
}

/** Ambil daftar SOS mentah aktif (sudah difilter scope cabang server). */
export async function getSosAlerts(): Promise<SosAlert[]> {
  const data = await api.get<SosAlert[]>("/sos-alerts");
  return Array.isArray(data) ? data : [];
}

/** Payload dispatch SOS → membuat tiket operator. */
export interface DispatchSosBody {
  incident_type: string;
  initial_chronology: string;
  vehicle_type?: string;
}

/** Dispatch sebuah SOS (buat tiket). POST /sos-tickets/dispatch. */
export function dispatchSos(sosId: number, body: DispatchSosBody): Promise<unknown> {
  return api.post("/sos-tickets/dispatch", {
    sos_id: sosId,
    incident_type: body.incident_type,
    initial_chronology: body.initial_chronology,
    ...(body.vehicle_type ? { vehicle_type: body.vehicle_type } : {})
  });
}
