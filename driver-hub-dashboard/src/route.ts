/**
 * Which tab the page shows, kept in the address bar so that a tab can be linked to, reloaded, and
 * opened directly.
 *
 * <p>Paths rather than a hash, because the server already answers any extensionless path with the
 * page (see {@code DashboardFront.respond}) and Vite's dev server does the same. So {@code
 * /config} survives a reload in both. The query string is left alone: {@code ?probe} lives there,
 * and switching tabs must not switch the probe off.</p>
 *
 * <p>No router library. There are four tabs and one parameter, and the app has no other
 * navigation, so a dependency would be bigger than the problem.</p>
 */

export const VIEWS = ['scene', 'console', 'camera', 'config'] as const;

export type View = (typeof VIEWS)[number];

export interface Route {
  view: View;
  /** The robot config to open, for {@code /config/<name>}; null everywhere else. */
  configName: string | null;
}

/** The view {@code /} shows, which is what the dashboard opened on before there were routes. */
export const DEFAULT_VIEW: View = 'scene';

/**
 * A path as a route. Anything unrecognised is the default view, never an error: a stale bookmark
 * should still open a dashboard.
 */
export function parseRoute(pathname: string): Route {
  const [first, ...rest] = pathname.split('/').filter((part) => part !== '');
  const view = VIEWS.find((candidate) => candidate === first) ?? DEFAULT_VIEW;
  let configName: string | null = null;
  if (view === 'config' && rest.length > 0) {
    try {
      configName = decodeURIComponent(rest.join('/'));
    } catch {
      // A malformed escape is a typo in the address bar; open the builder without a file.
      configName = null;
    }
  }
  return { view, configName };
}

/** The path for a route; the inverse of {@link parseRoute}. */
export function routePath(route: Route): string {
  if (route.view === 'config' && route.configName) {
    return `/config/${encodeURIComponent(route.configName)}`;
  }
  return route.view === DEFAULT_VIEW ? '/' : `/${route.view}`;
}
