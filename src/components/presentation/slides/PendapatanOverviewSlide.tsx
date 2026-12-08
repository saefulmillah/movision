import { useId, type CSSProperties } from "react";
import { Bar, BarChart, CartesianGrid, Customized, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { EmptyState } from "@/components/ui";
import { SlideFrame } from "@/components/presentation/SlideFrame";
import { useChartAnimation } from "@/components/presentation/chartAnimation";
import { PendapatanKpiCards } from "@/pages/rapat-direktorat/pendapatan/PendapatanKpiCards";
import type { PeriodData, RuasBar } from "@/types/pendapatan";
import { toOperationalRuas } from "@/lib/ruasAlias";
import styles from "./PendapatanOverviewSlide.module.css";

/* ============================================================
   Slide overview Pendapatan: KPI cards + 2 grafik pencapaian per ruas
   (RKAP vs Realisasi). Grafik memakai Recharts — sama dengan slide Rapat
   Direktorat lain (Rencana Pendapatan, LHR/PHR vs BP) — agar konsisten.
   Skala tinggi batang linear (proporsional nilai); % pencapaian berupa pil
   sederhana tepat di bawah nama ruas pada sumbu X.
   ============================================================ */

interface PendapatanOverviewSlideProps {
  data: PeriodData | null;
  periodLabel: string;
  /** Label scope aktif (regional/cabang); null/undefined untuk divisi. */
  scopeLabel?: string | null;
  /** Pengali ukuran font label grafik (1 = normal). */
  fontScale?: number;
}

// Ruas yang disembunyikan dari grafik per-ruas (belum operasional penuh / distorsi
// perbandingan): PALTUNG & LINGKAR PKU. Hanya tampilan batang grafik yang disaring —
// KPI & Total (dihitung backend) tetap utuh. Dicocokkan tahan spasi/alias operasional.
const HIDDEN_RUAS = new Set(["PALTUNG", "LINGKARPKU"]);
function isHiddenRuas(code: string): boolean {
  const norm = (s: string) => s.toUpperCase().replace(/[\s_-]+/g, "");
  return HIDDEN_RUAS.has(norm(code)) || HIDDEN_RUAS.has(norm(toOperationalRuas(code)));
}

export function PendapatanOverviewSlide({ data, periodLabel, scopeLabel, fontScale = 1 }: PendapatanOverviewSlideProps) {
  if (!data) {
    return (
      <SlideFrame title="Pendapatan Tol dan Lainnya">
        <div className={styles.stateBox}>
          <EmptyState icon="inbox" title="Data pendapatan tidak tersedia" description="Belum ada snapshot Pendapatan untuk periode ini." />
        </div>
      </SlideFrame>
    );
  }

  const monthLabel = data.meta.period_label_month;
  // periodLabel kini berawalan "s.d " (diseragamkan di context); judul grafik sudah
  // menambah "s.d " sendiri, jadi buang prefiks agar tak dobel ("s.d s.d ...").
  const sdLabel = data.meta.period_label_sd || periodLabel.replace(/^s\.d\s+/i, "");
  const periodForTitle = monthLabel || sdLabel;
  const scoped = Boolean(data.meta.scoped);
  const fromDataset = data.meta.tol_source === "lr_dataset";
  const scopeNote = fromDataset
    ? "KPI (Tol, Usaha Lainnya, Total) & Pendapatan Tol per ruas mengikuti dataset kinerja lingkup terpilih; LHR per ruas dari evaluasi divisi."
    : scoped
      ? "Pendapatan Tol (kumulatif s.d) mengikuti lingkup terpilih; Usaha Lainnya, Total, dan kolom Periode Ini pada tingkat Divisi."
      : null;

  return (
    <SlideFrame
      title="Pendapatan Tol dan Lainnya"
      rightMeta={
        <>
          Pendapatan <b>(dalam juta)</b>
        </>
      }
      scopeLabel={scopeLabel}
      footnote={scopeNote ?? undefined}
    >
      <div className={styles.kpiWrap}>
        <PendapatanKpiCards
          kpiMonth={data.kpi_month}
          kpiSd={data.kpi_sd}
          monthLabel={monthLabel}
          sdLabel={sdLabel}
          unit="juta"
          presentation
        />
      </div>

      <div className={styles.charts}>
        <ChartPanel title={`Pencapaian LHR s.d ${periodForTitle}`} data={data.lhr.filter((b) => !isHiddenRuas(b.ruas))} ariaLabel="Grafik pencapaian LHR per ruas" fs={fontScale} />
        <ChartPanel title={`Pencapaian Pendapatan Tol s.d ${periodForTitle}`} data={data.pendapatan_ruas.filter((b) => !isHiddenRuas(b.ruas))} ariaLabel="Grafik pencapaian pendapatan per ruas" fs={fontScale} />
      </div>
    </SlideFrame>
  );
}

function ChartPanel({ title, data, ariaLabel, fs = 1 }: { title: string; data: RuasBar[]; ariaLabel: string; fs?: number }) {
  return (
    <div className={styles.chartPanel}>
      <div className={styles.chartHead}>
        <h2 className={styles.chartTitle}>{title}</h2>
        <span className={styles.chartSpacer} />
        <span className={styles.legend}>
          <span className={styles.legItem}>
            <span className={`${styles.sw} ${styles.swRkap}`} />
            RKAP
          </span>
          <span className={styles.legItem}>
            <span className={`${styles.sw} ${styles.swReal}`} />
            Realisasi
          </span>
          <span className={styles.legSep} />
          <span className={styles.legItem}>
            <span className={styles.legTones}>
              <span className={styles.legTone} style={{ "--tone": "var(--sem-green)" } as CSSProperties} />
              <span className={styles.legTone} style={{ "--tone": "var(--sem-amber)" } as CSSProperties} />
              <span className={styles.legTone} style={{ "--tone": "var(--sem-red)" } as CSSProperties} />
            </span>
            % Pencapaian
          </span>
        </span>
      </div>
      <div className={styles.chartBody}>
        <AchievementBars data={data} ariaLabel={ariaLabel} fs={fs} />
      </div>
    </div>
  );
}

/* ----------------------- Grafik (Recharts) ----------------------- */

// Palet halus: RKAP biru tema (acuan/target), Realisasi amber (sorotan). Gradasi tipis
// atas→bawah memberi kedalaman tanpa terlihat "ramai".
const C = {
  // RKAP = biru tema (--st-blue), sama dengan nilai RKAP di KPI cards.
  rkapTop: "var(--st-blue)",
  rkapBot: "color-mix(in srgb, var(--st-blue) 68%, #000)",
  realTop: "#fbbf24",
  realBot: "#d97706",
  rkapInk: "color-mix(in srgb, var(--st-blue) 85%, #000)",
  realInk: "#b45309",
  axis: "#334155",
  grid: "#e2e8f0",
  region: "#94a3b8",
  sep: "#dbe2ec",
};
// Warna status % pencapaian — sama dengan badge %ACH di KPI cards:
// ≥100 hijau, 90–<100 amber, <90 merah.
function achTone(ach: number): string {
  if (ach >= 100) return "var(--sem-green)";
  if (ach >= 90) return "var(--sem-amber)";
  return "var(--sem-red)";
}
/** % pencapaian presisi dari real/rkap (backend membulatkan ke bilangan bulat). */
function preciseAch(d: RuasBar): number {
  if (d.rkap) return (d.real / d.rkap) * 100;
  return Number(d.ach) || 0;
}
const TAB: CSSProperties = { fontVariantNumeric: "tabular-nums" };
const tipStyle: CSSProperties = { background: "#fff", border: "1px solid #e4e9ef", borderRadius: 8, fontSize: 11, color: "#1f2d3f", padding: "4px 8px", ...TAB };
const idFmt = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });
const pctFmt = new Intl.NumberFormat("id-ID", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function regionLabel(reg: string | null): string {
  if (!reg) return "";
  return reg === "JKT" ? "JKT" : `REG ${reg}`;
}

// Tinggi sumbu X: baris nama ruas + pil % di bawahnya.
const X_AXIS_H = 44;
// Batang minimum (px) agar nilai sangat kecil tetap tampak sebagai batang.
const MIN_BAR = 6;

function AchievementBars({ data, ariaLabel, fs = 1 }: { data: RuasBar[]; ariaLabel: string; fs?: number }) {
  const anim = useChartAnimation();
  // ID gradien unik per instance (2 grafik per slide + salinan thumbnail).
  const gid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  if (!data.length) {
    return <EmptyState icon="inbox" title="Belum ada realisasi" description="Tidak ada ruas berrealisasi pada periode ini." />;
  }
  const xh = Math.round(X_AXIS_H * fs);
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: Math.round(40 * fs), right: 10, bottom: Math.round(14 * fs), left: 10 }} barGap={3} barCategoryGap="28%" role="img" aria-label={ariaLabel}>
        <defs>
          <linearGradient id={`${gid}-rkap`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" style={{ stopColor: C.rkapTop }} />
            <stop offset="100%" style={{ stopColor: C.rkapBot }} />
          </linearGradient>
          <linearGradient id={`${gid}-real`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={C.realTop} />
            <stop offset="100%" stopColor={C.realBot} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke={C.grid} strokeDasharray="4 4" />
        <XAxis dataKey="ruas" tick={<RuasTick rows={data} fs={fs} />} tickLine={false} axisLine={{ stroke: "#cbd5e1" }} interval={0} height={xh} />
        <YAxis hide domain={[0, "dataMax"]} />
        <Tooltip
          cursor={{ fill: "rgba(148,163,184,0.1)" }}
          contentStyle={tipStyle}
          labelFormatter={(label, payload) => {
            const p = payload && payload[0] && (payload[0].payload as RuasBar);
            return p ? `${toOperationalRuas(p.ruas)} · ${pctFmt.format(preciseAch(p))}%` : String(label);
          }}
          formatter={(v: number, n: string) => [idFmt.format(v), n]}
        />
        <Bar dataKey="rkap" name="RKAP" fill={`url(#${gid}-rkap)`} radius={[3, 3, 0, 0]} maxBarSize={24} minPointSize={MIN_BAR} isAnimationActive={anim} animationDuration={650}>
          <LabelList dataKey="rkap" content={topLabel(C.rkapInk, 500, fs)} />
        </Bar>
        <Bar dataKey="real" name="Realisasi" fill={`url(#${gid}-real)`} radius={[3, 3, 0, 0]} maxBarSize={24} minPointSize={MIN_BAR} isAnimationActive={anim} animationDuration={650}>
          <LabelList dataKey="real" content={topLabel(C.realInk, 700, fs)} />
        </Bar>
        <Customized component={RegionOverlay} rows={data} fs={fs} xh={xh} />
      </BarChart>
    </ResponsiveContainer>
  );
}

