import { createContext, startTransition, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Context as ShotContext } from "modern-screenshot";
// Sumber skrip Web Worker modern-screenshot (fetch + konversi base64 font/gambar di luar
// main thread). Diimpor ?raw lalu dijadikan blob: URL — BUKAN ?url: file-nya kecil
// (<4 KB) sehingga build produksi meng-inline-nya jadi data: URL, dan worker dari data:
// ber-origin opaque → fetch aset same-origin (sampul, font lokal) gagal CORS. Worker
// blob: mewarisi origin halaman → perilaku dev = prod.
import shotWorkerSrc from "modern-screenshot/worker?raw";
import { usePresentation } from "@/context/PresentationContext";
import { resolveCoverThumbUrl } from "@/lib/presentationCover";
import { ChartAnimationContext } from "./chartAnimation";
import { SlideView } from "./SlideView";
import styles from "./SlideThumbProvider.module.css";

/* ============================================================================
   Provider thumbnail slide: merasterisasi slide DATA (grafik/tabel/peta/KPI) jadi
   GAMBAR kecil satu kali, lalu menyajikannya sebagai <img> statis di kartu agenda
   & grid navigasi. Tujuan: thumbnail menampilkan isi slide SEBENARNYA tanpa
   membebani — karena yang ditampilkan hanya gambar (bukan puluhan chart Recharts
   hidup sekaligus).

   Mekanisme (meniru ekspor PDF): SlideView dirender di panggung luar-layar →
   tunggu layout + animasi chart selesai → `modern-screenshot` domToJpeg (diperkecil
   via `scale`, kualitas sedang) → cache. HANYA SATU slide dirasterisasi pada satu
   waktu (antrean) agar beban terbatas; hasil di-cache level modul (bertahan lintas
   remount/route). Kunci cache menyertakan scope×periode → otomatis kedaluwarsa saat
   ganti lingkup/periode.

   Anti-lag (tanpa mengurangi thumbnail):
   1. Context modern-screenshot DIPAKAI ULANG lintas capture (bukan dibuat-buang tiap
      thumbnail) → iframe sandbox, default computed style, font ter-embed & aset
      ter-fetch dihitung SEKALI. Fetch aset berjalan di Web Worker.
   2. Panggung capture mematikan animasi chart (ChartAnimationContext=false) → chart
      langsung di keadaan final, tanpa tween per-frame di main thread selama jeda settle.
   3. Persist localStorage ditunda (debounce panjang + saat idle) → serialisasi
      cache besar tak berulang di tengah rentetan capture.
   4. Kloning DOM (getComputedStyle per elemen — bagian TERBERAT) dipotong-potong
      via hook onCloneEachNode: yield tiap ~8ms & BERHENTI saat pengguna berinteraksi.
   5. Mount slide berikutnya, mulai capture, dan blok sinkron serialisasi+raster
      hanya berjalan saat pengguna diam ≥700ms & browser idle; mount via startTransition.
   Debug: localStorage "tollsentra.presentation.thumbs.debug"="1" → log durasi & long task.
   ============================================================================ */

// Target ~1280×720 × SCALE. 0.34 → ~435×245 px (cukup tajam untuk kartu, sangat ringan).
const THUMB_SCALE = 0.34;
const THUMB_QUALITY = 0.6;
// Jeda agar layout + animasi masuk chart (Recharts) selesai sebelum di-capture.
const SETTLE_MS = 1200;
// Batas tunggu data snapshot siap.
const SNAPSHOT_TIMEOUT_MS = 12000;

// Cache + pub/sub level modul (bertahan lintas remount).
const cache = new Map<string, string>();
// Key yang sudah tuntas (sukses/gagal) — jangan diulang (level modul agar bisa di-reset).
const done = new Set<string>();
const listeners = new Set<() => void>();
function emitThumbs() {
  listeners.forEach((l) => l());
}

