import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { Icon } from "@/components/ui/Icon";
import { useIncidentAlerts } from "@/context/IncidentAlertsContext";
import { usePresentation } from "@/context/PresentationContext";
import { useNotifPrefs } from "@/context/NotifPrefsContext";
import { useAlertSound, playOnce } from "@/lib/useAlertSound";
import { soundUrl } from "@/lib/incidentNotifPrefs";
import { confidencePercent, detectedLabel, incidentTypeIcon, incidentTypeLabel } from "@/lib/incidentAlerts";
import type { IncidentAlert } from "@/lib/incidentAlerts";
import { useIncidentThumb } from "@/lib/useIncidentThumb";
import { formatRelative } from "@/lib/format";
import { sosBoardLink } from "@/lib/sosLinks";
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

const VISIBLE = 3;
/** Lama toast bertahan di mode "standar" sebelum hilang sendiri. */
const AUTO_DISMISS_MS = 10000;

/**
 * Tumpukan notifikasi insiden AI baru di pojok kanan atas. Perilakunya mengikuti
 * "Tingkat notifikasi" (lihat Pengaturan › Notifikasi):
 * - siaga  : bertahan sampai di-dismiss + suara berulang.
 * - standar: hilang otomatis setelah beberapa detik + suara sekali per insiden.
 * - senyap : tidak tampil & tanpa suara (kejadian tetap ada di lonceng).
 * Hanya jenis yang diaktifkan di pengaturan yang muncul. DINONAKTIFKAN sepenuhnya
 * saat mode presentasi.
 */
export function IncidentToasts() {
  const navigate = useNavigate();
  const { notifications, dismissNotification, dismissAllNotifications } = useIncidentAlerts();
  const { mode } = usePresentation();
  const { prefs, level } = useNotifPrefs();

  const presenting = mode === "present";

  // Senyap atau presentasi: tak ada toast & tak ada suara (lonceng tetap jalan).
  // Selain itu hanya jenis yang diaktifkan di pengaturan.
  const visible = presenting || level === "senyap" ? [] : notifications.filter((a) => prefs.enabled[a.type]);

  // Suara berulang hanya di mode siaga; mode standar berbunyi sekali (di effect).
  const soundLooping = !presenting && prefs.soundEnabled && level === "siaga" && visible.length > 0;
  const activeSound = visible.length > 0 ? soundUrl(prefs.sound[visible[0].type]) : soundUrl("chime");
  useAlertSound(soundLooping, activeSound);

  // Mode standar: bunyi sekali saat insiden baru muncul + jadwalkan auto-dismiss.
  const visibleRef = useRef<IncidentAlert[]>(visible);
  visibleRef.current = visible;
  const prevIds = useRef<Set<number>>(new Set());
  const timers = useRef<Map<number, number>>(new Map());
  const idsKey = visible.map((a) => a.incident_id).join(",");

  useEffect(() => {
    const list = visibleRef.current;
    if (level === "standar") {
      if (prefs.soundEnabled) {
        const fresh = list.filter((a) => !prevIds.current.has(a.incident_id));
        if (fresh.length) playOnce(soundUrl(prefs.sound[fresh[0].type]));
      }
      for (const a of list) {
        if (timers.current.has(a.incident_id)) continue;
        const t = window.setTimeout(() => {
          dismissNotification(a.incident_id);
          timers.current.delete(a.incident_id);
        }, AUTO_DISMISS_MS);
        timers.current.set(a.incident_id, t);
      }
    } else {
      // Siaga/senyap: tak ada auto-dismiss — batalkan timer yang tersisa.
      for (const t of timers.current.values()) window.clearTimeout(t);
      timers.current.clear();
    }
    prevIds.current = new Set(list.map((a) => a.incident_id));
  }, [idsKey, level, prefs.soundEnabled, prefs.sound, dismissNotification]);

  // Bersihkan timer saat unmount.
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

  const open = (incidentId: number) => {
    dismissNotification(incidentId);
    navigate(sosBoardLink({ aid: incidentId }));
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
        <button className={styles.more} onClick={() => navigate(sosBoardLink())} type="button">
          +{extra} notifikasi lainnya — buka papan SOS & Insiden
        </button>
      )}
    </div>
  );
}
