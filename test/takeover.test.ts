import { describe, expect, it } from 'vitest';
import { launcherFileName } from '../src/shared/apps';
import { formerLauncherFileName, mayTakeOver, staleFormerLauncher } from '../src/shared/takeover';

describe("taking over Longboard's settings folder", () => {
  const nobody = (): boolean => false;
  const everybody = (): boolean => true;
  it('is done when no browser holds the folder', () => {
    expect(mayTakeOver(null, 'tv', everybody)).toBe(true);
  });
  it('is done when the browser that held it is gone', () => {
    expect(mayTakeOver('tv-4321', 'tv', nobody)).toBe(true);
    expect(mayTakeOver('living-room-tv-4321', 'living-room-tv', (pid) => pid !== 4321)).toBe(true);
  });
  it('is not done while a Longboard is running from it', () => {
    expect(mayTakeOver('tv-4321', 'tv', (pid) => pid === 4321)).toBe(false);
  });
  it('is not done when it cannot be told: another machine, or a link that says something else', () => {
    expect(mayTakeOver('other-4321', 'tv', nobody)).toBe(false);
    for (const odd of ['', 'tv', 'tv-', '-12', 'tv-12x', 'tv-99999999999999'])
      expect(mayTakeOver(odd, 'tv', nobody)).toBe(false);
  });
});

describe("the entries Longboard left in the TV's app list", () => {
  it('are named after its id, not the one in use now', () => {
    expect(formerLauncherFileName('news')).toBe('io.github.andrewgbest.Longboard.app-news.desktop');
    expect(formerLauncherFileName('news')).not.toBe(launcherFileName('news'));
  });
  it('are dead once its folder was taken over, whatever started it', () => {
    expect(staleFormerLauncher('[Desktop Entry]\nExec=/home/a/Longboard-x86_64.AppImage --app=news\n')).toBe(true);
    expect(staleFormerLauncher('[Desktop Entry]\nExec="/opt/Long board/longboard" --app=news\n')).toBe(true);
    expect(staleFormerLauncher('[Desktop Entry]\nName=News\n')).toBe(true);
  });
  it("are left alone when a Flatpak Longboard's, which still has its own files, and when there are none", () => {
    expect(staleFormerLauncher('[Desktop Entry]\nExec=flatpak run io.github.andrewgbest.Longboard --app=news\n')).toBe(
      false,
    );
    expect(staleFormerLauncher(null)).toBe(false);
  });
});
