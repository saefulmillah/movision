import { useNavigate } from "react-router-dom";
import { Card } from "@/components/ui/Card";
import { StatusPill } from "@/components/ui/StatusPill";
import { EmptyState } from "@/components/ui/EmptyState";
import { useIncidentAlerts } from "@/context/IncidentAlertsContext";
import { confidencePercent, detectedLabel, incidentTypeLabel } from "@/lib/incidentAlerts";
import styles from "./dashboard.module.css";

/** Ringkasan "Insiden AI" di Dashboard — stream terpisah dari SOS, badge "AID". */
export function IncidentAiCard() {
  const navigate = useNavigate();
  const { alerts, count, loading, freshIds } = useIncidentAlerts();

  return (
    <Card
      title="Insiden AI"
      count={count}
      action={{ label: "Semua", onClick: () => navigate("/insiden-ai") }}
      flush
    >
      {loading && alerts.length === 0 ? (
        <div className={styles.list}>
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className={styles.row} style={{ opacity: 0.5 }}>
              <div className={styles.rowMain}>
                <span className={styles.rowTitle}>Memuat…</span>
              </div>
            </div>
          ))}
        </div>
      ) : count === 0 ? (
        <EmptyState
          icon="shield-check"
          title="Tidak ada insiden terdeteksi"
          description="Sistem AI belum mendeteksi insiden aktif."
        />
      ) : (
        <div className={styles.list}>
          {alerts.slice(0, 6).map((a) => {
            const pct = confidencePercent(a.confidence);
            return (
              <div
                key={a.incident_id}
                className={`${styles.row} ${styles.rowClickable}`}
                onClick={() => navigate("/insiden-ai")}
              >
                <div className={styles.rowMain}>
                  <span className={styles.rowTitle}>
                    {incidentTypeLabel(a.type)}
                    {freshIds.has(a.incident_id) && " ·"}
                  </span>
                  <span className={styles.rowSub}>
                    {detectedLabel(a) && <span>{detectedLabel(a)}</span>}
                    {a.ruas && <span>{a.ruas}</span>}
                    {pct != null && <span>{pct}%</span>}
                  </span>
                </div>
                <div className={styles.rowRight}>
                  <StatusPill label="AID" tone="blue" />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
