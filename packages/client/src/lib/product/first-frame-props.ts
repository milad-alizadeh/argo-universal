export interface FirstFrameProps {
  // Where the video is read from; only its start is read.
  uri: string;
  onLoad: (size: { width: number; height: number }) => void;
  onError: () => void;
}
