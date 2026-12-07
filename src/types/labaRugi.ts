/* ============================================================
   Tipe modul Laba Rugi. Bentuk data identik dengan
   sample-output/data-2026-08.json di paket backend.
   Setiap nilai sel = [RKAP, REAL]; null/0 → tampil "–".
   ============================================================ */

/** Sepasang nilai [RKAP, REAL]. */
export type Cell = [number | null, number | null];

/** Item periode untuk dropdown (GET /api/laba-rugi/periods). */
export interface Period {
  key: string;
  label: string;
  validation_passed: boolean;
  /** Apakah periode ini sudah punya breakdown detail (file kedua). */
  has_breakdown?: boolean;
  uploaded_at?: string | null;
  source_sheet?: string | null;
  source_file?: string | null;
  unit?: string;
}

/** Satu selisih rekonsiliasi breakdown vs ringkasan. */
export interface BreakdownMismatch {
  scope: string;
  entity: string;
  parent: string;
  side: string;
  breakdown_sum: number;
  summary: number;
  diff: number;
}

/** Hasil POST /laba-rugi/:periodKey/breakdown. */
export interface BreakdownUploadResult {
  saved: boolean;
  mismatches: BreakdownMismatch[];
  rows?: number;
  forced?: boolean;
}

export type AccountType = "section" | "sub" | "total";

export interface AccountMeta {
  id: string;
  label: string;
  type: AccountType;
  parent?: string;
}

export interface RegionalMeta {
  id: string;
  members: string[];
}

export interface RuasMeta {
  id: string;
  regional: string;
}

/** Peta akunId → [RKAP, REAL] untuk satu entitas/kolom. */
export type EntityData = Record<string, Cell>;

export interface ValidationCheck {
  check: string;
  ok: boolean;
  detail: string;
}

export interface ValidationResult {
  passed: boolean;
  n_checks: number;
  n_failed: number;
  checks: ValidationCheck[];
}

/** Satu item detail breakdown sebuah uraian. */
export interface BreakdownItem {
  seq: number;
  label: string;
  rkap: number | null;
  real: number | null;
}
/** parentAccountId → daftar item detail. */
export type EntityBreakdown = Record<string, BreakdownItem[]>;
/** Breakdown per entitas (ruas/regional/dll) & per kolom konsol. */
export interface LrBreakdown {
  entity: Record<string, EntityBreakdown>;
  /** Breakdown "periode ini" (bulan tunggal) per entitas. */
  entity_month?: Record<string, EntityBreakdown>;
  /** Breakdown kolom RKK bulan berikutnya (rencana) per entitas. */
  entity_rkk?: Record<string, EntityBreakdown>;
  /** Breakdown kolom RKK s.d bulan berikutnya per entitas. */
  entity_rkk_sd?: Record<string, EntityBreakdown>;
  konsol: Record<string, EntityBreakdown>;
}

/** GET /api/laba-rugi/:periodKey → data. */
export interface PeriodData {
  meta: {
    period_key: string;
    period_label: string;
    unit: string;
    source_sheet?: string | null;
    source_file?: string | null;
    [key: string]: unknown;
  };
  accounts: AccountMeta[];
  regionals: RegionalMeta[];
  ruas: RuasMeta[];
  total_definition: string[];
  entities: Record<string, EntityData>;
  /** "Periode ini" (bulan tunggal) per entitas = SD periode ini − SD periode lalu. */
  entities_month?: Record<string, EntityData>;
  /** Per entitas, kolom RKK bulan berikutnya (rencana): {account_id: [rkap, rkk]}. */
  entities_rkk?: Record<string, EntityData>;
  /** Per entitas, kolom RKK s.d bulan berikutnya. */
  entities_rkk_sd?: Record<string, EntityData>;
  /** Label bulan tunggal, mis. "September 2026". */
  period_month_label?: string | null;
  /** Label kolom RKK = bulan BERIKUTNYA (rencana) & s.d-nya. */
  rkk_label?: string | null;
  rkk_sd_label?: string | null;
  konsol: Record<string, EntityData>;
  breakdown?: LrBreakdown;
  validation?: ValidationResult | null;
}

/** POST /api/laba-rugi/import → data (ringkasan validasi). */
export interface ImportResult {
  period_key: string;
  period_label: string;
  source_sheet?: string | null;
  unit?: string;
  saved?: boolean;
  validation: ValidationResult;
  entity_count?: number;
  konsol_columns?: string[];
}
