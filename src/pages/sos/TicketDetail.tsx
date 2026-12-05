import { useMemo, useState } from "react";
import { Button, Card, Icon, StatusPill, useToast } from "@/components/ui";
import { EmptyState } from "@/components/ui/EmptyState";
import { HlsVideo } from "@/components/ui/HlsVideo";
import { usePolling } from "@/lib/usePolling";
import { completeTicket, confirmArrival, fetchTicketResponse, fetchTicketTimeline } from "@/lib/sos";
import { fetchIncidentById } from "@/lib/incidentAlerts";
import type { IncidentAlert } from "@/lib/incidentAlerts";
import { useIncidentThumb } from "@/lib/useIncidentThumb";
import { formatTime } from "@/lib/format";
import { TICKET_STATUS } from "@/types/sos";
import { buildSosStages, confidenceTone, currentStage, primaryFirst, timelineEvent, trackTone, vehicleIcon } from "./helpers";
import styles from "./sos.module.css";

interface TicketDetailProps {
  ticketNo: string;
  onChanged: () => void;
}

function reporterName(u?: { first_name?: string; last_name?: string }): string {
  return [u?.first_name, u?.last_name].filter(Boolean).join(" ") || "Pelapor";
}

const trackClass: Record<string, string> = { green: styles.trackGreen, amber: styles.trackAmber, gray: styles.trackGray };
const confClass: Record<string, string> = { green: styles.confGreen, amber: styles.confAmber, red: styles.confRed };

