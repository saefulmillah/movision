import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { Icon } from "@/components/ui/Icon";
import { useSosAlerts } from "@/context/SosAlertsContext";
import { usePresentation } from "@/context/PresentationContext";
import { useNotifPrefs } from "@/context/NotifPrefsContext";
import { useAlertSound, playOnce } from "@/lib/useAlertSound";
import { soundUrl } from "@/lib/incidentNotifPrefs";
import { reporterName, sosPlace } from "@/lib/sosAlerts";
import { sosBoardLink } from "@/lib/sosLinks";
import { formatRelative } from "@/lib/format";
import styles from "./IncidentToasts.module.css";

const VISIBLE = 3;
/** Lama toast SOS bertahan di mode "standar" sebelum hilang sendiri. */
const AUTO_DISMISS_MS = 12000;

/**
 * Tumpukan notifikasi SOS DARURAT baru (status 0, belum di-dispatch) di pojok
 * kanan atas. Perilakunya mengikuti "Tingkat notifikasi" (Pengaturan › Notifikasi):
 * siaga = bertahan + suara "urgent" berulang; standar = hilang otomatis + bunyi
 * sekali; senyap = tak tampil (SOS tetap ada di lonceng & worklist). Terpisah dari
 * notifikasi Insiden AI; dinonaktifkan saat mode presentasi.
 */
export function SosToasts() {
  const navigate = useNavigate();
  const { notifications, dismissNotification, dismissAllNotifications } = useSosAlerts();
  const { mode } = usePresentation();
  const { prefs, level } = useNotifPrefs();

  const presenting = mode === "present";
  const visible = presenting || level === "senyap" ? [] : notifications;

  // Suara darurat berulang hanya di mode siaga; standar berbunyi sekali (di effect).
  const soundLooping = !presenting && prefs.soundEnabled && level === "siaga" && visible.length > 0;
  useAlertSound(soundLooping, soundUrl("urgent"));

  // Mode standar: bunyi sekali saat SOS baru + jadwalkan auto-dismiss.
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const prevIds = useRef<Set<number>>(new Set());
  const timers = useRef<Map<number, number>>(new Map());
  const idsKey = visible.map((s) => s.sos_id).join(",");

  useEffect(() => {
    const list = visibleRef.current;
    if (level === "standar") {
      if (prefs.soundEnabled) {
        const fresh = list.filter((s) => !prevIds.current.has(s.sos_id));
        if (fresh.length) playOnce(soundUrl("urgent"));
      }
      for (const s of list) {
        if (timers.current.has(s.sos_id)) continue;
        const t = window.setTimeout(() => {
          dismissNotification(s.sos_id);
          timers.current.delete(s.sos_id);
        }, AUTO_DISMISS_MS);
        timers.current.set(s.sos_id, t);
      }
    } else {
      for (const t of timers.current.values()) window.clearTimeout(t);
      timers.current.clear();
    }
    prevIds.current = new Set(list.map((s) => s.sos_id));
  }, [idsKey, level, prefs.soundEnabled, dismissNotification]);

  useEffect(() => {
    const t = timers.current;
    return () => {
      for (const id of t.values()) window.clearTimeout(id);
      t.clear();
    };
  }, []);

  if (visible.length === 0) return null;

  const shown = visible.slice(0, VISIBLE);
  const extra = visible.length - shown.length;

  const open = (sosId: number) => {
    dismissNotification(sosId);
    // Langsung buka drawer dispatch SOS ini di papan Kanban.
    navigate(sosBoardLink({ sos: sosId }));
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
        <button className={styles.more} onClick={() => navigate(sosBoardLink())} type="button">
          +{extra} SOS lainnya — buka papan SOS & Insiden
        </button>
      )}
    </div>
  );
}
