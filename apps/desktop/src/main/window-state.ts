import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Rectangle } from 'electron';
import { z } from 'zod';

const rectangle = z.object({
  x: z.number().int(),
  y: z.number().int(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});

const windowState = z.object({
  bounds: rectangle,
  maximized: z.boolean(),
  sessionRoute: z.string().nullish().catch(null),
});

export type WindowState = z.infer<typeof windowState>;

export const defaultWidth = 1400;

export const defaultHeight = 900;

const minimumWidth = 600;

const minimumHeight = 300;

const fileError = z.object({ code: z.string() });

export function readWindowState(file: string): WindowState | undefined {
  try {
    return windowState.parse(JSON.parse(readFileSync(file, 'utf8')));
  } catch (error) {
    if (!isMissingFile(fileError.safeParse(error).data))
      console.error('Could not restore window bounds', error);

    return undefined;
  }
}

function isMissingFile(error: { code: string } | undefined): boolean {
  return error?.code === 'ENOENT';
}

type WindowLocation = { url: string; origin: string };

export function saveWindowState(
  file: string,
  state: Omit<WindowState, 'sessionRoute'>,
  location?: WindowLocation,
): void {
  try {
    mkdirSync(dirname(file), { recursive: true });
    const temporary = `${file}.tmp`;

    const sessionRoute =
      location && sessionRouteFromUrl(location.url, location.origin);

    writeFileSync(temporary, JSON.stringify({ ...state, sessionRoute }));
    renameSync(temporary, file);
  } catch (error) {
    console.error('Could not save window bounds', error);
  }
}

/*
 * Expo Router restores navigation from the initial URL on web. Persist only
 * an open Session and its Server, since other routes can carry transient input.
 */
function sessionRouteFromUrl(url: string, origin: string): string | undefined {
  const target = URL.parse(url, `${origin}/`);

  if (!target || `${target.protocol}//${target.host}` !== origin)
    return undefined;

  const { pathname, searchParams } = target;
  const server = searchParams.get('server');

  if (
    !server ||
    !/^\/sessions\/[^/]+$/.test(pathname) ||
    pathname === '/sessions/new'
  )
    return undefined;

  return `${pathname}?${new URLSearchParams({ server })}`;
}

export function windowStartUrl(startUrl: string, saved?: WindowState): string {
  if (!saved?.sessionRoute) return startUrl;

  const { protocol, host } = new URL(startUrl);
  const route = sessionRouteFromUrl(saved.sessionRoute, `${protocol}//${host}`);

  return route ? new URL(route, startUrl).href : startUrl;
}

// Keep the title bar reachable when a monitor was removed or its resolution changed.
export function windowBounds(
  saved: Rectangle | undefined,
  area: Rectangle,
): Rectangle {
  const source = saved ?? defaultBounds(area);
  const width = Math.min(area.width, Math.max(minimumWidth, source.width));
  const height = Math.min(area.height, Math.max(minimumHeight, source.height));

  return {
    width,
    height,
    x: Math.max(area.x, Math.min(source.x, area.x + area.width - width)),
    y: Math.max(area.y, Math.min(source.y, area.y + area.height - height)),
  };
}

function defaultBounds(area: Rectangle): Rectangle {
  const width = Math.min(area.width, Math.max(minimumWidth, defaultWidth));
  const height = Math.min(area.height, Math.max(minimumHeight, defaultHeight));

  return {
    width,
    height,
    x: area.x + Math.round((area.width - width) / 2),
    y: area.y + Math.round((area.height - height) / 2),
  };
}
