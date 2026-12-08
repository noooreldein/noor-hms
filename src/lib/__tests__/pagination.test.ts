import { describe, expect, it } from 'vitest';
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, pageEnvelope, readPage } from '@/lib/api';

const req = (qs = '') => new Request(`http://clinic.local/api/patients${qs}`);

describe('readPage', () => {
  it('defaults to the first page at the default size', () => {
    const p = readPage(req());
    expect(p).toMatchObject({ page: 1, pageSize: DEFAULT_PAGE_SIZE, skip: 0, take: DEFAULT_PAGE_SIZE });
  });

  it('walks pages with skip = (page - 1) * pageSize', () => {
    expect(readPage(req('?page=3&pageSize=20'))).toMatchObject({ page: 3, pageSize: 20, skip: 40, take: 20 });
  });

  it('caps the page size so one request cannot pull the whole history', () => {
    const p = readPage(req(`?pageSize=${MAX_PAGE_SIZE * 10}`));
    expect(p.pageSize).toBe(MAX_PAGE_SIZE);
    expect(p.take).toBe(MAX_PAGE_SIZE);
  });

  it('falls back instead of trusting junk', () => {
    expect(readPage(req('?page=0&pageSize=0')).page).toBe(1);
    expect(readPage(req('?page=-4&pageSize=-9')).pageSize).toBe(DEFAULT_PAGE_SIZE);
    expect(readPage(req('?page=abc&pageSize=abc'))).toMatchObject({ page: 1, pageSize: DEFAULT_PAGE_SIZE });
    expect(readPage(req('?page=2.7&pageSize=10.9'))).toMatchObject({ page: 2, pageSize: 10, skip: 10 });
  });

  it('keeps a page past the end at its offset rather than silently returning page 1', () => {
    expect(readPage(req('?page=9&pageSize=10')).skip).toBe(80);
  });
});

describe('pageEnvelope', () => {
  const page = { page: 2, pageSize: 10, skip: 10, take: 10 };

  it('reports the total and whether more rows follow', () => {
    expect(pageEnvelope(new Array(10).fill(0), 25, page)).toMatchObject({ total: 25, page: 2, pageSize: 10, hasMore: true });
    expect(pageEnvelope(new Array(5).fill(0), 15, page).hasMore).toBe(false);
  });

  it('does not claim more rows when the page is short', () => {
    expect(pageEnvelope([1, 2, 3], 3, { page: 1, pageSize: 10, skip: 0, take: 10 }).hasMore).toBe(false);
  });

  it('handles an empty clinic', () => {
    expect(pageEnvelope([], 0, { page: 1, pageSize: 10, skip: 0, take: 10 })).toMatchObject({ total: 0, hasMore: false });
  });
});
