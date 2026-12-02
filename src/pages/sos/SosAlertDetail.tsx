import { useState } from "react";
import { Button, Icon, Input, Select, useToast } from "@/components/ui";
import type { SelectOption } from "@/components/ui";
import { HlsVideo } from "@/components/ui/HlsVideo";
import { useAuth } from "@/context/AuthContext";
import { formatDateTime } from "@/lib/format";
import { dispatchSos, reporterName, sosPlace } from "@/lib/sosAlerts";
import type { SosAlert } from "@/lib/sosAlerts";
import styles from "./incidentDetail.module.css";

interface SosAlertDetailProps {
  sos: SosAlert;
  /** Dipanggil setelah dispatch sukses (untuk refresh tiket). */
  onDispatched?: () => void;
}

/** Jenis insiden untuk dispatch (nilai dikirim apa adanya ke backend). */
const INCIDENT_TYPE_OPTIONS: SelectOption[] = [
  { value: "Kecelakaan", label: "Kecelakaan" },
  { value: "Kendaraan Mogok", label: "Kendaraan Mogok" },
  { value: "Kebakaran", label: "Kebakaran" },
  { value: "Medis / Kesehatan", label: "Medis / Kesehatan" },
  { value: "Kriminal", label: "Kriminal" },
  { value: "Lainnya", label: "Lainnya" }
];

export function SosAlertDetail({ sos, onDispatched }: SosAlertDetailProps) {
  const toast = useToast();
  const { hasPermission } = useAuth();
  const canDispatch = hasPermission("sos.ticket.dispatch");

  const [incidentType, setIncidentType] = useState<string>(INCIDENT_TYPE_OPTIONS[0].value);
  const [vehicleType, setVehicleType] = useState("");
  const [chronology, setChronology] = useState("");
  const [busy, setBusy] = useState(false);

  const cam = sos.primary_camera;
  const stream = cam?.stream_play_url ?? null;
  const lat = sos.latitude;
  const lon = sos.longitude;

  async function doDispatch() {
    if (!chronology.trim()) {
      toast.error("Kronologi wajib diisi", "Tuliskan kronologi awal sebelum dispatch.");
      return;
    }
    setBusy(true);
    try {
      await dispatchSos(sos.sos_id, {
        incident_type: incidentType,
        initial_chronology: chronology.trim(),
        vehicle_type: vehicleType.trim() || undefined
      });
      toast.success("SOS di-dispatch", "Tiket dibuat. Item berpindah ke daftar tiket aktif.");
      onDispatched?.();
    } catch (err) {
      toast.error("Gagal dispatch", err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.root}>
      {/* ===== Header ===== */}
      <header className={styles.head}>
        <div className={styles.headMain}>
          <span className={styles.typeIcon} data-type="sos">
            <Icon name="siren" size={18} />
          </span>
          <div className={styles.headText}>
            <div className={styles.titleRow}>
              <h2 className={styles.title}>SOS Darurat</h2>
              <span className={`${styles.prio} ${styles.pHigh}`}>BARU</span>
            </div>
            <div className={styles.loc}>
              <Icon name="map-pin" size={13} /> {sosPlace(sos)}
            </div>
          </div>
        </div>
        <div className={styles.headChips}>
          <span className={styles.chip}><Icon name="user" size={12} /> {reporterName(sos)}</span>
          <span className={styles.chipMuted}><Icon name="clock" size={12} /> {formatDateTime(sos.created_at)}</span>
        </div>
      </header>

      <section className={styles.twoCol}>
        {/* ===== Kiri: identitas pelapor + lokasi + CCTV ===== */}
        <div className={styles.panel}>
          <div className={styles.panelHead}><Icon name="user" size={14} /> Pelapor & Lokasi</div>
          <div className={styles.insightRow}>
            <div className={styles.stat}>
              <span className={styles.statLabel}>Nama pelapor</span>
              <span className={styles.statValueSm}>{reporterName(sos)}</span>
            </div>
            <div className={styles.stat}>
              <span className={styles.statLabel}>Telepon</span>
              <span className={styles.statValueSm}>{sos.user?.phone || "—"}</span>
            </div>
          </div>
          <div className={styles.insightRow}>
            <div className={styles.stat}>
              <span className={styles.statLabel}>Ruas / Cabang</span>
              <span className={styles.statValueSm}>{sos.branch_name || sos.branch_code || "—"}</span>
            </div>
            <div className={styles.stat}>
              <span className={styles.statLabel}>Koordinat</span>
              <span className={styles.statValueSm}>
                {lat != null && lon != null ? `${lat.toFixed(5)}, ${lon.toFixed(5)}` : "—"}
              </span>
            </div>
          </div>
          {sos.user?.address && (
            <div className={styles.insightRow}>
              <div className={styles.stat}>
                <span className={styles.statLabel}>Alamat pelapor</span>
                <span className={styles.statValueSm}>{sos.user.address}</span>
              </div>
            </div>
          )}

          <div className={styles.media} style={{ marginTop: 12 }}>
            <div className={styles.mediaBar}>
              <span><Icon name="video" size={12} /> CCTV Terdekat {cam?.cctv_name ? `· ${cam.cctv_name}` : ""}</span>
            </div>
            <div className={styles.mediaBody}>
              {stream ? (
                <HlsVideo url={stream} />
              ) : (
                <div className={styles.clipEmpty}>
                  <Icon name="video-off" size={24} />
                  <span>Tidak ada kamera terdekat yang tertaut</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ===== Kanan: form dispatch ===== */}
        <div className={styles.panel}>
          <div className={styles.panelHead}><Icon name="send" size={14} /> Dispatch SOS</div>

          <div className={styles.sosForm}>
            <label className={styles.sosField}>
              <span className={styles.sosLabel}>Jenis insiden</span>
              <Select
                ariaLabel="Jenis insiden"
                value={incidentType}
                onValueChange={setIncidentType}
                options={INCIDENT_TYPE_OPTIONS}
              />
            </label>

            <label className={styles.sosField}>
              <span className={styles.sosLabel}>Jenis kendaraan (opsional)</span>
              <Input
                placeholder="mis. Truk, Bus, Mobil"
                value={vehicleType}
                onChange={(e) => setVehicleType(e.target.value)}
              />
            </label>

            <label className={styles.sosField}>
              <span className={styles.sosLabel}>Kronologi awal *</span>
              <textarea
                className={styles.sosTextarea}
                rows={4}
                placeholder="Ringkas kejadian & kondisi di lokasi…"
                value={chronology}
                onChange={(e) => setChronology(e.target.value)}
              />
            </label>

            <div className={styles.sosActions}>
              <Button variant="primary" onClick={doDispatch} disabled={busy || !canDispatch}>
                <Icon name="send" size={14} /> {busy ? "Men-dispatch…" : "Dispatch & Buat Tiket"}
              </Button>
            </div>
            {!canDispatch && (
              <span className={styles.sosHint}>
                <Icon name="lock" size={12} /> Anda tidak punya izin dispatch (sos.ticket.dispatch).
              </span>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
