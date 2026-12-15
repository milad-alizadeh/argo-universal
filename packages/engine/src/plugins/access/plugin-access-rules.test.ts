import { expect, it } from 'vitest';
import { childEnvironment } from './plugin-access-rules';

const ghToken = 'GH_TOKEN';

const ghCapability = {
  kind: 'process:exec' as const,
  command: 'gh',
  args: [],
  env: [ghToken],
};

const commandToken = 'command-token';

const loginPath = '/login/bin:/usr/bin';

const helpers = '/Applications/Argo.app/Contents/Resources/helpers';

it('passes only declared host variables with the inherited process environment', () => {
  expect(
    childEnvironment({}, [ghCapability], {
      PATH: loginPath,
      HOME: '/home/user',
      LANG: 'en_GB.UTF-8',
      TMPDIR: '/tmp',
      [ghToken]: 'fixture-token',
      GH_CONFIG_DIR: '/private/config',
      OTHER: 'not passed',
    }),
  ).toEqual({
    PATH: loginPath,
    HOME: '/home/user',
    LANG: 'en_GB.UTF-8',
    TMPDIR: '/tmp',
    [ghToken]: 'fixture-token',
  });
});

it('lets a Plugin override a declared variable for one command', () => {
  expect(
    childEnvironment({ [ghToken]: commandToken }, [ghCapability], {
      PATH: '/usr/bin',
      [ghToken]: 'host-token',
    }),
  ).toMatchObject({ [ghToken]: commandToken });
});

it('refuses a requested variable without a matching declaration', () => {
  expect(() =>
    childEnvironment({ [ghToken]: commandToken }, [], { PATH: '/usr/bin' }),
  ).toThrow(`${ghToken} is not a declared variable`);
});

it("puts Argo's helper folder first on a command's PATH, without passing its name on", () => {
  expect(
    childEnvironment({}, [], {
      PATH: loginPath,
      ARGO_HELPERS_DIR: helpers,
    }),
  ).toEqual({
    PATH: `${helpers}:${loginPath}`,
  });
});

it('gives the PATH unchanged on a Server with no helper folder', () => {
  expect(childEnvironment({}, [], { PATH: '/usr/bin' })).toEqual({
    PATH: '/usr/bin',
  });
});
