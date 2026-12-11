// The desktop's message bus (D-Bus), as much of its wire format as Crumpet Browser
// needs to ask a keyring one question and hand it one answer
// (main/keyring-unlock.ts). Pure, so it is unit-tested: values in, bytes out,
// and back. Little-endian only, which is what Crumpet Browser writes and what a bus
// on the same machine answers in on every machine Crumpet Browser runs on; a
// big-endian message is refused, not misread.
//
// The format is the public one (D-Bus Specification, "Message Protocol").

/** A value as it goes on the bus. Which JavaScript value fits which type letter is in `marshal`. */
export type BusValue = string | number | boolean | bigint | Uint8Array | BusValue[] | { sig: string; value: BusValue };

const ALIGN: Record<string, number> = {
  y: 1,
  b: 4,
  n: 2,
  q: 2,
  i: 4,
  u: 4,
  x: 8,
  t: 8,
  d: 8,
  s: 4,
  o: 4,
  g: 1,
  a: 4,
  '(': 8,
  '{': 8,
  v: 1,
};

/** Splits a signature into its complete types: "sa{sv}(oay)" is ["s", "a{sv}", "(oay)"]. Throws on one that is not well formed. */
export function splitSignature(sig: string): string[] {
  const out: string[] = [];
  let i = 0;
  const one = (): number => {
    const c = sig[i];
    if (c === undefined) throw new Error('signature ends early');
    if (c === 'a') {
      i++;
      return one();
    }
    if (c === '(' || c === '{') {
      const close = c === '(' ? ')' : '}';
      i++;
      while (sig[i] !== close) one();
      i++;
      return i;
    }
    if (!(c in ALIGN)) throw new Error(`unknown type "${c}"`);
    i++;
    return i;
  };
  while (i < sig.length) {
    const from = i;
    one();
    out.push(sig.slice(from, i));
  }
  return out;
}

class Writer {
  private parts: Buffer[] = [];
  length = 0;
  pad(to: number): void {
    const gap = (to - (this.length % to)) % to;
    if (gap) this.raw(Buffer.alloc(gap));
  }
  raw(b: Buffer): void {
    this.parts.push(b);
    this.length += b.length;
  }
  done(): Buffer {
    return Buffer.concat(this.parts);
  }
}

function write(w: Writer, type: string, value: BusValue): void {
  const c = type[0] ?? '';
  w.pad(ALIGN[c] ?? 1);
  const num = (bytes: number, put: (b: Buffer) => void): void => {
    const b = Buffer.alloc(bytes);
    put(b);
    w.raw(b);
  };
  switch (c) {
    case 'y':
      return num(1, (b) => b.writeUInt8(Number(value)));
    case 'b':
      return num(4, (b) => b.writeUInt32LE(value ? 1 : 0));
    case 'n':
      return num(2, (b) => b.writeInt16LE(Number(value)));
    case 'q':
      return num(2, (b) => b.writeUInt16LE(Number(value)));
    case 'i':
      return num(4, (b) => b.writeInt32LE(Number(value)));
    case 'u':
      return num(4, (b) => b.writeUInt32LE(Number(value)));
    case 'x':
      return num(8, (b) => b.writeBigInt64LE(BigInt(value as number | bigint)));
    case 't':
      return num(8, (b) => b.writeBigUInt64LE(BigInt(value as number | bigint)));
    case 'd':
      return num(8, (b) => b.writeDoubleLE(Number(value)));
    case 's':
    case 'o': {
      const text = Buffer.from(typeof value === 'string' ? value : '', 'utf8');
      num(4, (b) => b.writeUInt32LE(text.length));
      w.raw(text);
      return w.raw(Buffer.alloc(1));
    }
    case 'g': {
      const text = Buffer.from(typeof value === 'string' ? value : '', 'latin1');
      num(1, (b) => b.writeUInt8(text.length));
      w.raw(text);
      return w.raw(Buffer.alloc(1));
    }
    case 'a': {
      const item = type.slice(1);
      // The length is of the items alone, without the padding before the first: written once they are.
      const length = Buffer.alloc(4);
      w.raw(length);
      w.pad(ALIGN[item[0] ?? ''] ?? 1);
      const start = w.length;
      if (item === 'y' && value instanceof Uint8Array) w.raw(Buffer.from(value));
      else for (const v of value as BusValue[]) write(w, item, v);
      length.writeUInt32LE(w.length - start);
      return;
    }
    case '(':
    case '{': {
      const fields = splitSignature(type.slice(1, -1));
      const values = value as BusValue[];
      fields.forEach((f, n) => write(w, f, values[n] as BusValue));
      return;
    }
    case 'v': {
      const v = value as { sig: string; value: BusValue };
      write(w, 'g', v.sig);
      return write(w, v.sig, v.value);
    }
    default:
      throw new Error(`unknown type "${c}"`);
  }
}

