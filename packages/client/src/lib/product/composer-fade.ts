export interface ComposerFade {
  // How far above the Feed's bottom edge the fade ends.
  inset: number;
  depth: number;
  gradual?: boolean;
}

interface ComposerFadeInput {
  // A phone's Composer, as against a wide window's.
  phone: boolean;
  // How far above the Feed's bottom edge the Composer's top lies.
  composerTop: number;
  // How far above the Feed's bottom edge the Composer card's own top lies, below any pills and trays.
  cardTop: number;
  // How deep the Feed fades where nothing else says.
  depth: number;
  // The fade a Conversation's Session or the measured glass card asks for.
  sessionFade: ComposerFade | undefined;
}

// Fades the Feed out from the Composer card's top down: below that band it is hidden, above the Composer nothing fades.
function behindComposer(
  depth: number,
  composerTop: number,
  gradual: boolean | undefined,
): ComposerFade {
  const band = Math.min(depth, composerTop);

  return { inset: composerTop - band, depth: band, gradual };
}

/*
 * As on a wide window, a phone's Feed fades out behind the Composer only: the rows above it, Jump to latest and the
 * Composer's own controls stay clear of the fade. A phone takes only the depth of a Session's fade: its band always
 * starts at the card's top, below its pills and trays.
 */
export function composerFade({
  phone,
  composerTop,
  cardTop,
  depth,
  sessionFade,
}: ComposerFadeInput): ComposerFade {
  if (!phone) return sessionFade ?? { inset: composerTop, depth };

  return behindComposer(
    sessionFade?.depth ?? depth,
    cardTop,
    sessionFade?.gradual,
  );
}
