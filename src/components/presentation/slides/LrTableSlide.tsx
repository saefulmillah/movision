import { Fragment, useMemo, useRef, useState } from "react";
import type { CSSProperties, MouseEvent as ReactMouseEvent } from "react";
import { EmptyState } from "@/components/ui";
import { SlideFrame } from "@/components/presentation/SlideFrame";
import type { BreakdownItem, EntityData, PeriodData } from "@/types/labaRugi";
import {
  buildColumns,
  cellVal,
  EXPANDABLE_PARENTS,
  fmtNum,
  fmtPct,
  LR_FOOTNOTES,
  LR_VIEW_TITLE,
  ROWS,
  type LrView
} from "@/lib/labaRugiView";
import styles from "./LrTableSlide.module.css";

interface LrTableSlideProps {
  view: LrView;
  data: PeriodData | null;
  periodLabel: string;
  /** Label scope aktif (regional/cabang); null/undefined untuk divisi. */
  scopeLabel?: string | null;
  /** Pengali ukuran font (dipakai untuk teks breakdown biaya). */
  fontScale?: number;
}

type Period = "konsol" | "month" | "sd" | "rkk" | "rkk_sd";

interface Col {
  key: string;
  label: string;
  tint: string;
  data: EntityData;
  realLabel: string;
  period: Period;
  code: string; // kunci lookup breakdown (entity code / konsol key)
  entityCode: string; // kelompok entitas
  groupFirst: boolean; // kolom pertama dalam grup entitas (pembatas tegas)
  isMonth: boolean; // kolom "periode ini"
}

interface Group {
  code: string;
  label: string;
  tint: string;
  span: number; // jumlah kolom = (#periode) × 2
  periods: { label: string; period: Period }[];
  /** Punya kolom rencana (RKK) yang bisa di-toggle lewat klik header. */
  expandable: boolean;
  /** Kolom rencana (RKK) sedang ditampilkan. */
  open: boolean;
}

