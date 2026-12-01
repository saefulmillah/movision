import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { SseClient } from "@/lib/sse";
import type { SseMessage, SseStatus } from "@/lib/sse";
import { useAuth } from "@/context/AuthContext";
import { getIncidentAlerts } from "@/lib/incidentAlerts";
import type { IncidentAlert } from "@/lib/incidentAlerts";

interface IncidentAlertsContextValue {
  alerts: IncidentAlert[];
  /** Jumlah alert aktif (untuk badge). */
  count: number;
  loading: boolean;
  status: SseStatus;
  /** incident_id yang baru masuk/terbarui (untuk highlight sementara di UI). */
  freshIds: Set<number>;
  /** Antrean notifikasi (incident_created baru) yang bertahan sampai di-dismiss. */
  notifications: IncidentAlert[];
  dismissNotification: (incidentId: number) => void;
  dismissAllNotifications: () => void;
  refresh: () => void;
}

const IncidentAlertsContext = createContext<IncidentAlertsContextValue | null>(null);

/** Berapa lama sebuah alert ditandai "baru" (highlight) setelah created/updated. */
const FRESH_MS = 12000;

/** Urutkan terbaru di atas (last_seen_at ?? started_at menurun). */
function sortAlerts(list: IncidentAlert[]): IncidentAlert[] {
  return [...list].sort((a, b) => {
    const ta = new Date(a.last_seen_at ?? a.started_at ?? 0).getTime();
    const tb = new Date(b.last_seen_at ?? b.started_at ?? 0).getTime();
    return tb - ta;
  });
}

/** Sisipkan/perbarui satu alert berdasarkan incident_id (dedup). */
function upsert(list: IncidentAlert[], alert: IncidentAlert): IncidentAlert[] {
  const idx = list.findIndex((a) => a.incident_id === alert.incident_id);
  if (idx === -1) return sortAlerts([alert, ...list]);
  const next = list.slice();
  next[idx] = alert;
  return sortAlerts(next);
}

/**
 * Langganan KEDUA (independen dari SseContext peta): stream alert deteksi AI
 * dari /api/incident-alerts/stream. Simpan daftar dari `snapshot`, lalu apply
 * incident_created / incident_updated / incident_resolved. Dibaca oleh halaman
 * Insiden AI, kartu Dashboard, dan badge hitung.
 */
