import { useMemo } from "react";
import { Select } from "@/components/ui";
import type { SelectOption } from "@/components/ui";
import { useBranch } from "@/context/BranchContext";

const ALL = "all";

interface BranchPickerProps {
  className?: string;
}

/** Pemilih ruas aktif (global). "Semua Ruas" = tanpa filter. */
export function BranchPicker({ className }: BranchPickerProps = {}) {
  const { branches, activeBranchId, setActiveBranch } = useBranch();

  // Opsi ter-group per regional (data /map/branches sudah terurut per regional
  // → nama dari backend). "Semua Ruas" tetap di paling atas tanpa grup. Gaya
  // grup sama dengan RuasSelect agar satu standar tampilan.
  const options = useMemo<SelectOption[]>(
    () => [
      { value: ALL, label: "Semua Ruas" },
      ...branches.map((b) => ({
        value: String(b.id),
        label: b.branch_name,
        group: b.regional_label || undefined
      }))
    ],
    [branches]
  );

  return (
    <Select
      className={className}
      icon="git-fork"
      ariaLabel="Pilih ruas aktif"
      value={activeBranchId == null ? ALL : String(activeBranchId)}
      onValueChange={(v) => setActiveBranch(v === ALL ? null : Number(v))}
      options={options}
    />
  );
}
