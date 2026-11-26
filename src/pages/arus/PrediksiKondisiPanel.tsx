import { useCallback, useState } from "react";
import { Icon, Select } from "@/components/ui";
import type { SelectOption } from "@/components/ui";
import { usePolling } from "@/lib/usePolling";
import {
  trafficFlow, levelMeta, FORECAST_STATUS_META,
  type ForecastResp, type ForecastDay, type ForecastStatus
} from "@/lib/trafficFlow";
import { Hint } from "./parts";
import styles from "@/pages/modules.module.css";

const HORIZON_OPTIONS: SelectOption[] = [
  { value: "5", label: "5 hari ke depan" },
  { value: "7", label: "7 hari ke depan" },
  { value: "30", label: "30 hari ke depan" }
];

/** "06:00" / "06.00" → "06.00" (format jam gaya Indonesia). */
function jamFmt(s: string): string {
  return (s ?? "").replace(":", ".");
}

/** Tanggal "2026-11-27" → "27 Nov". */
function tglFmt(s: string): string {
  const d = new Date(`${s}T00:00:00`);
  if (Number.isNaN(d.getTime())) return s;
  return d.toLocaleDateString("id-ID", { day: "numeric", month: "short" });
}

function statusMeta(status: ForecastStatus) {
  return FORECAST_STATUS_META[status] ?? FORECAST_STATUS_META.normal_ramai;
}

function StatusBadge({ day }: { day: ForecastDay }) {
  const m = statusMeta(day.status);
  return (
    <span
      style={{
        display: "inline-flex", alignItems: "center", gap: 6, padding: "2px 8px", borderRadius: 999,
        fontSize: "var(--fs-xs)", fontWeight: 600, lineHeight: 1.2, whiteSpace: "nowrap",
        color: m.color, background: `${m.color}1f`, border: `1px solid ${m.color}55`
      }}
    >
      <span style={{ width: 7, height: 7, borderRadius: "50%", background: m.color }} />
      {day.status_label || m.label}
    </span>
  );
}

/** Histogram 24 jam: tinggi bar ∝ volume prediksi, warna dari level (LEVEL_META). */
function HourHistogram({ hours }: { hours: ForecastDay["hours"] }) {
  const max = Math.max(1, ...hours.map((h) => h.vol_pred || 0));
  return (
    <div
      style={{
        display: "grid", gridTemplateColumns: "repeat(24, 1fr)", alignItems: "end",
        gap: 1, height: 48, marginTop: 2
      }}
      aria-hidden
    >
      {hours.map((h) => {
        const color = levelMeta(h.level).color;
        const ratio = (h.vol_pred || 0) / max;
        const hpct = Math.max(h.vol_pred > 0 ? 8 : 3, Math.round(ratio * 100));
        return (
          <div
            key={h.jam}
            title={`Jam ${String(h.jam).padStart(2, "0")}.00 · ${levelMeta(h.level).label}`}
            style={{
              height: `${hpct}%`, minHeight: 2, borderRadius: "2px 2px 0 0",
              background: color, opacity: h.level === "n/a" ? 0.35 : 0.9
            }}
          />
        );
      })}
    </div>
  );
}

function DayCard({ day }: { day: ForecastDay }) {
  return (
    <div style={{ background: "var(--surface-2)", border: "1px solid var(--line)", borderRadius: "var(--r-2xl)", padding: "12px 14px", display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <div style={{ display: "flex", flexDirection: "column", lineHeight: 1.25 }}>
          <strong style={{ fontSize: "var(--fs-sm)" }}>{day.dow_label}</strong>
          <span style={{ fontSize: "var(--fs-xs)", color: "var(--text-muted)" }}>{tglFmt(day.tanggal)}</span>
        </div>
        <StatusBadge day={day} />
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "var(--fs-xs)", color: "var(--text-muted)", minHeight: 18 }}>
        <Icon name="clock" size={13} />
        {day.peak_windows.length ? (
          <span>
            Jam puncak{" "}
            {day.peak_windows.map((w, i) => (
              <span key={i} style={{ fontWeight: 600, color: "var(--text)" }}>
                {i > 0 ? ", " : ""}{jamFmt(w.from)} – {jamFmt(w.to)}
              </span>
            ))}
          </span>
        ) : (
          <span>Tidak ada lonjakan menonjol</span>
        )}
      </div>

      <HourHistogram hours={day.hours} />
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "10px", color: "var(--text-muted)" }}>
        <span>00</span><span>06</span><span>12</span><span>18</span><span>23</span>
      </div>
    </div>
  );
}

export function PrediksiKondisiPanel({ ruas }: { ruas?: string }) {
  const [days, setDays] = useState("5");

  const fetcher = useCallback(
    () => trafficFlow.forecast({ ruas: ruas || undefined, days: Number(days) }),
    [ruas, days]
  );
  const { data, loading, error } = usePolling<ForecastResp>(fetcher, 300000, [ruas, days]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <strong style={{ fontSize: "var(--fs-sm)" }}>Prediksi Kondisi Lalu Lintas</strong>
          <span className={styles.muted} style={{ fontSize: "var(--fs-xs)" }}>
            Indikasi pola per jam untuk hari-hari ke depan — dari pola historis, bukan kepastian.
          </span>
        </div>
        <span className={styles.headSpacer} style={{ flex: 1 }} />
        <Select className={styles.filter} value={days} onValueChange={setDays} options={HORIZON_OPTIONS} icon="calendar-range" ariaLabel="Horizon prediksi" />
      </div>

      {error && !data ? (
        <Hint style={{ margin: 0 }}>Gagal memuat prediksi: {error}</Hint>
      ) : !data ? (
        <Hint style={{ margin: 0 }}>{loading ? "Memuat prediksi…" : "Belum ada data prediksi."}</Hint>
      ) : data.items.length === 0 ? (
        <Hint style={{ margin: 0 }}>Belum ada data prediksi untuk rentang ini.</Hint>
      ) : (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: "var(--sp-4)" }}>
            {data.items.map((day) => (
              <DayCard key={day.tanggal} day={day} />
            ))}
          </div>
          {data.catatan && (
            <span className={styles.muted} style={{ fontSize: "var(--fs-xs)" }}>{data.catatan}</span>
          )}
        </>
      )}
    </div>
  );
}
