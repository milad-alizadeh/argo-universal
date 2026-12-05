import { createBdd } from 'playwright-bdd';
import { readAgent } from './agents';
import { openInTab, test } from './desktop-pairing';
import { expectScheduleChoices } from './schedule-context';
import { firstProjectId, seedSession } from './seed-session';

const { Then, When } = createBdd(test);

When(
  'I open a Session named {string} on the second Server',
  async ({ page, pairingTarget }, title: string) => {
    const httpUrl = `http://127.0.0.1:${pairingTarget.port}`;
    const projectId = await firstProjectId(page, httpUrl);
    const { id: agent } = await readAgent(page, httpUrl, 1);

    await seedSession(page, httpUrl, { projectId, agent, title });
    await openInTab(page, title, false);
  },
);

Then(
  'the form uses {string} and Agent {int} from the second Server',
  async ({ page, pairingTarget }, project: string, ordinal: number) => {
    const httpUrl = `http://127.0.0.1:${pairingTarget.port}`;
    const agent = await readAgent(page, httpUrl, ordinal);

    await expectScheduleChoices(page, project, agent.name);
  },
);
