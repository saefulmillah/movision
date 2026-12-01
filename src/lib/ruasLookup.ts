/* ============================================================
   Mapping nama ruas bebas (mis. dari incident AI) → entri master
   ruas (m_ruas) via GET /traffic-flow/ruas — sumber ruas yang sama
   dipakai seragam di seluruh app (lihat RuasSelect).

   Pencocokan memakai normalisasi string (lowercase, rapikan spasi &
   pemisah) terhadap `nama_ruas`, sehingga "JORR - S", "jorr-s", dan
   "JORR  -  S" sama. Bila tak cocok → null (pemanggil tampilkan
   string asli apa adanya).
   ============================================================ */

import { useEffect, useState } from "react";
import { trafficFlow } from "@/lib/trafficFlow";
import type { RuasItem, RuasListResp } from "@/lib/trafficFlow";

/**
 * Cache promise bersama agar banyak pemakai berbagi satu request /ruas.
 * Catatan: GET /traffic-flow/ruas digate modul `traffic_flow`; pemegang
 * `incident.alert.view` (operator_sos dll.) bisa dapat 403. Maka kegagalan
 * DI-cache sebagai daftar kosong (bukan di-retry) agar tak menimbulkan 403
 * berulang — mapping cukup degrade ke string ruas mentah. Pemetaan m_ruas
 * penuh untuk role AID sebaiknya disediakan backend pada payload incident.
 */
let ruasCache: Promise<RuasListResp> | null = null;
function loadRuas(): Promise<RuasListResp> {
  if (!ruasCache) {
    ruasCache = trafficFlow.ruas().catch(() => ({ count: 0, items: [] }) as RuasListResp);
  }
  return ruasCache;
}

/** Kunci normalisasi untuk pencocokan nama ruas. */
export function normalizeRuas(raw: string | null | undefined): string {
  return (raw ?? "")
    .toLowerCase()
    .replace(/[\s_]+/g, " ")
    .replace(/\s*-\s*/g, "-")
    .trim();
}

export type RuasResolver = (raw: string | null | undefined) => RuasItem | null;

/**
 * Hook: memuat master ruas sekali, lalu sediakan `resolveRuas` untuk
 * memetakan nama ruas incident → RuasItem (m_ruas). `ready` menandai
 * daftar sudah termuat.
 */
export function useRuasLookup(): { resolveRuas: RuasResolver; ready: boolean } {
  const [index, setIndex] = useState<Map<string, RuasItem> | null>(null);

  useEffect(() => {
    let alive = true;
    loadRuas()
      .then((d) => {
        if (!alive) return;
        const map = new Map<string, RuasItem>();
        for (const r of d.items ?? []) map.set(normalizeRuas(r.nama_ruas), r);
        setIndex(map);
      })
      .catch(() => {
        /* biarkan null → resolveRuas selalu null */
      });
    return () => {
      alive = false;
    };
  }, []);

  const resolveRuas: RuasResolver = (raw) => {
    if (!index || !raw) return null;
    return index.get(normalizeRuas(raw)) ?? null;
  };

  return { resolveRuas, ready: index !== null };
}
