import { createContext, useContext } from "react";

/**
 * Saklar animasi chart Recharts untuk slide presentasi.
 *
 * Default `true` (runtime presentasi & builder tetap beranimasi). Panggung capture
 * thumbnail (SlideThumbProvider) menyetel `false` → chart langsung dirender pada
 * keadaan FINAL tanpa tween per-frame di main thread. Hasil gambar identik (yang
 * di-capture memang keadaan akhir), tetapi beban CPU selama pembuatan thumbnail
 * jauh berkurang sehingga UI tidak tersendat.
 */
export const ChartAnimationContext = createContext(true);

/** true bila chart boleh beranimasi; pasang ke prop `isAnimationActive`. */
export function useChartAnimation(): boolean {
  return useContext(ChartAnimationContext);
}
