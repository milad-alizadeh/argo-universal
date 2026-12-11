import { describe, expect, it } from 'vitest';
import { applicationMenu } from './application-menu';

function pasteAsPlainText(platform: NodeJS.Platform): string | undefined {
  const edit = applicationMenu(platform).find(
    (menu) => menu.role === 'editMenu',
  );

  const items = menuItems(edit);

  return items.find((item) => item.role === 'pasteAndMatchStyle')?.accelerator;
}

function menuItems(
  menu: ReturnType<typeof applicationMenu>[number] | undefined,
): Electron.MenuItemConstructorOptions[] {
  return Array.isArray(menu?.submenu) ? menu.submenu : [];
}

function viewMenuItems(): Electron.MenuItemConstructorOptions[] {
  return menuItems(
    applicationMenu('darwin').find((menu) => menu.role === 'viewMenu'),
  );
}

describe('application menu', () => {
  it.each<NodeJS.Platform>(['darwin', 'win32', 'linux'])(
    'binds Paste and Match Style to ⌘⇧V or Ctrl+Shift+V on %s',
    (platform) => {
      expect(pasteAsPlainText(platform)).toBe('CmdOrCtrl+Shift+V');
    },
  );

  it('ends with the Help menu, where macOS puts menu search', () => {
    expect(applicationMenu('darwin').at(-1)?.role).toBe('help');
  });

  it('has no page zoom items, which would grow the panels with the page', () => {
    const roles = viewMenuItems().map((item) => item.role);

    expect(roles).not.toContain('zoomIn');
    expect(roles).not.toContain('zoomOut');
    expect(roles).not.toContain('resetZoom');
  });

  it.each(['CmdOrCtrl+Plus', 'CmdOrCtrl+-', 'CmdOrCtrl+0'])(
    'binds the text size key %s to the View menu',
    (accelerator) => {
      const item = viewMenuItems().find(
        (entry) => entry.accelerator === accelerator,
      );

      expect(item).toBeDefined();
    },
  );
});
