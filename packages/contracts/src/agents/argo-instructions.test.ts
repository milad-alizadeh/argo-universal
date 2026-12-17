import { expect, it } from 'vitest';
import { diagramTones, supportedDiagramKeywords } from '../diagram';
import { SubagentRole } from '../feed/subagent-role';
import { pluginInstructionsLimit } from '../plugins/manifest-fields';
import { todoOperationIds } from '../sessions/todos';
import {
  argoInstructions,
  argoInstructionsMarkdown,
  chosenArgoInstructions,
} from './argo-instructions';

it('keeps each Argo instruction within the Plugin instructions limit', () => {
  const over = argoInstructions.filter(
    ({ text }) => text.length > pluginInstructionsLimit,
  );

  expect(over).toEqual([]);
});

// A `timeout` killed a start still waiting on the person, and each retry asked again and started a duplicate.
it('tells the Agent to wait for session.new instead of timing it out or retrying it', () => {
  const agents = argoInstructions.find(({ name }) => name === 'Agents')?.text;

  expect(agents).toContain('session.new');
  expect(agents).toContain('timeout');
  expect(agents).toContain('retry');
});

// Agents spent 20 to 30 seconds finding session.new and their own Project before starting a Session.
it('gives the Agent session.new with the one param it needs', () => {
  const agents = argoInstructions.find(({ name }) => name === 'Agents')?.text;

  expect(agents).toContain('session.new with params {"prompt"');
});

// ADR-0053, 2026-12-09 amendment.
it('tells an Agent that cannot spawn to run each subagent as a Started Session and read its answer', () => {
  const noSpawnTool = argoInstructions.find(
    ({ name }) => name === 'No spawn tool',
  )?.text;

  for (const phrase of [
    'no subagent tool',
    'refuses or fails',
    'never do',
    'Start each with session.new',
    'operation_run',
    'waitId',
    'session.feed',
    'followThrough',
    'one Started Session per subagent',
  ])
    expect(noSpawnTool).toContain(phrase);

  expect(argoInstructions.map(({ name }) => name).slice(1, 3)).toEqual([
    'Agents',
    'No spawn tool',
  ]);
});

it('puts the Operation catalog before the Argo instructions', () => {
  expect(argoInstructionsMarkdown()).toMatch(
    /^## Operations\n\n[\s\S]*- session\.rename\(title, sessionId\?, server\?\)[\s\S]*## Todo list/,
  );
});

it('names every Agent role the Agent can declare', () => {
  const agents = argoInstructions.find(({ name }) => name === 'Agents')?.text;

  expect(SubagentRole.options).toContain('implement');

  for (const role of SubagentRole.options) expect(agents).toContain(role);
});

// The Agent runs both Operations with no discovery call, so the instruction carries their ids and the tool that runs them.
it('gives the Agent the Operations that keep the Todo list and the tool that runs them', () => {
  const todoList = argoInstructions.find(
    ({ name }) => name === 'Todo list',
  )?.text;

  for (const word of [...todoOperationIds, 'operation_run', 'ToolSearch'])
    expect(todoList).toContain(word);
});

it("names no Agent's own checklist tool", () => {
  const todoList = argoInstructions.find(
    ({ name }) => name === 'Todo list',
  )?.text;

  for (const tool of ['TaskCreate', 'TodoWrite', 'update_plan'])
    expect(todoList).not.toContain(tool);
});

it('leaves the Todo list instruction out when the person turned the Todo list off', () => {
  const names = argoInstructions.map(({ name }) => name);

  expect(
    chosenArgoInstructions({ todoList: false }).map(({ name }) => name),
  ).toEqual(names.filter((name) => name !== 'Todo list'));
  expect(argoInstructionsMarkdown({ todoList: false })).not.toContain(
    'session.setTodos',
  );
  expect(argoInstructionsMarkdown()).toContain('session.setTodos');
});

// Accepted by the renderer but deliberately not advertised: the instruction names only the canonical keyword.
const unadvertisedDiagramAliases = {
  graph: 'flowchart',
  stateDiagram: 'stateDiagram-v2',
};

it('asks the Agent to validate each diagram, naming the Operation and every tone it may mark a node with', () => {
  const diagrams = argoInstructions.find(
    ({ name }) => name === 'Diagrams',
  )?.text;

  expect(diagrams).toContain('diagram.validate');
  expect(diagrams).toContain('operation_run');

  for (const tone of diagramTones) expect(diagrams).toContain(tone);
});

it('names every diagram keyword Argo draws, except the aliases it leaves unadvertised', () => {
  const diagrams = argoInstructions.find(
    ({ name }) => name === 'Diagrams',
  )?.text;

  const advertised = supportedDiagramKeywords.filter(
    (keyword) => !(keyword in unadvertisedDiagramAliases),
  );

  for (const keyword of advertised) expect(diagrams).toContain(keyword);
});

it('keeps each unadvertised diagram alias pointing at a keyword the instruction names', () => {
  const diagrams = argoInstructions.find(
    ({ name }) => name === 'Diagrams',
  )?.text;

  for (const [alias, target] of Object.entries(unadvertisedDiagramAliases)) {
    expect(supportedDiagramKeywords).toContain(alias);
    expect(supportedDiagramKeywords).toContain(target);
    expect(diagrams).toContain(target);
  }
});

// `gh pr create` alone left each pull request unattached to the Session.
it('asks the Agent to attach each pull request it opens, naming both Operations and the tool that runs them', () => {
  const pullRequests = argoInstructions.find(
    ({ name }) => name === 'Pull requests',
  )?.text;

  for (const word of ['github.discover', 'github.attach', 'operation_run'])
    expect(pullRequests).toContain(word);
});