/** The bytes of `values` laid out by `signature`, as a message body starting at `offset` bytes into a message. */
export function marshal(signature: string, values: BusValue[], offset = 0): Buffer {
  const w = new Writer();
  w.length = offset;
  splitSignature(signature).forEach((type, n) => write(w, type, values[n] as BusValue));
  return w.done();
}

class Reader {
  constructor(
    private readonly buf: Buffer,
    public at: number,
  ) {}
  pad(to: number): void {
    this.at += (to - (this.at % to)) % to;
  }
  take(n: number): Buffer {
    if (this.at + n > this.buf.length) throw new Error('message ends early');
    const b = this.buf.subarray(this.at, this.at + n);
    this.at += n;
    return b;
  }
}

function read(r: Reader, type: string): BusValue {
  const c = type[0] ?? '';
  r.pad(ALIGN[c] ?? 1);
  switch (c) {
    case 'y':
      return r.take(1).readUInt8();
    case 'b':
      return r.take(4).readUInt32LE() !== 0;
    case 'n':
      return r.take(2).readInt16LE();
    case 'q':
      return r.take(2).readUInt16LE();
    case 'i':
      return r.take(4).readInt32LE();
    case 'u':
      return r.take(4).readUInt32LE();
    case 'x':
      return r.take(8).readBigInt64LE();
    case 't':
      return r.take(8).readBigUInt64LE();
    case 'd':
      return r.take(8).readDoubleLE();
    case 's':
    case 'o': {
      const text = r.take(r.take(4).readUInt32LE()).toString('utf8');
      r.take(1);
      return text;
    }
    case 'g': {
      const text = r.take(r.take(1).readUInt8()).toString('latin1');
      r.take(1);
      return text;
    }
    case 'a': {
      const item = type.slice(1);
      const length = r.take(4).readUInt32LE();
      r.pad(ALIGN[item[0] ?? ''] ?? 1);
      const end = r.at + length;
      if (item === 'y') return new Uint8Array(r.take(length));
      const out: BusValue[] = [];
      while (r.at < end) out.push(read(r, item));
      return out;
    }
    case '(':
    case '{':
      return splitSignature(type.slice(1, -1)).map((f) => read(r, f));
    case 'v': {
      const sig = read(r, 'g') as string;
      const types = splitSignature(sig);
      if (types.length !== 1) throw new Error('a variant holds one value');
      return { sig, value: read(r, sig) };
    }
    default:
      throw new Error(`unknown type "${c}"`);
  }
}

/** The values in `buf` laid out by `signature`, starting `offset` bytes into the message. */
export function unmarshal(signature: string, buf: Buffer, offset = 0): BusValue[] {
  const r = new Reader(buf, offset);
  return splitSignature(signature).map((type) => read(r, type));
}

/** A call to make: who, what, and with which values. */
export interface BusCall {
  destination: string;
  path: string;
  iface: string;
  member: string;
  signature?: string | undefined;
  body?: BusValue[] | undefined;
  /** True for a call the other side never answers. */
  noReply?: boolean;
}

