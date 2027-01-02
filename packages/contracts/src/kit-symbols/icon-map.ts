import { fileSymbols } from '#kit-symbols/file-symbols';
import { formatSymbols } from '#kit-symbols/format-symbols';
import { gitSymbols } from '#kit-symbols/git-symbols';
import { listViewSymbols } from '#kit-symbols/list-view-symbols';
import { mediaSymbols } from '#kit-symbols/media-symbols';
import { settingsSymbols } from '#kit-symbols/settings-symbols';
import { statusSymbols } from '#kit-symbols/status-symbols';
import { subagentSymbols } from '#kit-symbols/subagent-symbols';
import { timeSymbols } from '#kit-symbols/time-symbols';

export const iconSymbols = {
  ...fileSymbols,
  ...formatSymbols,
  ...gitSymbols,
  ...listViewSymbols,
  ...mediaSymbols,
  ...settingsSymbols,
  ...statusSymbols,
  ...subagentSymbols,
  ...timeSymbols,
  activity: { sf: 'waveform.path.ecg', material: 'monitor_heart' },
  add: { sf: 'plus', material: 'add' },
  agent: { sf: 'custom.robot', material: 'smart_toy' },
  'all-issues': { sf: 'square.stack.3d.up', material: 'stacks' },
  'app-window': { sf: 'macwindow', material: 'web_asset' },
  archive: { sf: 'tray.and.arrow.down', material: 'archive' },
  archivebox: { sf: 'archivebox', material: 'archive' },
  'arrow-down': { sf: 'arrow.down', material: 'arrow_downward' },
  'arrow-left': { sf: 'arrow.left', material: 'arrow_back' },
  'arrow-right': { sf: 'arrow.right', material: 'arrow_forward' },
  'arrow-up': { sf: 'arrow.up', material: 'arrow_upward' },
  back: { sf: 'chevron.backward', material: 'arrow_back_ios_new' },
  atlas: {
    sf: 'point.3.connected.trianglepath.dotted',
    sfFilled: 'point.3.filled.connected.trianglepath.dotted',
    material: 'share',
  },
  attach: { sf: 'paperclip', material: 'attach_file' },
  'question-bubble': { sf: 'questionmark.bubble', material: 'help' },
  check: { sf: 'checkmark', material: 'check' },
  checklist: { sf: 'checklist', material: 'checklist' },
  'chevron-down': { sf: 'chevron.down', material: 'expand_more' },
  'chevron-left': { sf: 'chevron.left', material: 'chevron_left' },
  'chevron-right': { sf: 'chevron.right', material: 'chevron_right' },
  'chevron-up': { sf: 'chevron.up', material: 'expand_less' },
  'chevron-up-down': { sf: 'chevron.up.chevron.down', material: 'unfold_more' },
  clear: { sf: 'xmark.circle.fill', material: 'cancel' },
  close: { sf: 'xmark', material: 'close' },
  code: { sf: 'chevron.left.forwardslash.chevron.right', material: 'code' },
  'code-map': { sf: 'cube', material: 'deployed_code' },
  collapse: {
    sf: 'arrow.down.right.and.arrow.up.left',
    sfFilled: 'arrow.down.right.and.arrow.up.left.circle.fill',
    material: 'close_fullscreen',
  },
  compaction: {
    sf: 'arrow.down.and.line.horizontal.and.arrow.up',
    material: 'vertical_align_center',
  },
  computer: { sf: 'desktopcomputer', material: 'desktop_mac' },
  connection: { sf: 'wifi', material: 'wifi' },
  copy: { sf: 'doc.on.doc', material: 'content_copy' },
  unavailable: { sf: 'nosign', material: 'block' },
  delete: { sf: 'trash', material: 'delete' },
  diagram: { sf: 'flowchart', material: 'schema' },
  domains: { sf: 'circles.hexagongrid', material: 'workspaces' },
  edit: { sf: 'pencil', material: 'edit' },
  // How hard a model thinks: rising bars, apart from the Usage gauge.
  effort: { sf: 'cellularbars', material: 'signal_cellular_alt' },
  engine: { sf: 'gearshape.2', material: 'manufacturing' },
  expand: {
    sf: 'arrow.up.left.and.arrow.down.right',
    sfFilled: 'arrow.up.left.and.arrow.down.right.circle.fill',
    material: 'open_in_full',
  },
  explore: { sf: 'safari', material: 'explore' },
  'external-link': { sf: 'arrow.up.right.square', material: 'open_in_new' },
  'fast-mode': { sf: 'bolt', sfFilled: 'bolt.fill', material: 'bolt' },
  'filter-list': { sf: 'line.3.horizontal.decrease', material: 'filter_list' },
  filters: { sf: 'slider.horizontal.3', material: 'tune' },
  fit: { sf: 'viewfinder', material: 'fit_screen' },
  flag: { sf: 'flag', material: 'flag' },
  goal: { sf: 'target', material: 'target' },
  // A tracker's labels.
  tag: { sf: 'tag', material: 'label' },
  guide: { sf: 'text.book.closed', material: 'import_contacts' },
  // A device's Home button, which leaves its open app.
  home: { sf: 'house', material: 'home' },
  heart: { sf: 'heart', sfFilled: 'heart.fill', material: 'favorite' },
  hand: { sf: 'hand.raised', material: 'front_hand' },
  improve: { sf: 'lightbulb', material: 'lightbulb' },
  // A tablet, drawn beside `phone` in a device list.
  ipad: { sf: 'ipad', material: 'tablet' },
  issue: {
    sf: 'record.circle',
    material: 'adjust',
  },
  key: { sf: 'key', material: 'key_vertical' },
  keyboard: { sf: 'keyboard', material: 'keyboard' },
  maps: {
    sf: 'point.topleft.down.curvedto.point.bottomright.up',
    material: 'route',
  },
  'measure-area': { sf: 'square', material: 'crop_square' },
  'measure-height': { sf: 'arrow.up.and.down', material: 'height' },
  // A tool another MCP server serves.
  mcp: { sf: 'shippingbox', material: 'package_2' },
  menu: { sf: 'line.3.horizontal', material: 'menu' },
  message: {
    sf: 'bubble.left',
    sfFilled: 'bubble.left.fill',
    material: 'chat_bubble',
  },
  milestone: { sf: 'diamond', material: 'diamond' },
  mode: { sf: 'switch.2', material: 'toggle_on' },
  more: { sf: 'ellipsis', material: 'more_horiz' },
  'new-session': { sf: 'square.and.pencil', material: 'edit_square' },
  pair: { sf: 'qrcode', material: 'qr_code' },
  // Who an item is assigned to.
  person: { sf: 'person', material: 'person' },
  phone: { sf: 'iphone', material: 'smartphone' },
  'plan-mode': { sf: 'map', material: 'map' },
  // The power symbol: a circle broken at the top by a stroke, for a light or device switched on and off.
  power: { sf: 'power', material: 'power_settings_new' },
  private: { sf: 'lock', material: 'lock' },
  read: { sf: 'book', material: 'menu_book' },
  rename: { sf: 'pencil', material: 'edit' },
  grip: { svg: 'grip' },
  reorder: { sf: 'arrow.up.arrow.down', material: 'drag_indicator' },
  reply: { sf: 'arrowshape.turn.up.left', material: 'reply' },
  resource: { sf: 'square.dashed', material: 'select' },
  retry: { sf: 'arrow.clockwise', material: 'refresh' },
  return: { sf: 'return', material: 'keyboard_return' },
  rules: { sf: 'checkmark.shield', material: 'verified_user' },
  scan: { sf: 'qrcode.viewfinder', material: 'qr_code_scanner' },
  screens: { sf: 'display.2', material: 'screen_share' },
  search: { sf: 'magnifyingglass', material: 'search' },
  server: { sf: 'server.rack', material: 'dns' },
  sessions: {
    sf: 'bubble.left.and.bubble.right',
    sfFilled: 'bubble.left.and.bubble.right.fill',
    material: 'forum',
  },
  sparkle: { sf: 'sparkles', material: 'auto_awesome' },
  'state-machine': { sf: 'circle.hexagonpath', material: 'hub' },
  steer: { sf: 'arrow.turn.down.right', material: 'subdirectory_arrow_right' },
  subtract: { sf: 'minus', material: 'remove' },
  terminal: { sf: 'terminal', material: 'terminal' },
  thinking: { sf: 'brain', material: 'neurology' },
  tool: { sf: 'wrench.adjustable', material: 'build' },
  tours: { sf: 'signpost.right', material: 'signpost' },
  trace: { sf: 'figure.walk', material: 'footprint' },
  triage: { sf: 'tray', material: 'inbox' },
  undo: { sf: 'arrow.uturn.backward', material: 'undo' },
  usage: { sf: 'gauge.medium', material: 'speed' },
  'view-3d': { sf: 'cube.transparent', material: 'view_in_ar' },
  'voice-bars': { svg: 'voice-bars' },
  workflow: { svg: 'workflow' },
  voice: { sf: 'mic', sfFilled: 'mic.fill', material: 'mic' },
  'voice-off': { sf: 'mic.slash', material: 'mic_off' },
  web: { sf: 'globe', material: 'language' },
  'zoom-in': { sf: 'plus.magnifyingglass', material: 'zoom_in' },
  'zoom-out': { sf: 'minus.magnifyingglass', material: 'zoom_out' },
} as const;

export type IconName = keyof typeof iconSymbols;

export function isIconName(name: string): name is IconName {
  return Object.hasOwn(iconSymbols, name);
}

export const iconNames: readonly IconName[] =
  Object.keys(iconSymbols).filter(isIconName);
