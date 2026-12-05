import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";

export type Theme = "dark" | "light";

const STORAGE_KEY = "tollsentra.theme";

interface ThemeContextValue {
  /** Preferensi tema pengguna (tersimpan). */
  theme: Theme;
  setTheme: (t: Theme) => void;
  toggleTheme: () => void;
  /**
   * Paksa tema SEMENTARA untuk halaman tertentu (mis. login selalu terang)
   * tanpa mengubah preferensi tersimpan. `null` = lepas paksaan.
   */
  forceTheme: (t: Theme | null) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function readInitialTheme(): Theme {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored === "dark" || stored === "light") return stored;
  // Default aplikasi: Light Mode (keputusan 2026-12-06, menggantikan default
  // gelap sebelumnya). Pengguna yang sudah memilih gelap tetap gelap.
  return "light";
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(readInitialTheme);
  const [forced, setForced] = useState<Theme | null>(null);

  const setTheme = useCallback((t: Theme) => {
    setThemeState(t);
    localStorage.setItem(STORAGE_KEY, t);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      localStorage.setItem(STORAGE_KEY, next);
      return next;
    });
  }, []);

  const forceTheme = useCallback((t: Theme | null) => setForced(t), []);

  // Tema yang benar-benar dipasang: paksaan halaman (bila ada) > preferensi.
  // useLayoutEffect → atribut terpasang sebelum browser paint (tanpa flash).
  const applied = forced ?? theme;
  useLayoutEffect(() => {
    document.documentElement.setAttribute("data-theme", applied);
  }, [applied]);

  const value = useMemo(
    () => ({ theme, setTheme, toggleTheme, forceTheme }),
    [theme, setTheme, toggleTheme, forceTheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme harus dipakai di dalam ThemeProvider");
  return ctx;
}

/**
 * Paksa tema selama komponen ter-mount (mis. halaman login selalu Light Mode),
 * lalu kembalikan ke preferensi pengguna saat unmount. Preferensi tersimpan
 * tidak disentuh, sehingga fitur ganti tema di aplikasi tetap berjalan.
 */
export function useForcedTheme(t: Theme) {
  const { forceTheme } = useTheme();
  useLayoutEffect(() => {
    forceTheme(t);
    return () => forceTheme(null);
  }, [t, forceTheme]);
}