// Tick sumbu X: nama ruas (tebal) + pil % pencapaian sejajar horizontal di bawahnya.
// Gaya mengikuti badge %ACH KPI cards (sudut 6px, tint 14% + teks warna status).
function RuasTick({ x, y, index, rows, fs = 1 }: { x?: number; y?: number; index?: number; rows: RuasBar[]; fs?: number }) {
  const d = index != null ? rows[index] : undefined;
  if (!d || x == null || y == null) return null;
  const nameFs = Math.round(10.5 * fs);
  const pillFs = Math.round(12.5 * fs);
  const ach = preciseAch(d);
  const text = `${pctFmt.format(ach)}%`;
  const ph = Math.round(19 * fs);
  const pw = text.length * pillFs * 0.6 + Math.round(14 * fs);
  const py = y + nameFs + 6;
  const tone = achTone(ach);
  return (
    <g>
      <text x={x} y={y + 2} dy="0.71em" textAnchor="middle" fontSize={nameFs} fontWeight={700} fill={C.axis}>
        {toOperationalRuas(d.ruas)}
      </text>
      <rect x={x - pw / 2} y={py} width={pw} height={ph} rx={6} style={{ fill: tone, fillOpacity: 0.14 }} />
      <text x={x} y={py + ph / 2} textAnchor="middle" dominantBaseline="central" fontSize={pillFs} fontWeight={800} style={{ ...TAB, fill: tone }}>
        {text}
      </text>
    </g>
  );
}

