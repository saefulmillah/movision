/* ============================================================
   Model item worklist gabungan: tiket SOS + alert Insiden AI.
   Data tetap dua stream terpisah (TicketsContext & IncidentAlertsContext);
   di sini hanya disatukan jadi satu daftar berurut untuk UI worklist.
   ============================================================ */

import type { SosTicketDetail } from "@/types/sos";
import type { IncidentAlert, IncidentType } from "@/lib/incidentAlerts";
import type { SosAlert } from "@/lib/sosAlerts";

/** Kategori filter: semua, tiket SOS, atau per jenis insiden AI. */
export type WorkCategory = "all" | "sos" | IncidentType;

export type WorkItem =
  | { source: "sos"; id: string; at: number; ticket: SosTicketDetail }
  | { source: "sosnew"; id: string; at: number; sos: SosAlert }
  | { source: "aid"; id: string; at: number; alert: IncidentAlert };

function timeOf(value?: string | null): number {
  if (!value) return 0;
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? 0 : t;
}

/** Normalisasi nama ruas untuk pembandingan filter. */
export function normRuas(raw?: string | null): string {
  return (raw ?? "").toLowerCase().replace(/[\s_]+/g, " ").replace(/\s*-\s*/g, "-").trim();
}

/** Gabung & urutkan (terbaru di atas). `newSos` = SOS baru menunggu dispatch. */
export function buildWorkItems(
  tickets: SosTicketDetail[],
  alerts: IncidentAlert[],
  newSos: SosAlert[] = []
): WorkItem[] {
  const items: WorkItem[] = [
    ...newSos.map<WorkItem>((s) => ({
      source: "sosnew",
      id: `sosnew:${s.sos_id}`,
      at: timeOf(s.created_at),
      sos: s
    })),
    ...tickets.map<WorkItem>((t) => ({
      source: "sos",
      id: `sos:${t.ticket_no}`,
      at: timeOf(t.created_at ?? t.updated_at),
      ticket: t
    })),
    ...alerts.map<WorkItem>((a) => ({
      source: "aid",
      id: `aid:${a.incident_id}`,
      at: timeOf(a.last_seen_at ?? a.started_at),
      alert: a
    }))
  ];
  // Prioritas tampil: SOS baru (menunggu dispatch) selalu paling atas, lalu
  // tiket SOS aktif, lalu insiden AI; di dalam tiap grup, terbaru di atas.
  return items.sort((x, y) => prio(x) - prio(y) || y.at - x.at);
}

function prio(i: WorkItem): number {
  if (i.source === "sosnew") return 0;
  if (i.source === "sos") return 1;
  return 2;
}

/**
 * Filter berdasarkan kategori + ruas. Ruas hanya berlaku untuk item AID
 * (tiket SOS selalu tampil).
 */
export function filterItems(items: WorkItem[], category: WorkCategory, ruas: string | null): WorkItem[] {
  const want = ruas ? normRuas(ruas) : null;
  return items.filter((i) => {
    if (category === "sos" && i.source !== "sos" && i.source !== "sosnew") return false;
    if (category !== "all" && category !== "sos") {
      if (i.source !== "aid" || i.alert.type !== category) return false;
    }
    if (want) {
      if (i.source !== "aid") return false;
      if (normRuas(i.alert.ruas) !== want) return false;
    }
    return true;
  });
}

/** Petakan kategori → daftar jenis untuk query history (null = semua jenis). */
export function categoryToTypes(category: WorkCategory): IncidentType[] | undefined {
  if (category === "all" || category === "sos") return undefined;
  return [category];
}

/** Daftar ruas unik dari alert AID (untuk dropdown filter), terurut. */
export function distinctRuas(alerts: IncidentAlert[]): string[] {
  const seen = new Map<string, string>();
  for (const a of alerts) {
    const raw = a.ruas?.trim();
    if (raw && !seen.has(normRuas(raw))) seen.set(normRuas(raw), raw);
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b, "id"));
}
