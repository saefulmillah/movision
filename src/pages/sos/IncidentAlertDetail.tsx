import { useEffect, useState } from "react";
import { Button, Icon, useToast } from "@/components/ui";
import { HlsVideo } from "@/components/ui/HlsVideo";
import { useAuth } from "@/context/AuthContext";
import { formatDateTime, formatTime } from "@/lib/format";
import { useRuasLookup } from "@/lib/ruasLookup";
import {
  AID_ACTIONS_ENABLED,
  INCIDENT_VERDICTS,
  confidencePercent,
  detectedLabel,
  escalateIncident,
  incidentTypeIcon,
  incidentTypeLabel,
  verifyIncident
} from "@/lib/incidentAlerts";
import type { IncidentAlert, IncidentVerdict } from "@/lib/incidentAlerts";
import { IncidentThumb } from "@/pages/insiden-ai/IncidentThumb";
import styles from "./incidentDetail.module.css";

interface IncidentAlertDetailProps {
  alert: IncidentAlert;
  /** Dipanggil setelah eskalasi berhasil (tiket SOS dibuat) — mis. refresh tiket & tutup drawer. */
  onEscalated?: () => void;
}

/** Nada warna status tahap timeline. */
type TlState = "done" | "active" | "pending" | "muted";

/** Prioritas heuristik dari confidence (sampai backend kirim prioritas). */
function priorityOf(pct: number | null): { label: string; cls: string } {
  if (pct != null && pct >= 85) return { label: "HIGH", cls: styles.pHigh };
  if (pct != null && pct >= 70) return { label: "MEDIUM", cls: styles.pMed };
  return { label: "LOW", cls: styles.pLow };
}

const confToneClass: Record<string, string> = {
  green: styles.toneGreen,
  amber: styles.toneAmber,
  blue: styles.toneBlue
};

