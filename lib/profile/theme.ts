import { THEME_COOKIE, type Theme } from "./prefs";

/**
 * Runs in <head> before the first paint (see app/layout.tsx): reads the theme
 * cookie and sets `data-theme` on <html>, so a dark-theme user never sees a
 * light flash. Kept as a plain string with no imports at run time.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var m=document.cookie.match(/(?:^|; )${THEME_COOKIE}=(light|dark)/);if(m&&m[1]==="dark"){document.documentElement.setAttribute("data-theme","dark");}}catch(e){}})();`;

/** Applies a theme now (no reload) and remembers it for the next page load. */
export function applyTheme(theme: Theme) {
  const root = document.documentElement;
  if (theme === "dark") root.setAttribute("data-theme", "dark");
  else root.removeAttribute("data-theme");
  document.cookie = `${THEME_COOKIE}=${theme}; path=/; max-age=31536000; samesite=lax`;
}
