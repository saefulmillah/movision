import { useNavigate } from "react-router-dom";
import { Icon } from "@/components/ui/Icon";
import { useIncidentAlerts } from "@/context/IncidentAlertsContext";
import { usePresentation } from "@/context/PresentationContext";
import { useAlertSound } from "@/lib/useAlertSound";
import { useIncidentNotifPrefs, soundUrl } from "@/lib/incidentNotifPrefs";
import { confidencePercent, detectedLabel, incidentTypeIcon, incidentTypeLabel } from "@/lib/incidentAlerts";
import type { IncidentAlert } from "@/lib/incidentAlerts";
import { useIncidentThumb } from "@/lib/useIncidentThumb";
import { formatRelative } from "@/lib/format";
import styles from "./IncidentToasts.module.css";

/** Thumbnail kecil deteksi untuk toast; fallback ke ikon jenis bila tak ada. */
function ToastThumb({ a }: { a: IncidentAlert }) {
  const { src } = useIncidentThumb(a.thumb_url, a.has_thumb);
  if (src) {
    return (
      <span className={styles.thumb}>
        <img src={src} alt={incidentTypeLabel(a.type)} />
      </span>
    );
  }
  return (
    <span className={styles.icon}>
      <Icon name={incidentTypeIcon(a.type)} size={16} />
    </span>
  );
}

const VISIBLE = 5;

/**
 * Tumpukan notifikasi insiden AI baru di pojok kanan atas. Bertahan sampai
 * di-dismiss (tidak auto-hilang). Hanya jenis yang diaktifkan di pengaturan
 * yang muncul; suara berulang per jenis selama ada notifikasi. DINONAKTIFKAN
 * sepenuhnya saat mode presentasi (tanpa notifikasi & tanpa suara).
 */
export function IncidentToasts() {
  const navigate = useNavigate();
  const { notifications, dismissNotification, dismissAllNotifications } = useIncidentAlerts();
  const { mode } = usePresentation();
  const [prefs] = useIncidentNotifPrefs();

  const presenting = mode === "present";
  // Hanya jenis yang diaktifkan di pengaturan.
  const visible = presenting ? [] : notifications.filter((a) => prefs.enabled[a.type]);

  // Suara: pakai suara jenis notifikasi terbaru; berulang selama ada & tidak presentasi.
  const soundActive = !presenting && prefs.soundEnabled && visible.length > 0;
  const activeSound = visible.length > 0 ? soundUrl(prefs.sound[visible[0].type]) : soundUrl("chime");
  useAlertSound(soundActive, activeSound);

  if (visible.length === 0) return null;

  const shown = visible.slice(0, VISIBLE);
  const extra = visible.length - shown.length;

  const open = (incidentId: number) => {
    dismissNotification(incidentId);
    navigate(`/sos?aid=${incidentId}`);
  };

  return (
    <div className={styles.wrap} role="region" aria-label="Notifikasi insiden AI">
      <div className={styles.head}>
        <span className={styles.headTitle}>
          <Icon name="bell-ring" size={14} />
          {visible.length} insiden baru
        </span>
        <button className={styles.clearAll} onClick={dismissAllNotifications} type="button">
          Tutup semua
        </button>
      </div>

      {shown.map((a) => {
        const pct = confidencePercent(a.confidence);
        const obj = detectedLabel(a);
        const place = Array.from(new Set([a.ruas, a.branch_name].filter(Boolean))).join(" · ");
        return (
          <div key={a.incident_id} className={styles.toast} data-type={a.type}>
            <ToastThumb a={a} />
            <div className={styles.body} onClick={() => open(a.incident_id)}>
              <div className={styles.titleRow}>
                <span className={styles.title}>
                  {incidentTypeLabel(a.type)}
                  {obj && <span className={styles.objTag}>{obj}</span>}
                </span>
                {pct != null && <span className={styles.conf}>{pct}%</span>}
              </div>
              <div className={styles.meta}>{place || "—"}</div>
              <div className={styles.foot}>
                <Icon name="clock" size={11} />
                {formatRelative(a.started_at) || "baru saja"}
                <span className={styles.review}>Tinjau →</span>
              </div>
            </div>
            <button
              className={styles.dismiss}
              onClick={() => dismissNotification(a.incident_id)}
              title="Tutup notifikasi"
              aria-label="Tutup notifikasi"
              type="button"
            >
              <Icon name="x" size={14} />
            </button>
          </div>
        );
      })}

      {extra > 0 && (
        <button className={styles.more} onClick={() => navigate("/sos")} type="button">
          +{extra} notifikasi lainnya — buka worklist
        </button>
      )}
    </div>
  );
}
