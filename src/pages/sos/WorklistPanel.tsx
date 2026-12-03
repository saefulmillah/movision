import { useState } from "react";
import { Link } from "react-router-dom";
import { Icon, Input, Modal, Select, StatusPill } from "@/components/ui";
import { useIncidentThumb } from "@/lib/useIncidentThumb";
import type { SelectOption } from "@/components/ui";
import { EmptyState } from "@/components/ui/EmptyState";
import { TICKET_STATUS } from "@/types/sos";
import type { SosTicketDetail } from "@/types/sos";
import {
  INCIDENT_TYPE_LABEL,
  confidencePercent,
  detectedLabel,
  incidentTypeIcon,
  incidentTypeLabel
} from "@/lib/incidentAlerts";
import type { IncidentAlert, IncidentType } from "@/lib/incidentAlerts";
import { reporterName, sosPlace } from "@/lib/sosAlerts";
import type { SosAlert } from "@/lib/sosAlerts";
import { formatRelative } from "@/lib/format";
import type { WorkCategory, WorkItem } from "./worklist";
import styles from "./sos.module.css";

const RUAS_ALL = "__all__";

function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function todayIso(): string {
  return iso(new Date());
}
const MON = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
function fmtTgl(s: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  return m ? `${Number(m[3])} ${MON[Number(m[2]) - 1]}` : s;
}

interface WorklistPanelProps {
  items: WorkItem[];
  selected: string | null;
  onSelect: (id: string) => void;
  category: WorkCategory;
  onCategory: (c: WorkCategory) => void;
  categoryCounts: Record<string, number>;
  ruas: string | null;
  onRuas: (r: string | null) => void;
  ruasOptions: string[];
  freshIds: Set<number>;
  histFrom: string;
  histTo: string;
  onHistFrom: (v: string) => void;
  onHistTo: (v: string) => void;
  onApplyHistory: () => void;
  onClearHistory: () => void;
  histMode: boolean;
  appliedRange: { from: string; to: string } | null;
  histTotal: number;
  histLoading: boolean;
  histPage: number;
  histTotalPages: number;
  onHistPage: (p: number) => void;
}

function progressText(t: SosTicketDetail): string {
  const rs = t.response_summary;
  if (!rs) return "Menunggu tracking";
  if (rs.arrival_confirmed_at) return "Kedatangan terkonfirmasi";
  if (rs.response_status?.includes("HEADING")) return "Unit menuju lokasi";
  if (rs.primary_vehicle_label) return `Kandidat: ${rs.primary_vehicle_label}`;
  return "Tracking berjalan";
}

function SosCard({ t, selected, onSelect }: { t: SosTicketDetail; selected: boolean; onSelect: () => void }) {
  const status = TICKET_STATUS[t.ticket_status] ?? { label: "SOS", tone: "amber" as const };
  return (
    <div className={styles.ticketCard} data-selected={selected || undefined} onClick={onSelect}>
      <div className={styles.ticketTop}>
        <span className={styles.ticketNo}>{t.ticket_no}</span>
        <span style={{ marginLeft: "auto" }}>
          <StatusPill label={status.label} tone={status.tone} />
        </span>
      </div>
      <div className={styles.ticketType}>{t.incident_type}</div>
      <div className={styles.ticketMeta}>
        {t.sos?.branch_name}
        {t.sos?.location ? ` · ${t.sos.location}` : ""}
      </div>
      <div className={styles.ticketProgress}>
        <Icon name="activity" size={13} />
        {progressText(t)}
      </div>
    </div>
  );
}

function SosNewCard({ s, selected, onSelect }: { s: SosAlert; selected: boolean; onSelect: () => void }) {
  return (
    <div
      className={styles.ticketCard}
      data-selected={selected || undefined}
      data-kind="sosnew"
      onClick={onSelect}
    >
      <div className={styles.ticketTop}>
        <span className={styles.aidTypeIcon} data-type="sos">
          <Icon name="siren" size={13} />
        </span>
        <span className={styles.ticketNo}>SOS #{s.sos_id}</span>
        <span style={{ marginLeft: "auto", display: "inline-flex", gap: 6, alignItems: "center" }}>
          <span className={styles.aidFresh}>BARU</span>
          <StatusPill label="Menunggu" tone="red" />
        </span>
      </div>
      <div className={styles.ticketType}>{reporterName(s)}</div>
      <div className={styles.ticketMeta}>{sosPlace(s)}</div>
      <div className={styles.ticketProgress}>
        <Icon name="clock" size={13} />
        {formatRelative(s.created_at) || "baru saja"}
        <span style={{ opacity: 0.4 }}>·</span>
        <Icon name="send" size={13} />
        Perlu dispatch
      </div>
    </div>
  );
}

