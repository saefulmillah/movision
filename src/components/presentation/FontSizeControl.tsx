import { useEffect, useRef, useState } from "react";
import { FONT_SCALE_MIN, FONT_SCALE_MAX, FONT_SCALE_STEP } from "@/context/PresentationContext";
import styles from "./FontSizeControl.module.css";

/**
 * Kontrol ukuran font slide berupa slider (100%–{FONT_SCALE_MAX*100}%). Dipakai di
 * header mode presentasi dan di builder. `value` = fontScale aktif dari context,
 * `onChange` dipanggil dengan skala pengali baru (mis. 1.45).
 *
 * KINERJA: input range menembak event per pixel drag. Menerapkan tiap tick langsung
 * ke context berarti render ulang SlideView (chart `fz()`) berkali-kali → lag.
 * Karena itu slider & label memakai state LOKAL (responsif seketika), sedangkan
 * perubahan sebenarnya di-commit ke context hanya (a) saat drag berhenti sejenak
 * (debounce) dan (b) saat pointer dilepas / blur / keyup — jadi slide berat hanya
 * dirender ulang sesekali, bukan tiap frame.
 */
export function FontSizeControl({
  value,
  onChange,
  variant = "overlay"
}: {
  value: number;
  onChange: (v: number) => void;
  variant?: "overlay" | "builder";
}) {
  const [local, setLocal] = useState(value);
  const localRef = useRef(value);
  const draggingRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sinkron dengan nilai luar (mis. ganti scope/muat agenda) selama TIDAK sedang drag.
  useEffect(() => {
    if (!draggingRef.current) {
      localRef.current = value;
      setLocal(value);
    }
  }, [value]);

  // Bersihkan timer debounce saat unmount.
  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  const commit = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (localRef.current !== value) onChange(localRef.current);
  };

  const handleInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = Number(e.target.value);
    draggingRef.current = true;
    localRef.current = v;
    setLocal(v);
    // Update preview saat drag berhenti sejenak (bukan tiap tick).
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(commit, 140);
  };

  const endDrag = () => {
    draggingRef.current = false;
    commit();
  };

  const pct = Math.round(local * 100);
  return (
    <div
      className={`${styles.wrap} ${variant === "builder" ? styles.builder : styles.overlay}`}
      role="group"
      aria-label="Ukuran teks slide"
    >
      <span className={`${styles.glyph} ${styles.glyphSm}`} aria-hidden="true">A</span>
      <input
        type="range"
        className={styles.range}
        min={FONT_SCALE_MIN}
        max={FONT_SCALE_MAX}
        step={FONT_SCALE_STEP}
        value={local}
        onChange={handleInput}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyUp={endDrag}
        onBlur={endDrag}
        aria-label="Ukuran teks slide"
        aria-valuetext={`${pct}%`}
        title={`Ukuran teks: ${pct}%`}
      />
      <span className={`${styles.glyph} ${styles.glyphLg}`} aria-hidden="true">A</span>
      <span className={styles.value}>{pct}%</span>
    </div>
  );
}
