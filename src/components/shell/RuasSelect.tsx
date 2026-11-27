import { useEffect, useMemo, useState } from "react";
import { Select } from "@/components/ui";
import type { SelectOption } from "@/components/ui";
import { trafficFlow, type RuasListResp } from "@/lib/trafficFlow";

/* ============================================================
   RuasSelect — pemilih RUAS operasional yang seragam seluruh app.
   Dropdown ter-group per regional (header regional_label, nama ruas
   menjorok), dengan opsi "Semua Ruas" di paling atas. Sumbernya
   GET /traffic-flow/ruas (field regional + regional_label dari backend,
   sudah terurut per regional → nama ruas).

   CATATAN DIMENSI: komponen ini memilih RUAS (nama_ruas), yang dipakai
   endpoint traffic-flow ber-parameter `ruas` (hourly/forecast/prediksi-vs).
   JANGAN pakai ini untuk memilih CABANG/branch (dimensi lain, pakai id) —
   lihat BranchPicker.
   ============================================================ */

const ALL = "__all__";

// Cache promise agar banyak instance berbagi satu request /ruas
// (daftar ruas jarang berubah; diambil sekali per sesi halaman).
let ruasCache: Promise<RuasListResp> | null = null;
function loadRuas(): Promise<RuasListResp> {
  if (!ruasCache) {
    ruasCache = trafficFlow.ruas().catch((err) => {
      ruasCache = null; // izinkan retry pada mount berikutnya bila gagal
      throw err;
    });
  }
  return ruasCache;
}

export interface RuasSelectProps {
  /** Nilai terpilih = nama_ruas; string kosong ("") berarti Semua Ruas. */
  value: string;
  /** Dipanggil dengan nama_ruas, atau "" untuk Semua Ruas. */
  onValueChange: (ruas: string) => void;
  className?: string;
  ariaLabel?: string;
  /** Label opsi "semua" (default "Semua Ruas"). */
  allLabel?: string;
}

export function RuasSelect({
  value,
  onValueChange,
  className,
  ariaLabel = "Ruas",
  allLabel = "Semua Ruas"
}: RuasSelectProps) {
  const [data, setData] = useState<RuasListResp | null>(null);

  useEffect(() => {
    let alive = true;
    loadRuas()
      .then((d) => {
        if (alive) setData(d);
      })
      .catch(() => {
        /* biarkan hanya opsi "Semua Ruas" */
      });
    return () => {
      alive = false;
    };
  }, []);

  const options = useMemo<SelectOption[]>(
    () => [
      { value: ALL, label: allLabel },
      ...(data?.items ?? []).map((r) => ({
        value: r.nama_ruas,
        label: r.nama_ruas,
        group: r.regional_label || undefined
      }))
    ],
    [data, allLabel]
  );

  return (
    <Select
      className={className}
      icon="route"
      ariaLabel={ariaLabel}
      value={value === "" ? ALL : value}
      onValueChange={(v) => onValueChange(v === ALL ? "" : v)}
      options={options}
    />
  );
}
