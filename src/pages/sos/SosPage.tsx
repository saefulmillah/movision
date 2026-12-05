import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { EmptyState } from "@/components/ui/EmptyState";
import { useToast } from "@/components/ui";
import { useTickets } from "@/context/TicketsContext";
import { useIncidentAlerts } from "@/context/IncidentAlertsContext";
import { useSosAlerts } from "@/context/SosAlertsContext";
import { getIncidentHistory } from "@/lib/incidentAlerts";
import type { IncidentAlert } from "@/lib/incidentAlerts";
import type { SosTicketDetail } from "@/types/sos";
import { WorklistPanel } from "./WorklistPanel";
import { TicketDetail } from "./TicketDetail";
import { IncidentAlertDetail } from "./IncidentAlertDetail";
import { SosAlertDetail } from "./SosAlertDetail";
import { buildWorkItems, categoryToTypes, distinctRuas, filterItems } from "./worklist";
import type { WorkCategory } from "./worklist";
import styles from "./sos.module.css";

const HIST_PER_PAGE = 50;

export function SosPage() {
  const { tickets: rawTickets, refresh } = useTickets();
  const tickets = rawTickets as unknown as SosTicketDetail[];
  const { alerts, freshIds } = useIncidentAlerts();
  const { newAlerts, refresh: refreshSos } = useSosAlerts();
  const toast = useToast();
  const [params, setParams] = useSearchParams();

  const [category, setCategory] = useState<WorkCategory>("all");
  const [ruas, setRuas] = useState<string | null>(null);

  // Riwayat (history) AID: rentang tanggal yang diterapkan → mode riwayat.
  const [histFrom, setHistFrom] = useState("");
  const [histTo, setHistTo] = useState("");
  const [applied, setApplied] = useState<{ from: string; to: string } | null>(null);
  const [histRows, setHistRows] = useState<IncidentAlert[]>([]);
  const [histTotal, setHistTotal] = useState(0);
  const [histTotalPages, setHistTotalPages] = useState(1);
  const [histPage, setHistPage] = useState(1);
  const [histLoading, setHistLoading] = useState(false);
  const histMode = applied !== null;

  const [selected, setSelected] = useState<string | null>(() => {
    const aid = params.get("aid");
    if (aid) return `aid:${aid}`;
    const t = params.get("ticket");
    return t ? `sos:${t}` : null;
  });

  // Deep-link dari notifikasi/Tinjau: ?aid=<id> → pilih item AID itu (mode realtime).
  const aidParam = params.get("aid");
  useEffect(() => {
    if (!aidParam) return;
    setApplied(null);
    setCategory("all");
    setRuas(null);
    setSelected(`aid:${aidParam}`);
    setParams(
      (p) => {
        p.delete("aid");
        return p;
      },
      { replace: true }
    );
  }, [aidParam, setParams]);

  // Fetch riwayat saat rentang/ jenis / halaman berubah.
  useEffect(() => {
    if (!applied) return;
    let alive = true;
    setHistLoading(true);
    getIncidentHistory({
      from: applied.from,
      to: applied.to,
      types: categoryToTypes(category),
      page: histPage,
      perPage: HIST_PER_PAGE
    })
      .then((res) => {
        if (!alive) return;
        setHistRows(res.data);
        setHistTotal(res.total);
        setHistTotalPages(res.totalPages);
      })
      .catch((err) => {
        if (!alive) return;
        setHistRows([]);
        setHistTotal(0);
        setHistTotalPages(1);
        toast.error("Gagal memuat riwayat", err instanceof Error ? err.message : undefined);
      })
      .finally(() => {
        if (alive) setHistLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [applied, category, histPage, toast]);

  const all = useMemo(
    () => (histMode ? buildWorkItems([], histRows) : buildWorkItems(tickets, alerts, newAlerts)),
    [histMode, histRows, tickets, alerts, newAlerts]
  );
  const visible = useMemo(() => filterItems(all, category, ruas), [all, category, ruas]);
  const ruasOptions = useMemo(
    () => distinctRuas(histMode ? histRows : alerts),
    [histMode, histRows, alerts]
  );

  const counts = useMemo(() => {
    const scoped = filterItems(all, "all", ruas);
    const c: Record<string, number> = {
      all: scoped.length,
      sos: scoped.filter((i) => i.source === "sos" || i.source === "sosnew").length
    };
    for (const i of scoped) if (i.source === "aid") c[i.alert.type] = (c[i.alert.type] ?? 0) + 1;
    return c;
  }, [all, ruas]);

  useEffect(() => {
    if (category !== "all" && (counts[category] ?? 0) === 0) setCategory("all");
  }, [counts, category]);

  useEffect(() => {
    // Jangan reset saat kosong sementara (data belum termuat / deep-link menunggu);
    // biarkan pilihan bertahan sampai daftar terisi, baru validasi.
    if (visible.length === 0) return;
    setSelected((cur) => (cur && visible.some((i) => i.id === cur) ? cur : visible[0].id));
  }, [visible]);

  const applyHistory = () => {
    if (!histFrom || !histTo) return;
    setHistPage(1);
    setApplied({ from: histFrom, to: histTo });
  };
  const clearHistory = () => {
    setApplied(null);
    setHistRows([]);
  };

  const select = (id: string) => {
    setSelected(id);
    setParams(
      (p) => {
        if (id.startsWith("sos:")) p.set("ticket", id.slice(4));
        else p.delete("ticket");
        return p;
      },
      { replace: true }
    );
  };

  const selectedItem = useMemo(() => all.find((i) => i.id === selected) ?? null, [all, selected]);

  return (
    <div className={styles.page}>
      <WorklistPanel
        items={visible}
        selected={selected}
        onSelect={select}
        category={category}
        onCategory={setCategory}
        categoryCounts={counts}
        ruas={ruas}
        onRuas={setRuas}
        ruasOptions={ruasOptions}
        freshIds={freshIds}
        histFrom={histFrom}
        histTo={histTo}
        onHistFrom={setHistFrom}
        onHistTo={setHistTo}
        onApplyHistory={applyHistory}
        onClearHistory={clearHistory}
        histMode={histMode}
        appliedRange={applied}
        histTotal={histTotal}
        histLoading={histLoading}
        histPage={histPage}
        histTotalPages={histTotalPages}
        onHistPage={setHistPage}
      />
      {selectedItem?.source === "sosnew" ? (
        <SosAlertDetail
          sos={selectedItem.sos}
          onDispatched={() => {
            refresh();
            refreshSos();
          }}
        />
      ) : selectedItem?.source === "sos" ? (
        <TicketDetail ticketNo={selectedItem.ticket.ticket_no} onChanged={refresh} />
      ) : selectedItem?.source === "aid" ? (
        <IncidentAlertDetail
          key={selectedItem.alert.incident_id}
          alert={selectedItem.alert}
          onEscalated={() => {
            refresh();
            refreshSos();
            setSelected(null);
          }}
        />
      ) : (
        <div className={styles.detail}>
          <EmptyState
            icon="siren"
            title="Tidak ada item dipilih"
            description="Pilih tiket SOS atau insiden AI dari worklist di kiri untuk melihat detail."
          />
        </div>
      )}
    </div>
  );
}
