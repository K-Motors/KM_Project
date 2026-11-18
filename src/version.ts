/** Version of the app, taken from package.json at build time (see vite.config.ts). */
export const APP_VERSION: string = __APP_VERSION__;

/** Window title: file or project name, with a dot when modified, then the app name and version. */
export function windowTitle(name: string, dirty: boolean): string {
  return `${dirty ? '● ' : ''}${name} — KM Project v${APP_VERSION}`;
}
