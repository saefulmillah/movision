import type { CSSProperties } from "react";
import type { KpiBlockData, KpiCell } from "@/types/pendapatan";
import styles from "./PendapatanKpiCards.module.css";

interface PendapatanKpiCardsProps {
  kpiMonth: KpiBlockData;
  kpiSd: KpiBlockData;
  monthLabel: string;
  sdLabel: string;
  /** Satuan tampilan nilai. "miliar" (default, halaman) = juta ÷ 1000, 2 desimal.
   *  "juta" (slide presentasi) = nilai juta penuh tanpa desimal. */
  unit?: "miliar" | "juta";
  /** Mode presentasi: ukuran diskalakan ke layar (lebih besar & profesional). */
  presentation?: boolean;
}

type Unit = "miliar" | "juta";

/** Angka (Rp juta) → string sesuai satuan, TANPA prefiks "Rp". */
function fmtNum(juta: number, unit: Unit): string {
  if (unit === "juta") return juta.toLocaleString("id-ID", { maximumFractionDigits: 0 });
  return (juta / 1000).toLocaleString("id-ID", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Nilai Rp juta → "Rp …"; "–" bila tak valid. */
function fmtRp(juta: number | null | undefined, unit: Unit): string {
  if (juta == null || !Number.isFinite(juta)) return "–";
  return `Rp ${fmtNum(juta, unit)}`;
}

/** Selisih realisasi − RKAP bertanda (+ / −), tanpa "Rp". */
function fmtDelta(juta: number, unit: Unit): string {
  if (!Number.isFinite(juta)) return "–";
  const abs = fmtNum(Math.abs(juta), unit);
  if (abs === fmtNum(0, unit)) return abs;
  return `${juta > 0 ? "+" : "−"}${abs}`;
}

/** % pencapaian presisi 2 desimal dari real/rkap (backend membulatkan ke bilangan
 *  bulat — di sini dihitung ulang agar 96,51% tak tampil sebagai 97%). */
function preciseAch(cell: KpiCell): number {
  if (cell.rkap) return (cell.real / cell.rkap) * 100;
  return Number(cell.ach) || 0;
}

/** Status capaian — selaras badge %ACH grafik: ≥100 hijau, 90–<100 amber, <90 merah. */
type Tone = "good" | "warn" | "bad";
function toneOf(ach: number): Tone {
  if (ach >= 100) return "good";
  if (ach >= 90) return "warn";
  return "bad";
}

/** "SD November 2026" / "s.d November 2026" → "November 2026". */
function bareMonth(label: string): string {
  return label.replace(/^\s*(s\.?\s?d\.?|sd)\s+/i, "").trim();
}

/** Ikon kalender untuk header periode (mewarisi currentColor). */
const IcCalendar = (
  <svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="4.5" width="18" height="16" rx="2.5" />
    <path d="M3 9.5h18M8 2.5v4M16 2.5v4" />
  </svg>
);

interface ItemModel {
  label: string;
  cell: KpiCell;
  total?: boolean;
}

function LedgerItem({ model, unit }: { model: ItemModel; unit: Unit }) {
  const { cell } = model;
  const ach = preciseAch(cell);
  const tone = toneOf(ach);
  const delta = cell.real - cell.rkap;
  const pct = Math.max(4, Math.min(100, ach));
  const achStr = `${ach.toLocaleString("id-ID", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
  return (
    <div className={`${styles.item} ${styles[`tone_${tone}`]} ${model.total ? styles.itemTotal : ""}`}>
      <div className={styles.itemTop}>
        <span className={styles.itemLabel}>{model.label}</span>
        <span className={styles.achBadge}>{achStr}</span>
      </div>
      <div className={styles.itemValue}>{fmtRp(cell.real, unit)}</div>
      <div className={styles.itemMeta}>
        <span className={styles.rkap}>
          RKAP <b className={styles.rkapVal}>{fmtNum(cell.rkap, unit)}</b>
        </span>
        <span className={styles.delta}>{fmtDelta(delta, unit)}</span>
      </div>
      <div className={styles.track}>
        <div className={styles.fill} style={{ width: `${pct}%` } as CSSProperties} />
        <div className={styles.mark} />
      </div>
    </div>
  );
}

/**
 * KPI Pendapatan sebagai dua "unified ledger card" berdampingan: Bulan Berjalan &
 * Kumulatif (YTD). Tiap kartu memuat 3 metrik (Tol / Usaha Lainnya / Total) dalam
 * kolom ber-pembatas tipis; Total diberi penekanan halus. Dipakai halaman & slide.
 * Satuan nilai mengikuti prop `unit`: "miliar" (default) atau "juta" (slide).
 */
export function PendapatanKpiCards({
  kpiMonth,
  kpiSd,
  monthLabel,
  sdLabel,
  unit = "miliar",
  presentation = false
}: PendapatanKpiCardsProps) {
  const month = bareMonth(monthLabel || sdLabel || "");
  const sdMonth = bareMonth(sdLabel || monthLabel || "");
  const groups = [
    {
      key: "month",
      title: "Bulan Berjalan",
      sub: month,
      ytd: false,
      block: kpiMonth
    },
    {
      key: "ytd",
      title: "Kumulatif (YTD)",
      sub: sdMonth ? `s.d ${sdMonth}` : "",
      ytd: true,
      block: kpiSd
    }
  ];

  return (
    <div className={`${styles.kpiGroups} ${presentation ? styles.pres : ""}`}>
      {groups.map((g) => (
        <section key={g.key} className={`${styles.ledger} ${g.ytd ? styles.ledgerYtd : ""}`} aria-label={`${g.title} ${g.sub}`}>
          <header className={styles.ledgerHead}>
            <span className={styles.ledgerIcon}>{IcCalendar}</span>
            <span className={styles.ledgerTitle}>{g.title}</span>
            {g.sub && <span className={styles.ledgerSub}>{g.sub}</span>}
            <span className={styles.ledgerUnit}>dalam {unit}</span>
          </header>
          <div className={styles.ledgerRow}>
            <LedgerItem unit={unit} model={{ label: "Pendapatan Tol", cell: g.block.tol }} />
            <LedgerItem unit={unit} model={{ label: "Usaha Lainnya", cell: g.block.usaha_lainnya }} />
            <LedgerItem unit={unit} model={{ label: "Total Pendapatan", cell: g.block.total, total: true }} />
          </div>
        </section>
      ))}
    </div>
  );
}
