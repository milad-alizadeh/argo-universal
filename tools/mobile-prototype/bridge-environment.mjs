// Throwaway host bindings. Resolve only the Workspace slices listed below.
process.env.NODE_ENV = 'production';

for (const name of ['SERVER_URL', 'PAIR_LINK'])
  delete process.env['EXPO_PUBLIC_ARGO_' + name];

global.__DEV__ = false;

global.requestAnimationFrame = (run) =>
  setTimeout(() => run(performance.now()), 1000 / 60);

global.cancelAnimationFrame = clearTimeout;