const HEADER = 'yyyyuua(yv)';
const FIELD = { path: 1, iface: 2, member: 3, errorName: 4, replySerial: 5, destination: 6, signature: 8 } as const;

/** One whole message for `call`, numbered `serial`. */
export function callMessage(call: BusCall, serial: number): Buffer {
  const fields: BusValue[] = [
    [FIELD.path, { sig: 'o', value: call.path }],
    [FIELD.destination, { sig: 's', value: call.destination }],
    [FIELD.iface, { sig: 's', value: call.iface }],
    [FIELD.member, { sig: 's', value: call.member }],
  ];
  if (call.signature) fields.push([FIELD.signature, { sig: 'g', value: call.signature }]);
  const body = call.signature ? marshal(call.signature, call.body ?? []) : Buffer.alloc(0);
  // 'l': little-endian. 1: a method call. Flags: 1 means no reply is wanted. 1: the protocol's version.
  const head = marshal(HEADER, ['l'.charCodeAt(0), 1, call.noReply ? 1 : 0, 1, body.length, serial, fields]);
  return Buffer.concat([head, Buffer.alloc((8 - (head.length % 8)) % 8), body]);
}

/** A message as it came off the bus. */
export interface BusMessage {
  /** 1 a call, 2 an answer, 3 an error, 4 a signal. */
  type: number;
  replyTo: number | null;
  errorName: string | null;
  body: BusValue[];
}

/**
 * Takes one whole message off the front of `buf`. Null when `buf` does not
 * hold a whole one yet; `used` says how many bytes the message took.
 */
export function readMessage(buf: Buffer): { message: BusMessage; used: number } | null {
  if (buf.length < 16) return null;
  if (buf[0] !== 'l'.charCodeAt(0)) throw new Error('not a little-endian message');
  const bodyLength = buf.readUInt32LE(4);
  const fieldsLength = buf.readUInt32LE(12);
  const headEnd = 16 + fieldsLength;
  const bodyAt = headEnd + ((8 - (headEnd % 8)) % 8);
  // Nothing a keyring says is this long; a length like this is not a message.
  if (bodyLength > 16 * 1024 * 1024 || fieldsLength > 1024 * 1024) throw new Error('message too long');
  if (buf.length < bodyAt + bodyLength) return null;
  const head = unmarshal(HEADER, buf.subarray(0, headEnd));
  const fields = new Map<number, BusValue>();
  for (const f of head[6] as BusValue[][]) fields.set(f[0] as number, (f[1] as { value: BusValue }).value);
  const signature = (fields.get(FIELD.signature) as string | undefined) ?? '';
  return {
    message: {
      type: head[1] as number,
      replyTo: (fields.get(FIELD.replySerial) as number | undefined) ?? null,
      errorName: (fields.get(FIELD.errorName) as string | undefined) ?? null,
      body: signature ? unmarshal(signature, buf.subarray(0, bodyAt + bodyLength), bodyAt) : [],
    },
    used: bodyAt + bodyLength,
  };
}

/**
 * Where the session's bus listens, from the environment: the socket's path,
 * with a leading NUL for one in the abstract namespace. Null when the
 * environment names no socket Crumpet Browser can use.
 */
export function busSocket(env: { DBUS_SESSION_BUS_ADDRESS?: string; XDG_RUNTIME_DIR?: string }): string | null {
  for (const address of (env.DBUS_SESSION_BUS_ADDRESS ?? '').split(';')) {
    if (!address.startsWith('unix:')) continue;
    const keys = new Map(
      address
        .slice(5)
        .split(',')
        .map((pair) => {
          const at = pair.indexOf('=');
          return [pair.slice(0, at), decodeURIComponent(pair.slice(at + 1))] as const;
        }),
    );
    const path = keys.get('path');
    if (path) return path;
    const abstract = keys.get('abstract');
    if (abstract) return `\0${abstract}`;
  }
  return env.XDG_RUNTIME_DIR ? `${env.XDG_RUNTIME_DIR}/bus` : null;
}
