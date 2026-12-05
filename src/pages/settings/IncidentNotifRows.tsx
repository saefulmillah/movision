import { Icon, Select, Switch } from "@/components/ui";
import type { SelectOption } from "@/components/ui";
import { useNotifPrefs } from "@/context/NotifPrefsContext";
import { INCIDENT_TYPE_LABEL, incidentTypeIcon } from "@/lib/incidentAlerts";
import { INCIDENT_TYPES, LEVEL_LABEL, SOUND_OPTIONS, soundUrl } from "@/lib/incidentNotifPrefs";
import type { NotifLevel, SoundKey } from "@/lib/incidentNotifPrefs";
import { playOnce } from "@/lib/useAlertSound";
import styles from "./settings.module.css";

const soundSelectOptions: SelectOption[] = SOUND_OPTIONS.map((s) => ({ value: s.key, label: s.label }));

const LEVEL_DESC: Record<"siaga" | "standar" | "senyap", string> = {
  siaga: "Notifikasi tetap tampil sampai ditutup disertai suara berulang. Untuk petugas Senkom.",
  standar: "Notifikasi hilang otomatis setelah beberapa detik, dengan suara sekali.",
  senyap: "Tanpa pop-up & suara — kejadian tetap tercatat di lonceng notifikasi."
};

/**
 * Baris "Tingkat notifikasi": kontrol utama seberapa memaksa notifikasi insiden
 * & SOS. "Ikuti peran" memakai default sesuai peran akun (Senkom = Siaga penuh,
 * lainnya = Senyap). Tersimpan langsung & reaktif.
 */
export function NotifLevelRow() {
  const { prefs, save, roleDefaultLevel: roleDefault } = useNotifPrefs();
  const effective = prefs.level === "auto" ? roleDefault : prefs.level;

  const options: SelectOption[] = [
    { value: "auto", label: `Ikuti peran (${LEVEL_LABEL[roleDefault]})` },
    { value: "siaga", label: LEVEL_LABEL.siaga },
    { value: "standar", label: LEVEL_LABEL.standar },
    { value: "senyap", label: LEVEL_LABEL.senyap }
  ];

  return (
    <div className={styles.row}>
      <div className={styles.rowMain}>
        <div className={styles.rowLabel}>Tingkat notifikasi</div>
        <div className={styles.rowDesc}>{LEVEL_DESC[effective]}</div>
      </div>
      <div className={styles.rowControl}>
        <Select
          icon="bell"
          ariaLabel="Tingkat notifikasi"
          value={prefs.level}
          onValueChange={(v) => save({ ...prefs, level: v as NotifLevel })}
          options={options}
        />
      </div>
    </div>
  );
}

/**
 * Baris pengaturan notifikasi Insiden AI untuk kategori "Notifikasi" di
 * halaman Pengaturan. Perubahan tersimpan langsung (localStorage) & reaktif.
 */
export function IncidentNotifRows() {
  const { prefs, save } = useNotifPrefs();

  return (
    <>
      <div className={styles.row}>
        <div className={styles.rowMain}>
          <div className={styles.rowLabel}>Suara notifikasi insiden AI</div>
          <div className={styles.rowDesc}>Bunyikan suara saat insiden AI baru terdeteksi. Tersimpan langsung.</div>
        </div>
        <div className={styles.rowControl}>
          <Switch
            checked={prefs.soundEnabled}
            onCheckedChange={(v) => save({ ...prefs, soundEnabled: v })}
            ariaLabel="Suara notifikasi insiden AI"
          />
        </div>
      </div>

      {INCIDENT_TYPES.map((t) => (
        <div key={t} className={styles.row}>
          <div className={styles.rowMain}>
            <div className={styles.rowLabel}>
              <span className={styles.inlineIcon} data-type={t}>
                <Icon name={incidentTypeIcon(t)} size={14} />
              </span>
              {INCIDENT_TYPE_LABEL[t]}
            </div>
            <div className={styles.rowDesc}>Notifikasi &amp; suara untuk jenis insiden ini.</div>
          </div>
          <div className={styles.rowControlWide}>
            <Switch
              checked={prefs.enabled[t]}
              onCheckedChange={(v) => save({ ...prefs, enabled: { ...prefs.enabled, [t]: v } })}
              ariaLabel={`Notifikasi ${INCIDENT_TYPE_LABEL[t]}`}
            />
            <Select
              icon="music"
              ariaLabel={`Suara ${INCIDENT_TYPE_LABEL[t]}`}
              value={prefs.sound[t]}
              onValueChange={(v) => save({ ...prefs, sound: { ...prefs.sound, [t]: v as SoundKey } })}
              options={soundSelectOptions}
            />
            <button
              type="button"
              className={styles.previewBtn}
              onClick={() => playOnce(soundUrl(prefs.sound[t]))}
              title="Pratinjau suara"
              aria-label="Pratinjau suara"
              disabled={!prefs.soundEnabled}
            >
              <Icon name="play" size={14} />
            </button>
          </div>
        </div>
      ))}
    </>
  );
}
