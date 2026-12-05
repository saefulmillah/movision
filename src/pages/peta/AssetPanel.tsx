import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { EmptyState } from "@/components/ui/EmptyState";
import { HlsVideo } from "@/components/ui/HlsVideo";
import { Select } from "@/components/ui";
import type { SelectOption } from "@/components/ui";
import { StatusPill, toneForStatus } from "@/components/ui/StatusPill";
import { buildSosStages, buildSosNewStages } from "@/pages/sos/helpers";
import type { SosStage, SosStageInput } from "@/pages/sos/helpers";
import type { MapAsset } from "@/types/monitoring";
import { trafficFlow } from "@/lib/trafficFlow";
import type { Cctv } from "@/lib/trafficFlow";
import { LAYERS } from "./layers";
import type { LayerKey, ListItem } from "./layers";
import styles from "./peta.module.css";

export type PanelMode = "empty" | "list" | "detail";

interface AssetPanelProps {
  mode: PanelMode;
  layerKey: LayerKey | null;
  items: ListItem[];
  search: string;
  onSearch: (q: string) => void;
  selection: ListItem | null;
  onSelectItem: (item: ListItem) => void;
  onBack: () => void;
  onClose: () => void;
  /** Nama gerbang (ter-normalisasi, gb_tujuan) utk ambil streaming CCTV gerbang. */
  gateStreamGb: string | null;
}

function layerName(key: LayerKey | null): string {
  return LAYERS.find((l) => l.key === key)?.name ?? "";
}

function attributes(key: LayerKey | null, raw: Record<string, unknown>): [string, string][] {
  const rows: [string, string][] = [];
  const push = (k: string, v: unknown) => {
    if (v !== undefined && v !== null && v !== "") rows.push([k, String(v)]);
  };
  switch (key) {
    case "cctv":
    case "vms":
      push("Kode", raw.asset_code);
      push("Ruas", raw.branch_id);
      push("Status", raw.is_online ? "Online" : "Offline");
      push("Koordinat", raw.lat && raw.lng ? `${raw.lat}, ${raw.lng}` : "");
      break;
    case "gate":
      push("Kode", raw.gate_code);
      push("Ruas", raw.branch_id);
      push("Severity", raw.severity);
      if (raw.device_summary) {
        const s = raw.device_summary as Record<string, number>;
        push("Perangkat", `${s.total} total · ${s.error} error · ${s.offline} offline`);
      }
      break;
    case "gps":
      push("Unit", raw.node);
      push("Tipe", raw.vehicle_type);
      push("Kecepatan", raw.speed !== undefined ? `${Math.round(Number(raw.speed))} km/j` : "");
      push("Ruas", raw.branch_name);
      push("Status", raw.movement_status);
      break;
    case "sos": {
      if (raw.ticket_no) {
        // Tiket SOS yang sudah di-dispatch.
        const s = (raw.sos as Record<string, unknown>) ?? {};
        const slat = s.latitude ?? s.lat;
        const slng = s.longitude ?? s.lng;
        push("Tiket", raw.ticket_no);
        push("Jenis", raw.incident_type);
        push("Lokasi", s.location);
        push("Ruas", s.branch_name);
        push("Koordinat", slat != null && slng != null ? `${slat}, ${slng}` : "");
      } else {
        // SOS baru (mentah) — belum di-dispatch.
        const u = (raw.user as Record<string, unknown>) ?? {};
        const name = [u.first_name, u.last_name].filter(Boolean).join(" ");
        push("Status", "Menunggu dispatch");
        push("Pelapor", name);
        push("Telepon", u.phone);
        push("Ruas", raw.branch_name);
        push(
          "Koordinat",
          raw.latitude != null && raw.longitude != null ? `${raw.latitude}, ${raw.longitude}` : ""
        );
      }
      break;
    }
    case "fo":
      push("Kode", raw.edge_code);
      push("Tipe", raw.connection_type);
      push("Bandwidth", raw.bandwidth_label);
      push("Jarak", raw.distance_km ? `${raw.distance_km} km` : "");
      push("Status", raw.status);
      break;
    case "weather":
      push("Kode", raw.point_code);
      push("Kondisi", raw.weather_label);
      push("Suhu", raw.temperature_c != null ? `${raw.temperature_c}°C` : "");
      push("Kelembapan", raw.humidity_pct != null ? `${raw.humidity_pct}%` : "");
      push("Angin", raw.wind_kph != null ? `${raw.wind_kph} km/j` : "");
      push("Ruas", raw.branch_name ?? raw.branch_id);
      push("Koordinat", raw.lat && raw.lng ? `${raw.lat}, ${raw.lng}` : "");
      if (raw.is_stale) push("Catatan", "Data mungkin kedaluwarsa");
      break;
  }
  return rows;
}

