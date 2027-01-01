// A row the Conversation writes for what the person or the voice says; the Agent never writes one.
export const isTranscriptRow = ({
  sessionUpdate,
}: {
  sessionUpdate: string;
}): boolean =>
  sessionUpdate === 'person_transcript' || sessionUpdate === 'voice_transcript';
