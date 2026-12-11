import type { TextSizeKey } from '@repo/contracts';
import { BrowserWindow, type MenuItemConstructorOptions } from 'electron';

// ⌘⇧V (Ctrl+Shift+V elsewhere) pastes plain text, as the Composer's rich text field expects.
const pasteAsPlainTextAccelerator = 'CmdOrCtrl+Shift+V';

/*
 * The page is never zoomed (ADR-0026): the text size keys tell the page to change its text, and panels keep their
 * widths. The key goes to the window the menu was used in; a window without a page to tell has nothing to change.
 */
function sendTextSizeKey(
  key: TextSizeKey,
): MenuItemConstructorOptions['click'] {
  return (_item, window): void => {
    if (window instanceof BrowserWindow) {
      window.webContents.send('text-size:key', key);
    }
  };
}

const textSizeItems: MenuItemConstructorOptions[] = [
  {
    label: 'Make Text Bigger',
    accelerator: 'CmdOrCtrl+Plus',
    click: sendTextSizeKey('larger'),
  },
  // Command-equals is the same key without Shift; it works without a visible item.
  {
    label: 'Make Text Bigger',
    accelerator: 'CmdOrCtrl+=',
    visible: false,
    acceleratorWorksWhenHidden: true,
    click: sendTextSizeKey('larger'),
  },
  {
    label: 'Make Text Smaller',
    accelerator: 'CmdOrCtrl+-',
    click: sendTextSizeKey('smaller'),
  },
  {
    label: 'Actual Size',
    accelerator: 'CmdOrCtrl+0',
    click: sendTextSizeKey('reset'),
  },
];

// Electron's View menu without its zoom items, which zoomed the whole page.
const viewMenu: MenuItemConstructorOptions = {
  role: 'viewMenu',
  submenu: [
    { role: 'reload' },
    { role: 'forceReload' },
    { role: 'toggleDevTools' },
    { type: 'separator' },
    ...textSizeItems,
    { type: 'separator' },
    { role: 'togglefullscreen' },
  ],
};

const speechMenu: MenuItemConstructorOptions = {
  label: 'Speech',
  submenu: [{ role: 'startSpeaking' }, { role: 'stopSpeaking' }],
};

const editCommands: MenuItemConstructorOptions[] = [
  { role: 'undo' },
  { role: 'redo' },
  { type: 'separator' },
  { role: 'cut' },
  { role: 'copy' },
  { role: 'paste' },
  { role: 'pasteAndMatchStyle', accelerator: pasteAsPlainTextAccelerator },
  { role: 'delete' },
  { role: 'selectAll' },
];

// Electron's own Edit menu, with Paste and Match Style on ⌘⇧V instead of its default ⌥⇧⌘V.
function editMenu(isMac: boolean): MenuItemConstructorOptions {
  const macOnly: MenuItemConstructorOptions[] = isMac
    ? [{ type: 'separator' }, speechMenu]
    : [];

  return { role: 'editMenu', submenu: [...editCommands, ...macOnly] };
}

// Electron's default menus, with the Edit menu above and an empty Help menu; macOS adds the app menu first.
export function applicationMenu(
  platform: NodeJS.Platform,
): MenuItemConstructorOptions[] {
  const isMac = platform === 'darwin';

  return [
    ...macAppMenu(isMac),
    { role: 'fileMenu' },
    editMenu(isMac),
    viewMenu,
    { role: 'windowMenu' },
    // On macOS the Help menu holds the menu search field.
    { role: 'help', submenu: [] },
  ];
}

function macAppMenu(isMac: boolean): MenuItemConstructorOptions[] {
  return isMac ? [{ role: 'appMenu' }] : [];
}
