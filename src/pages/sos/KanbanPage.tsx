import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "@/components/ui";
import { useTickets } from "@/context/TicketsContext";
import { useIncidentAlerts } from "@/context/IncidentAlertsContext";
import { useSosAlerts } from "@/context/SosAlertsContext";
import {
  incidentTitle,
  incidentTypeLabel,
  confidencePercent,
  detectedLabel
} from "@/lib/incidentAlerts";
import type { IncidentType } from "@/lib/incidentAlerts";
import { reporterName, sosPlace } from "@/lib/sosAlerts";
import type { SosTicketDetail } from "@/types/sos";
import { IncidentThumb } from "@/pages/insiden-ai/IncidentThumb";
import { SosAlertDetail } from "./SosAlertDetail";
import { TicketDetail } from "./TicketDetail";
import { IncidentAlertDetail } from "./IncidentAlertDetail";
import { buildWorkItems, normRuas, distinctRuas } from "./worklist";
import type { WorkItem } from "./worklist";
import styles from "./kanban.module.css";

type LaneId = "HANDLING" | "SOS" | IncidentType;
type Density = "normal" | "compact";

interface LaneDef {
  id: LaneId;
  label: string;
  desc: string;
  accent: string;
  handling?: boolean;
}

/** Lane: Sedang Ditangani (tiket) → SOS baru → tiap jenis insiden AI. */
const LANES: LaneDef[] = [
  { id: "HANDLING", label: "Sedang Ditangani", desc: "Tiket SOS dalam penanganan unit", accent: "var(--sem-amber)", handling: true },
  { id: "SOS", label: "SOS", desc: "Panggilan darurat menunggu dispatch", accent: "var(--sem-red)" },
  { id: "berhenti", label: "Kendaraan Berhenti", desc: "Deteksi kendaraan berhenti di jalur/bahu", accent: "var(--sem-rose)" },
  { id: "orang", label: "Orang di Jalur", desc: "Pejalan kaki / orang terdeteksi di tol", accent: "var(--sem-sky)" },
  { id: "macet", label: "Macet", desc: "Kepadatan lalu lintas & antrean panjang", accent: "var(--sem-amber)" },
  { id: "pemeliharaan", label: "Pemeliharaan", desc: "Pekerjaan pemeliharaan jalan & utilitas", accent: "var(--sem-cyan)" }
];

/** Lane tempat sebuah work item ditampilkan. */
function laneOf(item: WorkItem): LaneId {
  if (item.source === "sos") return "HANDLING";
  if (item.source === "sosnew") return "SOS";
  return item.alert.type;
}

/** Teks gabungan untuk pencarian. */
function searchText(item: WorkItem): string {
  if (item.source === "aid") {
    const a = item.alert;
    return [a.incident_id, incidentTitle(a), a.ruas, a.cam_name, a.branch_name, a.label].filter(Boolean).join(" ");
  }
  if (item.source === "sosnew") {
    const s = item.sos;
    return [s.sos_id, "SOS", reporterName(s), sosPlace(s), s.branch_name, s.branch_code].filter(Boolean).join(" ");
  }
  const t = item.ticket;
  return [t.ticket_no, t.incident_type, t.vehicle_type, t.sos?.branch_name, t.sos?.branch_code].filter(Boolean).join(" ");
}

