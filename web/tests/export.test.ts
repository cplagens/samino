import { describe, expect, it } from 'vitest';
import type { Attachment } from '../src/lib/attachments';
import { attachmentPath, exportJournal } from '../src/lib/export';
import { setLang } from '../src/lib/i18n';
import { createEntry } from '../src/lib/model';
import { crc32, createZip } from '../src/lib/zip';

/** Reads the names and contents of a stored ZIP via its central directory. */
async function readZip(blob: Blob): Promise<Map<string, string>> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(buf.buffer);
  const end = buf.length - 22;
  expect(view.getUint32(end, true)).toBe(0x06054b50);
  const count = view.getUint16(end + 10, true);
  let p = view.getUint32(end + 16, true);
  const files = new Map<string, string>();
  for (let i = 0; i < count; i++) {
    expect(view.getUint32(p, true)).toBe(0x02014b50);
    const crc = view.getUint32(p + 16, true);
    const size = view.getUint32(p + 20, true);
    const nameLength = view.getUint16(p + 28, true);
    const local = view.getUint32(p + 42, true);
    const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nameLength));
    expect(view.getUint32(local, true)).toBe(0x04034b50);
    const start = local + 30 + view.getUint16(local + 26, true);
    const data = buf.subarray(start, start + size);
    expect(crc32(data)).toBe(crc);
    files.set(name, new TextDecoder().decode(data));
    p += 46 + nameLength;
  }
  return files;
}

async function* list(items: Attachment[]) {
  yield* items;
}

const file = (id: string, entryId: string, name: string, type: string, text: string, created: string): Attachment => {
  const data = new TextEncoder().encode(text).buffer as ArrayBuffer;
  return { id, entryId, name, type, size: data.byteLength, created, data };
};

describe('zip', () => {
  it('computes the standard CRC-32', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('writes a readable archive with UTF-8 names', async () => {
    const zip = createZip([
      { path: 'a.txt', data: new TextEncoder().encode('hallo') },
      { path: 'ordner/schön.md', data: new TextEncoder().encode('# Ü') },
    ]);
    const files = await readZip(zip);
    expect([...files]).toEqual([
      ['a.txt', 'hallo'],
      ['ordner/schön.md', '# Ü'],
    ]);
  });
});

describe('exportJournal', () => {
  setLang('en');
  const entry = createEntry({ title: 'Ausflug', body: 'Am See' });
  const other = createEntry({ body: 'Ohne Anhang' });

  it('is plain Markdown without attachments', async () => {
    const out = await exportJournal([entry, other], list([]), new Date(2026, 11, 13));
    expect(out.name).toBe('Samino-2026-12-13.md');
    expect(await out.text()).toContain('Am See');
  });

  it('is a ZIP with linked attachments, oldest first, skipping other entries', async () => {
    const photo = file('abcdef1234', entry.id, 'Mein See (1).jpg', 'image/jpeg', 'JPG', '2026-12-01T10:00:02Z');
    const pdf = file('fedcba9876', entry.id, 'plan.pdf', 'application/pdf', 'PDF', '2026-12-01T10:00:01Z');
    const orphan = file('0000000000', 'missing', 'x.txt', 'text/plain', 'X', '2026-12-01T10:00:00Z');
    const out = await exportJournal([entry, other], list([photo, pdf, orphan]), new Date(2026, 11, 13));
    expect(out.name).toBe('Samino-2026-12-13.zip');
    const files = await readZip(out);
    expect([...files.keys()]).toEqual([
      'Samino-2026-12-13.md',
      'attachments/fedcba98-plan.pdf',
      'attachments/abcdef12-Mein-See-1-.jpg',
    ]);
    const md = files.get('Samino-2026-12-13.md')!;
    expect(md).toContain('[plan.pdf](attachments/fedcba98-plan.pdf)\n![Mein See (1).jpg](attachments/abcdef12-Mein-See-1-.jpg)');
    expect(files.get('attachments/abcdef12-Mein-See-1-.jpg')).toBe('JPG');
  });

  it('makes safe paths', () => {
    expect(attachmentPath({ id: '12345678abc', name: '../a/b c?.txt' })).toBe('attachments/12345678-..-a-b-c-.txt');
    expect(attachmentPath({ id: '12345678abc', name: '///' })).toBe('attachments/12345678-file');
  });
});