export function TicketDetail({ ticketNo, onChanged }: TicketDetailProps) {
  const toast = useToast();
  const detailQ = usePolling(() => fetchTicketResponse(ticketNo), 15000, [ticketNo]);
  const timelineQ = usePolling(() => fetchTicketTimeline(ticketNo), 15000, [ticketNo]);
  const [busy, setBusy] = useState<"" | "confirm" | "complete">("");

  const detail = detailQ.data;
  const candidates = useMemo(() => primaryFirst(detail?.vehicle_candidates ?? []), [detail]);
  const timeline = useMemo(
    () => [...(timelineQ.data ?? [])].sort((a, b) => new Date(b.event_at).getTime() - new Date(a.event_at).getTime()).slice(0, 20),
    [timelineQ.data]
  );

  // Kandidat utama (default untuk tombol konfirmasi di header).
  const primaryCandidate = useMemo(
    () => candidates.find((c) => c.is_primary) ?? candidates[0] ?? null,
    [candidates]
  );

  // Media insiden AI (hanya tiket hasil eskalasi): thumbnail + clip + live CCTV.
  const aiIncidentId = detail?.ai_origin ? detail.ai_incident_id ?? null : null;
  const incidentQ = usePolling(
    () => (aiIncidentId ? fetchIncidentById(aiIncidentId) : Promise.resolve(null)),
    30000,
    [aiIncidentId]
  );
  const incident = incidentQ.data ?? null;

  async function doConfirm(vehicleId?: number) {
    if (!vehicleId) {
      toast.error("Belum ada kandidat kendaraan", "Konfirmasi memerlukan unit responder dari smart-response.");
      return;
    }
    setBusy("confirm");
    try {
      await confirmArrival(ticketNo, vehicleId);
      toast.success("Kedatangan dikonfirmasi");
      detailQ.refresh();
      timelineQ.refresh();
      onChanged();
    } catch (err) {
      toast.error("Gagal konfirmasi", err instanceof Error ? err.message : undefined);
    } finally {
      setBusy("");
    }
  }
  async function doComplete() {
    setBusy("complete");
    try {
      await completeTicket(ticketNo);
      toast.success("Tiket diselesaikan");
      onChanged();
    } catch (err) {
      toast.error("Gagal menyelesaikan", err instanceof Error ? err.message : undefined);
    } finally {
      setBusy("");
    }
  }

  if (detailQ.loading && !detail) {
    return <div className={styles.detail}><EmptyState icon="siren" title="Memuat tiket…" /></div>;
  }
  if (!detail) {
    return <div className={styles.detail}><EmptyState icon="info" title="Tiket tidak ditemukan" description={detailQ.error ?? undefined} /></div>;
  }

  const status = TICKET_STATUS[detail.ticket_status] ?? { label: "SOS", tone: "amber" as const };
  const sos = detail.sos;
  const completed = detail.ticket_status === 2;
  const ai = Boolean(detail.ai_origin);

  // ===== Tahap insiden: stepper ringkas + banner status detail aktif =====
  const stages = buildSosStages(detail);
  const current = currentStage(stages);
  const primaryUnit = detail.response_summary?.primary_vehicle_label || null;

  return (
    <div className={styles.detail}>
      {/* ===== Timeline insiden (stepper ringkas + banner status saat ini) ===== */}
      <section className={styles.stepPanel}>
        <div className={styles.stepTop}>
          <div className={styles.stepHead}><Icon name="history" size={14} /> Timeline Insiden</div>
          {primaryUnit && (
            <span className={styles.stepPj}><Icon name="truck" size={12} /> Unit: <b>{primaryUnit}</b></span>
          )}
        </div>
        <ol className={styles.stepTimeline}>
          {stages.map((s) => (
            <li key={s.key} data-state={s.state}>
              <span className={styles.stepDot} />
              <span className={styles.stepLabel}>{s.label}</span>
              <span className={styles.stepStatus} data-state={s.state}>{s.short}</span>
            </li>
          ))}
        </ol>
        {/* Banner status saat ini — kalimat detail tahap yang sedang berjalan. */}
        <div className={styles.stepBanner} data-state={current.state}>
          <Icon name="chevron-right" size={14} />
          <span><b>{current.label}:</b> {current.detail}</span>
        </div>
      </section>

      {/* ===== Header informasi (compact): identitas + badge; aksi di footer terpisah ===== */}
      <div className={styles.dHead}>
        <div className={styles.dHeadCompact}>
          <div className={styles.dHeadLeft}>
            <span className={styles.ticketNo}>{detail.ticket_no}</span>
            <div className={styles.dTitle}>{detail.incident_type}</div>
            <div className={styles.dSub}>
              {sos?.branch_name && <span><Icon name="git-fork" size={12} /> {sos.branch_name}</span>}
              {sos?.location && <span><Icon name="map" size={12} /> {sos.location}</span>}
              {detail.created_at && <span><Icon name="activity" size={12} /> {formatTime(detail.created_at)}</span>}
            </div>
            {/* Pelapor hanya untuk SOS warga (nama + kontak); tiket AI tak punya pelapor. */}
            {!ai && (
              <div className={styles.dReporterLine}>
                <span className={styles.dReporterIcon}>{reporterName(sos?.user).slice(0, 1).toUpperCase()}</span>
                <span className={styles.reporterName}>{reporterName(sos?.user)}</span>
                <span className={styles.reporterSep} aria-hidden="true">·</span>
                <span>{sos?.user?.phone || "—"}</span>
              </div>
            )}
          </div>

          <div className={styles.dBadges}>
            {ai && (
              <span className={styles.aiTag} title={detail.ai_incident_id ? `Insiden AI #${detail.ai_incident_id}` : undefined}>
                <Icon name="scan-eye" size={11} /> AI / CCTV
              </span>
            )}
            <StatusPill label={status.label} tone={status.tone} />
          </div>
        </div>

        {/* Footer aksi — dipisah dari informasi agar tidak tercampur. */}
        <div className={styles.dFooter}>
          <Button
            variant="secondary"
            icon="check"
            onClick={() => doConfirm(primaryCandidate?.vehicle_id)}
            disabled={busy !== "" || completed || !primaryCandidate}
            title={!primaryCandidate ? "Belum ada kandidat kendaraan" : "Konfirmasi kedatangan unit"}
          >
            {busy === "confirm" ? "Memproses…" : "Konfirmasi"}
          </Button>
          <Button variant="primary" icon="shield-check" onClick={doComplete} disabled={busy !== "" || completed}>
            {busy === "complete" ? "Memproses…" : "Selesaikan"}
          </Button>
        </div>
      </div>

      {/* Kamera insiden (tiket hasil eskalasi insiden AI) */}
      {detail.ai_origin && <IncidentMediaCard incident={incident} loading={incidentQ.loading} />}

      {/* Smart Response */}
      <Card title="Smart Response — Kandidat Kendaraan" count={candidates.length}>
        {candidates.length === 0 ? (
          <EmptyState compact icon="truck" title="Belum ada kandidat" description="Tracking unit sedang berjalan.">
            <div className={styles.srRules}>
              <div className={styles.srRule}>
                <Icon name="user-check" size={14} />
                <span>
                  <b>Konfirmasi manual</b> aktif setelah unit tiba di lokasi — berada dalam radius ±50 m dari titik SOS.
                </span>
              </div>
              <div className={styles.srRule}>
                <Icon name="zap" size={14} />
                <span>
                  <b>Konfirmasi otomatis</b> oleh sistem bila unit berada ±50 m, berhenti ≥1 menit, dan GPS aktif.
                </span>
              </div>
            </div>
          </EmptyState>
        ) : (
          candidates.map((c) => {
            const track = trackTone(c.detection_status);
            const conf = confidenceTone(c.confidence_score);
            return (
              <div key={c.vehicle_id} className={styles.candidate}>
                <span className={styles.candIcon}>
                  <Icon name={vehicleIcon(c.vehicle_label)} size={18} />
                </span>
                <span className={styles.candMain}>
                  <span className={styles.candLabelRow}>
                    <span className={styles.candLabel}>{c.vehicle_label}</span>
                    {c.is_primary && <span className={styles.primaryTag}>UTAMA</span>}
                  </span>
                  <div className={`${styles.candTrack} ${trackClass[track.cls]}`}>{track.text}</div>
                  <div className={styles.candStats}>
                    {Math.round(c.distance_meters)} m · {Math.round(c.speed_kmh ?? 0)} km/j
                  </div>
                </span>
                <span className={styles.confidence}>
                  <div className={`${styles.confValue} ${confClass[conf.cls]}`}>{conf.display}</div>
                  <div className={styles.confLabel}>confidence</div>
                </span>
                <Button
                  variant={c.arrival_confirmed_at ? "ghost" : "secondary"}
                  size="sm"
                  icon="check"
                  onClick={() => doConfirm(c.vehicle_id)}
                  disabled={busy !== "" || completed || !!c.arrival_confirmed_at}
                  title={c.arrival_confirmed_at ? "Sudah dikonfirmasi tiba" : "Konfirmasi unit ini tiba"}
                >
                  {c.arrival_confirmed_at ? "Tiba" : "Konfirmasi"}
                </Button>
              </div>
            );
          })
        )}
      </Card>

      {/* Timeline */}
      <Card title="Timeline Response">
        {timeline.length === 0 ? (
          <EmptyState icon="activity" title="Belum ada peristiwa" />
        ) : (
          <div className={styles.timeline}>
            {timeline.map((e) => {
              const ev = timelineEvent(e.event_type);
              const vlabel = (e.metadata?.vehicle_label as string) || "";
              return (
                <div key={e.id} className={styles.tlEntry}>
                  <span className={styles.tlDot} style={{ background: ev.color }} />
                  <span className={styles.tlMain}>
                    <div className={styles.tlEvent}>{ev.label}</div>
                    <div className={styles.tlMeta}>
                      {vlabel && <span>{vlabel}</span>}
                      <span className={styles.tlTime}>{formatTime(e.event_at)}</span>
                    </div>
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}

/**
 * Kartu media insiden AI pada detail tiket hasil eskalasi: snapshot (thumbnail),
 * potongan video deteksi (clip), dan live CCTV kamera insiden. Tile yang sumbernya
 * tak tersedia otomatis disembunyikan.
 */
function IncidentMediaCard({ incident, loading }: { incident: IncidentAlert | null; loading: boolean }) {
  const { src: thumbSrc } = useIncidentThumb(incident?.thumb_url, incident?.has_thumb ?? false);

  if (!incident) {
    return (
      <Card title="Kamera Insiden">
        <EmptyState
          icon={loading ? "loader" : "image-off"}
          title={loading ? "Memuat media insiden…" : "Media insiden tidak tersedia"}
        />
      </Card>
    );
  }

  const clipUrl = incident.clip_url ?? null;
  const streamUrl = incident.camera?.stream_play_url ?? null;
  const camName = incident.cam_name || incident.camera?.cctv_name || "Kamera";

  return (
    <Card title="Kamera Insiden">
      <div className={styles.incCamCap}>
        <Icon name="cctv" size={13} /> {camName}
        {incident.ruas ? ` · ${incident.ruas}` : ""}
      </div>
      <div className={styles.incCam}>
        {clipUrl && (
          <figure className={styles.incCamTile}>
            <video src={clipUrl} controls autoPlay muted loop playsInline preload="auto" />
            <figcaption className={styles.incCamTileCap}>Potongan Video</figcaption>
          </figure>
        )}
        <figure className={styles.incCamTile}>
          {thumbSrc ? (
            <img src={thumbSrc} alt={camName} />
          ) : (
            <div className={styles.incCamEmpty}><Icon name="image" size={20} /></div>
          )}
          <figcaption className={styles.incCamTileCap}>Snapshot AI</figcaption>
        </figure>
        {streamUrl && (
          <figure className={styles.incCamTile}>
            <HlsVideo url={streamUrl} offline={!streamUrl} />
            <figcaption className={styles.incCamTileCap}>Live CCTV</figcaption>
          </figure>
        )}
      </div>
    </Card>
  );
}
