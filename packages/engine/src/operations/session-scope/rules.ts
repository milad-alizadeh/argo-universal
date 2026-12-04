import { operations, type OperationId } from '@repo/contracts/operations';
import type { OperationCard } from '../../sessions';

// The Permission request card: the Operation's label, and its description.
export const operationCard = (id: OperationId): OperationCard => ({
  title: operations[id].label,
  description: operations[id].description,
});