/** Thumbnail kecil deteksi AI untuk kartu worklist (ber-auth → object URL). */
function AidCardThumb({ a }: { a: IncidentAlert }) {
  const { src, failed } = useIncidentThumb(a.thumb_url, a.has_thumb);
  return (
    <div className={styles.aidThumb}>
      {src ? (
        <img src={src} alt={incidentTypeLabel(a.type)} />
      ) : (
        <span className={styles.aidThumbPh}>
          <Icon name={failed ? "image-off" : "image"} size={18} />
        </span>
      )}
    </div>
  );
}

function AidCard({ a, selected, fresh, onSelect }: { a: IncidentAlert; selected: boolean; fresh: boolean; onSelect: () => void }) {
  const pct = confidencePercent(a.confidence);
  const obj = detectedLabel(a);
  const place = Array.from(new Set([a.ruas, a.branch_name].filter(Boolean))).join(" · ");
  return (
    <div className={styles.ticketCard} data-selected={selected || undefined} data-fresh={fresh || undefined} onClick={onSelect}>
      <div className={styles.aidCardRow}>
        <AidCardThumb a={a} />
        <div className={styles.aidCardMain}>
          <div className={styles.ticketTop}>
            <span className={styles.aidTypeIcon} data-type={a.type}>
              <Icon name={incidentTypeIcon(a.type)} size={13} />
            </span>
            <span className={styles.ticketNo}>#{a.incident_id}</span>
            <span style={{ marginLeft: "auto", display: "inline-flex", gap: 6, alignItems: "center" }}>
              {fresh && <span className={styles.aidFresh}>BARU</span>}
              <StatusPill label="AID" tone="blue" />
            </span>
          </div>
          <div className={styles.ticketType}>
            {incidentTypeLabel(a.type)}
            {obj && <span className={styles.objTag}>{obj}</span>}
          </div>
          <div className={styles.ticketMeta}>{place || "—"}</div>
          <div className={styles.ticketProgress}>
            {pct != null && (
              <>
                <Icon name="gauge" size={13} />
                {pct}%
                <span style={{ opacity: 0.4 }}>·</span>
              </>
            )}
            <Icon name="clock" size={13} />
            {formatRelative(a.started_at) || "—"}
          </div>
        </div>
      </div>
    </div>
  );
}

const TYPE_ORDER: IncidentType[] = ["macet", "berhenti", "orang", "pemeliharaan"];

function countClass(cat: WorkCategory): string {
  switch (cat) {
    case "sos":
      return styles.cntRed;
    case "macet":
      return styles.cntAmber;
    case "berhenti":
    case "orang":
      return styles.cntRed;
    case "pemeliharaan":
      return styles.cntBlue;
    default:
      return styles.cntBlue;
  }
}

