import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useAuth } from "@/context/AuthContext";
import {
  defaultLevelForRoles,
  fetchNotifPrefs,
  loadNotifPrefsCache,
  putNotifPrefs,
  resolveNotifLevel,
  saveNotifPrefsCache
} from "@/lib/incidentNotifPrefs";
import type { IncidentNotifPrefs, NotifLevel } from "@/lib/incidentNotifPrefs";

type ResolvedLevel = Exclude<NotifLevel, "auto">;

interface NotifPrefsContextValue {
  /** Preferensi efektif (level bisa "auto"). */
  prefs: IncidentNotifPrefs;
  /** Tingkat default sesuai peran (dari backend; fallback dari capability). */
  roleDefaultLevel: ResolvedLevel;
  /** Tingkat efektif terpakai (auto sudah diselesaikan). */
  level: ResolvedLevel;
  /** Simpan perubahan: optimistik + tulis cache + PUT ke backend (debounce). */
  save: (next: IncidentNotifPrefs) => void;
  /** Sudah sinkron dengan backend minimal sekali. */
  loaded: boolean;
}

const NotifPrefsContext = createContext<NotifPrefsContextValue | null>(null);

/**
 * Sumber tunggal preferensi notifikasi. Default per-peran ditentukan backend
 * (hanya operator_sos = Siaga; lainnya Senyap); override per-user disimpan ke
 * /api/notif-prefs. localStorage hanya cache agar nilai instan & tahan offline.
 */
export function NotifPrefsProvider({ children }: { children: ReactNode }) {
  const { status, capability } = useAuth();
  const [prefs, setPrefs] = useState<IncidentNotifPrefs>(loadNotifPrefsCache);
  const [roleDefaultLevel, setRoleDefaultLevel] = useState<ResolvedLevel>(() =>
    defaultLevelForRoles(capability?.roles)
  );
  const [loaded, setLoaded] = useState(false);
  const saveTimer = useRef<number | null>(null);

  // Selama belum sinkron backend, pakai fallback default peran dari capability.
  useEffect(() => {
    if (!loaded) setRoleDefaultLevel(defaultLevelForRoles(capability?.roles));
  }, [capability, loaded]);

  // Muat dari backend saat terautentikasi; reset saat logout.
  useEffect(() => {
    if (status !== "authenticated") {
      setLoaded(false);
      return;
    }
    let alive = true;
    (async () => {
      try {
        const res = await fetchNotifPrefs();
        if (!alive) return;
        setPrefs(res.prefs);
        setRoleDefaultLevel(res.roleDefaultLevel);
        saveNotifPrefsCache(res.prefs);
        setLoaded(true);
      } catch {
        /* backend tak terjangkau: pertahankan cache lokal */
      }
    })();
    return () => {
      alive = false;
    };
  }, [status]);

  const save = useCallback((next: IncidentNotifPrefs) => {
    setPrefs(next);
    saveNotifPrefsCache(next);
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      void putNotifPrefs(next).catch(() => {
        /* biarkan; cache lokal sudah tersimpan, akan tersinkron di sesi berikutnya */
      });
    }, 500);
  }, []);

  useEffect(
    () => () => {
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
    },
    []
  );

  const level = resolveNotifLevel(prefs.level, roleDefaultLevel);

  const value = useMemo<NotifPrefsContextValue>(
    () => ({ prefs, roleDefaultLevel, level, save, loaded }),
    [prefs, roleDefaultLevel, level, save, loaded]
  );

  return <NotifPrefsContext.Provider value={value}>{children}</NotifPrefsContext.Provider>;
}

export function useNotifPrefs(): NotifPrefsContextValue {
  const ctx = useContext(NotifPrefsContext);
  if (!ctx) throw new Error("useNotifPrefs harus dipakai di dalam NotifPrefsProvider");
  return ctx;
}
