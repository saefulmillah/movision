import { useNavigate } from "react-router-dom";
import { Icon } from "@/components/ui/Icon";
import { useSosAlerts } from "@/context/SosAlertsContext";
import { usePresentation } from "@/context/PresentationContext";
import { useAlertSound } from "@/lib/useAlertSound";
import { useIncidentNotifPrefs, soundUrl } from "@/lib/incidentNotifPrefs";
import { reporterName, sosPlace } from "@/lib/sosAlerts";
import { formatRelative } from "@/lib/format";
import styles from "./IncidentToasts.module.css";

const VISIBLE = 5;

/**
 * Tumpukan notifikasi SOS DARURAT baru (status 0, belum di-dispatch) di pojok
 * kanan atas. Bertahan sampai di-dismiss atau SOS-nya di-dispatch. Berbunyi
 * (suara "urgent") selama masih ada, selama master suara aktif & bukan mode
 * presentasi. Terpisah dari notifikasi Insiden AI.
 */
export function SosToasts() {
  const navigate = useNavigate();
  const { notifications, dismissNotification, dismissAllNotifications } = useSosAlerts();
  const { mode } = usePresentation();
  const [prefs] = useIncidentNotifPrefs();

  const presenting = mode === "present";
  const visible = presenting ? [] : notifications;

  // Suara darurat berulang selama ada SOS baru (master suara mengikuti pengaturan notifikasi).
  const soundActive = !presenting && prefs.soundEnabled && visible.length > 0;
  useAlertSound(soundActive, soundUrl("urgent"));

  if (visible.length === 0) return null;

  const shown = visible.slice(0, VISIBLE);
  const extra = visible.length - shown.length;

  const open = (sosId: number) => {
    dismissNotification(sosId);
    navigate("/sos");
  };

  return (
    <div className={styles.wrap} role="region" aria-label="Notifikasi SOS darurat">
      <div className={styles.head}>
        <span className={styles.headTitle}>
          <Icon name="siren" size={14} />
          {visible.length} SOS darurat baru
        </span>
        <button className={styles.clearAll} onClick={dismissAllNotifications} type="button">
          Tutup semua
        </button>
      </div>

      {shown.map((s) => (
        <div key={s.sos_id} className={styles.toast} data-type="sos">
          <span className={styles.icon}>
            <Icon name="siren" size={16} />
          </span>
          <div className={styles.body} onClick={() => open(s.sos_id)}>
            <div className={styles.titleRow}>
              <span className={styles.title}>SOS — {reporterName(s)}</span>
            </div>
            <div className={styles.meta}>{sosPlace(s)}</div>
            <div className={styles.foot}>
              <Icon name="clock" size={11} />
              {formatRelative(s.created_at) || "baru saja"}
              <span className={styles.review}>Dispatch →</span>
            </div>
          </div>
          <button
            className={styles.dismiss}
            onClick={() => dismissNotification(s.sos_id)}
            title="Tutup notifikasi"
            aria-label="Tutup notifikasi"
            type="button"
          >
            <Icon name="x" size={14} />
          </button>
        </div>
      ))}

      {extra > 0 && (
        <button className={styles.more} onClick={() => navigate("/sos")} type="button">
          +{extra} SOS lainnya — buka worklist
        </button>
      )}
    </div>
  );
}
