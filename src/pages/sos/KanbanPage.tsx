import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { playTick } from "@/lib/tick";
import { workItemIdFromParams } from "@/lib/sosLinks";
import { Button, Icon, Input, Select, StatusPill, useToast } from "@/components/ui";
import type { PillTone, SelectOption } from "@/components/ui";
import { useTickets } from "@/context/TicketsContext";
import { useIncidentAlerts } from "@/context/IncidentAlertsContext";
import { useSosAlerts } from "@/context/SosAlertsContext";
import { incidentTitle, incidentTypeLabel } from "@/lib/incidentAlerts";
import type { IncidentType } from "@/lib/incidentAlerts";
import { reporterName, sosPlace } from "@/lib/sosAlerts";
import type { SosTicketDetail } from "@/types/sos";
import { useIncidentThumb } from "@/lib/useIncidentThumb";
import { SosAlertDetail } from "./SosAlertDetail";
import { TicketDetail } from "./TicketDetail";
import { IncidentAlertDetail } from "./IncidentAlertDetail";
import { buildWorkItems, normRuas, distinctRuas } from "./worklist";
import type { WorkItem } from "./worklist";
import styles from "./kanban.module.css";

type LaneId = "HANDLING" | "SOS" | "berhenti" | "orang" | "macet" | "pemeliharaan";
type Density = "normal" | "compact";

interface LaneDef {
  id: LaneId;
  label: string;
  desc: string;
  accent: string;
  icon: string;
  handling?: boolean;
  /** Jenis insiden AI yang dirutekan ke lane ini (lane AI saja). */
  types?: IncidentType[];
}

/**
 * Definisi lane (sumber kebenaran). Urutan di sini = urutan DEFAULT yang diminta
 * manajemen: Kendaraan Berhenti → Orang di Jalur → Macet/Antrean Gerbang →
 * Pemeliharaan → SOS → Sedang Ditangani. Pengguna dapat menyusun ulang bebas
 * (drag lewat gagang); urutan pilihan disimpan di localStorage.
 */
const LANES: LaneDef[] = [
  { id: "berhenti", label: "Kendaraan Berhenti", desc: "Deteksi kendaraan berhenti di jalur/bahu", accent: "var(--sem-rose)", icon: "car-front", types: ["berhenti"] },
  { id: "orang", label: "Orang di Jalur", desc: "Pejalan kaki / orang terdeteksi di tol", accent: "var(--sem-sky)", icon: "person-standing", types: ["orang"] },
  { id: "macet", label: "Macet / Antrean Gerbang", desc: "Kepadatan lalu lintas & antrean di gerbang tol", accent: "var(--sem-amber)", icon: "traffic-cone", types: ["macet", "antrean"] },
  { id: "pemeliharaan", label: "Pemeliharaan", desc: "Pekerjaan pemeliharaan jalan & utilitas", accent: "var(--sem-cyan)", icon: "wrench", types: ["pemeliharaan"] },
  { id: "SOS", label: "SOS", desc: "Panggilan darurat menunggu dispatch", accent: "var(--sem-red)", icon: "siren" },
  { id: "HANDLING", label: "Sedang Ditangani", desc: "Tiket SOS dalam penanganan unit", accent: "var(--sem-amber)", icon: "ambulance", handling: true }
];

const LANE_MAP: Record<LaneId, LaneDef> = Object.fromEntries(LANES.map((l) => [l.id, l])) as Record<LaneId, LaneDef>;
const DEFAULT_ORDER: LaneId[] = LANES.map((l) => l.id);

/** Jenis insiden AI → lane tujuan (macet & antrean digabung ke lane "macet"). */
const TYPE_TO_LANE: Record<IncidentType, LaneId> = {
  berhenti: "berhenti",
  orang: "orang",
  macet: "macet",
  antrean: "macet",
  pemeliharaan: "pemeliharaan"
};

const ORDER_KEY = "sos-kanban-lane-order";

/** Muat urutan lane dari localStorage, divalidasi & dilengkapi agar tahan perubahan definisi. */
function loadLaneOrder(): LaneId[] {
  try {
    const raw = localStorage.getItem(ORDER_KEY);
    if (raw) {
      const saved = JSON.parse(raw) as LaneId[];
      if (Array.isArray(saved)) {
        const valid = saved.filter((id): id is LaneId => Boolean(LANE_MAP[id]));
        for (const id of DEFAULT_ORDER) if (!valid.includes(id)) valid.push(id);
        if (valid.length === DEFAULT_ORDER.length) return valid;
      }
    }
  } catch {
    /* abaikan localStorage rusak → pakai default */
  }
  return [...DEFAULT_ORDER];
}

