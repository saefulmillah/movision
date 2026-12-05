/**
 * Tautan ke papan "SOS & Insiden" (Kanban) — pintu masuk utama penanganan
 * SOS & insiden AI. Semua pintasan (toast, lonceng, strip SOS, kartu dashboard)
 * memakai helper ini agar tujuannya seragam.
 *
 * Parameter opsional membuka drawer item tertentu (dibaca KanbanPage):
 *   ?ticket=<ticket_no>  → tiket SOS (sedang ditangani)
 *   ?sos=<sos_id>        → SOS darurat baru (menunggu dispatch)
 *   ?aid=<incident_id>   → insiden AI
 */
export const SOS_BOARD_PATH = "/sos/kanban";

export interface SosBoardTarget {
  ticket?: string | null;
  sos?: number | string | null;
  aid?: number | string | null;
}

export function sosBoardLink(target: SosBoardTarget = {}): string {
  const params = new URLSearchParams();
  if (target.ticket) params.set("ticket", String(target.ticket));
  else if (target.sos != null && target.sos !== "") params.set("sos", String(target.sos));
  else if (target.aid != null && target.aid !== "") params.set("aid", String(target.aid));
  const qs = params.toString();
  return qs ? `${SOS_BOARD_PATH}?${qs}` : SOS_BOARD_PATH;
}

/** Ubah parameter deep-link menjadi id item worklist/Kanban (format buildWorkItems). */
export function workItemIdFromParams(params: URLSearchParams): string | null {
  const ticket = params.get("ticket");
  if (ticket) return `sos:${ticket}`;
  const sos = params.get("sos");
  if (sos) return `sosnew:${sos}`;
  const aid = params.get("aid");
  if (aid) return `aid:${aid}`;
  return null;
}
