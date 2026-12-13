import { Surface } from '@repo/kit/primitives/layout/surface';
import { SessionRow } from '@repo/kit/primitives/lists/session-row';
import { SessionRowDrawingContext } from '@repo/kit/session-row-drawing';
import { type ReactElement, useContext } from 'react';
import { View } from 'react-native';
import { NoticeMessage } from './notice-message';

export interface ContinuedNoticeProps {
  // The Session a Handoff opened to continue this one.
  sessionId: string;
}

const title = 'Continued in a new Session';

/*
 * A Handoff's last row in the Session it continued: the new Session as the Sessions list draws it, read live, so it
 * shows its Agent and status; pressing it opens that Session. Where the App draws no Session rows, the Notice stands
 * alone.
 */
export function ContinuedNotice({
  sessionId,
}: ContinuedNoticeProps): ReactElement {
  const drawsRows = useContext(SessionRowDrawingContext) !== null;

  return (
    <View className="gap-2.5">
      <NoticeMessage severity="info" icon="arrow-right" title={title} />
      {drawsRows && (
        <View className="overflow-hidden rounded-2xl wide:max-w-content-wide">
          <Surface kind="card">
            <SessionRow sessionId={sessionId} />
          </Surface>
        </View>
      )}
    </View>
  );
}