// Label nilai di atas ujung batang, dimiringkan -45° agar angka lebar tidak saling
// bertabrakan dengan label batang di sebelahnya.
const LABEL_TILT = -45;
function topLabel(color: string, weight: number, fs = 1) {
  return (props: { x?: number | string; y?: number | string; width?: number | string; value?: number | string | null }) => {
    const v = props.value == null ? null : Number(props.value);
    if (v == null || !Number.isFinite(v) || Math.round(v) === 0) return null;
    const x = Number(props.x) || 0;
    const y = Number(props.y) || 0;
    const width = Number(props.width) || 0;
    const cx = x + width / 2;
    const ty = y - 4;
    return (
      <text x={cx} y={ty} textAnchor="start" transform={`rotate(${LABEL_TILT} ${cx} ${ty})`} fontSize={Math.round(9.5 * fs)} fontWeight={weight} style={{ ...TAB, fill: color }}>
        {idFmt.format(v)}
      </text>
    );
  };
}

// Overlay (via <Customized>): pemisah & label regional di bawah sumbu X.
interface OverlayProps {
  rows?: RuasBar[];
  fs?: number;
  xh?: number;
  xAxisMap?: Record<string, { scale?: AxisScale }>;
  offset?: { top: number; left: number; width: number; height: number };
}
type AxisScale = ((value: number | string) => number | undefined) & { bandwidth?: () => number; step?: () => number };