export function IncidentAlertDetail({ alert, onEscalated }: IncidentAlertDetailProps) {
  const toast = useToast();
  const { capability } = useAuth();
  const { resolveRuas } = useRuasLookup();
  // Pilihan verdict di picker (seed dari verdict yang TERSIMPAN di backend).
  const [verdict, setVerdict] = useState<IncidentVerdict | null>(alert.verdict ?? null);
  // Verdict tersimpan — untuk menandai pilihan aktif & cegah submit ulang yang sama.
  const [savedVerdict, setSavedVerdict] = useState<IncidentVerdict | null>(alert.verdict ?? null);
  // Penanda eskalasi optimistik (true sesaat setelah sukses, sebelum SSE menyusul).
  const [escalatedLocal, setEscalatedLocal] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<"" | "verify" | "escalate">("");
  // Snapshot kiri: "clip" (potongan video deteksi, default) atau "image".
  const [mediaView, setMediaView] = useState<"clip" | "image">("clip");

  // Sinkronkan status tersimpan ketika alert diperbarui backend (via SSE).
  useEffect(() => {
    setSavedVerdict(alert.verdict ?? null);
  }, [alert.verdict]);
  useEffect(() => {
    if (alert.escalated) setEscalatedLocal(false);
  }, [alert.escalated]);

  // Sudah dieskalasi? (dari backend atau optimistik lokal). Eskalasi bersifat
  // sekali — idempoten di backend, tombol dinonaktifkan setelah ini true.
  const escalated = Boolean(alert.escalated) || escalatedLocal;

  const pct = confidencePercent(alert.confidence);
  const prio = priorityOf(pct);
  const ruasItem = resolveRuas(alert.ruas);
  const ruasText = ruasItem?.nama_ruas || alert.ruas || "—";
  const camName = alert.cam_name || alert.camera?.cctv_name || alert.cam_id || "—";
  const streamUrl = alert.camera?.stream_play_url ?? null;
  const clipUrl = alert.clip_url ?? null;
  const operator = capability?.user.display_name || capability?.user.username || "—";
  const confCls =
    pct == null ? "" : pct >= 80 ? styles.toneGreen : pct >= 50 ? styles.toneAmber : styles.toneRed;

  async function doVerify() {
    if (!verdict) {
      toast.error("Pilih keputusan dulu", "Tandai Valid / False Positive / Wrong Class.");
      return;
    }
    setBusy("verify");
    try {
      await verifyIncident(alert.incident_id, { verdict, note: note.trim() || undefined });
      toast.success("Verifikasi tersimpan");
      setSavedVerdict(verdict);
    } catch (err) {
      toast.error("Gagal menyimpan", err instanceof Error ? err.message : undefined);
    } finally {
      setBusy("");
    }
  }
  async function doEscalate() {
    if (escalated) return; // sudah dieskalasi — cegah ref ganda
    setBusy("escalate");
    try {
      const res = await escalateIncident(alert.incident_id, { note: note.trim() || undefined });
      setEscalatedLocal(true);
      toast.success("Dieskalasi ke SOS", res?.ticket_no ? `Tiket ${res.ticket_no} dibuat & masuk penanganan.` : undefined);
      onEscalated?.();
    } catch (err) {
      toast.error("Gagal eskalasi", err instanceof Error ? err.message : undefined);
    } finally {
      setBusy("");
    }
  }

  const snapTime = formatTime(alert.last_seen_at ?? alert.started_at);

  // Status tiap tahap timeline (warna via data-state: done=hijau, active=biru,
  // pending=amber, muted=abu). Didorong oleh aksi operator dari backend.
  const alertVerdict = alert.verdict ?? null;
  const verifyStep: { status: string; state: TlState } = alert.verified
    ? { status: "Terverifikasi", state: "done" }
    : alertVerdict === "wrong_class"
      ? { status: "Salah kelas", state: "active" }
      : alertVerdict === "false_positive"
        ? { status: "False positive", state: "pending" }
        : { status: "Menunggu", state: "pending" };
  const timelineSteps: Array<{ label: string; status: string; state: TlState }> = [
    { label: "Deteksi AI", status: formatTime(alert.started_at) || "Terdeteksi", state: "done" },
    { label: "Verifikasi Operator", ...verifyStep },
    alert.escalated
      ? { label: "Penanganan", status: "Dieskalasi", state: "active" }
      : { label: "Penanganan", status: "Belum", state: "muted" },
    { label: "Selesai", status: "Belum", state: "muted" }
  ];

  return (
    <div className={styles.root}>
      {/* ===== Timeline (stepper ringkas lebar-penuh — di atas untuk status cepat) ===== */}
      <section className={`${styles.panel} ${styles.tlPanel}`}>
        <div className={styles.tlTop}>
          <div className={styles.panelHead}><Icon name="history" size={14} /> Timeline Insiden</div>
          <span className={styles.respon}><Icon name="user" size={12} /> PJ: <b>{operator}</b></span>
        </div>
        <ol className={styles.timeline}>
          {timelineSteps.map((step) => (
            <li key={step.label} data-state={step.state}>
              <span className={styles.tlDot} />
              <span className={styles.tlLabel}>{step.label}</span>
              <span className={styles.tlStatus} data-state={step.state}>{step.status}</span>
            </li>
          ))}
        </ol>
      </section>

      {/* ===== Header ===== */}
      <header className={styles.head}>
        <div className={styles.headMain}>
          <span className={styles.typeIcon} data-type={alert.type}>
            <Icon name={incidentTypeIcon(alert.type)} size={18} />
          </span>
          <div className={styles.headText}>
            <div className={styles.titleRow}>
              <h2 className={styles.title}>{incidentTypeLabel(alert.type)}</h2>
              {detectedLabel(alert) && <span className={styles.objTag}>{detectedLabel(alert)}</span>}
              <span className={`${styles.prio} ${prio.cls}`}>{prio.label}</span>
            </div>
            <div className={styles.loc}>
              <Icon name="map-pin" size={13} /> {ruasText}
              {camName !== "—" ? ` · ${camName}` : ""}
            </div>
          </div>
        </div>
        <div className={styles.headChips}>
          <span className={styles.chip}><Icon name="scan-eye" size={12} /> AI Terdeteksi</span>
          {pct != null && <span className={`${styles.chip} ${confCls}`}><Icon name="gauge" size={12} /> {pct}% confidence</span>}
          <span className={styles.chipMuted}><Icon name="clock" size={12} /> {formatDateTime(alert.started_at)}</span>
        </div>
      </header>

      {/* ===== Media: kiri Snapshot (toggle Gambar/Clip), kanan Live CCTV ===== */}
      <section className={styles.mediaGrid}>
        <figure className={styles.media}>
          <figcaption className={styles.mediaBar}>
            <span>
              {mediaView === "clip" ? (
                <><Icon name="film" size={12} /> Potongan Video</>
              ) : (
                <><Icon name="scan-eye" size={12} /> Snapshot AI</>
              )}
            </span>
            <span className={styles.mediaToggle}>
              <button
                type="button"
                data-active={mediaView === "image" || undefined}
                onClick={() => setMediaView("image")}
                title="Gambar snapshot"
                aria-label="Gambar snapshot"
              >
                <Icon name="image" size={14} />
              </button>
              <button
                type="button"
                data-active={mediaView === "clip" || undefined}
                onClick={() => setMediaView("clip")}
                title="Clip / potongan video deteksi"
                aria-label="Clip potongan video deteksi"
              >
                <Icon name="film" size={14} />
              </button>
            </span>
          </figcaption>
          <div className={styles.mediaBody}>
            {mediaView === "clip" ? (
              clipUrl ? (
                <video
                  key={clipUrl}
                  className={styles.clipVideo}
                  src={clipUrl}
                  controls
                  autoPlay
                  muted
                  loop
                  playsInline
                  preload="auto"
                />
              ) : (
                <div className={styles.clipEmpty}>
                  <Icon name="film" size={24} />
                  <span>Potongan video deteksi belum tersedia</span>
                </div>
              )
            ) : (
              <IncidentThumb thumbUrl={alert.thumb_url} hasThumb={alert.has_thumb} alt={incidentTypeLabel(alert.type)} />
            )}
          </div>
          <div className={styles.mediaFoot}>Deteksi · {snapTime}</div>
        </figure>

        <figure className={styles.media}>
          <figcaption className={styles.mediaBar}>
            <span><Icon name="cctv" size={12} /> Live CCTV</span>
            <span className={styles.mediaTime}>{streamUrl ? "LIVE" : "—"}</span>
          </figcaption>
          <div className={styles.mediaBody}>
            <HlsVideo url={streamUrl} offline={!streamUrl} />
          </div>
          <div className={styles.mediaFoot}>{camName}</div>
        </figure>
      </section>

      {/* ===== Keputusan Operator ===== */}
      <section className={styles.panel}>
        <div className={styles.panelHead}><Icon name="shield-check" size={14} /> Keputusan Operator</div>
        {!AID_ACTIONS_ENABLED && (
          <div className={styles.gateNote}>
            <Icon name="info" size={13} />
            Aksi menunggu endpoint backend — tampilan sudah disiapkan; tombol aktif setelah API tersedia.
          </div>
        )}
        <div className={styles.verdicts}>
          {INCIDENT_VERDICTS.map((v) => (
            <button
              key={v.value}
              type="button"
              className={`${styles.verdict} ${confToneClass[v.tone]}`}
              data-selected={verdict === v.value || undefined}
              disabled={!AID_ACTIONS_ENABLED || busy !== ""}
              onClick={() => setVerdict(v.value)}
            >
              <span className={styles.verdictHead}><Icon name={v.icon} size={15} /> {v.label}</span>
              <span className={styles.verdictDesc}>{v.description}</span>
            </button>
          ))}
        </div>
        <div className={styles.decideRow}>
          <textarea
            className={styles.note}
            placeholder="Catatan hasil verifikasi (opsional)…"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            disabled={!AID_ACTIONS_ENABLED || busy !== ""}
            rows={2}
          />
          <div className={styles.actions}>
            <Button
              variant="danger"
              icon="siren"
              onClick={doEscalate}
              disabled={!AID_ACTIONS_ENABLED || busy !== "" || escalated}
              title={escalated && alert.escalation_ref ? `Referensi ${alert.escalation_ref}` : undefined}
            >
              {escalated ? "Sudah dieskalasi" : busy === "escalate" ? "Memproses…" : "Eskalasi SOS"}
            </Button>
            <Button
              variant="primary"
              icon="check"
              onClick={doVerify}
              disabled={!AID_ACTIONS_ENABLED || busy !== "" || !verdict || verdict === savedVerdict}
            >
              {busy === "verify"
                ? "Menyimpan…"
                : savedVerdict
                  ? verdict === savedVerdict
                    ? "Tersimpan"
                    : "Ubah Keputusan"
                  : "Konfirmasi Insiden"}
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}
