import { describe, expect, it } from 'vitest';
import { KEYRING_WAIT_MS, answeredWithin, passwordStoreSwitch, usesKeyring } from '../src/shared/keyring';
import { parseConfig } from '../src/shared/config';
import { changeSetting, resetSettings } from '../src/shared/settings';

describe("the desktop's keyring", () => {
  it('is left alone until passwords are kept, then used', () => {
    expect(usesKeyring(undefined, 0)).toBe(false);
    expect(usesKeyring(undefined, 2)).toBe(true);
  });

  it("follows the person's choice either way", () => {
    expect(usesKeyring(true, 0)).toBe(true);
    expect(usesKeyring(false, 3)).toBe(false);
  });

  it('gives the engine its fixed key unless the keyring is wanted', () => {
    const base = { platform: 'linux', given: false };
    expect(passwordStoreSwitch({ ...base, setting: undefined, keptPasswords: 0 })).toBe('basic');
    expect(passwordStoreSwitch({ ...base, setting: false, keptPasswords: 1 })).toBe('basic');
    expect(passwordStoreSwitch({ ...base, setting: undefined, keptPasswords: 1 })).toBeNull();
    expect(passwordStoreSwitch({ ...base, setting: true, keptPasswords: 0 })).toBeNull();
  });

  it('never overrides a store given on the command line, and sets none off Linux', () => {
    expect(passwordStoreSwitch({ platform: 'linux', given: true, setting: false, keptPasswords: 0 })).toBeNull();
    expect(passwordStoreSwitch({ platform: 'darwin', given: false, setting: false, keptPasswords: 0 })).toBeNull();
    expect(passwordStoreSwitch({ platform: 'win32', given: false, setting: undefined, keptPasswords: 0 })).toBeNull();
  });

  it('is a setting the file and the screen take as true or false, and "put every setting back" clears', () => {
    expect(parseConfig({ keyring: true }).config.keyring).toBe(true);
    expect(parseConfig({ keyring: false }).config.keyring).toBe(false);
    const bad = parseConfig({ keyring: 'yes' });
    expect(bad.config.keyring).toBeUndefined();
    expect(bad.problems).toContain('"keyring" must be true or false');
    expect(changeSetting({}, 'keyring', false)).toEqual({ keyring: false });
    expect(changeSetting({}, 'keyring', 'kwallet')).toBeNull();
    expect(resetSettings({ keyring: true, keys: {} })).toEqual({});
  });

  it("waits for the keyring's answer at start, but never for ever, and whatever the answer is", async () => {
    expect(await answeredWithin(Promise.resolve(true), 50)).toBe(true);
    // Cancel in the keyring's window, or no keyring at all: still an answer.
    expect(await answeredWithin(Promise.reject(new Error('no keyring')), 50)).toBe(true);
    expect(await answeredWithin(new Promise(() => undefined), 20)).toBe(false);
    expect(KEYRING_WAIT_MS).toBeGreaterThanOrEqual(60_000);
  });
});