/** "baru" / menit / jam / hari dari epoch ms. */
function timeAgo(at: number): string {
  if (!at) return "—";
  const diff = Date.now() - at;
  if (diff < 60_000) return "baru";
  const m = Math.floor(diff / 60_000);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}j`;
  return `${Math.floor(h / 24)}h`;
}

const TICKET_STATUS_LABEL: Record<number, string> = {
  1: "Dispatched",
  3: "Ditangani",
  2: "Selesai"
};

export function KanbanPage() {
  const { tickets: rawTickets, refresh: refreshTickets } = useTickets();
  const tickets = rawTickets as unknown as SosTicketDetail[];
  const { alerts, freshIds: aidFresh } = useIncidentAlerts();
  const { newAlerts, freshIds: sosFresh, refresh: refreshSos } = useSosAlerts();

  const [search, setSearch] = useState("");
  const [ruas, setRuas] = useState<string>("ALL");
  const [density, setDensity] = useState<Density>("normal");
  const [selected, setSelected] = useState<string | null>(null);

  const all = useMemo(
    () => buildWorkItems(tickets, alerts, newAlerts),
    [tickets, alerts, newAlerts]
  );

  const ruasOptions = useMemo(() => distinctRuas(alerts), [alerts]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    const wantRuas = ruas !== "ALL" ? normRuas(ruas) : null;
    return all.filter((item) => {
      if (q && !searchText(item).toLowerCase().includes(q)) return false;
      if (wantRuas) {
        // Filter ruas hanya mempersempit lane AI; SOS & Sedang Ditangani tetap tampil.
        if (item.source === "aid" && normRuas(item.alert.ruas) !== wantRuas) return false;
      }
      return true;
    });
  }, [all, search, ruas]);

  const byLane = useMemo(() => {
    const map = new Map<LaneId, WorkItem[]>();
    for (const lane of LANES) map.set(lane.id, []);
    for (const item of visible) map.get(laneOf(item))?.push(item);
    return map;
  }, [visible]);

  const kpi = useMemo(() => {
    const handling = all.filter((i) => i.source === "sos").length;
    const sosNew = all.filter((i) => i.source === "sosnew").length;
    return { handling, sosNew, active: all.length };
  }, [all]);

  const isFresh = (item: WorkItem): boolean => {
    if (item.source === "aid") return aidFresh.has(item.alert.incident_id);
    if (item.source === "sosnew") return sosFresh.has(item.sos.sos_id);
    return false;
  };

  const selectedItem = useMemo(() => all.find((i) => i.id === selected) ?? null, [all, selected]);

  // Tutup drawer bila item terpilih hilang (mis. SOS sudah di-dispatch → jadi tiket).
  useEffect(() => {
    if (selected && !selectedItem) setSelected(null);
  }, [selected, selectedItem]);

  // Esc menutup drawer.
  useEffect(() => {
    if (!selectedItem) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelected(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [selectedItem]);

  return (
    <div className={styles.page}>
      {/* Toolbar */}
      <div className={styles.toolbar}>
        <div className={styles.toolbarLeft}>
          <div className={styles.titleWrap}>
            <span className={styles.title}>Kanban SOS &amp; Insiden</span>
            <span className={styles.subtitle}>Monitoring &amp; penanganan per kategori — realtime</span>
          </div>
          <div className={styles.search}>
            <Icon name="search" size={14} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari ID, ruas, kamera, pelapor…"
            />
          </div>
          <select className={styles.select} value={ruas} onChange={(e) => setRuas(e.target.value)}>
            <option value="ALL">Semua Ruas</option>
            {ruasOptions.map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
          <div className={styles.segment} title="Kepadatan kartu">
            <button className={styles.segBtn} data-active={density === "normal"} onClick={() => setDensity("normal")}>Biasa</button>
            <button className={styles.segBtn} data-active={density === "compact"} onClick={() => setDensity("compact")}>Compact</button>
          </div>
        </div>

        <div className={styles.toolbarRight}>
          <span className={styles.kpi} data-tone="amber"><span className={styles.kpiDot} />Ditangani <b>{kpi.handling}</b></span>
          <span className={styles.kpi}>SOS Baru <b>{kpi.sosNew}</b></span>
          <span className={styles.kpi}>Total Aktif <b>{kpi.active}</b></span>
          <Link className={styles.kpi} to="/sos" title="Beralih ke tampilan worklist">
            <Icon name="list" size={14} /> Worklist
          </Link>
        </div>
      </div>

      {/* Board */}
      <div className={styles.board}>
        {LANES.map((lane) => {
          const items = byLane.get(lane.id) ?? [];
          return (
            <section
              key={lane.id}
              className={styles.lane}
              data-handling={lane.handling ? "true" : undefined}
              style={{ ["--accent" as string]: lane.accent }}
            >
              <div className={styles.laneHead}>
                <div className={styles.laneHeadRow}>
                  <div className={styles.laneTitle}>
                    <span className={styles.laneDot} />
                    <span className={styles.laneName}>{lane.label}</span>
                  </div>
                  <span className={styles.laneCount}>{items.length}</span>
                </div>
                <div className={styles.laneDesc}>{lane.desc}</div>
              </div>
              <div className={styles.laneBody} data-compact={density === "compact" ? "true" : undefined}>
                {items.length === 0 ? (
                  <div className={styles.empty}>Tidak ada item.</div>
                ) : (
                  items.map((item) => (
                    <IncidentKanbanCard
                      key={item.id}
                      item={item}
                      compact={density === "compact"}
                      fresh={isFresh(item)}
                      onClick={() => setSelected(item.id)}
                    />
                  ))
                )}
              </div>
            </section>
          );
        })}
      </div>

      {/* Detail drawer */}
      {selectedItem && (
        <div className={styles.drawerOverlay} role="dialog" aria-modal="true">
          <div className={styles.drawerBackdrop} onClick={() => setSelected(null)} />
          <div className={styles.drawer}>
            <div className={styles.drawerHead}>
              <span className={styles.drawerHeadTitle}>
                {selectedItem.source === "aid"
                  ? incidentTitle(selectedItem.alert)
                  : selectedItem.source === "sosnew"
                    ? "SOS Darurat"
                    : `Tiket ${selectedItem.ticket.ticket_no}`}
              </span>
              <button className={styles.drawerClose} onClick={() => setSelected(null)} title="Tutup (Esc)">
                <Icon name="x" size={18} />
              </button>
            </div>
            <div className={styles.drawerBody}>
              {selectedItem.source === "sosnew" ? (
                <SosAlertDetail
                  sos={selectedItem.sos}
                  onDispatched={() => {
                    refreshTickets();
                    refreshSos();
                    setSelected(null);
                  }}
                />
              ) : selectedItem.source === "sos" ? (
                <TicketDetail ticketNo={selectedItem.ticket.ticket_no} onChanged={refreshTickets} />
              ) : (
                <IncidentAlertDetail alert={selectedItem.alert} />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface CardProps {
  item: WorkItem;
  compact: boolean;
  fresh: boolean;
  onClick: () => void;
}

function IncidentKanbanCard({ item, compact, fresh, onClick }: CardProps) {
  // Insiden AI — thumbnail + judul jenis + ruas·kamera + confidence.
  if (item.source === "aid") {
    const a = item.alert;
    const pct = confidencePercent(a.confidence);
    const detected = detectedLabel(a);
    return (
      <button type="button" className={styles.card} data-compact={compact || undefined} data-fresh={fresh || undefined} onClick={onClick}>
        <div className={styles.thumb}>
          <IncidentThumb thumbUrl={a.thumb_url} hasThumb={a.has_thumb} alt={incidentTitle(a)} />
          {pct != null && <span className={styles.thumbPct}>{pct}%</span>}
        </div>
        <div className={styles.cardBody}>
          <div className={styles.cardTop}>
            <span className={styles.cardId}>#{a.incident_id}</span>
            {fresh && <span className={styles.badge} data-kind="baru">BARU</span>}
          </div>
          <div className={styles.cardTitle}>{incidentTitle(a)}{detected ? ` · ${detected}` : ""}</div>
          <div className={styles.cardSub}>
            {a.ruas || a.branch_name || "—"}{a.cam_name ? <> · <span className={styles.mono}>{a.cam_name}</span></> : null}
          </div>
          <div className={styles.cardMeta}>
            <span>{incidentTypeLabel(a.type)}</span>
            <span>{pct != null ? `${pct}% · ` : ""}{timeAgo(item.at)}</span>
          </div>
        </div>
      </button>
    );
  }

  // SOS baru — ikon sirine + pelapor + lokasi.
  if (item.source === "sosnew") {
    const s = item.sos;
    return (
      <button type="button" className={styles.card} data-compact={compact || undefined} data-fresh={fresh || undefined} onClick={onClick} style={{ ["--accent" as string]: "var(--sem-red)" }}>
        <div className={styles.iconTile}><Icon name="siren" size={compact ? 18 : 22} /></div>
        <div className={styles.cardBody}>
          <div className={styles.cardTop}>
            <span className={styles.cardId}>#{s.sos_id}</span>
            <span className={styles.badge} data-kind="sos">SOS</span>
            {fresh && <span className={styles.badge} data-kind="baru">BARU</span>}
          </div>
          <div className={styles.cardTitle}>{reporterName(s)}</div>
          <div className={styles.cardSub}>{sosPlace(s)}</div>
          <div className={styles.cardMeta}>
            <span>Menunggu dispatch</span>
            <span>{timeAgo(item.at)}</span>
          </div>
        </div>
      </button>
    );
  }

  // Tiket SOS — sedang ditangani.
  const t = item.ticket;
  const statusLabel = TICKET_STATUS_LABEL[t.ticket_status] ?? "Aktif";
  return (
    <button type="button" className={styles.card} data-compact={compact || undefined} onClick={onClick} style={{ ["--accent" as string]: "var(--sem-amber)" }}>
      <div className={styles.iconTile}><Icon name="ambulance" size={compact ? 18 : 22} /></div>
      <div className={styles.cardBody}>
        <div className={styles.cardTop}>
          <span className={styles.cardId}>{t.ticket_no}</span>
          <span className={styles.badge} data-kind="handling">{statusLabel}</span>
        </div>
        <div className={styles.cardTitle}>{t.incident_type || "Insiden"}</div>
        <div className={styles.cardSub}>{t.sos?.branch_name || t.sos?.branch_code || "—"}</div>
        <div className={styles.cardMeta}>
          <span>{t.vehicle_type || "Unit ditugaskan"}</span>
          <span>{timeAgo(item.at)}</span>
        </div>
      </div>
    </button>
  );
}