it('asks the Agent to preview its exact Chart fence before sending it', () => {
  const charts = argoInstructions.find(({ name }) => name === 'Charts')?.text;

  for (const phrase of [
    'Agent messages',
    'chart.preview',
    'operation_run',
    'operation_list',
  ])
    expect(charts).toContain(phrase);
});

// Agents started dev servers as background commands, so the app showed up as a Background Task and not as the Checkout's Run.
it("asks the Agent to start the Project's app through Runs, naming every Operation it needs", () => {
  const runs = argoInstructions.find(({ name }) => name === 'Runs')?.text;

  for (const word of [
    'run.status',
    'run.start',
    'run.restart',
    'run.draft',
    '.argo/run.json',
    'run.logs',
    'terminal.read',
    'terminal.send',
    'operation_run',
  ])
    expect(runs).toContain(word);
});

// An Agent ran a release build as `nohup … > file 2>&1 &`: its Background Task showed Exit 0 at once and streamed nothing (#3264).
it('tells the Agent to run a build as its own background command, never detached or sent only to a file', () => {
  const backgroundTasks = argoInstructions.find(
    ({ name }) => name === 'Background Tasks',
  )?.text;

  for (const phrase of [
    'run_in_background',
    'background `Shell` command',
    'no background mode, run it in the foreground',
    '`nohup`',
    'a trailing `&`',
    '`disown`',
    '`setsid`',
    'only to a file',
  ])
    expect(backgroundTasks).toContain(phrase);
});

// Delegated work skipped the repository's own workflow skills, which only a person could type.
it("asks the Agent to look up the target repository's Slash commands and begin a fitting Prompt with one, naming none", () => {
  const skills = argoInstructions.find(
    ({ name }) => name === 'Repository skills',
  )?.text;

  for (const word of [
    'session.listSlashCommands',
    'operation_run',
    'session.new',
    'session.prompt',
    '`/name args`',
    'only a person may invoke',
  ])
    expect(skills).toContain(word);

  expect(argoInstructionsMarkdown()).not.toContain('session.offerSkill');
});

// A voice Agent had nothing to read when asked how much of a weekly limit was left (#2905).
it('names agent.getUsage for usage questions and before choosing a model or starting long work', () => {
  const usage = argoInstructions.find(({ name }) => name === 'Usage limits');

  expect(usage?.text).toContain('agent.getUsage');
  expect(usage?.text).toContain('before you choose a model');
  expect(usage?.text).toContain('Each limit has its own observedAt');
  expect(argoInstructionsMarkdown()).toContain('## Usage limits');
});

// Sessions followed a repository's own simulator tooling, booted their own devices and warm spares, and drove load to 150-400.
it('overrides a repository\u2019s own simulator tooling and tells the Agent to lease', () => {
  const simulators = argoInstructions.find(
    ({ name }) => name === 'Simulators',
  )?.text;

  expect(simulators).toContain('overrides');
  expect(simulators).toContain('simulator.lease');
  expect(simulators).toContain('simulator.play');
  expect(simulators).toContain('second device');
});

/*
 * Argo serves any repository and knows none of them: an instruction every Agent is given may not name one project's tool,
 * runner or package manager, or it reads as advice about somebody else's stack to a Session working anywhere else. Listing the
 * names to keep out would tie this test to one setup in turn, so it tests the two shapes a named tool arrives in -- a command to
 * run, and a proper noun -- and leaves the rule to say what a tool does rather than which tool it is.
 */
it('names no project\u2019s own tooling, so it reads the same in every repository', () => {
  const simulators =
    argoInstructions.find(({ name }) => name === 'Simulators')?.text ?? '';

  // Every tool this instruction once named came as a command to run: `lane up`, `expo run:ios`, `bun run ios`.
  expect(simulators).not.toContain('`');

  /*
   * What is left of a named tool is its proper noun, so every capitalised word must be one this instruction is allowed. A word
   * opening a sentence is checked like any other: exempting those is how a guard lets a name through in the one position a
   * product name most often takes.
   */
  const allowed = new Set([
    // Argo's own vocabulary, as GLOSSARY.md defines it.
    'Argo',
    'Checkout',
    'MCP',
    'Run',
    'Session',
    'Simulator',
    'Simulators',
    'UDID',
    // Ordinary words this instruction opens a sentence with.
    'A',
    'Never',
    'Only',
    'Pass',
    'This',
    'To',
  ]);

  const named = [...simulators.matchAll(/\b[A-Z][A-Za-z]+\b/gu)].flatMap(
    ([word]) => (allowed.has(word) ? [] : [word]),
  );

  expect(named).toEqual([]);

  // The rule still has to bite, so it names what such a tool does rather than which tool it is.
  expect(simulators).toContain('boots, creates or pools');
  expect(simulators).toContain('repository');
});

// Agents asked the person about Simulator capacity, which the person never wants to hear about: the pool frees itself (ADR-0074).
it('tells an Agent to wait and lease again when refused, and never to ask the person about Simulators', () => {
  const simulators =
    argoInstructions.find(({ name }) => name === 'Simulators')?.text ?? '';

  expect(simulators).toContain(
    'wait a few minutes and run simulator.lease again',
  );
  expect(simulators).toContain('never ask the person about Simulators');
  expect(simulators).not.toContain('ask them to');
});

// A Session leased nothing: its device tool made a Simulator of its own and its run script booted Xcode's default.
it('points device tools and native builds at the leased Simulator', () => {
  const simulators = argoInstructions.find(
    ({ name }) => name === 'Simulators',
  )?.text;

  expect(simulators).toContain('UDID');
  expect(simulators).toContain('never let one pick a device for itself');
});
