/** Link a notification uses to open one item on an admin page (`?focus=<kind>-<id>`). */
export function adminLink(path: string, focus?: string): string {
  return focus ? `${path}?focus=${encodeURIComponent(focus)}` : path;
}