export function AssetPanel({
  mode,
  layerKey,
  items,
  search,
  onSearch,
  selection,
  onSelectItem,
  onBack,
  onClose,
  gateStreamGb
}: AssetPanelProps) {
  // Filter daftar GPS (status gerak & jenis kendaraan). Dideklarasikan sebelum
  // early-return agar urutan hook stabil; direset saat layer berganti.
  const [gpsStatus, setGpsStatus] = useState("ALL");
  const [gpsType, setGpsType] = useState("ALL");
  useEffect(() => {
    setGpsStatus("ALL");
    setGpsType("ALL");
  }, [layerKey]);

  if (mode === "empty") {
    return (
      <aside className={styles.rightPanel}>
        <EmptyState
          icon="mouse-pointer-click"
          title="Belum ada yang dipilih"
          description="Klik salah satu layer di panel kiri untuk melihat daftarnya, atau klik marker di peta untuk detail."
        />
      </aside>
    );
  }

  if (mode === "detail" && selection) {
    const raw = (selection.raw ?? {}) as Record<string, unknown>;
    const attrs = attributes(layerKey, raw);
    return (
      <aside className={styles.rightPanel}>
        <div className={styles.rpHead}>
          <button className={styles.rpIconBtn} onClick={onBack} title="Kembali" aria-label="Kembali">
            <Icon name="arrow-left" size={16} />
          </button>
          <span className={styles.rpTitle}>Detail {layerName(layerKey)}</span>
          <button className={`${styles.rpIconBtn} ${styles.rpClose}`} onClick={onClose} title="Tutup" aria-label="Tutup">
            <Icon name="x" size={16} />
          </button>
        </div>
        <div className={styles.detail}>
          <div className={styles.detailChips}>
            <StatusPill label={layerName(layerKey)} tone="blue" />
            <StatusPill label={selection.status} tone={toneForStatus(selection.status)} />
          </div>
          <div className={styles.detailTitle}>{selection.title}</div>
          {attrs.map(([k, v]) => (
            <div key={k} className={styles.attrRow}>
              <span className={styles.attrKey}>{k}</span>
              <span className={styles.attrVal}>{v}</span>
            </div>
          ))}
          {layerKey === "sos" &&
            (() => {
              // Tiket SOS → 4 tahap; SOS darurat belum di-dispatch → Lapor → Menunggu dispatch.
              const stages = raw.ticket_no
                ? buildSosStages(raw as unknown as SosStageInput)
                : buildSosNewStages((raw.created_at ?? raw.started_at) as string | undefined);
              return <SosTimeline stages={stages} />;
            })()}
          {layerKey === "cctv" &&
            (() => {
              const cam = raw as unknown as MapAsset;
              return (
                <div style={{ marginTop: 14 }}>
                  <HlsVideo url={cam.stream_play_url ?? null} offline={!cam.is_online} />
                </div>
              );
            })()}
          {layerKey === "gate" && <GateCctv gb={gateStreamGb} />}
        </div>
      </aside>
    );
  }

  // mode === "list"
  const isGps = layerKey === "gps";
  // Opsi filter diturunkan dari data yang ada (hanya nilai yang benar-benar muncul).
  const statusOptions: SelectOption[] = isGps
    ? [
        { value: "ALL", label: "Semua status" },
        ...distinctSorted(items.map(movementOf)).map((s) => ({ value: s, label: movementLabel(s) }))
      ]
    : [];
  const typeOptions: SelectOption[] = isGps
    ? [
        { value: "ALL", label: "Semua jenis" },
        ...distinctSorted(items.map(vehicleTypeOf)).map((t) => ({ value: t, label: t }))
      ]
    : [];
  const filtered = isGps && (gpsStatus !== "ALL" || gpsType !== "ALL");
  const shown = isGps
    ? items.filter(
        (it) =>
          (gpsStatus === "ALL" || movementOf(it) === gpsStatus) &&
          (gpsType === "ALL" || vehicleTypeOf(it) === gpsType)
      )
    : items;

  return (
    <aside className={styles.rightPanel}>
      <div className={styles.rpHead}>
        <span className={styles.rpTitle}>{layerName(layerKey)}</span>
        <span className={styles.rpSub}>
          {filtered ? `${shown.length} dari ${items.length} item` : `${items.length} item`}
        </span>
        <button className={`${styles.rpIconBtn} ${styles.rpClose}`} onClick={onClose} title="Tutup" aria-label="Tutup">
          <Icon name="x" size={16} />
        </button>
      </div>
      <div className={styles.searchBox}>
        <Icon name="search" size={15} style={{ color: "var(--text-faint)" }} />
        <input value={search} onChange={(e) => onSearch(e.target.value)} placeholder={`Cari ${layerName(layerKey).toLowerCase()}…`} />
      </div>
      {isGps && (
        <div className={styles.filterRow}>
          <Select
            value={gpsStatus}
            onValueChange={setGpsStatus}
            options={statusOptions}
            icon="activity"
            ariaLabel="Filter status kendaraan"
            className={styles.filterSelect}
          />
          <Select
            value={gpsType}
            onValueChange={setGpsType}
            options={typeOptions}
            icon="truck"
            ariaLabel="Filter jenis kendaraan"
            className={styles.filterSelect}
          />
          {filtered && (
            <button
              type="button"
              className={styles.filterReset}
              onClick={() => {
                setGpsStatus("ALL");
                setGpsType("ALL");
              }}
              title="Reset filter"
              aria-label="Reset filter"
            >
              <Icon name="rotate-ccw" size={14} />
            </button>
          )}
        </div>
      )}
      <div className={styles.assetList}>
        {shown.length === 0 ? (
          <EmptyState
            icon="boxes"
            title="Tidak ada item"
            description={
              filtered
                ? "Tidak ada kendaraan yang cocok dengan filter."
                : "Tidak ada aset pada ruas ini atau kata kunci pencarian."
            }
          />
        ) : isGps ? (
          groupByVehicleType(shown).map(([type, group]) => (
            <div key={type}>
              <div className={styles.groupHeader}>
                <span>{type}</span>
                <span className={styles.groupCount}>{group.length}</span>
              </div>
              {group.map((item) => renderItem(item, selection, onSelectItem))}
            </div>
          ))
        ) : layerKey === "weather" ? (
          groupByBranch(shown).map(([ruas, group]) => (
            <div key={ruas}>
              <div className={styles.groupHeader}>
                <span>{ruas}</span>
                <span className={styles.groupCount}>{group.length}</span>
              </div>
              {group.map((item) => renderItem(item, selection, onSelectItem))}
            </div>
          ))
        ) : (
          shown.map((item) => renderItem(item, selection, onSelectItem))
        )}
      </div>
    </aside>
  );
}

