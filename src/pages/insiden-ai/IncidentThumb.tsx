import { Icon } from "@/components/ui";
import { useIncidentThumb } from "@/lib/useIncidentThumb";
import styles from "./insidenAi.module.css";

interface IncidentThumbProps {
  thumbUrl: string | null;
  hasThumb: boolean;
  alt: string;
}

/**
 * Pratinjau thumbnail insiden (versi besar 16:9 untuk grid & detail). Fetch +
 * siklus hidup object URL ditangani oleh useIncidentThumb (dipakai bersama
 * dengan kartu worklist & toast).
 */
export function IncidentThumb({ thumbUrl, hasThumb, alt }: IncidentThumbProps) {
  const { src, failed } = useIncidentThumb(thumbUrl, hasThumb);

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
