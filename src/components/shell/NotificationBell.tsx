import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { useNavigate } from "react-router-dom";
import { Icon } from "@/components/ui/Icon";
import { StatusPill } from "@/components/ui/StatusPill";
import { useTickets } from "@/context/TicketsContext";
import { useIncidentAlerts } from "@/context/IncidentAlertsContext";
import { useSosAlerts } from "@/context/SosAlertsContext";
import {
  confidencePercent,
  detectedLabel,
  incidentTypeIcon,
  incidentTypeLabel
} from "@/lib/incidentAlerts";
import { reporterName, sosPlace } from "@/lib/sosAlerts";
import { sosBoardLink } from "@/lib/sosLinks";
import { formatRelative } from "@/lib/format";
import styles from "./NotificationBell.module.css";

const MAX_PER_SECTION = 5;

/**
 * Lonceng notifikasi + panel dropdown (Radix) berisi daftar nyata: tiket SOS
 * aktif dan insiden AI yang belum divalidasi. Badge = total keduanya.
 */
export function NotificationBell() {
  const navigate = useNavigate();
  const { tickets, openCount } = useTickets();
  const { alerts, count: aiCount } = useIncidentAlerts();
  const { newAlerts, count: sosNewCount } = useSosAlerts();

  const total = sosNewCount + openCount + aiCount;
  const newShown = newAlerts.slice(0, MAX_PER_SECTION);
  const sosShown = tickets.slice(0, MAX_PER_SECTION);
  const aiShown = alerts.slice(0, MAX_PER_SECTION);

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button className={styles.bellBtn} aria-label={`Notifikasi (${total})`} type="button">
          <Icon name="bell" size={17} />
          {total > 0 && <span className={styles.badge}>{total > 99 ? "99+" : total}</span>}
        </button>
      </DropdownMenu.Trigger>

      <DropdownMenu.Portal>
        <DropdownMenu.Content className={styles.panel} align="end" sideOffset={8} collisionPadding={12}>
          <div className={styles.head}>
            <span className={styles.headTitle}>
              <Icon name="bell" size={15} /> Notifikasi
            </span>
            <span className={styles.headSub}>
              {sosNewCount} baru · {openCount} SOS · {aiCount} insiden AI
            </span>
          </div>

          <div className={styles.body}>
            {total === 0 ? (
              <div className={styles.empty}>
                <Icon name="shield-check" size={22} />
                <span>Tidak ada notifikasi aktif</span>
              </div>
            ) : (
              <>
                {sosNewCount > 0 && (
                  <div className={styles.section}>
                    <div className={styles.sectionHead}>
                      <span className={styles.dotRed} /> SOS Baru — menunggu dispatch
                      <span className={styles.sectionCount}>{sosNewCount}</span>
                    </div>
                    {newShown.map((s) => (
                      <DropdownMenu.Item
                        key={`sosnew-${s.sos_id}`}
                        className={styles.item}
                        onSelect={() => navigate(sosBoardLink({ sos: s.sos_id }))}
                      >
                        <span className={`${styles.itemIcon} ${styles.sosIcon}`}>
                          <Icon name="siren" size={15} />
                        </span>
                        <span className={styles.itemBody}>
                          <span className={styles.itemTitle}>
                            {reporterName(s)}
                            <span className={styles.itemNo}>#{s.sos_id}</span>
                          </span>
                          <span className={styles.itemMeta}>
                            {sosPlace(s)} · {formatRelative(s.created_at) || "baru saja"}
                          </span>
                        </span>
                        <StatusPill label="BARU" tone="red" />
                      </DropdownMenu.Item>
                    ))}
                    {sosNewCount > newShown.length && (
                      <div className={styles.moreHint}>+{sosNewCount - newShown.length} SOS baru lagi</div>
                    )}
                  </div>
                )}

                {openCount > 0 && (
                  <div className={styles.section}>
                    <div className={styles.sectionHead}>
                      <span className={styles.dotRed} /> SOS Aktif
                      <span className={styles.sectionCount}>{openCount}</span>
                    </div>
                    {sosShown.map((t, i) => (
                      <DropdownMenu.Item
                        key={t.ticket_no ?? i}
                        className={styles.item}
                        onSelect={() =>
                          navigate(sosBoardLink({ ticket: t.ticket_no }))
                        }
                      >
                        <span className={`${styles.itemIcon} ${styles.sosIcon}`}>
                          <Icon name="siren" size={15} />
                        </span>
                        <span className={styles.itemBody}>
                          <span className={styles.itemTitle}>
                            {t.incident_type || t.status_label || "SOS"}
                            <span className={styles.itemNo}>{t.ticket_no}</span>
                          </span>
                          <span className={styles.itemMeta}>
                            {t.sos?.branch_name}
                            {t.sos?.location ? ` · ${t.sos.location}` : ""}
                          </span>
                        </span>
                        <StatusPill label="SOS" tone="red" />
                      </DropdownMenu.Item>
                    ))}
                    {openCount > sosShown.length && (
                      <div className={styles.moreHint}>+{openCount - sosShown.length} tiket lagi</div>
                    )}
                  </div>
                )}

                {aiCount > 0 && (
                  <div className={styles.section}>
                    <div className={styles.sectionHead}>
                      <span className={styles.dotBlue} /> Insiden AI belum divalidasi
                      <span className={styles.sectionCount}>{aiCount}</span>
                    </div>
                    {aiShown.map((a) => {
                      const pct = confidencePercent(a.confidence);
                      const obj = detectedLabel(a);
                      const place = Array.from(new Set([a.ruas, a.branch_name].filter(Boolean))).join(" · ");
                      return (
                        <DropdownMenu.Item
                          key={a.incident_id}
                          className={styles.item}
                          onSelect={() => navigate(sosBoardLink({ aid: a.incident_id }))}
                        >
                          <span className={`${styles.itemIcon} ${styles.aiIcon}`} data-type={a.type}>
                            <Icon name={incidentTypeIcon(a.type)} size={15} />
                          </span>
                          <span className={styles.itemBody}>
                            <span className={styles.itemTitle}>
                              {incidentTypeLabel(a.type)}
                              {obj && <span className={styles.objTag}>{obj}</span>}
                            </span>
                            <span className={styles.itemMeta}>
                              {place || "—"}
                              {pct != null ? ` · ${pct}%` : ""} · {formatRelative(a.started_at) || "baru saja"}
                            </span>
                          </span>
                          <StatusPill label="AID" tone="blue" />
                        </DropdownMenu.Item>
                      );
                    })}
                    {aiCount > aiShown.length && (
                      <div className={styles.moreHint}>+{aiCount - aiShown.length} insiden lagi</div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>

          <DropdownMenu.Item className={styles.footer} onSelect={() => navigate(sosBoardLink())}>
            <Icon name="list-checks" size={14} />
            Buka Worklist SOS
          </DropdownMenu.Item>

          <DropdownMenu.Item className={styles.footer} onSelect={() => navigate("/pengaturan?cat=notifikasi")}>
            <Icon name="settings" size={14} />
            Pengaturan notifikasi
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