function RegionOverlay({ rows, fs = 1, xh = X_AXIS_H, xAxisMap, offset }: OverlayProps) {
  if (!rows || !rows.length || !xAxisMap || !offset) return null;
  const xScale = xAxisMap[Object.keys(xAxisMap)[0]]?.scale;
  if (!xScale || typeof xScale.bandwidth !== "function") return null;

  const bw = xScale.bandwidth();
  const step = typeof xScale.step === "function" ? xScale.step() : bw;
  const baseY = offset.top + offset.height;

  const bands: { reg: string; start: number; end: number }[] = [];
  rows.forEach((d, i) => {
    const reg = d.regional ?? "";
    const last = bands[bands.length - 1];
    if (last && last.reg === reg) last.end = i;
    else bands.push({ reg, start: i, end: i });
  });
  // Satu regional saja → label regional tak menambah informasi.
  if (bands.length < 2) return null;

  return (
    <g>
      {rows.map((d, i) => {
        if (i === 0 || d.regional === rows[i - 1].regional) return null;
        const left = xScale(d.ruas);
        if (left == null) return null;
        const sx = left - (step - bw) / 2;
        return <line key={`sep-${i}`} x1={sx} y1={offset.top - 6} x2={sx} y2={baseY + xh + 10} stroke={C.sep} strokeDasharray="3 3" />;
      })}
      {bands.map((b, i) => {
        const l = xScale(rows[b.start].ruas);
        const r = xScale(rows[b.end].ruas);
        if (l == null || r == null) return null;
        const cx = (l + r + bw) / 2;
        return (
          <text key={`reg-${i}`} x={cx} y={baseY + xh + 10} textAnchor="middle" fontSize={Math.round(9 * fs)} fontWeight={700} letterSpacing="0.06em" fill={C.region}>
            {regionLabel(b.reg)}
          </text>
        );
      })}
    </g>
  );
}
