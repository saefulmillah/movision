import type { ReactNode } from "react";
import { Icon } from "./Icon";
import styles from "./EmptyState.module.css";

interface EmptyStateProps {
  icon?: string;
  title: string;
  description?: string;
  badge?: string;
  /** Varian ringkas: tinggi & padding kecil, untuk empty-state di dalam kartu yang tak boleh memakan ruang vertikal. */
  compact?: boolean;
  children?: ReactNode;
}

export function EmptyState({ icon = "boxes", title, description, badge, compact, children }: EmptyStateProps) {
  return (
    <div className={compact ? `${styles.empty} ${styles.compact}` : styles.empty} data-compact={compact ? "true" : undefined}>
      <span className={styles.iconWrap}>
        <Icon name={icon} size={compact ? 20 : 26} />
      </span>
      <div className={styles.title}>{title}</div>
      {description && <div className={styles.desc}>{description}</div>}
      {badge && <span className={styles.badge}>{badge}</span>}
      {children}
    </div>
  );
}
