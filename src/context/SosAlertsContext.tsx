import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { SseClient } from "@/lib/sse";
import type { SseMessage, SseStatus } from "@/lib/sse";
import { useAuth } from "@/context/AuthContext";
import { getSosAlerts, isNewSos } from "@/lib/sosAlerts";
import type { SosAlert } from "@/lib/sosAlerts";

interface SosAlertsContextValue {
  /** Semua SOS mentah aktif (status 0/1/3), terbaru di atas. */
  alerts: SosAlert[];
  /** SOS baru yang belum ditangani (status 0) — perlu dispatch. */
  newAlerts: SosAlert[];
  /** Jumlah SOS baru (status 0) untuk badge. */
  count: number;
  loading: boolean;
  status: SseStatus;
  /** sos_id yang baru masuk/terbarui (highlight sementara). */
  freshIds: Set<number>;
  /** Antrean notifikasi SOS baru (bertahan sampai di-dismiss / di-dispatch). */
  notifications: SosAlert[];
  dismissNotification: (sosId: number) => void;
  dismissAllNotifications: () => void;
  refresh: () => void;
}

const SosAlertsContext = createContext<SosAlertsContextValue | null>(null);

const FRESH_MS = 12000;
const MAX_NOTIF = 12;

/** Urutkan terbaru di atas (created_at menurun). */
function sortAlerts(list: SosAlert[]): SosAlert[] {
  return [...list].sort((a, b) => {
    const ta = new Date(a.created_at ?? 0).getTime();
    const tb = new Date(b.created_at ?? 0).getTime();
    return tb - ta;
  });
}

/** Sisipkan/perbarui satu alert berdasarkan sos_id (dedup). */
function upsert(list: SosAlert[], alert: SosAlert): SosAlert[] {
  const idx = list.findIndex((a) => a.sos_id === alert.sos_id);
  if (idx === -1) return sortAlerts([alert, ...list]);
  const next = list.slice();
  next[idx] = alert;
  return sortAlerts(next);
}

/**
 * Langganan stream SOS mentah /api/sos-alerts/stream (independen dari peta &
 * insiden AI). Menyimpan daftar dari `snapshot`, lalu apply alert_created /
 * alert_updated / alert_resolved. Notifikasi hanya untuk SOS BARU (status 0)
 * yang benar-benar baru masuk — begitu di-dispatch (status berubah), notifikasi
 * ditarik. Dibaca oleh worklist SOS, toast+suara, dan badge.
 */
export function SosAlertsProvider({ children }: { children: ReactNode }) {
  const { status: authStatus } = useAuth();
  const clientRef = useRef<SseClient | null>(null);
  const [alerts, setAlerts] = useState<SosAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<SseStatus>("closed");
  const [freshIds, setFreshIds] = useState<Set<number>>(() => new Set());
  const [notifications, setNotifications] = useState<SosAlert[]>([]);
  const mounted = useRef(true);
  const freshTimers = useRef<Map<number, number>>(new Map());
  const seenIds = useRef<Set<number>>(new Set());
  const seededRef = useRef(false);

  if (!clientRef.current) {
    clientRef.current = new SseClient("/sos-alerts/stream");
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

  const dismissNotification = useCallback((sosId: number) => {
    setNotifications((cur) => cur.filter((a) => a.sos_id !== sosId));
  }, []);

  const dismissAllNotifications = useCallback(() => {
    setNotifications([]);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const rows = await getSosAlerts();
      if (mounted.current) {
        setAlerts(sortAlerts(rows));
        for (const r of rows) seenIds.current.add(r.sos_id);
        seededRef.current = true;
      }
    } catch {
      /* pertahankan data lama saat gagal */
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const client = clientRef.current!;
    return client.onStatus(setStatus);
  }, []);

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

  useEffect(() => {
    const timers = freshTimers.current;
    return () => {
      for (const t of timers.values()) window.clearTimeout(t);
      timers.clear();
    };
  }, []);

  useEffect(() => {
    if (authStatus !== "authenticated") return;
    const client = clientRef.current!;
    const off = client.onMessage((msg: SseMessage) => {
      switch (msg.event) {
        case "snapshot": {
          const p = msg.data as { items?: SosAlert[] } | null;
          if (p && Array.isArray(p.items)) {
            setAlerts(sortAlerts(p.items));
            for (const it of p.items) seenIds.current.add(it.sos_id);
            seededRef.current = true;
            setLoading(false);
          }
          break;
        }
        case "alert_created":
        case "alert_updated": {
          const p = msg.data as { alert?: SosAlert } | null;
          const alert = p?.alert;
          if (alert) {
            setAlerts((cur) => upsert(cur, alert));
            markFresh(alert.sos_id);
            setLoading(false);
            // Notifikasi hanya untuk SOS BARU (status 0) yang benar-benar baru.
            if (isNewSos(alert) && seededRef.current && !seenIds.current.has(alert.sos_id)) {
              setNotifications((cur) => [alert, ...cur.filter((a) => a.sos_id !== alert.sos_id)].slice(0, MAX_NOTIF));
            }
            // Begitu tidak lagi "baru" (sudah di-dispatch/ditangani), tarik notifikasi.
            if (!isNewSos(alert)) {
              setNotifications((cur) => cur.filter((a) => a.sos_id !== alert.sos_id));
            }
            seenIds.current.add(alert.sos_id);
          }
          break;
        }
        case "alert_resolved": {
          const p = msg.data as { alert?: SosAlert } | null;
          const id = p?.alert?.sos_id;
          if (id != null) {
            setAlerts((cur) => cur.filter((a) => a.sos_id !== id));
            setNotifications((cur) => cur.filter((a) => a.sos_id !== id));
          }
          break;
        }
        default:
          break;
      }
    });
    return off;
  }, [authStatus, markFresh]);

  const newAlerts = useMemo(() => alerts.filter(isNewSos), [alerts]);

  const value = useMemo<SosAlertsContextValue>(
    () => ({
      alerts,
      newAlerts,
      count: newAlerts.length,
      loading,
      status,
      freshIds,
      notifications,
      dismissNotification,
      dismissAllNotifications,
      refresh
    }),
    [alerts, newAlerts, loading, status, freshIds, notifications, dismissNotification, dismissAllNotifications, refresh]
  );

  return <SosAlertsContext.Provider value={value}>{children}</SosAlertsContext.Provider>;
}

export function useSosAlerts(): SosAlertsContextValue {
  const ctx = useContext(SosAlertsContext);
  if (!ctx) throw new Error("useSosAlerts harus dipakai di dalam SosAlertsProvider");
  return ctx;
}
