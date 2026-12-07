import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import {
  appleHandoffExcludedRoutes,
  appleHandoffRoutes,
} from '@repo/client/apple-handoff-routes';
import { describe, expect, it } from 'vitest';

const routesDirectory = join(import.meta.dirname, '..', 'app');

const files = (directory: string): string[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry): string[] =>
    entry.isDirectory()
      ? files(join(directory, entry.name))
      : [join(directory, entry.name)],
  );

// A layout draws its routes and answers no address of its own, and `+native-intent` is not a route at all.
const drawsRoute = (file: string): boolean =>
  !file.startsWith('_') && !file.startsWith('+native-intent');

// A route group such as `(frame)` is no part of an address, and `index` is the address of the folder holding it.
const addressed = (segment: string, index: number, all: string[]): boolean =>
  !/^\(.*\)$/.test(segment) &&
  !(segment === 'index' && index === all.length - 1);

const routeOf = (file: string): string =>
  `/${relative(routesDirectory, file)
    .replace(/\.tsx?$/, '')
    .split('/')
    .filter(addressed)
    .join('/')}`;

const appRoutes = files(routesDirectory)
  .filter((file) =>
    drawsRoute(relative(routesDirectory, file).split('/').at(-1) ?? ''),
  )
  .map(routeOf)
  .sort();

const listed = [...appleHandoffRoutes, ...appleHandoffExcludedRoutes].sort();

describe('the routes Apple Handoff knows about', () => {
  it('covers every route the App has, so no new Screen skips Apple Handoff', () => {
    expect(appRoutes.filter((route) => !listed.includes(route))).toEqual([]);
  });

  it('names no route the App does not have', () => {
    expect(listed.filter((route) => !appRoutes.includes(route))).toEqual([]);
  });
});
