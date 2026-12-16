/**
 * Where a printed report lives once it is attached to a notice.
 *
 * Two implementations behind one interface, chosen by configuration: a private Supabase
 * bucket, because the deploy target is Vercel with Supabase and Vercel has no durable
 * filesystem; and a local directory, because this product is also sold to a lab that keeps
 * its own files, and because a test suite that needs a cloud bucket is a test suite nobody
 * runs.
 *
 * The rule both obey: a file is written once and never rewritten. If a key already exists
 * with different bytes, the write is refused rather than silently replacing the document
 * that was approved.
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, access } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export interface StoredFile {
  key: string;
  hash: string;
  bytes: number;
}

export interface Storage {
  put(key: string, bytes: Buffer): Promise<StoredFile>;
  get(key: string): Promise<Buffer>;
  exists(key: string): Promise<boolean>;
}

const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

/** A directory on this server. The default when nothing is configured. */
export class LocalStorage implements Storage {
  constructor(private root: string = process.env.STORAGE_DIR || '/var/lib/madar/lab-notices') {}

  private path(key: string) {
    // a key is a path segment we chose, never user input; refuse anything that escapes
    if (key.includes('..') || key.startsWith('/')) throw new Error('مفتاح ملف غير صالح');
    return join(this.root, key);
  }

  async put(key: string, bytes: Buffer): Promise<StoredFile> {
    const path = this.path(key);
    const hash = sha256(bytes);
    if (await this.exists(key)) {
      const current = await readFile(path);
      if (sha256(current) !== hash) throw new Error('الملف موجود ببايتات مختلفة — الملفات ما بتتكتبش مرتين');
      return { key, hash, bytes: bytes.length };
    }
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, bytes);
    return { key, hash, bytes: bytes.length };
  }

  async get(key: string): Promise<Buffer> {
    return readFile(this.path(key));
  }

  async exists(key: string): Promise<boolean> {
    try {
      await access(this.path(key));
      return true;
    } catch {
      return false;
    }
  }
}

/**
 * A private Supabase Storage bucket, over its REST API.
 *
 * No SDK: one PUT, one GET, and the service key never leaves the server. The bucket is
 * private, so a URL alone does not open a report — it is fetched with the key or not at all.
 */
export class SupabaseStorage implements Storage {
  private base: string;
  private bucket: string;
  private key: string;

  constructor(options?: { url?: string; serviceKey?: string; bucket?: string }) {
    this.base = (options?.url ?? process.env.SUPABASE_URL ?? '').replace(/\/$/, '');
    this.key = options?.serviceKey ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
    this.bucket = options?.bucket ?? process.env.SUPABASE_LAB_BUCKET ?? 'lab-reports';
    if (!this.base || !this.key) throw new Error('Supabase Storage محتاج SUPABASE_URL و SUPABASE_SERVICE_ROLE_KEY');
  }

  private url(key: string) {
    if (key.includes('..') || key.startsWith('/')) throw new Error('مفتاح ملف غير صالح');
    return `${this.base}/storage/v1/object/${this.bucket}/${encodeURIComponent(key)}`;
  }

  async put(key: string, bytes: Buffer): Promise<StoredFile> {
    const hash = sha256(bytes);
    if (await this.exists(key)) {
      const current = await this.get(key);
      if (sha256(current) !== hash) throw new Error('الملف موجود ببايتات مختلفة — الملفات ما بتتكتبش مرتين');
      return { key, hash, bytes: bytes.length };
    }
    const res = await fetch(this.url(key), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.key}`,
        'Content-Type': 'application/pdf',
        'x-upsert': 'false', // an existing object is never overwritten
      },
      body: new Uint8Array(bytes),
    });
    if (!res.ok) throw new Error(`رفع الملف فشل: ${res.status} ${await res.text().catch(() => '')}`);
    return { key, hash, bytes: bytes.length };
  }

  async get(key: string): Promise<Buffer> {
    const res = await fetch(this.url(key), { headers: { Authorization: `Bearer ${this.key}` } });
    if (!res.ok) throw new Error(`قراءة الملف فشلت: ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  }

  async exists(key: string): Promise<boolean> {
    const res = await fetch(this.url(key), { method: 'HEAD', headers: { Authorization: `Bearer ${this.key}` } });
    return res.ok;
  }
}

/** The storage this deployment uses: Supabase when it is configured, a local directory otherwise. */
export function storage(): Storage {
  return process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
    ? new SupabaseStorage()
    : new LocalStorage();
}
