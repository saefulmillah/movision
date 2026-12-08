/* ============================================================
   Gambar sampul presentasi per scope — klien API + resolusi blob URL.
   Tiap scope presentasi (divisi/regional/cabang) punya gambar sampulnya
   sendiri (isolasi penuh, tanpa warisan). File di-serve backend lewat
   endpoint ber-auth; dipakai sebagai background slide sampul pembuka.
   ============================================================ */
import { api, BASE_URL, getToken } from "@/lib/api";
import defaultCoverUrl from "@/assets/presentation/toll-road.jpg";

export interface CoverMeta {
  id: number;
  scope: string;
  slot: string;
  original_name: string | null;
  mime: string | null;
  size_bytes: number | null;
  created_at: string;
  updated_at: string;
}

/** Slot default = sampul pembuka. Disiapkan agar bisa diperluas ke sampul lain. */
export const COVER_SLOT_TITLE = "title";

function query(scope?: string | null, slot: string = COVER_SLOT_TITLE): string {
  const params = new URLSearchParams();
  if (scope && scope !== "divisi") params.set("scope", scope);
  if (slot && slot !== COVER_SLOT_TITLE) params.set("slot", slot);
  const q = params.toString();
  return q ? `?${q}` : "";
}

/** Metadata gambar sampul scope+slot (null bila belum ada). */
export function getCoverMeta(scope?: string | null, slot = COVER_SLOT_TITLE): Promise<CoverMeta | null> {
  return api.get<CoverMeta | null>(`/presentation-cover${query(scope, slot)}`);
}

export async function uploadCover(file: File, scope?: string | null, slot = COVER_SLOT_TITLE): Promise<CoverMeta> {
  // Perkecil sebelum unggah (foto kamera 5000 px → 2560 px): hemat simpanan & unduhan.
  const small = await downscaleImage(file, DISPLAY_MAX_W);
  const upload = small === file ? file : new File([small], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
  const fd = new FormData();
  fd.append("file", upload);
  if (slot && slot !== COVER_SLOT_TITLE) fd.append("slot", slot);
  return api.post<CoverMeta>(`/presentation-cover${query(scope, slot)}`, fd);
}

export function deleteCover(id: number): Promise<unknown> {
  return api.delete(`/presentation-cover/${id}`);
}

// ---- Resolusi blob URL (ber-auth) + cache per scope::slot ----
const urlCache = new Map<string, Promise<string | null>>();

function cacheKey(scope: string | null | undefined, slot: string): string {
  return `${scope || "divisi"}::${slot}`;
}

/* Gambar sampul unggahan bisa sangat besar (foto kamera 5000×3800 px = ±77 MB
   ter-decode). Setiap decode/paint gambar sebesar itu memblokir main thread ±1 dtk
   (terasa sebagai lag, terutama saat thumbnail dibuat). Slide tampil paling besar
   selebar layar → perkecil sekali di klien:
   - DISPLAY_MAX_W 2560: tetap tajam di layar 1080p/1440p (presentasi & pratinjau).
   - THUMB_MAX_W 640: thumbnail akhir hanya 435×245 px (panggung 1280 × skala 0,34);
     latar sampul tampil ±448 px di hasil akhir → 640 px (±1,4× lebih rapat) sudah
     sama secara visual, decode & tanam ke SVG jauh lebih ringan. */
const DISPLAY_MAX_W = 2560;
const THUMB_MAX_W = 640;

/** Perkecil gambar bila lebih lebar dari maxW (decode di luar main thread via
 *  createImageBitmap). Gagal/tak perlu → blob asli. */
async function downscaleImage(blob: Blob, maxW: number): Promise<Blob> {
  try {
    const probe = await createImageBitmap(blob);
    const { width, height } = probe;
    probe.close();
    if (width <= maxW) return blob;
    const w = maxW;
    const h = Math.max(1, Math.round((height * maxW) / width));
    const bmp = await createImageBitmap(blob, { resizeWidth: w, resizeHeight: h, resizeQuality: "high" });
    let out: Blob | null = null;
    if (typeof OffscreenCanvas !== "undefined") {
      const c = new OffscreenCanvas(w, h);
      c.getContext("2d")?.drawImage(bmp, 0, 0);
      out = await c.convertToBlob({ type: "image/jpeg", quality: 0.88 });
    } else {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      c.getContext("2d")?.drawImage(bmp, 0, 0);
      out = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.88));
    }
    bmp.close();
    return out && out.size ? out : blob;
  } catch {
    return blob;
  }
}

