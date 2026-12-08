// Photos, video, audio and the shared screen: picking an image, the Audio transport's filled play and pause, speaker on and off, and a video that cannot load.
export const mediaSymbols = {
  camera: { sf: 'camera', material: 'photo_camera' },
  // Sharing this Device's screen with a Session, from the Composer's plus menu.
  'share-screen': { sf: 'rectangle.on.rectangle', material: 'screen_share' },
  'image-broken': {
    sf: 'photo.badge.exclamationmark',
    material: 'broken_image',
  },
  pause: { sf: 'pause.fill', material: 'pause' },
  photos: { sf: 'photo.on.rectangle', material: 'photo_library' },
  play: { sf: 'play.fill', material: 'play_arrow' },
  speaker: { sf: 'speaker.wave.2', material: 'volume_up' },
  'speaker-off': { sf: 'speaker.slash', material: 'volume_off' },
  // The filled square that stops a sound playing, such as the Speaker's test sound, drawn filled as play is.
  stop: { sf: 'stop.fill', material: 'stop' },
} as const;
