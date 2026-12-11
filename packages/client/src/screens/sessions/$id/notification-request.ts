interface RequestReference {
  requestId: string;
}

interface Requests {
  pendingPermission?: RequestReference | null;
  pendingElicitation?: RequestReference | null;
}

export function notificationRequestKind(
  snapshot: Requests | null,
  requestId: string | undefined,
): 'permission' | 'elicitation' | undefined {
  if (!requestId) return undefined;

  if (snapshot?.pendingPermission?.requestId === requestId) return 'permission';

  if (snapshot?.pendingElicitation?.requestId === requestId)
    return 'elicitation';

  return undefined;
}
