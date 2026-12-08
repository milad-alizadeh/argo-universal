import { expect, it } from 'vitest';
import { type InPlacePage, handOffInPlace } from './hand-off-in-place';

type Params = Record<string, string | undefined>;

interface Route {
  key: string;
  params: Params;
}

interface Stack {
  routes: Route[];
  pageOf: (key: string) => InPlacePage;
}

// A stack the reader moved on in: New Session lies below the focused page, as when another page opened while Send waited.
function stack(routes: Route[]): Stack {
  return {
    routes,
    pageOf: (key) => ({
      key,
      navigation: {
        getState: () => ({ routes }),
        setParams: (params) => {
          const route = routes.find((each) => each.key === key);

          if (route) route.params = { ...route.params, ...params };
        },
      },
    }),
  };
}

const params = { id: 'session-1', server: 'server-a' };

it("changes New Session's own page, not the page in focus", () => {
  const { routes, pageOf } = stack([
    { key: 'new', params: { id: 'new' } },
    { key: 'other', params: { id: 'session-0' } },
  ]);

  expect(handOffInPlace(pageOf('new'), params)).toBe(true);
  expect(routes).toEqual([
    { key: 'new', params: { id: 'session-1', server: 'server-a' } },
    { key: 'other', params: { id: 'session-0' } },
  ]);
});

it('hands off nothing once New Session has left its stack', () => {
  const { routes, pageOf } = stack([{ key: 'other', params: { id: 'x' } }]);

  expect(handOffInPlace(pageOf('new'), params)).toBe(false);
  expect(routes).toEqual([{ key: 'other', params: { id: 'x' } }]);
});
