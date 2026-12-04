import { describe, expect, it } from 'vitest';

import { busSocket, callMessage, marshal, readMessage, splitSignature, unmarshal } from '../src/shared/dbus-wire';

describe('the message bus wire format', () => {
  it('splits a signature into whole types', () => {
    expect(splitSignature('sa{sv}(oayays)ay')).toEqual(['s', 'a{sv}', '(oayays)', 'ay']);
    expect(splitSignature('')).toEqual([]);
    expect(() => splitSignature('a')).toThrow();
    expect(() => splitSignature('z')).toThrow();
  });

  it('lays out the example every description of the format uses', () => {
    // A string then a 32-bit number: length, text, NUL, padding to four, number.
    expect([...marshal('su', ['foo', 7])]).toEqual([3, 0, 0, 0, 0x66, 0x6f, 0x6f, 0, 7, 0, 0, 0]);
    // An array of 64-bit numbers: its length does not count the padding before the first.
    expect([...marshal('ax', [[5n]])]).toEqual([8, 0, 0, 0, 0, 0, 0, 0, 5, 0, 0, 0, 0, 0, 0, 0]);
    expect([...marshal('ay', [new Uint8Array([1, 2, 3])])]).toEqual([3, 0, 0, 0, 1, 2, 3]);
    expect([...marshal('b', [true])]).toEqual([1, 0, 0, 0]);
  });

  it('reads back what it wrote, whatever the shape', () => {
    const cases: Array<[string, unknown[]]> = [
      ['sayi', ['kdewallet', new Uint8Array(56).fill(9), 0]],
      [
        'a{sv}(oayays)',
        [[['label', { sig: 's', value: 'Login' }]], ['/s/1', new Uint8Array(0), new Uint8Array([97]), 'text/plain']],
      ],
      ['ybnqiuxtd', [200, false, -2, 65000, -70000, 4000000000, -5n, 6n, 1.5]],
      [
        'asao',
        [
          ['a', 'bb', ''],
          ['/', '/x/y'],
        ],
      ],
      ['v', [{ sig: 'b', value: true }]],
      [
        'a(yv)',
        [
          [
            [1, { sig: 'o', value: '/p' }],
            [8, { sig: 'g', value: 'su' }],
          ],
        ],
      ],
    ];
    for (const [sig, values] of cases) {
      for (const offset of [0, 1, 5]) {
        const bytes = Buffer.concat([Buffer.alloc(offset), marshal(sig, values as never, offset)]);
        expect(unmarshal(sig, bytes, offset)).toEqual(values);
      }
    }
  });

  it('makes a whole call and reads a whole answer', () => {
    const call = callMessage(
      {
        destination: 'org.example',
        path: '/a/b',
        iface: 'org.example.I',
        member: 'Do',
        signature: 'sb',
        body: ['x', true],
      },
      7,
    );
    // A call is read back as a call: what was written is a well-formed message.
    const back = readMessage(call);
    expect(back?.used).toBe(call.length);
    expect(back?.message.type).toBe(1);
    expect(back?.message.body).toEqual(['x', true]);
    // Half a message is not a message yet.
    expect(readMessage(call.subarray(0, call.length - 1))).toBeNull();
    expect(readMessage(call.subarray(0, 10))).toBeNull();
    // Two in a row: the first is taken and says where the second starts.
    expect(readMessage(Buffer.concat([call, call]))?.used).toBe(call.length);
    const quiet = callMessage({ destination: 'd', path: '/', iface: 'i', member: 'm', noReply: true }, 1);
    expect(quiet[2]).toBe(1);
    expect(readMessage(quiet)?.message.body).toEqual([]);
  });

  it('refuses what is not a message', () => {
    const big = Buffer.alloc(16);
    big[0] = 'B'.charCodeAt(0);
    expect(() => readMessage(big)).toThrow();
    const long = Buffer.alloc(16);
    long[0] = 'l'.charCodeAt(0);
    long.writeUInt32LE(0xffffffff, 4);
    expect(() => readMessage(long)).toThrow();
    expect(() => unmarshal('s', Buffer.from([9, 0, 0, 0, 1]))).toThrow();
  });

  it('finds the bus from the environment', () => {
    expect(busSocket({ DBUS_SESSION_BUS_ADDRESS: 'unix:path=/run/user/1000/bus' })).toBe('/run/user/1000/bus');
    expect(busSocket({ DBUS_SESSION_BUS_ADDRESS: 'unix:path=/tmp/a%20b,guid=12' })).toBe('/tmp/a b');
    expect(busSocket({ DBUS_SESSION_BUS_ADDRESS: 'tcp:host=x;unix:abstract=/tmp/dbus-1,guid=2' })).toBe(
      '\0/tmp/dbus-1',
    );
    expect(busSocket({ XDG_RUNTIME_DIR: '/run/user/7' })).toBe('/run/user/7/bus');
    expect(busSocket({})).toBeNull();
  });
});
