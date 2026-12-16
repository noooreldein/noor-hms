/**
 * The storage seam.
 *
 * A report is written once. The test that matters is the second write of the same key with
 * different bytes: it must be refused, because that key is a document somebody approved.
 */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LocalStorage, storage } from '../storage';

const dir = mkdtempSync(join(tmpdir(), 'storage-'));

describe('local storage', () => {
  it('writes a file once and reports its hash and size', async () => {
    const s = new LocalStorage(dir);
    const bytes = Buffer.from('%PDF-1.4 report');
    const stored = await s.put('notice-1.pdf', bytes);
    expect(stored.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(stored.bytes).toBe(bytes.length);
    expect((await s.get('notice-1.pdf')).toString()).toBe('%PDF-1.4 report');
  });

  it('refuses to overwrite a key with different bytes', async () => {
    const s = new LocalStorage(dir);
    await s.put('notice-2.pdf', Buffer.from('approved bytes'));
    await expect(s.put('notice-2.pdf', Buffer.from('something else'))).rejects.toThrow(/بايتات مختلفة/);
    // and the approved bytes are still what is there
    expect((await s.get('notice-2.pdf')).toString()).toBe('approved bytes');
  });

  it('accepts the same bytes again, because that is not a rewrite', async () => {
    const s = new LocalStorage(dir);
    await s.put('notice-3.pdf', Buffer.from('same'));
    const again = await s.put('notice-3.pdf', Buffer.from('same'));
    expect(again.bytes).toBe(4);
  });

  it('refuses a key that tries to leave the directory', async () => {
    const s = new LocalStorage(dir);
    await expect(s.put('../escape.pdf', Buffer.from('x'))).rejects.toThrow(/مفتاح/);
  });

  it('falls back to the local directory when no bucket is configured', () => {
    expect(storage()).toBeInstanceOf(LocalStorage);
  });
});