export function WorklistPanel({
  items,
  selected,
  onSelect,
  category,
  onCategory,
  categoryCounts,
  ruas,
  onRuas,
  ruasOptions,
  freshIds,
  histFrom,
  histTo,
  onHistFrom,
  onHistTo,
  onApplyHistory,
  onClearHistory,
  histMode,
  appliedRange,
  histTotal,
  histLoading,
  histPage,
  histTotalPages,
  onHistPage
}: WorklistPanelProps) {
  const [filterOpen, setFilterOpen] = useState(false);
  const filtersActive = histMode || ruas !== null;

  const pills: Array<{ value: WorkCategory; label: string }> = [
    { value: "all", label: "Semua" },
    { value: "sos", label: "SOS" },
    ...TYPE_ORDER.map((t) => ({ value: t as WorkCategory, label: INCIDENT_TYPE_LABEL[t] }))
  ];

  const ruasSelectOptions: SelectOption[] = [
    { value: RUAS_ALL, label: "Semua ruas" },
    ...ruasOptions.map((r) => ({ value: r, label: r }))
  ];

  const applyAndClose = () => {
    onApplyHistory();
    setFilterOpen(false);
  };

  return (
    <aside className={styles.worklist}>
      <div className={styles.worklistHead}>
        <span className={styles.worklistTitle}>Worklist</span>
        <span className={styles.countPill}>{items.length}</span>
        <button
          className={styles.filterIconBtn}
          data-active={filtersActive || undefined}
          onClick={() => setFilterOpen(true)}
          title="Filter & riwayat"
          aria-label="Filter dan riwayat"
          type="button"
        >
          <Icon name="sliders-horizontal" size={16} />
          {filtersActive && <span className={styles.filterDot} />}
        </button>
        <Link
          className={styles.filterIconBtn}
          to="/sos/kanban"
          title="Tampilan Kanban"
          aria-label="Tampilan Kanban"
        >
          <Icon name="layout-grid" size={16} />
        </Link>
      </div>

      {/* Filter jenis = tombol kategori (berlaku realtime & riwayat). */}
      <div className={styles.worklistFilter}>
        {pills.map((p) => {
          const n = categoryCounts[p.value] ?? 0;
          const disabled = p.value !== "all" && n === 0 && category !== p.value;
          return (
            <button
              key={p.value}
              type="button"
              className={styles.filterBtn}
              data-active={category === p.value || undefined}
              disabled={disabled}
              onClick={() => onCategory(p.value)}
            >
              {p.label}
              <span className={`${styles.filterCount} ${countClass(p.value)}`}>{n}</span>
            </button>
          );
        })}
      </div>

      {/* Banner mode riwayat */}
      {histMode && appliedRange && (
        <div className={styles.histBanner}>
          <Icon name="history" size={14} />
          <span className={styles.histText}>
            {histLoading ? "Memuat riwayat…" : `Riwayat ${fmtTgl(appliedRange.from)}–${fmtTgl(appliedRange.to)} · ${histTotal} insiden`}
          </span>
          <button type="button" className={styles.histBack} onClick={onClearHistory}>
            <Icon name="x" size={13} /> Realtime
          </button>
        </div>
      )}

      <div className={styles.worklistBody}>
        {items.length === 0 ? (
          <EmptyState
            icon="shield-check"
            title={histMode ? "Tidak ada insiden" : "Tidak ada item"}
            description={histMode ? "Tidak ada insiden AI pada rentang & filter ini." : "Tidak ada tiket SOS atau insiden AI pada filter ini."}
          />
        ) : (
          items.map((it) =>
            it.source === "sosnew" ? (
              <SosNewCard key={it.id} s={it.sos} selected={selected === it.id} onSelect={() => onSelect(it.id)} />
            ) : it.source === "sos" ? (
              <SosCard key={it.id} t={it.ticket} selected={selected === it.id} onSelect={() => onSelect(it.id)} />
            ) : (
              <AidCard
                key={it.id}
                a={it.alert}
                selected={selected === it.id}
                fresh={freshIds.has(it.alert.incident_id)}
                onSelect={() => onSelect(it.id)}
              />
            )
          )
        )}
      </div>

      {histMode && histTotalPages > 1 && (
        <div className={styles.worklistPager}>
          <button
            type="button"
            className={styles.pagerBtn}
            onClick={() => onHistPage(histPage - 1)}
            disabled={histPage <= 1 || histLoading}
            aria-label="Halaman sebelumnya"
          >
            <Icon name="chevron-left" size={15} />
          </button>
          <span className={styles.pagerInfo}>
            Hal <b>{histPage}</b>/{histTotalPages}
          </span>
          <button
            type="button"
            className={styles.pagerBtn}
            onClick={() => onHistPage(histPage + 1)}
            disabled={histPage >= histTotalPages || histLoading}
            aria-label="Halaman berikutnya"
          >
            <Icon name="chevron-right" size={15} />
          </button>
        </div>
      )}

      <Modal open={filterOpen} onOpenChange={setFilterOpen} title="Filter & Riwayat AID" width={440}>
        <div className={styles.filterModal}>
          <div className={styles.filterField}>
            <span className={styles.filterLabel}>
              <Icon name="calendar" size={14} /> Rentang tanggal (riwayat AID)
            </span>
            <div className={styles.dateRange}>
              <Input
                type="date"
                icon="calendar"
                value={histFrom}
                max={histTo || todayIso()}
                onChange={(e) => onHistFrom(e.target.value)}
                aria-label="Tanggal mulai"
              />
              <span className={styles.dateSep}>s/d</span>
              <Input
                type="date"
                icon="calendar"
                value={histTo}
                min={histFrom || undefined}
                max={todayIso()}
                onChange={(e) => onHistTo(e.target.value)}
                aria-label="Tanggal akhir"
              />
            </div>
            <span className={styles.filterHint}>
              Pilih rentang untuk melihat riwayat. Jenis kejadian difilter lewat tombol kategori di atas.
            </span>
          </div>

          <div className={styles.filterField}>
            <span className={styles.filterLabel}>
              <Icon name="route" size={14} /> Ruas
            </span>
            <Select
              ariaLabel="Filter ruas"
              value={ruas ?? RUAS_ALL}
              onValueChange={(v) => onRuas(v === RUAS_ALL ? null : v)}
              options={ruasSelectOptions}
            />
          </div>

          <div className={styles.filterActions}>
            <button
              type="button"
              className={styles.filterReset}
              onClick={() => {
                onHistFrom("");
                onHistTo("");
                onRuas(null);
                onClearHistory();
              }}
              disabled={!filtersActive && !histFrom && !histTo}
            >
              <Icon name="refresh-cw" size={13} /> Reset
            </button>
            <button
              type="button"
              className={styles.filterApply}
              onClick={applyAndClose}
              disabled={!histFrom || !histTo}
            >
              <Icon name="search" size={13} /> Lihat riwayat
            </button>
          </div>
        </div>
      </Modal>
    </aside>
  );
}
