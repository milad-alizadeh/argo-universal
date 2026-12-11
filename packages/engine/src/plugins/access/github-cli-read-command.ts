import { CapabilityRefusal } from './capability-refusal';

const prefix = [
  'gh',
  'api',
  '--hostname',
  'github.com',
  '--method',
  'GET',
  '--include',
  '--',
];

const repositoryPart = /^repos\/[\w-]+\/(?!\.{1,2}(?:\/|\?|$))[\w.-]+/;

// Any path below the repository, one plain segment at a time: a `.` or `..` segment never climbs out of it.
const readPath = /^(?:\/(?!\.{1,2}(?:\/|$))[\w.-]+)*$/;

const readQuery = /^[\w%&=.~!'()*-]*$/;

// The signed-in login, so a pull request read through the CLI is compared with the CLI's own account.
const viewerEndpoint = 'user';

function isReadEndpoint(endpoint: string): boolean {
  if (endpoint === viewerEndpoint) return true;

  const repository = repositoryPart.exec(endpoint)?.[0];

  if (!repository) return false;

  const [path = '', query = '', extra] = endpoint
    .slice(repository.length)
    .split('?');

  return extra === undefined && readPath.test(path) && readQuery.test(query);
}

/*
 * Restrict the declared read form even when a spawn Hook rewrites the endpoint. Every `GET` of a repository, and of the
 * signed-in login, is one read: a Plugin that reads one endpoint of a repository through the CLI reads them all there,
 * so no single read is left on an Account an organization refuses.
 */
export function checkGitHubCliRead(argv: readonly string[]): void {
  if (!prefix.every((arg, index) => argv[index] === arg)) return;

  const endpoint = argv[prefix.length] ?? '';

  if (argv.length !== prefix.length + 1 || !isReadEndpoint(endpoint))
    throw new CapabilityRefusal(
      'This GitHub CLI command must read a repository or the signed-in account.',
    );
}
