import { describe, expect, it } from 'vitest';
import { fetchMoved, newHome } from '../src/shared/moved';

describe('addresses that moved to OnCrumpet', () => {
  it('names the new home of the release feed, the build records and the profiles, and nothing else', () => {
    expect(newHome('https://api.github.com/repos/AndrewGBest/Longboard/releases/latest')).toBe(
      'https://api.github.com/repos/OnCrumpet/Crumpet-Browser/releases/latest',
    );
    expect(newHome('https://api.github.com/repos/AndrewGBest/Longboard/attestations/sha256:ab')).toBe(
      'https://api.github.com/repos/OnCrumpet/Crumpet-Browser/attestations/sha256:ab',
    );
    expect(
      newHome('https://raw.githubusercontent.com/AndrewGBest/Longboard-Profiles/main/profiles/a.com/profile.json'),
    ).toBe('https://raw.githubusercontent.com/OnCrumpet/Crumpet-Browser-Profiles/main/profiles/a.com/profile.json');
    for (const other of [
      'https://api.github.com/repos/AndrewGBest/Longboard-Web/releases/latest',
      'https://api.github.com/repos/AndrewGBest/LongboardX/releases',
      'https://raw.githubusercontent.com/AndrewGBest/Longboard-ProfilesX/main/index.json',
      'https://easylist.to/easylist/easylist.txt',
    ])
      expect(newHome(other), other).toBeNull();
  });

  it('asks the new home first and the old address when the new one fails', async () => {
    const asked: string[] = [];
    const notMovedYet = async (url: string): Promise<string> => {
      asked.push(url);
      if (url.includes('OnCrumpet')) throw new Error('404');
      return 'old';
    };
    expect(await fetchMoved('https://api.github.com/repos/AndrewGBest/Longboard/releases/latest', notMovedYet)).toBe(
      'old',
    );
    expect(asked).toEqual([
      'https://api.github.com/repos/OnCrumpet/Crumpet-Browser/releases/latest',
      'https://api.github.com/repos/AndrewGBest/Longboard/releases/latest',
    ]);

    asked.length = 0;
    const moved = async (url: string): Promise<string> => {
      asked.push(url);
      return url.includes('OnCrumpet') ? 'new' : 'old';
    };
    expect(await fetchMoved('https://api.github.com/repos/AndrewGBest/Longboard/releases/latest', moved)).toBe('new');
    expect(asked).toHaveLength(1);

    // Neither there: the old address's failure is the one told.
    const gone = async (url: string): Promise<string> => {
      throw new Error(url.includes('OnCrumpet') ? 'new failed' : 'old failed');
    };
    await expect(
      fetchMoved('https://api.github.com/repos/AndrewGBest/Longboard/releases/latest', gone),
    ).rejects.toThrow('old failed');
    // An address that did not move is asked once, as it is.
    asked.length = 0;
    await fetchMoved('https://easylist.to/easylist/easylist.txt', moved);
    expect(asked).toEqual(['https://easylist.to/easylist/easylist.txt']);
  });
});
