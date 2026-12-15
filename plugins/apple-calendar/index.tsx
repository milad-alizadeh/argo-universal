import type { Argo } from '@argo/plugin-kit';
import { defineAccessPage } from './access-page';
import { registerOperations } from './operations';

export function register(argo: Argo): void {
  registerOperations(argo);
  defineAccessPage(argo);
}
