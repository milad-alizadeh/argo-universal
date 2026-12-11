import type { SimulatorSkin } from '@repo/contracts';
import { safeName, type Chrome, type ChromeInput } from './skin-chrome';

export interface Size {
  width: number;
  height: number;
}

// One piece of artwork, placed in points from the picture's top left. The Server stretches it to this box.
export interface Placement extends Size {
  file: string;
  x: number;
  y: number;
}

export interface SkinLayout extends Size {
  screen: SimulatorSkin['screen'];
  // Back to front.
  placements: Placement[];
}

type SizeOf = (file: string) => Size | undefined;

type Images = Chrome['images'];

interface Point {
  x: number;
  y: number;
}

interface Piece {
  file: string;
  size: Size;
}

const piece = (name: string | undefined, sizeOf: SizeOf): Piece | undefined => {
  const file = safeName(name);
  const size = file ? sizeOf(file) : undefined;

  return file && size ? { file, size } : undefined;
};

const at = (
  found: Piece,
  origin: Point,
  size: Size = found.size,
): Placement => ({
  file: found.file,
  ...origin,
  ...size,
});

// Where a side button goes: from the edge it is anchored to, and along that edge from its leading or trailing end.
function buttonSpot(
  input: ChromeInput,
  size: Size,
  whole: Size,
): Point | undefined {
  const offset = input.offsets?.normal;

  if (!offset || !input.anchor) return undefined;

  const trailingX = whole.width + offset.x - size.width;
  const trailingY = whole.height + offset.y - size.height;
  const leading = input.align === 'leading';

  switch (input.anchor) {
    case 'left':
      return { x: offset.x, y: leading ? offset.y : trailingY };
    case 'right':
      return { x: trailingX, y: leading ? offset.y : trailingY };
    case 'top':
      return { x: leading ? offset.x : trailingX, y: offset.y };
    case 'bottom':
      return { x: leading ? offset.x : trailingX, y: trailingY };
  }
}

function buttons(
  chrome: Chrome,
  { whole, sizeOf }: { whole: Size; sizeOf: SizeOf },
  onTop: boolean,
): Placement[] {
  return chrome.inputs.flatMap((input) => {
    const found = piece(input.image, sizeOf);
    const spot = found ? buttonSpot(input, found.size, whole) : undefined;

    return found && spot && input.onTop === onTop ? [at(found, spot)] : [];
  });
}

type Pieces = Record<
  'tl' | 'tr' | 'bl' | 'br' | 'top' | 'bottom' | 'left' | 'right',
  Piece
>;

interface Frame {
  body: Size;
  origin: Point;
}

function piecesOf(images: Images, sizeOf: SizeOf): Pieces | undefined {
  const found = {
    tl: piece(images.topLeft, sizeOf),
    tr: piece(images.topRight, sizeOf),
    bl: piece(images.bottomLeft, sizeOf),
    br: piece(images.bottomRight, sizeOf),
    top: piece(images.top, sizeOf),
    bottom: piece(images.bottom, sizeOf),
    left: piece(images.left, sizeOf),
    right: piece(images.right, sizeOf),
  };

  const { tl, tr, bl, br, top, bottom, left, right } = found;

  return tl && tr && bl && br && top && bottom && left && right
    ? { tl, tr, bl, br, top, bottom, left, right }
    : undefined;
}

// The four edges, stretched between the corners.
function edgePlacements(
  { tl, tr, bl, br, top, bottom, left, right }: Pieces,
  { body, origin: { x, y } }: Frame,
): Placement[] {
  return [
    at(
      top,
      { x: x + tl.size.width, y },
      {
        width: body.width - tl.size.width - tr.size.width,
        height: top.size.height,
      },
    ),
    at(
      bottom,
      { x: x + bl.size.width, y: y + body.height - bottom.size.height },
      {
        width: body.width - bl.size.width - br.size.width,
        height: bottom.size.height,
      },
    ),
    at(
      left,
      { x, y: y + tl.size.height },
      {
        width: left.size.width,
        height: body.height - tl.size.height - bl.size.height,
      },
    ),
    at(
      right,
      { x: x + body.width - right.size.width, y: y + tr.size.height },
      {
        width: right.size.width,
        height: body.height - tr.size.height - br.size.height,
      },
    ),
  ];
}

// The four corners, kept at their own size.
function cornerPlacements(
  { tl, tr, bl, br }: Pieces,
  { body, origin: { x, y } }: Frame,
): Placement[] {
  const farX = x + body.width;
  const farY = y + body.height;

  return [
    at(tl, { x, y }),
    at(tr, { x: farX - tr.size.width, y }),
    at(bl, { x, y: farY - bl.size.height }),
    at(br, { x: farX - br.size.width, y: farY - br.size.height }),
  ];
}

// The eight pieces round the screen: corners kept, edges stretched between them.
function slicedPlacements(
  images: Images,
  frame: Frame,
  sizeOf: SizeOf,
): Placement[] {
  const pieces = piecesOf(images, sizeOf);

  return pieces
    ? [...edgePlacements(pieces, frame), ...cornerPlacements(pieces, frame)]
    : [];
}

// The screen's inset in the body: centred in a composite, else the bezel the pieces are sized to.
const insetOf = (
  images: Images,
  { body, screen }: { body: Size; screen: Size },
  composite: boolean,
): Point =>
  composite
    ? {
        x: (body.width - screen.width) / 2,
        y: (body.height - screen.height) / 2,
      }
    : { x: images.sizing.leftWidth, y: images.sizing.topHeight };

const bodyOf = (images: Images, screen: Size): Size => ({
  width: screen.width + images.sizing.leftWidth + images.sizing.rightWidth,
  height: screen.height + images.sizing.topHeight + images.sizing.bottomHeight,
});

/*
 * Where every piece of a device's chrome goes, and where its screen sits. A chrome with a composite is that one picture
 * with the screen centred in it; the rest are nine pieces round the screen, their corners kept and their edges stretched.
 * The side buttons stand in the padding the chrome leaves outside the device.
 */
export function skinLayout(
  chrome: Chrome,
  screen: Size,
  sizeOf: SizeOf,
): SkinLayout | undefined {
  const { images } = chrome;
  const { devicePadding: pad } = images;
  const composite = piece(images.composite, sizeOf);
  const body = composite?.size ?? bodyOf(images, screen);
  const origin = { x: pad.left, y: pad.top };
  const inset = insetOf(images, { body, screen }, composite !== undefined);

  const whole = {
    width: body.width + pad.left + pad.right,
    height: body.height + pad.top + pad.bottom,
  };

  const bodyPieces = composite
    ? [at(composite, origin)]
    : slicedPlacements(images, { body, origin }, sizeOf);

  if (
    (images.composite && !composite) ||
    inset.x < 0 ||
    inset.y < 0 ||
    bodyPieces.length === 0
  )
    return undefined;

  return {
    ...whole,
    screen: {
      x: pad.left + inset.x,
      y: pad.top + inset.y,
      ...screen,
      cornerRadius: Math.max(
        0,
        (chrome.paths?.simpleOutsideBorder.cornerRadiusX ?? 0) -
          Math.min(inset.x, inset.y),
      ),
    },
    placements: [
      ...buttons(chrome, { whole, sizeOf }, false),
      ...bodyPieces,
      ...buttons(chrome, { whole, sizeOf }, true),
    ],
  };
}