export function IncidentAlertsProvider({ children }: { children: ReactNode }) {
  const { status: authStatus } = useAuth();
  const clientRef = useRef<SseClient | null>(null);
  const [alerts, setAlerts] = useState<IncidentAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<SseStatus>("closed");
  const [freshIds, setFreshIds] = useState<Set<number>>(() => new Set());
  const [notifications, setNotifications] = useState<IncidentAlert[]>([]);
  const mounted = useRef(true);
  const freshTimers = useRef<Map<number, number>>(new Map());
  // incident_id yang sudah dikenal (dari snapshot/awal) agar notifikasi hanya
  // muncul untuk insiden yang BENAR-BENAR baru, bukan isi snapshot/rebroadcast.
  const seenIds = useRef<Set<number>>(new Set());
  const seededRef = useRef(false);

  const MAX_NOTIF = 12;

  if (!clientRef.current) {
    clientRef.current = new SseClient("/incident-alerts/stream");
  }

  const markFresh = useCallback((id: number) => {
    setFreshIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
    const prevTimer = freshTimers.current.get(id);
    if (prevTimer) window.clearTimeout(prevTimer);
    const timer = window.setTimeout(() => {
      if (!mounted.current) return;
      setFreshIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      freshTimers.current.delete(id);
    }, FRESH_MS);
    freshTimers.current.set(id, timer);
  }, []);

  const dismissNotification = useCallback((incidentId: number) => {
    setNotifications((cur) => cur.filter((a) => a.incident_id !== incidentId));
  }, []);

  const dismissAllNotifications = useCallback(() => {
    setNotifications([]);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const rows = await getIncidentAlerts();
      if (mounted.current) {
        setAlerts(sortAlerts(rows));
        // Seed "sudah dikenal" dari muatan awal agar notifikasi hanya untuk
        // insiden baru sesudah ini (robust bila snapshot SSE terlewat).
        for (const r of rows) seenIds.current.add(r.incident_id);
        seededRef.current = true;
      }
    } catch {
      /* pertahankan data lama saat gagal */
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, []);

  // Status koneksi SSE.
  useEffect(() => {
    const client = clientRef.current!;
    return client.onStatus(setStatus);
  }, []);

  // Start/stop stream mengikuti auth.
  useEffect(() => {
    const client = clientRef.current!;
    if (authStatus === "authenticated") {
      client.start();
    } else {
      client.stop();
      setAlerts([]);
      setNotifications([]);
      seenIds.current.clear();
      seededRef.current = false;
      setLoading(false);
    }
    return () => {
      if (authStatus !== "authenticated") client.stop();
    };
  }, [authStatus]);

  // Fetch awal + polling fallback bila SSE terputus.
  useEffect(() => {
    mounted.current = true;
    if (authStatus !== "authenticated") {
      return () => {
        mounted.current = false;
      };
    }
    void refresh();
    const id = window.setInterval(refresh, 30000);
    return () => {
      mounted.current = false;
      window.clearInterval(id);
    };
  }, [authStatus, refresh]);

  // Bersihkan timer highlight saat unmount.
  useEffect(() => {
    const timers = freshTimers.current;
    return () => {
      for (const t of timers.values()) window.clearTimeout(t);
      timers.clear();
    };
  }, []);

  // Realtime: snapshot penuh + event per-insiden.
  useEffect(() => {
    if (authStatus !== "authenticated") return;
    const client = clientRef.current!;
    const off = client.onMessage((msg: SseMessage) => {
      switch (msg.event) {
        case "snapshot": {
          const p = msg.data as { items?: IncidentAlert[] } | null;
          if (p && Array.isArray(p.items)) {
            setAlerts(sortAlerts(p.items));
            // Tandai semua isi snapshot sebagai "sudah dikenal" → tak memicu
            // notifikasi (hanya insiden baru setelah ini yang bernotifikasi).
            for (const it of p.items) seenIds.current.add(it.incident_id);
            seededRef.current = true;
            setLoading(false);
          }
          break;
        }
        case "incident_created":
        case "incident_updated": {
          const p = msg.data as { alert?: IncidentAlert } | null;
          const alert = p?.alert;
          if (alert) {
            setAlerts((cur) => upsert(cur, alert));
            markFresh(alert.incident_id);
            setLoading(false);
            // Notifikasi hanya untuk insiden baru (belum dikenal) & setelah snapshot awal.
            if (msg.event === "incident_created" && seededRef.current && !seenIds.current.has(alert.incident_id)) {
              setNotifications((cur) => [alert, ...cur.filter((a) => a.incident_id !== alert.incident_id)].slice(0, MAX_NOTIF));
            }
            seenIds.current.add(alert.incident_id);
          }
          break;
        }
        case "incident_resolved": {
          const p = msg.data as { alert?: IncidentAlert } | null;
          const id = p?.alert?.incident_id;
          if (id != null) {
            setAlerts((cur) => cur.filter((a) => a.incident_id !== id));
            setNotifications((cur) => cur.filter((a) => a.incident_id !== id));
          }
          break;
        }
        default:
          break;
      }
    });
    return off;
  }, [authStatus, markFresh]);

  const value = useMemo<IncidentAlertsContextValue>(
    () => ({
      alerts,
      count: alerts.length,
      loading,
      status,
      freshIds,
      notifications,
      dismissNotification,
      dismissAllNotifications,
      refresh
    }),
    [alerts, loading, status, freshIds, notifications, dismissNotification, dismissAllNotifications, refresh]
  );

  return <IncidentAlertsContext.Provider value={value}>{children}</IncidentAlertsContext.Provider>;
}

export function useIncidentAlerts(): IncidentAlertsContextValue {
  const ctx = useContext(IncidentAlertsContext);
  if (!ctx) throw new Error("useIncidentAlerts harus dipakai di dalam IncidentAlertsProvider");
  return ctx;
}
