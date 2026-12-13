import { project } from '@repo/db/schema';
import { isNull } from 'drizzle-orm';

// A removed Project keeps its row for its archived Sessions; only a Project whose `removedAt` is null is listed or takes new work.
export const listedProject = isNull(project.removedAt);
