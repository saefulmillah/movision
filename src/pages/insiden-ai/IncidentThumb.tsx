import { useEffect, useState } from "react";
import { Icon } from "@/components/ui";
import { fetchIncidentThumb } from "@/lib/incidentAlerts";
import styles from "./insidenAi.module.css";

interface IncidentThumbProps {
  thumbUrl: string | null;
  hasThumb: boolean;
  alt: string;
}

/**
 * Pratinjau thumbnail insiden. Endpoint ber-auth, jadi kita fetch blob dengan
 * bearer lalu pakai object URL (lihat fetchIncidentThumb). Bebaskan object URL
 * saat unmount / sumber berganti.
 */
export function IncidentThumb({ thumbUrl, hasThumb, alt }: IncidentThumbProps) {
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

  return (
    <div className={styles.thumb}>
      {src ? (
        <img src={src} alt={alt} />
      ) : (
        <div className={styles.thumbPlaceholder}>
          <Icon name={failed ? "image-off" : "image"} size={22} />
        </div>
      )}
    </div>
  );
}
