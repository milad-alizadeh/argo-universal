import { describe, expect, it } from 'vitest';
import {
  type QueryProgress,
  serversLoadState,
  sessionsLoadState,
} from './sessions-load-state';

const loaded: QueryProgress = { failed: false, pending: false };

const pending: QueryProgress = { failed: false, pending: true };

const failed: QueryProgress = { failed: true, pending: false };

describe('sessionsLoadState', () => {
  it('is ready when every query has loaded', () => {
    expect(sessionsLoadState([loaded, loaded, loaded])).toBe('ready');
  });

  it('is loading while any query is pending', () => {
    expect(sessionsLoadState([loaded, pending, loaded])).toBe('loading');
  });

  it('is an error when a query failed and none is pending', () => {
    expect(sessionsLoadState([loaded, failed, loaded])).toBe('error');
  });

  it('keeps loading while one query is pending even if another failed', () => {
    expect(sessionsLoadState([failed, pending, loaded])).toBe('loading');
  });
});

describe('serversLoadState', () => {
  it('is ready once one Server’s Sessions are, while another still loads or failed', () => {
    expect(serversLoadState(['loading', 'ready'])).toBe('ready');
    expect(serversLoadState(['error', 'ready'])).toBe('ready');
  });

  it('keeps loading while no Server is ready and one still loads', () => {
    expect(serversLoadState(['error', 'loading'])).toBe('loading');
  });

  it('is an error only when every Server failed', () => {
    expect(serversLoadState(['error', 'error'])).toBe('error');
  });

  it('is loading before any Server has listed its Sessions', () => {
    expect(serversLoadState([])).toBe('loading');
  });
});
