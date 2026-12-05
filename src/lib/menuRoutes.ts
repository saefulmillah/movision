import type { MenuNode } from "@/types/api";

/** Kode menu SOS & Insiden (seed backend `ts_sos`). */
export const SOS_MENU_CODE = "ts_sos";

/**
 * Rute tambahan yang juga "milik" sebuah menu selain route_path-nya.
 * Menu SOS & Insiden mengarah ke Kanban (/sos/kanban), tetapi worklist lama
 * (/sos, dibuka dari tombol "Worklist" di Kanban) tetap bagian menu ini.
 * /sos/evaluasi sengaja TIDAK termasuk agar tak ikut menyalakan menu ini.
 */
const MENU_ROUTE_ALIASES: Record<string, string[]> = {
  [SOS_MENU_CODE]: ["/sos", "/sos/kanban"]
};

/** Menu SOS & Insiden — dikenali via kode (tahan perubahan route), fallback route lama/baru. */
export function isSosMenu(node: MenuNode): boolean {
  return node.menu_code === SOS_MENU_CODE || node.route_path === "/sos" || node.route_path === "/sos/kanban";
}

/** Cocokkan pathname dgn route item (sama persis, atau prefix segmen). */
export function routeIsActive(pathname: string, route: string | null): boolean {
  if (!route) return false;
  if (route === "/") return pathname === "/";
  return pathname === route || pathname.startsWith(`${route}/`);
}

/** Apakah halaman aktif termasuk menu ini (route_path + alias). */
export function menuIsActive(node: MenuNode, pathname: string): boolean {
  const aliases = MENU_ROUTE_ALIASES[node.menu_code];
  if (aliases) return pathname === node.route_path || aliases.includes(pathname);
  return routeIsActive(pathname, node.route_path);
}

/** Menu pemilik halaman untuk judul (route_path persis atau alias). */
export function menuOwnsPath(node: MenuNode, pathname: string): boolean {
  if (node.route_path && node.route_path === pathname) return true;
  return MENU_ROUTE_ALIASES[node.menu_code]?.includes(pathname) ?? false;
}
