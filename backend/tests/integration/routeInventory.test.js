/**
 * Keeps the endpoint list honest: every route the app serves must be in the permission matrix
 * (tests/helpers/permissionMatrix.js) and documented in docs/API.md, and neither may list routes
 * that no longer exist.
 */
import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { makeTestConfig, cjsRequire } from '../helpers/testApp.js';
import { MATRIX } from '../helpers/permissionMatrix.js';

const { apiRouters } = cjsRequire('../../src/app');

const routes = apiRouters(makeTestConfig()).flatMap(([prefix, router]) =>
  router.stack
    .filter((layer) => layer.route)
    .flatMap((layer) =>
      Object.keys(layer.route.methods).map((m) => `${m.toUpperCase()} /api${prefix}${layer.route.path}`.replace(/\/$/, '')),
    ),
);

/** Does a concrete path such as /api/users/someone match a route pattern such as /api/users/:userId? */
function matches(pattern, method, path) {
  const [routeMethod, routePath] = pattern.split(' ');
  const regex = new RegExp(`^${routePath.replace(/:[A-Za-z]+/g, '[^/]+')}/?$`);
  return routeMethod === method.toUpperCase() && regex.test(path.split('?')[0]);
}

/** The endpoints that need no token. */
const PUBLIC_ROUTES = ['POST /api/login', 'POST /api/password-reset', 'POST /api/password-reset/confirm'];

const apiDoc = readFileSync(new URL('../../../docs/API.md', import.meta.url), 'utf8');
const documented = [...apiDoc.matchAll(/^### `([A-Z]+ \/api\/[^`]*)`/gm)].map((m) => m[1]);

describe('route inventory', () => {
  it('finds the routes', () => {
    expect(routes.length).toBeGreaterThan(50);
    expect(new Set(routes).size).toBe(routes.length);
  });

  it('every route is in the permission matrix (except the public ones)', () => {
    const missing = routes.filter((r) => !PUBLIC_ROUTES.includes(r) && !MATRIX.some(([method, path]) => matches(r, method, path)));
    expect(missing).toEqual([]);
  });

  it('every matrix entry is a real route', () => {
    const stale = MATRIX.filter(([method, path]) => !routes.some((r) => matches(r, method, path)));
    expect(stale).toEqual([]);
  });

  it('every route is documented in docs/API.md, and nothing else is', () => {
    expect(routes.filter((r) => !documented.includes(r))).toEqual([]);
    expect(documented.filter((d) => !routes.includes(d))).toEqual([]);
  });
});