export function LrTableSlide({ view, data, periodLabel, scopeLabel, fontScale = 1 }: LrTableSlideProps) {
  const isGrouped = view !== "konsol";
  const [expanded, setExpanded] = useState<Record<string, boolean>>({}); // breakdown vertikal per akun
  const [rkkOpen, setRkkOpen] = useState<Record<string, boolean>>({}); // kolom rencana (RKK) per ruas
  const toggleRkk = (code: string) => setRkkOpen((s) => ({ ...s, [code]: !s[code] }));

  // Label bulan huruf besar semua + prefiks "S.D" (seragam dgn view Konsolidasi).
  const monthLabelShort = (data?.period_month_label || "").replace(/\s*20\d\d$/, "").toUpperCase();
  const sdLabelShort = monthLabelShort ? `S.D ${monthLabelShort}` : "S.D";
  const rkkLabelShort = (data?.rkk_label || "").replace(/\s*20\d\d$/, "").toUpperCase();
  const rkkSdLabelShort = rkkLabelShort ? `S.D ${rkkLabelShort}` : "";

  const { cols, groups } = useMemo(() => {
    if (!data) return { cols: [] as Col[], groups: [] as Group[] };
    const base = buildColumns(data, view);
    if (!isGrouped) {
      const konsolCols: Col[] = base.map((c) => ({
        key: c.code,
        label: c.label,
        tint: c.tint,
        data: c.data,
        realLabel: c.realLabel,
        period: "konsol",
        code: c.code,
        entityCode: c.code,
        groupFirst: true,
        isMonth: false
      }));
      return { cols: konsolCols, groups: [] as Group[] };
    }
    // Rencana kolom per entitas, URUT: bulan (REAL) · s.d bulan (REAL) · RKK bulan
    // berikutnya (RKK) · s.d RKK (RKK). Tiap periode ditampilkan hanya bila datanya ada.
    const plan = ([
      { period: "month" as Period, label: monthLabelShort || "Bulan", src: data.entities_month, real: "REAL" },
      { period: "sd" as Period, label: sdLabelShort, src: data.entities, real: "REAL" },
      { period: "rkk" as Period, label: rkkLabelShort, src: data.entities_rkk, real: "RKK" },
      { period: "rkk_sd" as Period, label: rkkSdLabelShort, src: data.entities_rkk_sd, real: "RKK" }
    ] as { period: Period; label: string; src?: Record<string, EntityData>; real: string }[]).filter((p) => p.label);
    const outCols: Col[] = [];
    const outGroups: Group[] = [];
    for (const e of base) {
      // Periode yang punya data, dipecah: realisasi (bulan & s.d bulan) vs rencana (RKK & s.d RKK).
      const avail = plan.filter((p) => p.src && p.src[e.code]);
      const realP = avail.filter((p) => p.period === "month" || p.period === "sd");
      const rkkP = avail.filter((p) => p.period === "rkk" || p.period === "rkk_sd");
      // Kolom rencana (RKK) hanya di-toggle lewat klik header bila realisasi & rencana sama-sama ada.
      const expandable = realP.length > 0 && rkkP.length > 0;
      const open = !!rkkOpen[e.code];
      let periods = !expandable ? avail : open ? [...realP, ...rkkP] : realP;
      if (periods.length === 0) periods = [{ period: "sd" as Period, label: sdLabelShort, src: data.entities, real: "REAL" }];
      periods.forEach((p, i) => {
        outCols.push({
          key: `${e.code}-${p.period}`,
          label: p.label,
          tint: e.tint,
          data: (p.src && p.src[e.code]) || e.data,
          realLabel: p.real,
          period: p.period,
          code: e.code,
          entityCode: e.code,
          groupFirst: i === 0,
          isMonth: false
        });
      });
      outGroups.push({
        code: e.code,
        label: e.label,
        tint: e.tint,
        span: periods.length * 2,
        periods: periods.map((p) => ({ label: p.label, period: p.period })),
        expandable,
        open
      });
    }
    return { cols: outCols, groups: outGroups };
  }, [data, view, isGrouped, rkkOpen, monthLabelShort, sdLabelShort, rkkLabelShort, rkkSdLabelShort]);

  // Rentang indeks kolom-fisik (tiap Col = 2 kolom: RKAP & REAL) per grup entitas &
  // per periode, untuk menyorot header colspan saat kolom di-hover.
  const groupMeta = useMemo(() => {
    let off = 0;
    return groups.map((g) => {
      const n = g.periods.length;
      const c0 = off * 2;
      const periods = g.periods.map((_p, i) => ({ c0: (off + i) * 2, c1: (off + i) * 2 + 1 }));
      const meta = { code: g.code, c0, c1: c0 + n * 2 - 1, periods };
      off += n;
      return meta;
    });
  }, [groups]);

  // Crosshair kolom: disorot lewat DOM langsung (bukan state React) agar hover di tabel
  // besar tidak memicu re-render seluruh sel. Setiap sel/header ber-atribut indeks kolom;
  // kelas .colHl ditempel pada sel data (data-col) + header colspan yang mencakupinya (data-c0..c1).
  const tableRef = useRef<HTMLTableElement>(null);
  const hoverCol = useRef<number | null>(null);
  const applyColHl = (col: number | null) => {
    const table = tableRef.current;
    if (!table || col === hoverCol.current) return;
    hoverCol.current = col;
    table.querySelectorAll(`.${styles.colHl}`).forEach((el) => el.classList.remove(styles.colHl));
    if (col == null) return;
    table.querySelectorAll(`[data-col="${col}"]`).forEach((el) => el.classList.add(styles.colHl));
    table.querySelectorAll<HTMLElement>("[data-c0]").forEach((el) => {
      const c0 = Number(el.dataset.c0);
      const c1 = Number(el.dataset.c1);
      if (col >= c0 && col <= c1) el.classList.add(styles.colHl);
    });
  };
  const onTableOver = (e: ReactMouseEvent) => {
    const cell = (e.target as HTMLElement).closest<HTMLElement>("[data-col]");
    applyColHl(cell ? Number(cell.dataset.col) : null);
  };
  const onTableLeave = () => applyColHl(null);

  const itemsOf = (col: Col, id: string): BreakdownItem[] => {
    const bd = data?.breakdown;
    const map =
      col.period === "konsol"
        ? bd?.konsol
        : col.period === "month"
          ? bd?.entity_month
          : col.period === "rkk"
            ? bd?.entity_rkk
            : col.period === "rkk_sd"
              ? bd?.entity_rkk_sd
              : bd?.entity;
    return map?.[col.code]?.[id] || [];
  };
  const canExpand = (id: string) => EXPANDABLE_PARENTS.includes(id) && cols.some((c) => itemsOf(c, id).length > 0);
  const repItems = (id: string) =>
    cols.map((c) => itemsOf(c, id)).reduce((a, b) => (b.length > a.length ? b : a), [] as BreakdownItem[]);
  const toggleRow = (id: string) => setExpanded((e) => ({ ...e, [id]: !e[id] }));

  const rowTypeClass = (type: string) =>
    type === "section" ? styles.rSection : type === "total" ? styles.rTotal : type === "hpp" ? styles.rHpp : styles.rSub;

  const headerRows = isGrouped ? 3 : 2;
  const grpCls = (c: Col) => (c.groupFirst ? styles.grp : styles.grpSub);
  // Kolom RKK (rencana bulan berikutnya) ditandai tipe sub-kolom "RKK" di header →
  // pembeda realisasi vs rencana. REAL = realisasi, RKK = rencana.

  const footText = LR_FOOTNOTES[view];

  return (
    <SlideFrame
      title={LR_VIEW_TITLE[view]}
      subtitle={
        <>
          Periode <b>{periodLabel}</b>
        </>
      }
      rightMeta={
        <>
          RKAP vs Realisasi <b>(dalam juta)</b>
        </>
      }
      scopeLabel={scopeLabel}
      footnote={footText || undefined}
    >
      {!data || cols.length === 0 ? (
        <div className={styles.emptyBox}>
          <EmptyState
            icon="inbox"
            title="Belum ada data"
            description={`Data Laba Rugi untuk periode ${periodLabel} belum tersedia.`}
          />
        </div>
      ) : (
        <div className={styles.tableWrap} style={{ "--pfx-fs": fontScale } as CSSProperties}>
          <table
            ref={tableRef}
            className={`${styles.table} ${isGrouped ? styles.grouped : ""}`}
            onMouseOver={onTableOver}
            onMouseLeave={onTableLeave}
          >
            <thead>
              <tr>
                <th className={styles.corner} rowSpan={headerRows}>
                  Uraian
                </th>
                {isGrouped
                  ? groups.map((g, gi) => (
                      <th
                        key={g.code}
                        className={`${styles.hEntity} ${g.expandable ? styles.hEntityClickable : ""}`}
                        colSpan={g.span}
                        data-c0={groupMeta[gi]?.c0}
                        data-c1={groupMeta[gi]?.c1}
                        style={{ background: `var(--lr-${g.tint})` }}
                        onClick={g.expandable ? () => toggleRkk(g.code) : undefined}
                        role={g.expandable ? "button" : undefined}
                        tabIndex={g.expandable ? 0 : undefined}
                        aria-expanded={g.expandable ? g.open : undefined}
                        title={
                          g.expandable
                            ? g.open
                              ? "Sembunyikan kolom rencana (RKK)"
                              : "Tampilkan kolom rencana (RKK)"
                            : undefined
                        }
                        onKeyDown={
                          g.expandable
                            ? (ev) => {
                                if (ev.key === "Enter" || ev.key === " ") {
                                  ev.preventDefault();
                                  toggleRkk(g.code);
                                }
                              }
                            : undefined
                        }
                      >
                        <span className={styles.entityHead}>
                          {g.expandable && (
                            <span className={`${styles.chev} ${g.open ? styles.chevOpen : ""}`}>▸</span>
                          )}
                          {g.label}
                        </span>
                      </th>
                    ))
                  : cols.map((c, ci) => (
                      <th
                        key={c.key}
                        className={styles.hEntity}
                        colSpan={2}
                        data-c0={ci * 2}
                        data-c1={ci * 2 + 1}
                        style={{ background: `var(--lr-${c.tint})` }}
                      >
                        {c.label}
                      </th>
                    ))}
              </tr>

              {isGrouped && (
                <tr>
                  {groups.map((g, gi) => (
                    <Fragment key={g.code}>
                      {g.periods.map((p, i) => (
                        <th
                          key={`${g.code}-${p.period}`}
                          className={`${styles.hPeriod} ${i === 0 ? styles.grp : styles.grpSub}`}
                          colSpan={2}
                          data-c0={groupMeta[gi]?.periods[i]?.c0}
                          data-c1={groupMeta[gi]?.periods[i]?.c1}
                        >
                          {p.label}
                        </th>
                      ))}
                    </Fragment>
                  ))}
                </tr>
              )}

              <tr>
                {cols.map((c, ci) => (
                  <Fragment key={c.key}>
                    <th data-col={ci * 2} className={`${styles.hSub} ${grpCls(c)} ${c.isMonth ? styles.monthCell : ""}`}>
                      RKAP
                    </th>
                    <th data-col={ci * 2 + 1} className={`${styles.hSub} ${c.isMonth ? styles.monthCell : ""}`}>
                      {c.realLabel}
                    </th>
                  </Fragment>
                ))}
              </tr>
            </thead>

            <tbody>
              {ROWS.map((row) => {
                const isPct = row.id === "hpp";
                const expandable = canExpand(row.id);
                const isOpen = expandable && !!expanded[row.id];
                const items = expandable ? repItems(row.id) : [];
                return (
                  <Fragment key={row.id}>
                    <tr
                      className={`${rowTypeClass(row.type)} ${expandable ? styles.rowClickable : ""}`}
                      onClick={expandable ? () => toggleRow(row.id) : undefined}
                      role={expandable ? "button" : undefined}
                      tabIndex={expandable ? 0 : undefined}
                      aria-expanded={expandable ? isOpen : undefined}
                      onKeyDown={
                        expandable
                          ? (e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                toggleRow(row.id);
                              }
                            }
                          : undefined
                      }
                    >
                      <td className={styles.uraian}>
                        {expandable ? (
                          <span className={styles.expLabel}>
                            <span className={`${styles.chev} ${isOpen ? styles.chevOpen : ""}`}>▸</span>
                            {row.label}
                          </span>
                        ) : (
                          row.label
                        )}
                      </td>
                      {cols.map((c, ci) => {
                        const v = cellVal(c.data, row.id);
                        const a = isPct ? fmtPct(v[0]) : fmtNum(v[0]);
                        const b = isPct ? fmtPct(v[1]) : fmtNum(v[1]);
                        const mc = c.isMonth ? styles.monthCell : "";
                        return (
                          <Fragment key={`${row.id}-${c.key}`}>
                            <td data-col={ci * 2} className={`${styles.num} ${grpCls(c)} ${mc} ${a.neg ? styles.neg : ""}`}>
                              {a.t}
                            </td>
                            <td data-col={ci * 2 + 1} className={`${styles.num} ${mc} ${b.neg ? styles.neg : ""}`}>
                              {b.t}
                            </td>
                          </Fragment>
                        );
                      })}
                    </tr>
                    {items.map((it, idx) => (
                      <tr
                        key={`${row.id}-item-${it.seq}`}
                        className={`${styles.rItem} ${isOpen ? styles.open : ""}`}
                        aria-hidden={!isOpen}
                      >
                        <td className={styles.itemLabel}>
                          <span className={styles.cellInner}>
                            <span>{it.label}</span>
                          </span>
                        </td>
                        {cols.map((c, ci) => {
                          const cell = itemsOf(c, row.id)[idx];
                          const a = fmtNum(cell?.rkap ?? null);
                          const b = fmtNum(cell?.real ?? null);
                          const mc = c.isMonth ? styles.monthCell : "";
                          return (
                            <Fragment key={`${row.id}-item-${it.seq}-${c.key}`}>
                              <td data-col={ci * 2} className={`${styles.num} ${grpCls(c)} ${mc} ${a.neg ? styles.neg : ""}`}>
                                <span className={styles.cellInner}>
                                  <span>{a.t}</span>
                                </span>
                              </td>
                              <td data-col={ci * 2 + 1} className={`${styles.num} ${mc} ${b.neg ? styles.neg : ""}`}>
                                <span className={styles.cellInner}>
                                  <span>{b.t}</span>
                                </span>
                              </td>
                            </Fragment>
                          );
                        })}
                      </tr>
                    ))}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </SlideFrame>
  );
}
