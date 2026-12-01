import { Icon, StatusPill } from "@/components/ui";
import { formatRelative } from "@/lib/format";
import {
  confidencePercent,
  detectedLabel,
  incidentTypeIcon,
  incidentTypeLabel
} from "@/lib/incidentAlerts";
import type { IncidentAlert } from "@/lib/incidentAlerts";
import { IncidentThumb } from "./IncidentThumb";
import styles from "./insidenAi.module.css";

interface IncidentAlertCardProps {
  alert: IncidentAlert;
  fresh?: boolean;
  onOpenStream?: (alert: IncidentAlert) => void;
}

/** Nada confidence: ≥80 hijau, ≥50 amber, selain itu merah. */
function confTone(pct: number | null): string {
  if (pct == null) return styles.confGray;
  if (pct >= 80) return styles.confGreen;
  if (pct >= 50) return styles.confAmber;
  return styles.confRed;
}

export function IncidentAlertCard({ alert, fresh, onOpenStream }: IncidentAlertCardProps) {
  const pct = confidencePercent(alert.confidence);
  const canStream = Boolean(alert.camera?.stream_play_url);
  const camName = alert.cam_name || alert.camera?.cctv_name || alert.cam_id || "Kamera tak dikenal";
  const place = Array.from(new Set([alert.ruas, alert.branch_name].filter(Boolean))).join(" · ");

  return (
    <article className={styles.card} data-fresh={fresh || undefined}>
      <IncidentThumb thumbUrl={alert.thumb_url} hasThumb={alert.has_thumb} alt={incidentTypeLabel(alert.type)} />

      <div className={styles.cardBody}>
        <div className={styles.cardTop}>
          <span className={styles.typeIcon} data-type={alert.type}>
            <Icon name={incidentTypeIcon(alert.type)} size={15} />
          </span>
          <span className={styles.cardTitle}>{incidentTypeLabel(alert.type)}</span>
          <StatusPill label="AID" tone="blue" />
          {fresh && <span className={styles.freshTag}>BARU</span>}
        </div>

        {detectedLabel(alert) && <div className={styles.cardType}>Objek: {detectedLabel(alert)}</div>}

        {place && (
          <div className={styles.cardMeta}>
            <Icon name="map-pin" size={13} />
            {place}
          </div>
        )}
        <div className={styles.cardMeta}>
          <Icon name="cctv" size={13} />
          {camName}
        </div>

        {alert.reasons.length > 0 && (
          <div className={styles.reasons}>
            {alert.reasons.slice(0, 3).map((r, i) => (
              <span key={i} className={styles.reasonChip}>
                {r}
              </span>
            ))}
          </div>
        )}

        <div className={styles.cardFoot}>
          {pct != null && (
            <span className={`${styles.conf} ${confTone(pct)}`}>
              <Icon name="gauge" size={13} />
              {pct}%
            </span>
          )}
          {alert.n_vehicles != null && (
            <span className={styles.footMuted}>
              <Icon name="car" size={13} />
              {alert.n_vehicles}
            </span>
          )}
          <span className={styles.footMuted}>
            <Icon name="clock" size={13} />
            {formatRelative(alert.started_at) || "—"}
          </span>
          {canStream && (
            <button
              type="button"
              className={styles.streamBtn}
              onClick={() => onOpenStream?.(alert)}
              title="Buka stream kamera"
            >
              <Icon name="play" size={13} />
              Stream
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
