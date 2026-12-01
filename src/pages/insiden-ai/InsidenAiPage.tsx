import { useMemo, useState } from "react";
import { HlsVideo, Icon, Modal, Tabs } from "@/components/ui";
import type { TabItem } from "@/components/ui";
import { EmptyState } from "@/components/ui/EmptyState";
import { useIncidentAlerts } from "@/context/IncidentAlertsContext";
import { INCIDENT_TYPE_LABEL, incidentTypeLabel } from "@/lib/incidentAlerts";
import type { IncidentAlert, IncidentType } from "@/lib/incidentAlerts";
import { IncidentAlertCard } from "./IncidentAlertCard";
import styles from "./insidenAi.module.css";

type Filter = "all" | IncidentType;

const STATUS_LABEL: Record<string, { label: string; tone: string }> = {
  open: { label: "Realtime", tone: styles.dotOpen },
  connecting: { label: "Menyambung…", tone: styles.dotConnecting },
  closed: { label: "Terputus", tone: styles.dotClosed }
};

export function InsidenAiPage() {
  const { alerts, count, loading, status, freshIds } = useIncidentAlerts();
  const [filter, setFilter] = useState<Filter>("all");
  const [stream, setStream] = useState<IncidentAlert | null>(null);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const a of alerts) c[a.type] = (c[a.type] ?? 0) + 1;
    return c;
  }, [alerts]);

  const tabs: TabItem[] = useMemo(() => {
    const base: TabItem[] = [{ value: "all", label: `Semua (${count})` }];
    for (const [type, label] of Object.entries(INCIDENT_TYPE_LABEL)) {
      const n = counts[type] ?? 0;
      if (n > 0) base.push({ value: type, label: `${label} (${n})` });
    }
    return base;
  }, [counts, count]);

  const visible = useMemo(
    () => (filter === "all" ? alerts : alerts.filter((a) => a.type === filter)),
    [alerts, filter]
  );

  const conn = STATUS_LABEL[status] ?? STATUS_LABEL.closed;

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <div className={styles.headMain}>
          <span className={styles.headIcon}>
            <Icon name="scan-eye" size={20} />
          </span>
          <div>
            <h1 className={styles.headTitle}>Insiden AI</h1>
            <p className={styles.headSub}>Deteksi insiden otomatis dari CCTV secara realtime</p>
          </div>
        </div>
        <div className={styles.conn}>
          <span className={`${styles.connDot} ${conn.tone}`} />
          {conn.label}
        </div>
      </header>

      <Tabs items={tabs} value={filter} onValueChange={(v) => setFilter(v as Filter)} />

      {loading && alerts.length === 0 ? (
        <div className={styles.grid}>
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className={styles.skeleton} />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <EmptyState
          icon="shield-check"
          title={count === 0 ? "Tidak ada insiden terdeteksi" : "Tidak ada insiden untuk filter ini"}
          description={
            count === 0
              ? "Sistem AI belum mendeteksi insiden aktif pada kamera dalam lingkup Anda."
              : "Pilih jenis lain atau kembali ke Semua."
          }
        />
      ) : (
        <div className={styles.grid}>
          {visible.map((a) => (
            <IncidentAlertCard
              key={a.incident_id}
              alert={a}
              fresh={freshIds.has(a.incident_id)}
              onOpenStream={setStream}
            />
          ))}
        </div>
      )}

      <Modal
        open={Boolean(stream)}
        onOpenChange={(o) => !o && setStream(null)}
        title={stream ? `Stream — ${incidentTypeLabel(stream.type)}` : undefined}
        width={760}
      >
        {stream && (
          <div className={styles.streamModal}>
            <HlsVideo url={stream.camera?.stream_play_url ?? null} />
            <div className={styles.streamMeta}>
              <Icon name="cctv" size={14} />
              {stream.cam_name || stream.camera?.cctv_name || stream.cam_id || "Kamera"}
              {stream.ruas ? ` · ${stream.ruas}` : ""}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