/** Lane tempat sebuah work item ditampilkan. */
function laneOf(item: WorkItem): LaneId {
  if (item.source === "sos") return "HANDLING";
  if (item.source === "sosnew") return "SOS";
  // Insiden AI yang dieskalasi menjadi tiket SOS (source "sos") → tampil di
  // lane Sedang Ditangani lewat tiketnya; insiden AI-nya sendiri disembunyikan server.
  return TYPE_TO_LANE[item.alert.type] ?? "macet";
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

const TICKET_STATUS: Record<number, { label: string; tone: PillTone }> = {
  1: { label: "Dispatched", tone: "blue" },
  3: { label: "Ditangani", tone: "amber" },
  2: { label: "Selesai", tone: "green" }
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

  // Urutan lane (dapat disusun ulang via drag gagang) — persist di localStorage.
  const [order, setOrder] = useState<LaneId[]>(loadLaneOrder);
  const [dragId, setDragId] = useState<LaneId | null>(null);
  const [overId, setOverId] = useState<LaneId | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(ORDER_KEY, JSON.stringify(order));
    } catch {
      /* penyimpanan penuh/diblokir → abaikan */
    }
  }, [order]);

  const moveLane = (from: LaneId, to: LaneId) => {
    if (from === to) return;
    setOrder((prev) => {
      const next = prev.filter((id) => id !== from);
      const idx = next.indexOf(to);
      if (idx === -1) return prev;
      next.splice(idx, 0, from); // sisipkan sebelum lane tujuan
      return next;
    });
  };

  const isDefaultOrder = order.length === DEFAULT_ORDER.length && order.every((id, i) => id === DEFAULT_ORDER[i]);

  const all = useMemo(
    () => buildWorkItems(tickets, alerts, newAlerts),
    [tickets, alerts, newAlerts]
  );

  const ruasOptions = useMemo<SelectOption[]>(
    () => [{ value: "ALL", label: "Semua Ruas" }, ...distinctRuas(alerts).map((r) => ({ value: r, label: r }))],
    [alerts]
  );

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
    // "Ditangani" = tiket SOS dalam penanganan (termasuk tiket hasil eskalasi insiden AI).
    const handling = all.filter((i) => i.source === "sos").length;
    const sosNew = all.filter((i) => i.source === "sosnew").length;
    return { handling, sosNew, active: all.length };
  }, [all]);

  const isFresh = (item: WorkItem): boolean => {
    if (item.source === "aid") return aidFresh.has(item.alert.incident_id);
    if (item.source === "sosnew") return sosFresh.has(item.sos.sos_id);
    return false;
  };

  // Bunyikan "tick" sekali tiap kali ada insiden AI yang BENAR-BENAR baru masuk
  // ke papan (bukan saat muat awal / refresh tanpa insiden baru).
  const knownAidIds = useRef<Set<number> | null>(null);
  useEffect(() => {
    const ids = new Set(alerts.map((a) => a.incident_id));
    if (knownAidIds.current === null) {
      knownAidIds.current = ids; // seed muat awal → tanpa suara
      return;
    }
    let hasNew = false;
    for (const id of ids) {
      if (!knownAidIds.current.has(id)) {
        hasNew = true;
        break;
      }
    }
    knownAidIds.current = ids;
    if (hasNew) playTick();
  }, [alerts]);

  const selectedItem = useMemo(() => all.find((i) => i.id === selected) ?? null, [all, selected]);

  // ===== Deep-link dari notifikasi/pintasan: ?ticket= / ?sos= / ?aid= (lihat lib/sosLinks) =====
  // Item mungkin belum termuat saat halaman dibuka, jadi id ditahan sebagai
  // "pending" dan drawer baru dibuka begitu item muncul di data realtime.
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const deepLinkId = workItemIdFromParams(params);

  useEffect(() => {
    if (!deepLinkId) return;
    setPendingId(deepLinkId);
    // Bersihkan URL agar refresh / tombol back tak membuka ulang drawer.
    setParams(
      (p) => {
        p.delete("ticket");
        p.delete("sos");
        p.delete("aid");
        return p;
      },
      { replace: true }
    );
  }, [deepLinkId, setParams]);

  useEffect(() => {
    if (pendingId && all.some((i) => i.id === pendingId)) {
      setSelected(pendingId);
      setPendingId(null);
    }
  }, [pendingId, all]);

  // Item tak kunjung muncul (mis. tiket sudah selesai / SOS sudah di-dispatch) → beri tahu.
  useEffect(() => {
    if (!pendingId) return;
    const timer = window.setTimeout(() => {
      setPendingId(null);
      toast.info("Item tidak lagi aktif", "Tiket atau insiden ini mungkin sudah selesai ditangani.");
    }, 8000);
    return () => window.clearTimeout(timer);
  }, [pendingId, toast]);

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
      {/* Toolbar tunggal: ikon + pencarian + filter ruas (kiri); KPI + kepadatan
          + urutan (kanan). Header lama dibuang agar lane lebih lega tingginya. */}
      <div className={styles.controls}>
        <div className={styles.controlsLeft}>
          <span className={styles.toolIcon}>
            <Icon name="layout-grid" size={16} />
          </span>
          <Input
            icon="search"
            wrapClassName={styles.search}
            placeholder="Cari ID, ruas, kamera, pelapor…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Select
            value={ruas}
            onValueChange={setRuas}
            options={ruasOptions}
            icon="route"
            ariaLabel="Filter ruas"
            className={styles.ruasSelect}
          />
        </div>
        <div className={styles.controlsRight}>
          <div className={styles.kpis}>
            <span className={styles.kpi} data-tone="amber"><span className={styles.kpiDot} />Ditangani <b>{kpi.handling}</b></span>
            <span className={styles.kpi}>SOS Baru <b>{kpi.sosNew}</b></span>
            <span className={styles.kpi}>Total Aktif <b>{kpi.active}</b></span>
          </div>
          <span className={styles.toolDivider} aria-hidden="true" />
          <div className={styles.segment} role="group" aria-label="Kepadatan kartu">
            <button type="button" className={styles.segBtn} data-active={density === "normal"} onClick={() => setDensity("normal")}>
              <Icon name="rows-3" size={14} /> Biasa
            </button>
            <button type="button" className={styles.segBtn} data-active={density === "compact"} onClick={() => setDensity("compact")}>
              <Icon name="rows-4" size={14} /> Compact
            </button>
          </div>
          {!isDefaultOrder && (
            <Button variant="ghost" size="sm" icon="rotate-ccw" onClick={() => setOrder([...DEFAULT_ORDER])} title="Kembalikan urutan lane ke bawaan">
              Urutan Awal
            </Button>
          )}
        </div>
      </div>

      {/* Board */}
      <div className={styles.board}>
        {order.map((laneId) => {
          const lane = LANE_MAP[laneId];
          if (!lane) return null;
          const items = byLane.get(lane.id) ?? [];
          return (
            <section
              key={lane.id}
              className={styles.lane}
              data-handling={lane.handling ? "true" : undefined}
              data-dragging={dragId === lane.id ? "true" : undefined}
              data-dropzone={dragId && dragId !== lane.id && overId === lane.id ? "true" : undefined}
              style={{ ["--accent" as string]: lane.accent }}
              onDragOver={(e) => {
                if (!dragId) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                if (overId !== lane.id) setOverId(lane.id);
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragId) moveLane(dragId, lane.id);
                setDragId(null);
                setOverId(null);
              }}
            >
              <div className={styles.laneHead}>
                <span
                  className={styles.laneGrip}
                  draggable
                  role="button"
                  aria-label={`Seret untuk menyusun ulang lane ${lane.label}`}
                  title="Seret untuk menyusun ulang urutan lane"
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", lane.id);
                    setDragId(lane.id);
                  }}
                  onDragEnd={() => {
                    setDragId(null);
                    setOverId(null);
                  }}
                >
                  <Icon name="grip-vertical" size={14} />
                </span>
                <span className={styles.laneIcon}>
                  <Icon name={lane.icon} size={15} />
                </span>
                <div className={styles.laneTitleWrap}>
                  <span className={styles.laneName}>{lane.label}</span>
                  <span className={styles.laneDesc}>{lane.desc}</span>
                </div>
                <span className={styles.laneCount}>{items.length}</span>
              </div>
              <div className={styles.laneBody} data-compact={density === "compact" ? "true" : undefined}>
                {items.length === 0 ? (
                  <div className={styles.empty}>
                    <Icon name="inbox" size={18} />
                    <span>Tidak ada item</span>
                  </div>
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
              <Button variant="ghost" size="sm" iconOnly icon="x" onClick={() => setSelected(null)} title="Tutup (Esc)" />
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
                <IncidentAlertDetail
                  key={selectedItem.alert.incident_id}
                  alert={selectedItem.alert}
                  onEscalated={() => {
                    refreshTickets();
                    refreshSos();
                    setSelected(null);
                  }}
                />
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
  // Thumbnail untuk insiden AI langsung (source "aid") DAN untuk tiket SOS hasil
  // eskalasi insiden AI (source "sos" + ai_origin). Hook dipanggil tanpa syarat
  // (rules-of-hooks); untuk tiket AI, URL thumb dibangun dari ai_incident_id.
  let thumbUrl: string | null = null;
  let hasThumb = false;
  if (item.source === "aid") {
    thumbUrl = item.alert.thumb_url;
    hasThumb = item.alert.has_thumb;
  } else if (item.source === "sos" && item.ticket.ai_origin && item.ticket.ai_incident_id) {
    thumbUrl = `/api/incident-alerts/${item.ticket.ai_incident_id}/thumb`;
    hasThumb = true;
  }
  const { src: thumbSrc, failed: thumbFailed } = useIncidentThumb(thumbUrl, hasThumb);

  // Insiden AI — gambar stretch + info: ID → lokasi (km/gerbang) bold → ruas → jenis.
  if (item.source === "aid") {
    const a = item.alert;
    const lokasi = a.cam_name || a.ruas || a.branch_name || "—";
    return (
      <div className={styles.slot} data-fresh={fresh || undefined}>
        <button type="button" className={styles.card} data-compact={compact || undefined} data-fresh={fresh || undefined} onClick={onClick}>
          <div className={styles.thumb}>
            {thumbSrc ? (
              <img src={thumbSrc} alt={incidentTitle(a)} />
            ) : (
              <div className={styles.thumbEmpty}>
                <Icon name={thumbFailed ? "image-off" : "image"} size={20} />
              </div>
            )}
          </div>
          <div className={styles.cardBody}>
            <div className={styles.cardTop}>
              <span className={styles.cardId}>#{a.incident_id}</span>
              {fresh && <span className={styles.freshTag}>BARU</span>}
              <span className={styles.cardTime}>{timeAgo(item.at)}</span>
            </div>
            <div className={styles.cardLoc}>{lokasi}</div>
            <div className={styles.cardSub}>{a.ruas || a.branch_name || "—"}</div>
            <div className={styles.cardType}>{a.verified ? "Terverifikasi" : incidentTypeLabel(a.type)}</div>
          </div>
        </button>
      </div>
    );
  }

  // SOS baru — ikon sirine + lokasi (bold) + pelapor.
  if (item.source === "sosnew") {
    const s = item.sos;
    return (
      <div className={styles.slot} data-fresh={fresh || undefined}>
        <button type="button" className={styles.card} data-compact={compact || undefined} data-fresh={fresh || undefined} onClick={onClick} style={{ ["--accent" as string]: "var(--sem-red)" }}>
          <div className={styles.iconTile}><Icon name="siren" size={compact ? 20 : 26} /></div>
          <div className={styles.cardBody}>
            <div className={styles.cardTop}>
              <span className={styles.cardId}>#{s.sos_id}</span>
              <StatusPill label="SOS" tone="red" />
              {fresh && <span className={styles.freshTag}>BARU</span>}
              <span className={styles.cardTime}>{timeAgo(item.at)}</span>
            </div>
            <div className={styles.cardLoc}>{sosPlace(s)}</div>
            <div className={styles.cardSub}>{reporterName(s)}</div>
            <div className={styles.cardType}>Menunggu dispatch</div>
          </div>
        </button>
      </div>
    );
  }

  // Tiket SOS — sedang ditangani.
  const t = item.ticket;
  const st = TICKET_STATUS[t.ticket_status] ?? { label: "Aktif", tone: "gray" as PillTone };
  return (
    <div className={styles.slot}>
      <button type="button" className={styles.card} data-compact={compact || undefined} onClick={onClick} style={{ ["--accent" as string]: "var(--sem-amber)" }}>
        {t.ai_origin ? (
          // Tiket hasil eskalasi insiden AI → tampilkan thumbnail insiden (slot sama
          // dengan ubin ikon); fallback placeholder bila thumb belum tersedia.
          <div className={styles.thumb}>
            {thumbSrc ? (
              <img src={thumbSrc} alt={t.incident_type || "Insiden"} />
            ) : (
              <div className={styles.thumbEmpty}>
                <Icon name={thumbFailed ? "image-off" : "image"} size={20} />
              </div>
            )}
          </div>
        ) : (
          <div className={styles.iconTile}><Icon name="ambulance" size={compact ? 20 : 26} /></div>
        )}
        <div className={styles.cardBody}>
          <div className={styles.cardTop}>
            <span className={styles.cardId}>{t.ticket_no}</span>
            <span className={styles.cardTime}>{timeAgo(item.at)}</span>
          </div>
          {/* Badge status + AI di baris tersendiri di bawah nomor tiket agar tak
              terpotong saat kartu sempit (ada thumbnail). */}
          <div className={styles.cardBadges}>
            <StatusPill label={st.label} tone={st.tone} />
            {t.ai_origin && <span className={styles.freshTag}>AI</span>}
          </div>
          <div className={styles.cardLoc}>{t.sos?.branch_name || t.sos?.branch_code || "—"}</div>
          <div className={styles.cardSub}>{t.incident_type || "Insiden"}</div>
          <div className={styles.cardType}>{t.ai_origin ? "Dari deteksi AI" : t.vehicle_type || "Unit ditugaskan"}</div>
        </div>
      </button>
    </div>
  );
}
