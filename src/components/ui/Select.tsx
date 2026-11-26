import * as RadixSelect from "@radix-ui/react-select";
import { Icon } from "./Icon";
import styles from "./Select.module.css";

export interface SelectOption {
  value: string;
  label: string;
  /** Opsional: nama grup. Opsi dengan grup yang sama & berurutan dirender
   *  di bawah satu header grup (opsi tanpa grup tampil berdiri sendiri). */
  group?: string | null;
}

type Block =
  | { kind: "item"; opt: SelectOption }
  | { kind: "group"; label: string; opts: SelectOption[] };

/** Kelompokkan opsi berurutan berdasar field `group` (opsi tanpa grup = item lepas). */
function toBlocks(options: SelectOption[]): Block[] {
  const blocks: Block[] = [];
  for (const opt of options) {
    if (!opt.group) {
      blocks.push({ kind: "item", opt });
      continue;
    }
    const last = blocks[blocks.length - 1];
    if (last && last.kind === "group" && last.label === opt.group) last.opts.push(opt);
    else blocks.push({ kind: "group", label: opt.group, opts: [opt] });
  }
  return blocks;
}

interface SelectProps {
  value: string;
  onValueChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  icon?: string;
  className?: string;
  ariaLabel?: string;
}

export function Select({ value, onValueChange, options, placeholder, icon, className, ariaLabel }: SelectProps) {
  const blocks = toBlocks(options);

  const renderItem = (opt: SelectOption, indent = false) => (
    <RadixSelect.Item
      key={opt.value}
      value={opt.value}
      className={indent ? `${styles.item} ${styles.itemIndent}` : styles.item}
    >
      <RadixSelect.ItemText>{opt.label}</RadixSelect.ItemText>
      <RadixSelect.ItemIndicator className={styles.indicator}>
        <Icon name="check" size={15} />
      </RadixSelect.ItemIndicator>
    </RadixSelect.Item>
  );

  return (
    <RadixSelect.Root value={value} onValueChange={onValueChange}>
      <RadixSelect.Trigger className={className ? `${styles.trigger} ${className}` : styles.trigger} aria-label={ariaLabel}>
        {icon && (
          <span className={styles.lead}>
            <Icon name={icon} size={15} />
          </span>
        )}
        <span className={styles.value}>
          <RadixSelect.Value placeholder={placeholder} />
        </span>
        <RadixSelect.Icon className={styles.caret}>
          <Icon name="chevron-down" size={14} />
        </RadixSelect.Icon>
      </RadixSelect.Trigger>

      <RadixSelect.Portal>
        <RadixSelect.Content className={styles.content} position="popper" sideOffset={6}>
          <RadixSelect.ScrollUpButton className={styles.scrollBtn}>
            <Icon name="chevron-up" size={14} />
          </RadixSelect.ScrollUpButton>
          <RadixSelect.Viewport className={styles.viewport}>
            {blocks.map((block, i) =>
              block.kind === "item" ? (
                renderItem(block.opt, false)
              ) : (
                <RadixSelect.Group key={`g-${i}-${block.label}`} className={styles.group}>
                  <RadixSelect.Label className={styles.groupLabel}>{block.label}</RadixSelect.Label>
                  {block.opts.map((opt) => renderItem(opt, true))}
                </RadixSelect.Group>
              )
            )}
          </RadixSelect.Viewport>
          <RadixSelect.ScrollDownButton className={styles.scrollBtn}>
            <Icon name="chevron-down" size={14} />
          </RadixSelect.ScrollDownButton>
        </RadixSelect.Content>
      </RadixSelect.Portal>
    </RadixSelect.Root>
  );
}