// --- Persistensi ke localStorage: thumbnail dibuat SEKALI lalu dipakai ulang lintas
//     reload (hemat kinerja — tak merasterisasi ulang tiap buka builder). Dibatasi
//     jumlahnya & disimpan debounce agar tak memberatkan. ---
const LS_KEY = "tollsentra.presentation.thumbs";
const MAX_PERSIST = 80;
try {
  const raw = localStorage.getItem(LS_KEY);
  if (raw) {
    const obj = JSON.parse(raw) as Record<string, string>;
    for (const k of Object.keys(obj)) if (typeof obj[k] === "string") cache.set(k, obj[k]);
  }
} catch {
  /* abaikan — mulai dari cache kosong */
}
// Serialisasi seluruh cache (bisa MB-an) itu sinkron → jangan dijalankan di tengah
// rentetan capture: debounce panjang (reset tiap capture selesai) + tunggu idle, jadi
// praktis hanya SEKALI setelah antrean tuntas. Disiram paksa saat halaman ditutup.
const PERSIST_DEBOUNCE_MS = 4000;
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let persistDirty = false;
function writePersist() {
  if (!persistDirty) return;
  persistDirty = false;
  try {
    const slice = [...cache.entries()].slice(-MAX_PERSIST); // Map jaga urutan sisip → ambil terbaru
    localStorage.setItem(LS_KEY, JSON.stringify(Object.fromEntries(slice)));
  } catch {
    /* kuota penuh/ditolak → abaikan (cache memori tetap jalan) */
  }
}
function persistSoon() {
  persistDirty = true;
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = null;
    void whenIdle().then(writePersist);
  }, PERSIST_DEBOUNCE_MS);
}
if (typeof window !== "undefined") {
  window.addEventListener("pagehide", writePersist);
}

// blob: URL worker dibuat sekali & dipakai ulang (tak di-revoke — kecil, seumur halaman).
// null → modern-screenshot fetch di main thread (tetap berfungsi, hanya tanpa offload).
let shotWorkerBlobUrl: string | null = null;
function getShotWorkerUrl(): string | null {
  if (!shotWorkerBlobUrl) {
    try {
      shotWorkerBlobUrl = URL.createObjectURL(new Blob([shotWorkerSrc], { type: "text/javascript" }));
    } catch {
      return null;
    }
  }
  return shotWorkerBlobUrl;
}

/* ---------------------------------------------------------------------------
   Font thumbnail: HANYA subset latin, dimuat SEKALI per sesi lalu dipakai ulang.
   Bawaan modern-screenshot menanam SEMUA subset Google Fonts (cyrillic, greek,
   vietnamese, …) sebagai data URL di SETIAP capture → SVG ±4MB & "embed web font"
   ±1,5 dtk per thumbnail. Teks slide hanya latin → gambar identik (diuji byte-per-byte).
   --------------------------------------------------------------------------- */
type LatinFace = { family: string; css: string };
let latinFacesPromise: Promise<LatinFace[] | null> | null = null;

function googleFontCssUrls(): string[] {
  const urls = new Set<string>();
  document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href*="fonts.googleapis.com"]').forEach((l) => urls.add(l.href));
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue; // lintas-origin → tak terbaca
    }
    for (const r of Array.from(rules)) {
      if (r instanceof CSSImportRule && r.href.includes("fonts.googleapis.com")) urls.add(r.href);
    }
  }
  return [...urls];
}

const blobToDataUrl = (b: Blob) =>
  new Promise<string>((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result));
    fr.onerror = () => reject(fr.error);
    fr.readAsDataURL(b);
  });

