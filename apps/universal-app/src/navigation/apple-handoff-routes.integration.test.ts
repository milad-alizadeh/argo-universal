import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { appleHandoffRoutes } from '@repo/client/apple-handoff-routes';
import { describe, expect, it } from 'vitest';

const app = fileURLToPath(new URL('../app', import.meta.url));

// Expo Router's own files that answer no route.
const noRoute = /(^|\/)(_layout|\+native-intent|\+html)$/u;

// The path a route file answers: no extension or platform, no group, and an `index` names its folder.
const routeOf = (file: string): string =>
  `/${file
    .split('/')
    .filter((part) => !/^\(.*\)$|^index$/u.test(part))
    .join('/')}`;

const routes = new Set(
  readdirSync(app, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.tsx?$/u.test(file) && !file.includes('.test.'))
    .map((file) => file.replace(/(\.(web|native|ios|android))?\.tsx?$/u, ''))
    .filter((file) => !noRoute.test(file))
    .map(routeOf),
);

describe('Apple Handoff and the App’s routes', () => {
  it('has every route either offered or excluded, and no route it does not have', () => {
    const listed: string[] = [
      ...appleHandoffRoutes.offered,
      ...appleHandoffRoutes.excluded,
    ];

    expect(listed.toSorted()).toEqual([...routes].toSorted());
  });
});