async function fetchCoverBlob(id: number): Promise<Blob> {
  const token = getToken();
  const res = await fetch(`${BASE_URL}/presentation-cover/${id}/file`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {}
  });
  if (!res.ok) throw new Error(`Gagal memuat gambar sampul (${res.status})`);
  return res.blob();
}

// Blob mentah (sudah diperkecil ke DISPLAY_MAX_W) per scope::slot — sumber bersama
// untuk URL tampilan & URL thumbnail.
const blobCache = new Map<string, Promise<Blob | null>>();
const thumbUrlCache = new Map<string, Promise<string | null>>();

function resolveCoverBlob(scope: string | null, slot: string): Promise<Blob | null> {
  const key = cacheKey(scope, slot);
  let pr = blobCache.get(key);
  if (!pr) {
    pr = getCoverMeta(scope, slot)
      .then((meta) => (meta ? fetchCoverBlob(meta.id) : null))
      .then((b) => (b ? downscaleImage(b, DISPLAY_MAX_W) : null))
      .catch(() => null);
    blobCache.set(key, pr);
  }
  return pr;
}

/** URL blob gambar sampul scope+slot (null bila belum ada). Di-cache. */
export function resolveCoverUrl(scope: string | null, slot = COVER_SLOT_TITLE): Promise<string | null> {
  const key = cacheKey(scope, slot);
  let pr = urlCache.get(key);
  if (!pr) {
    pr = resolveCoverBlob(scope, slot).then((b) => (b ? URL.createObjectURL(b) : null));
    urlCache.set(key, pr);
  }
  return pr;
}

// Sampul default (bila scope belum mengunggah) versi ≤THUMB_MAX_W (640 px) untuk thumbnail —
// dibuat sekali per sesi, dipakai bersama semua scope.
let defaultThumbUrl: Promise<string | null> | null = null;
function resolveDefaultCoverThumbUrl(): Promise<string | null> {
  defaultThumbUrl ??= fetch(defaultCoverUrl)
    .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
    .then((b) => downscaleImage(b, THUMB_MAX_W))
    .then((b) => URL.createObjectURL(b))
    .catch(() => {
      defaultThumbUrl = null; // gagal → biarkan CSS memakai gambar default asli
      return null;
    });
  return defaultThumbUrl;
}

/** Versi kecil (≤THUMB_MAX_W, 640 px) untuk panggung capture thumbnail — gambar unggahan scope,
 *  atau sampul default bila belum ada unggahan. Di-cache. */
export function resolveCoverThumbUrl(scope: string | null, slot = COVER_SLOT_TITLE): Promise<string | null> {
  const key = cacheKey(scope, slot);
  let pr = thumbUrlCache.get(key);
  if (!pr) {
    pr = resolveCoverBlob(scope, slot)
      .then((b) => (b ? downscaleImage(b, THUMB_MAX_W) : null))
      .then((b) => (b ? URL.createObjectURL(b) : null))
      .catch(() => null);
    thumbUrlCache.set(key, pr);
  }
  return pr.then((url) => url ?? resolveDefaultCoverThumbUrl());
}

/** Buang cache (+revoke blob) agar di-fetch ulang setelah unggah/hapus. */
export function invalidateCoverUrl(scope: string | null, slot = COVER_SLOT_TITLE): void {
  const key = cacheKey(scope, slot);
  blobCache.delete(key);
  for (const cache of [urlCache, thumbUrlCache]) {
    const pr = cache.get(key);
    if (pr) {
      void pr.then((url) => url && URL.revokeObjectURL(url)).catch(() => {});
      cache.delete(key);
    }
  }
}