async function loadLatinFaces(): Promise<LatinFace[] | null> {
  try {
    const faces = new Map<string, LatinFace>(); // dedup family|weight|style
    for (const url of googleFontCssUrls()) {
      const css = await (await fetch(url)).text();
      for (const block of css.split(/(?=\/\*\s*[\w-]+\s*\*\/)/)) {
        if (!/^\/\*\s*latin\s*\*\//.test(block)) continue;
        const family = block.match(/font-family:\s*['"]?([^;'"]+)/)?.[1]?.trim().toLowerCase();
        const src = block.match(/url\((https:[^)]+)\)/)?.[1];
        if (!family || !src) continue;
        const id = `${family}|${block.match(/font-weight:\s*([^;]+)/)?.[1]}|${block.match(/font-style:\s*([^;]+)/)?.[1]}`;
        if (faces.has(id)) continue;
        await whenIdle();
        const data = await blobToDataUrl(await (await fetch(src)).blob());
        faces.set(id, { family, css: block.replace(/^\/\*.*?\*\//, "").replace(src, data) });
      }
    }
    return faces.size ? [...faces.values()] : null;
  } catch {
    return null; // gagal → biarkan modern-screenshot memakai cara bawaannya
  }
}

/** Dipanggil setelah kloning (font yang dipakai slide sudah tercatat), sebelum
 *  embed font: pasang CSS latin-only berisi family yang dipakai slide ini saja. */
async function applyLatinFonts(ctx: ShotContext | undefined): Promise<void> {
  if (!ctx) return;
  latinFacesPromise ??= loadLatinFaces();
  const faces = await latinFacesPromise;
  if (!faces) return;
  const used = ctx.fontFamilies;
  const css = faces.filter((f) => used.has(f.family)).map((f) => f.css).join("\n");
  // cssText kosong → modern-screenshot kembali memindai semua stylesheet; pakai komentar.
  ctx.font = { cssText: css || "/* no web font */" };
}

// Generasi context screenshot: dinaikkan saat thumbnail di-invalidate (mis. gambar
// sampul diganti pada URL yang sama) → context lama (berisi cache aset) dibuang.
let shotEpoch = 0;

/** Buang semua thumbnail ter-cache (mis. setelah ganti/hapus gambar sampul) agar
 *  dirasterisasi ulang. Komponen yang berlangganan akan minta ulang otomatis. */
export function invalidateSlideThumbs(): void {
  cache.clear();
  done.clear();
  shotEpoch++;
  persistSoon();
  emitThumbs();
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

// Jalankan saat browser idle (jaga app responsif selama rasterisasi). Fallback timer.
function whenIdle(): Promise<void> {
  return new Promise((resolve) => {
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number })
      .requestIdleCallback;
    if (typeof ric === "function") ric(() => resolve(), { timeout: 1000 });
    else setTimeout(resolve, 200);
  });
}

/* ---------------------------------------------------------------------------
   Penjadwal kooperatif: pembuatan thumbnail TIDAK boleh bersaing dengan interaksi.
   - lastInputAt: waktu interaksi terakhir (scroll/klik/ketik/gerak pointer).
   - waitForUserQuiet: tahan pekerjaan berat sampai pengguna diam QUIET_MS.
   - sliceYield: dipanggil per elemen saat kloning DOM (onCloneEachNode); tiap
     SLICE_MS memberi giliran ke browser, dan BERHENTI SEMENTARA bila pengguna
     sedang berinteraksi → input & frame tetap mulus. Hasil gambar tidak berubah.
   --------------------------------------------------------------------------- */
const QUIET_MS = 700;
const SLICE_MS = 8;
let lastInputAt = 0;
if (typeof window !== "undefined") {
  const markInput = () => {
    lastInputAt = performance.now();
  };
  for (const ev of ["pointerdown", "pointermove", "wheel", "keydown", "touchstart", "scroll"]) {
    window.addEventListener(ev, markInput, { capture: true, passive: true });
  }
}

/** Serahkan giliran ke event loop (input & render bisa diproses), tanpa clamp 4ms
 *  setTimeout. Pakai scheduler.yield bila ada (Chrome 129+), fallback MessageChannel. */
function yieldToMain(): Promise<void> {
  const sch = (globalThis as unknown as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  if (sch && typeof sch.yield === "function") return sch.yield();
  return new Promise((resolve) => {
    const ch = new MessageChannel();
    ch.port1.onmessage = () => resolve();
    ch.port2.postMessage(null);
  });
}

async function waitForUserQuiet(): Promise<void> {
  for (;;) {
    const since = performance.now() - lastInputAt;
    if (since >= QUIET_MS) return;
    await sleep(QUIET_MS - since + 16);
  }
}

let sliceStart = 0;
async function sliceYield(): Promise<void> {
  if (performance.now() - sliceStart < SLICE_MS) return;
  await yieldToMain();
  if (performance.now() - lastInputAt < QUIET_MS) await waitForUserQuiet();
  sliceStart = performance.now();
}

/** Sebelum blok sinkron yang tak bisa dipotong (serialisasi SVG + rasterisasi):
 *  tunggu pengguna diam & browser idle. */
async function beforeHeavyBlock(): Promise<void> {
  await waitForUserQuiet();
  await whenIdle();
  sliceStart = performance.now();
}

// Debug opsional: localStorage "tollsentra.presentation.thumbs.debug" = "1" → catat
// durasi tiap tahap (dan breakdown internal modern-screenshot) di console.
const THUMB_DEBUG = (() => {
  try {
    return localStorage.getItem("tollsentra.presentation.thumbs.debug") === "1";
  } catch {
    return false;
  }
})();
// Status capture untuk atribusi log debug (frame lambat terjadi saat capture atau tidak).
let debugCapturing: string | null = null;
// Mode debug: laporkan frame lambat (>200ms) beserta PENYEBABNYA via Long Animation
// Frames API (Chrome 123+): script/fungsi pemicu, porsi style+layout, dan apakah
// pengguna sedang berinteraksi. Fallback: longtask biasa.
if (THUMB_DEBUG && typeof PerformanceObserver !== "undefined") {
  type LoafScript = { invoker?: string; invokerType?: string; sourceURL?: string; sourceFunctionName?: string; duration: number };
  type Loaf = PerformanceEntry & {
    blockingDuration: number;
    renderStart: number;
    styleAndLayoutStart: number;
    scripts: LoafScript[];
  };
  const supportsLoaf = PerformanceObserver.supportedEntryTypes?.includes("long-animation-frame");
  try {
    if (supportsLoaf) {
      new PerformanceObserver((list) => {
        for (const raw of list.getEntries()) {
          const e = raw as Loaf;
          if (e.duration < 200) continue;
          const end = e.startTime + e.duration;
          const styleLayout = e.styleAndLayoutStart ? Math.round(end - e.styleAndLayoutStart) : 0;
          const render = e.renderStart ? Math.round(end - e.renderStart) : 0;
          const scripts = e.scripts
            .slice()
            .sort((a, b) => b.duration - a.duration)
            .slice(0, 3)
            .map((s) => `${Math.round(s.duration)}ms ${s.invokerType ?? ""}:${s.invoker ?? ""} ${s.sourceFunctionName || "?"}@${(s.sourceURL || "").split("/").pop()}`);
          const userActive = performance.now() - lastInputAt < QUIET_MS;
          console.info(
            `[thumb] frame ${Math.round(e.duration)}ms (render ${render}, style+layout ${styleLayout}) | capture=${debugCapturing ?? "-"} | user=${userActive ? "aktif" : "diam"} | ${scripts.join(" ; ") || "tanpa script"}`
          );
        }
      }).observe({ type: "long-animation-frame", buffered: false });
    } else {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) console.info(`[thumb] long task ${Math.round(e.duration)} ms | capture=${debugCapturing ?? "-"}`);
      }).observe({ type: "longtask" });
    }
  } catch {
    /* browser tak mendukung → abaikan */
  }
}

interface ThumbCtx {
  request: (id: string, key: string) => void;
}
const Ctx = createContext<ThumbCtx | null>(null);

/** Kunci cache: slide × scope × periode. SENGAJA tidak menyertakan judul/subjudul
 *  atau isi data — thumbnail tak perlu ikut berubah tiap slide diubah (keputusan
 *  user; hemat kinerja). Refresh gambar sampul ditangani `invalidateSlideThumbs`. */
function thumbKey(slideId: string, scopeKey: string, period: string): string {
  return `${slideId}::${scopeKey}::${period}`;
}

/**
 * Thumbnail gambar sebuah slide (null bila belum dirasterisasi). Saat `active`
 * (mis. kartu sudah terlihat), memicu antrean rasterisasi bila belum ada; selalu
 * mengembalikan hasil cache yang ada + re-render saat hasilnya siap.
 */
export function useSlideThumb(slideId: string, active = true): string | null {
  const ctx = useContext(Ctx);
  const p = usePresentation();
  const key = thumbKey(slideId, p.scope?.key ?? "divisi", p.period);

  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((n) => n + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);

  useEffect(() => {
    if (active && !cache.has(key) && ctx) ctx.request(slideId, key);
  }, [active, key, ctx, slideId]);

  return cache.get(key) ?? null;
}

export function SlideThumbProvider({ children }: { children: ReactNode }) {
  const p = usePresentation();
  const scopeKey = p.scope?.key ?? "divisi";
  const period = p.period;

  const queueRef = useRef<{ id: string; key: string }[]>([]);
  const inflightRef = useRef<string | null>(null); // key yang sedang dirasterisasi
  const [current, setCurrent] = useState<{ id: string; key: string } | null>(null);
  const hostRef = useRef<HTMLDivElement>(null);

  // Context modern-screenshot yang dipakai ulang (node = panggung .capture yang SELALU
  // ter-mount). Dibuat malas saat capture pertama.
  const shotRef = useRef<{ ctx: ShotContext<HTMLDivElement>; epoch: number } | null>(null);
  // Rantai promise → domToJpeg pada context bersama tak pernah berjalan bersamaan.
  const shotLockRef = useRef<Promise<unknown>>(Promise.resolve());
  const disposeShot = useCallback(() => {
    const s = shotRef.current;
    shotRef.current = null;
    if (!s) return;
    // destroyContext tidak menghentikan worker → terminate manual.
    s.ctx.workers.forEach((w) => w.terminate());
    void import("modern-screenshot").then(({ destroyContext }) => destroyContext(s.ctx));
  }, []);
  useEffect(() => disposeShot, [disposeShot]);

  // Gambar sampul scope aktif → agar thumbnail slide SAMPUL = slide asli (latar + teks).
  const [coverBg, setCoverBg] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    resolveCoverThumbUrl(scopeKey)
      .then((url) => {
        if (alive) setCoverBg(url);
      })
      .catch(() => {
        if (alive) setCoverBg(null);
      });
    return () => {
      alive = false;
    };
  }, [scopeKey]);

  // Cermin snapshot & current agar async/closure tak stale.
  const snapRef = useRef(p.snapshot);
  snapRef.current = p.snapshot;
  const currentRef = useRef<{ id: string; key: string } | null>(null);
  currentRef.current = current;

  const pump = useCallback(() => {
    if (inflightRef.current) return; // sedang/akan kapتur (penanda SINKRON → cegah tumpang-tindih)
    const next = queueRef.current.shift();
    if (!next) return;
    inflightRef.current = next.key;
    debugCapturing = next.id;
    if (THUMB_DEBUG) console.info(`[thumb] mulai ${next.id}`);
    // Mount slide (pohon React besar) sebagai TRANSISI → render bisa diinterupsi input.
    startTransition(() => setCurrent(next));
  }, []);

  // Mulai slide berikutnya HANYA saat pengguna diam & browser idle (bukan langsung).
  const kickingRef = useRef(false);
  const kick = useCallback(() => {
    if (kickingRef.current || inflightRef.current || queueRef.current.length === 0) return;
    kickingRef.current = true;
    void (async () => {
      try {
        await waitForUserQuiet();
        await whenIdle();
      } finally {
        kickingRef.current = false;
      }
      pump();
    })();
  }, [pump]);

  const request = useCallback(
    (id: string, key: string) => {
      if (
        cache.has(key) ||
        done.has(key) ||
        inflightRef.current === key ||
        currentRef.current?.key === key ||
        queueRef.current.some((q) => q.key === key)
      ) {
        return;
      }
      queueRef.current.push({ id, key });
      kick();
    },
    [kick]
  );

  // Ganti scope/periode → buang antrean & batalkan kapتur berjalan (key tak lagi
  // relevan; thumb akan request ulang dengan key baru). Cache lama tetap (keyed).
  useEffect(() => {
    queueRef.current = [];
    inflightRef.current = null;
    setCurrent(null);
  }, [scopeKey, period]);

  // Pastikan snapshot termuat saat ada yang mengantre.
  // JANGAN bergantung pada `p` (seluruh context): ensureSnapshot → setSnapshot →
  // `p` baru → efek jalan lagi → loop render tanpa henti (dulu: seluruh halaman
  // Presentasi re-render ±1,2 dtk berulang selama thumbnail dibuat). ensureSnapshot
  // stabil (hanya berubah saat periode/scope berubah).
  const ensureSnapshot = p.ensureSnapshot;
  useEffect(() => {
    if (current) ensureSnapshot();
  }, [current, ensureSnapshot]);

  // Rasterisasi slide `current` setelah panggung luar-layar ter-render.
  useEffect(() => {
    if (!current) return;
    const { key } = current;
    let alive = true;
    (async () => {
      try {
        // Tunggu data snapshot siap agar tak meng-capture StageLoader.
        const t0 = Date.now();
        while (alive && (snapRef.current.loading || !snapRef.current.data) && Date.now() - t0 < SNAPSHOT_TIMEOUT_MS) {
          await sleep(150);
        }
        await sleep(SETTLE_MS);
        if (!alive) return;
        // Mulai capture hanya saat pengguna diam & main thread idle.
        await beforeHeavyBlock();
        if (!alive) return;
        const node = hostRef.current;
        if (node) {
          const { createContext: createShotContext, destroyContext, domToJpeg } = await import("modern-screenshot");
          if (shotRef.current && (shotRef.current.epoch !== shotEpoch || shotRef.current.ctx.node !== node)) {
            disposeShot();
          }
          if (!shotRef.current) {
            const created = await createShotContext(node, {
              width: 1280,
              height: 720,
              scale: THUMB_SCALE,
              quality: THUMB_QUALITY,
              // Wajib di context: domToJpeg(context) memakai `type` milik context.
              type: "image/jpeg",
              backgroundColor: "#ffffff",
              workerUrl: getShotWorkerUrl(),
              workerNumber: 1,
              // Kloning DOM dipotong-potong (yield tiap ~8ms, jeda saat pengguna aktif).
              onCloneEachNode: sliceYield,
              // Sebelum segmen sinkron (embed font/node) & sebelum serialisasi SVG +
              // rasterisasi (tak bisa dipotong): tunggu pengguna diam & idle.
              onCloneNode: async () => {
                await applyLatinFonts(shotRef.current?.ctx);
                await beforeHeavyBlock();
              },
              onCreateForeignObjectSvg: beforeHeavyBlock,
              debug: THUMB_DEBUG
            });
            if (shotRef.current) {
              // Run lain sudah lebih dulu membuat context → buang duplikat (cegah bocor worker).
              created.workers.forEach((w) => w.terminate());
              destroyContext(created);
            } else {
              shotRef.current = { ctx: created, epoch: shotEpoch };
            }
          }
          // Batal (ganti scope/periode) selama menunggu → jangan capture slide lain.
          if (!alive || !shotRef.current) return;
          const ctx = shotRef.current.ctx;
          // Context dipakai bersama → capture WAJIB serial (state per-capture di context).
          // fontFamilies tak pernah dikosongkan modern-screenshot → reset per capture agar
          // font yang ditanam hanya milik slide ini (bukan akumulasi semua slide).
          const run = shotLockRef.current.then(() => {
            ctx.fontFamilies.clear();
            return domToJpeg(ctx);
          });
          shotLockRef.current = run.catch(() => undefined);
          const tCap = performance.now();
          let data: string;
          try {
            data = await run;
            if (THUMB_DEBUG) {
              console.info(`[thumb] selesai ${current.id}: ${Math.round(performance.now() - tCap)} ms (wall, termasuk jeda saat pengguna aktif)`);
            }
          } catch (err) {
            // State per-capture bisa tertinggal setengah jalan → buat ulang (hanya bila
            // context yang gagal masih yang aktif, bukan context pengganti).
            if (shotRef.current?.ctx === ctx) disposeShot();
            throw err;
          }
          if (!alive) return;
          if (data) {
            cache.set(key, data);
            persistSoon();
            emitThumbs();
          }
        }
      } catch {
        /* abaikan — kartu tetap memakai skematik ringan */
      } finally {
        if (alive) {
          debugCapturing = null;
          done.add(key); // tuntas (sukses/gagal) → jangan berputar mengulang
          inflightRef.current = null;
          setCurrent(null);
        }
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current]);

  // Lanjut antrean saat kapتur selesai — dijadwalkan saat pengguna diam & idle
  // (kick), jadi tak ada rentetan capture yang menyerobot interaksi.
  useEffect(() => {
    if (!current) kick();
  }, [current, kick]);

  return (
    <Ctx.Provider value={{ request }}>
      {children}
      {/* Panggung SELALU ter-mount (node tetap) agar context screenshot bisa dipakai
          ulang; saat menganggur isinya kosong (contain:strict → nyaris tanpa biaya). */}
      <div className={styles.host} aria-hidden="true">
        <div className={styles.capture} ref={hostRef}>
          {current ? (
            <ChartAnimationContext.Provider value={false}>
              <SlideView key={current.key} slideId={current.id} coverBg={coverBg} />
            </ChartAnimationContext.Provider>
          ) : null}
        </div>
      </div>
    </Ctx.Provider>
  );
}
