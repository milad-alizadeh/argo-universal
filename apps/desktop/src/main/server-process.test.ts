import { expect, it } from 'vitest';
import { supervisorEnvironment } from './server-process';

const home = '/Users/me/.argo';

const helpers = '/Applications/Argo.app/Contents/Resources/helpers';

it("names Argo's helper folder to the Supervisor beside its home", () => {
  expect(
    supervisorEnvironment({
      home,
      cliDirectory: '/unused',
      helpersDirectory: helpers,
    }),
  ).toEqual({
    ARGO_HOME: home,
    ARGO_HELPERS_DIR: helpers,
  });
});

it('names no helper folder where the App ships none', () => {
  expect(supervisorEnvironment({ home, cliDirectory: '/unused' })).toEqual({
    ARGO_HOME: home,
  });
});
