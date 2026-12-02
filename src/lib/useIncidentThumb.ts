import { useEffect, useState } from "react";
import { fetchIncidentThumb } from "@/lib/incidentAlerts";

export interface IncidentThumbState {
  /** Object URL siap dipakai di <img src>, atau null bila belum/ gagal. */
  src: string | null;
  /** True bila tak ada thumb atau fetch gagal (tampilkan placeholder). */
  failed: boolean;
}

/**
 * Ambil thumbnail insiden AI (endpoint ber-auth) sebagai object URL dan kelola
 * siklus hidupnya: object URL dibebaskan saat unmount atau sumber berganti.
 * Dipakai bersama oleh kartu grid, kartu worklist, dan toast notifikasi — satu
 * tempat fetch+revoke agar tak ada kebocoran blob.
 */
export function useIncidentThumb(thumbUrl: string | null | undefined, hasThumb: boolean): IncidentThumbState {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let revoked: string | null = null;
    let cancelled = false;
    setSrc(null);
    setFailed(false);

    if (!hasThumb || !thumbUrl) {
      setFailed(true);
      return;
    }

    void fetchIncidentThumb(thumbUrl).then((url) => {
      if (cancelled) {
        if (url) URL.revokeObjectURL(url);
        return;
      }
      if (url) {
        revoked = url;
        setSrc(url);
      } else {
        setFailed(true);
      }
    });

    return () => {
      cancelled = true;
      if (revoked) URL.revokeObjectURL(revoked);
    };
  }, [thumbUrl, hasThumb]);

  return { src, failed };
}