function renderItem(item: ListItem, selection: ListItem | null, onSelectItem: (i: ListItem) => void) {
  return (
    <div
      key={item.id}
      className={styles.assetItem}
      data-selected={selection?.id === item.id}
      onClick={() => onSelectItem(item)}
    >
      <span className={styles.assetMain}>
        <span className={styles.assetName}>{item.title}</span>
        {item.desc && <span className={styles.assetDesc}>{item.desc}</span>}
      </span>
      <span className={styles.assetRight}>
        <StatusPill label={item.status} tone={toneForStatus(item.status)} dot />
      </span>
    </div>
  );
}

/** Timeline vertikal tahap insiden SOS pada panel detail Peta (handoff: selaras
 *  stepper detail tiket, tapi vertikal agar kalimat detail terbaca penuh). */
function SosTimeline({ stages }: { stages: SosStage[] }) {
  return (
    <div className={styles.sosTl}>
      <div className={styles.sosTlHead}>
        <Icon name="history" size={14} /> Timeline Insiden
      </div>
      <ol className={styles.sosTlList}>
        {stages.map((s) => (
          <li key={s.key} className={styles.sosTlItem} data-state={s.state}>
            <span className={styles.sosTlDot} />
            <div className={styles.sosTlMain}>
              <div className={styles.sosTlTop}>
                <span className={styles.sosTlLabel}>{s.label}</span>
                {s.time && <span className={styles.sosTlTime}>{s.time}</span>}
              </div>
              <div className={styles.sosTlDetail}>{s.detail}</div>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Streaming CCTV gerbang terpilih (klik marker gerbang). Ambil kamera via
 *  traffic-flow/cctv memakai nama gerbang ternormalisasi (gb_tujuan). */
function GateCctv({ gb }: { gb: string | null }) {
  const [cams, setCams] = useState<Cctv[]>([]);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (!gb) {
      setCams([]);
      return;
    }
    let alive = true;
    setLoading(true);
    setActive(0);
    trafficFlow
      .cctv({ gb_tujuan: gb })
      .then((r) => {
        if (alive) setCams(r.items.flatMap((g) => g.cctv));
      })
      .catch(() => {
        if (alive) setCams([]);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [gb]);

  const cam = cams[active];
  return (
    <div className={styles.gateCctv}>
      <div className={styles.gateCctvHead}>
        <Icon name="cctv" size={15} /> Kamera Gerbang{cams.length > 0 ? ` (${cams.length})` : ""}
      </div>
      {loading ? (
        <EmptyState icon="cctv" title="Memuat kamera…" />
      ) : cams.length === 0 ? (
        <EmptyState
          icon="video-off"
          title="Tak ada kamera terpetakan"
          description={gb ? "Petakan kamera gerbang ini lewat data CCTV / Arus Lalin." : "Gerbang ini belum terhubung ke modul arus lalin."}
        />
      ) : (
        <>
          <HlsVideo url={cam?.stream_url ?? null} active />
          <div className={styles.gateCamName}>
            {cam?.name}
            {cam?.is_gate ? " · kamera gerbang" : ""}
          </div>
          {cams.length > 1 && (
            <div className={styles.gateCamList}>
              {cams.map((c, i) => (
                <button
                  key={c.id}
                  type="button"
                  className={styles.gateCamBtn}
                  data-active={i === active || undefined}
                  onClick={() => setActive(i)}
                >
                  {c.is_gate && <Icon name="door-open" size={13} />}
                  <span className={styles.gateCamBtnText}>{c.name}</span>
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Kelompokkan item GPS berdasarkan tipe kendaraan (dari data mentah), urut alfabet. */
/* ---- Filter GPS: status gerak & jenis kendaraan ---- */

const MOVEMENT_LABEL: Record<string, string> = {
  moving: "Bergerak",
  stopped: "Berhenti",
  idle: "Diam (mesin hidup)",
  parked: "Parkir",
  online: "Online",
  delayed: "Tertunda",
  stale: "Data lama",
  offline: "Offline",
  unknown: "Tidak diketahui"
};

/** Status gerak kendaraan ter-normalisasi (huruf kecil) dari item daftar. */
function movementOf(item: ListItem): string {
  return String(item.status || "unknown").trim().toLowerCase() || "unknown";
}

function movementLabel(status: string): string {
  return MOVEMENT_LABEL[status] ?? status.charAt(0).toUpperCase() + status.slice(1);
}

/** Jenis kendaraan — sumber sama dengan pengelompokan daftar. */
function vehicleTypeOf(item: ListItem): string {
  return (item.raw as { vehicle_type?: string })?.vehicle_type || "Lainnya";
}

function distinctSorted(values: string[]): string[] {
  return [...new Set(values)].sort((a, b) => a.localeCompare(b));
}

function groupByVehicleType(items: ListItem[]): [string, ListItem[]][] {
  const map = new Map<string, ListItem[]>();
  for (const item of items) {
    const type = vehicleTypeOf(item);
    if (!map.has(type)) map.set(type, []);
    map.get(type)!.push(item);
  }
  return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
}

/** Kelompokkan item cuaca berdasarkan nama ruas (dari data mentah), urut alfabet. */
function groupByBranch(items: ListItem[]): [string, ListItem[]][] {
  const map = new Map<string, ListItem[]>();
  for (const item of items) {
    const raw = item.raw as { branch_name?: string; branch_id?: number } | null;
    const ruas = raw?.branch_name || (raw?.branch_id != null ? `Ruas ${raw.branch_id}` : "Tanpa Ruas");
    if (!map.has(ruas)) map.set(ruas, []);
    map.get(ruas)!.push(item);
  }
  return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
}
