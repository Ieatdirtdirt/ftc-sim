import { describe, expect, it } from 'vitest';
import { parseRoute, routePath } from './route';

describe('routes', () => {
  it('opens each tab directly by path', () => {
    expect(parseRoute('/')).toEqual({ view: 'scene', configName: null });
    expect(parseRoute('/console')).toEqual({ view: 'console', configName: null });
    expect(parseRoute('/camera/')).toEqual({ view: 'camera', configName: null });
    expect(parseRoute('/config')).toEqual({ view: 'config', configName: null });
  });

  it('names a robot config in the path, spaces and all', () => {
    expect(parseRoute('/config/comp%20bot')).toEqual({ view: 'config', configName: 'comp bot' });
    expect(routePath({ view: 'config', configName: 'comp bot' })).toBe('/config/comp%20bot');
  });

  it('round-trips every route it produces', () => {
    for (const route of [
      { view: 'scene', configName: null },
      { view: 'console', configName: null },
      { view: 'config', configName: null },
      { view: 'config', configName: 'example' },
    ] as const) {
      expect(parseRoute(routePath(route))).toEqual(route);
    }
  });

  it('falls back to the default view rather than failing on a stale or broken address', () => {
    expect(parseRoute('/nonsense')).toEqual({ view: 'scene', configName: null });
    expect(parseRoute('/config/%E0%A4%A')).toEqual({ view: 'config', configName: null });
  });
});
