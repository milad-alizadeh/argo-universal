export {
  followsBaseBranch,
  type ChangesSelection,
  type Comparison,
} from './comparison';

export {
  listComparisonBranches,
  recentComparisonBranchLimit,
  type BranchesSelection,
  type ComparisonBranch,
} from './comparison-branches';

export { readFileDiff, type FileDiff } from './diff';

export {
  readChangedFiles,
  readChangesSummary,
  type ChangedFiles,
} from './files';

export type { ChangesPage } from './paging';

export type { CheckoutFile } from './parse';

export { hasUncommittedFiles } from './uncommitted';

export { readWorktree } from './status';

export {
  readCommittedFile,
  readFileVersions,
  type CommittedFile,
  type FileVersions,
} from './versions';
