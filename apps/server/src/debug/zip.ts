import * as NodeZlib from "node:zlib";

export interface ZipEntry {
  readonly name: string;
  readonly data: Uint8Array;
}

const DEFLATE = 8;
const VERSION = 20;
const UTF8_NAMES = 0x0800;

const dosTime = (at: Date) =>
  at.getHours() * 2048 + at.getMinutes() * 32 + Math.floor(at.getSeconds() / 2);

const dosDate = (at: Date) =>
  (Math.max(at.getFullYear(), 1980) - 1980) * 512 + (at.getMonth() + 1) * 32 + at.getDate();

interface Packed {
  readonly name: Uint8Array;
  readonly crc: number;
  readonly size: number;
  readonly packed: Uint8Array;
  readonly offset: number;
}

const localHeader = (entry: Packed, time: number, date: number) => {
  const header = Buffer.alloc(30);
  header.writeUInt32LE(0x04034b50, 0);
  header.writeUInt16LE(VERSION, 4);
  header.writeUInt16LE(UTF8_NAMES, 6);
  header.writeUInt16LE(DEFLATE, 8);
  header.writeUInt16LE(time, 10);
  header.writeUInt16LE(date, 12);
  header.writeUInt32LE(entry.crc, 14);
  header.writeUInt32LE(entry.packed.length, 18);
  header.writeUInt32LE(entry.size, 22);
  header.writeUInt16LE(entry.name.length, 26);
  header.writeUInt16LE(0, 28);
  return header;
};

const centralHeader = (entry: Packed, time: number, date: number) => {
  const header = Buffer.alloc(46);
  header.writeUInt32LE(0x02014b50, 0);
  header.writeUInt16LE(VERSION, 4);
  header.writeUInt16LE(VERSION, 6);
  header.writeUInt16LE(UTF8_NAMES, 8);
  header.writeUInt16LE(DEFLATE, 10);
  header.writeUInt16LE(time, 12);
  header.writeUInt16LE(date, 14);
  header.writeUInt32LE(entry.crc, 16);
  header.writeUInt32LE(entry.packed.length, 20);
  header.writeUInt32LE(entry.size, 24);
  header.writeUInt16LE(entry.name.length, 28);
  header.writeUInt32LE(entry.offset, 42);
  return header;
};

const endOfDirectory = (count: number, size: number, offset: number) => {
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(count, 8);
  end.writeUInt16LE(count, 10);
  end.writeUInt32LE(size, 12);
  end.writeUInt32LE(offset, 16);
  return end;
};

export const zip = (entries: ReadonlyArray<ZipEntry>, at: Date): Uint8Array => {
  const time = dosTime(at);
  const date = dosDate(at);
  const parts: Array<Uint8Array> = [];
  const packed: Array<Packed> = [];
  let offset = 0;
  for (const entry of entries) {
    const item: Packed = {
      name: Buffer.from(entry.name, "utf8"),
      crc: NodeZlib.crc32(entry.data),
      size: entry.data.length,
      packed: NodeZlib.deflateRawSync(entry.data),
      offset,
    };
    const header = localHeader(item, time, date);
    parts.push(header, item.name, item.packed);
    offset += header.length + item.name.length + item.packed.length;
    packed.push(item);
  }
  const directoryStart = offset;
  for (const item of packed) {
    const header = centralHeader(item, time, date);
    parts.push(header, item.name);
    offset += header.length + item.name.length;
  }
  parts.push(endOfDirectory(packed.length, offset - directoryStart, directoryStart));
  return Buffer.concat(parts);
};
