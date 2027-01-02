import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cachedPreview, clearPreviewCache, runFileAction, type FileApi } from '../renderer/src/components/files/fileActions';
import { fileDate, fileSender, parseCsvPreview, shortSender } from '../renderer/src/components/files/fileDisplay';
import {
  groupShelfFiles, SHELF_BROWSER_LIMIT, SHELF_FILE_LIMIT, SHELF_PREVIEW_BYTES, shelfFileType, shelfFileTypes, shelfLimit,
  shelfPartPlacement, shelfSender, type ShelfFile,
} from '../shared/attachmentShelf';
import { parseSearchQuery } from '../shared/search';

const file = (overrides: Partial<ShelfFile> = {}): ShelfFile => ({
  id: 'part', accountId: 'me@example.com', threadId: 't', messageId: 'm', index: 0, senderName: 'John Mercer',
  senderEmail: 'john@example.com', receivedAt: '2027-01-20T10:00:00', filename: 'photo.jpg', mimeType: 'image/jpeg',
  sizeBytes: 1500, ...overrides,
});

describe('browsing files', () => {
  it('groups by period', () => {
    const now = new Date(2027, 0, 20, 12);
    const at = (receivedAt: string) => file({ receivedAt });
    const groups = groupShelfFiles([at('2027-01-20T09:00:00'), at('2027-01-20T08:00:00'), at('2027-01-19T23:00:00'),
      at('2027-01-16T10:00:00'), at('2027-01-01T10:00:00'), at('2026-10-01T10:00:00'), at('nope')], now);
    expect(groups.map(group => [group.period, group.files.length])).toEqual([
      ['Today', 2], ['Yesterday', 1], ['Past week', 1], ['Past month', 1], ['Earlier', 2],
    ]);
  });

  it('sorts files into types', () => {
    const of = (filename: string, mimeType = '') => ({ filename, mimeType });
    expect(shelfFileType(of('a.pdf'))).toBe('pdf');
    expect(shelfFileType(of('a.csv', 'text/csv'))).toBe('sheet');
    expect(shelfFileType(of('a.docx'))).toBe('document');
    expect(shelfFileType(of('a.bin'))).toBe('other');
    expect(shelfFileTypes([file(), file(of('a.pdf')), file()])).toEqual(['pdf', 'image']);
  });

  it('names the sender only when a sender search found one person', () => {
    expect(shelfSender([file(), file()], parseSearchQuery('from:john'))).toBe('John Mercer');
    expect(shelfSender([file()], parseSearchQuery('john'))).toBeNull();
    expect(shelfSender([file(), file({ senderEmail: 'johnny@example.com' })], parseSearchQuery('from:john'))).toBeNull();
  });

  it('bounds how many files a request collects', () => {
    expect([undefined, -1, 1.5, 100, 1e9].map(shelfLimit)).toEqual([SHELF_FILE_LIMIT, SHELF_FILE_LIMIT, SHELF_FILE_LIMIT, 100, SHELF_BROWSER_LIMIT]);
  });

  it('keeps ordinary pictures and small documents', () => {
    expect(shelfPartPlacement({ filename: 'chart.png', mimeType: 'image/png', sizeBytes: 3000 })).toBe('show');
    expect(shelfPartPlacement({ filename: 'notes.txt', mimeType: 'text/plain', sizeBytes: 10 })).toBe('show');
    expect(shelfPartPlacement({ filename: 'IMG_1.jpg', mimeType: 'image/jpeg', sizeBytes: 900_000, isInline: true })).toBe('show');
    expect(shelfPartPlacement({ filename: 'inline', mimeType: 'image/jpeg', sizeBytes: 900_000, isInline: true, contentId: 'x' })).toBe('hide');
  });

  it('describes files', () => {
    const now = new Date(2027, 0, 20, 12);
    expect(fileDate('2027-01-20T09:05:00', now)).toBe('Today, 09:05');
    expect(fileDate('2027-01-19T09:05:00', now)).toBe('Jan 19, 09:05');
    expect(fileSender(file({ senderEmail: 'ME@example.com' }))).toBe('You');
    expect(shortSender(file())).toBe('John');
    expect(shortSender(file({ senderName: 'The Daily Brief' }))).toBe('The Daily Brief');
  });

  it('reads CSV for display', () => {
    expect(parseCsvPreview('a,b\r\n"x, y","say ""hi"""\n')).toEqual([['a', 'b'], ['x, y', 'say "hi"']]);
    expect(parseCsvPreview('just text')).toBeNull();
    expect(parseCsvPreview('a,b\n'.repeat(50), 5)).toHaveLength(5);
  });
});

describe('file actions', () => {
  const part = (source: ShelfFile) => ({ id: source.id, attachmentId: 'att', filename: source.filename, mimeType: source.mimeType, sizeBytes: source.sizeBytes });
  const api = (source: ShelfFile, data = 'YWJj') => ({
    readShelfFile: vi.fn(async () => part(source)),
    fetchAttachmentData: vi.fn(async () => data),
    openAttachment: vi.fn(async () => ({ ok: true as const, filePath: '/tmp/x' })),
    downloadAttachment: vi.fn(async () => ({ ok: true as const, filePath: '/tmp/x' })),
  }) satisfies FileApi;
  beforeEach(clearPreviewCache);

  it('fetches a preview once the part is confirmed and remembers it', async () => {
    const fake = api(file());
    expect(await runFileAction(fake, file(), 'preview')).toEqual({ preview: { content: 'YWJj', truncated: false } });
    expect(fake.fetchAttachmentData).toHaveBeenCalledWith('me@example.com', 'm', 'att');
    expect(cachedPreview(file())?.content).toBe('YWJj');
    expect(cachedPreview(file({ sizeBytes: 9 }))).toBeUndefined();
  });

  it('does nothing for a changed part or an abandoned preview', async () => {
    const fake = api(file({ filename: 'other.jpg' }));
    expect((await runFileAction(fake, file(), 'open')).failed).toBe(true);
    expect(await runFileAction(fake, file(), 'preview', () => false)).toEqual({});
    expect(fake.openAttachment).not.toHaveBeenCalled();
    expect(fake.fetchAttachmentData).not.toHaveBeenCalled();
  });

  it('refuses unsafe and oversized content', async () => {
    const exe = file({ filename: 'a.exe', mimeType: 'application/x-msdownload' });
    const fake = api(exe);
    expect(await runFileAction(fake, exe, 'open')).toEqual({});
    expect(await runFileAction(fake, exe, 'preview')).toEqual({});
    expect(fake.readShelfFile).not.toHaveBeenCalled();
    const big = api(file(), 'a'.repeat(Math.ceil(SHELF_PREVIEW_BYTES / 3) * 4 + 4));
    expect((await runFileAction(big, file(), 'preview')).failed).toBe(true);
  });

  it('cuts long text and saves through the dialog', async () => {
    const text = file({ filename: 'a.txt', mimeType: 'text/plain', sizeBytes: 70_000 });
    const fake = api(text, Buffer.from('x'.repeat(70_000)).toString('base64url'));
    const { preview } = await runFileAction(fake, text, 'preview');
    expect(preview?.truncated).toBe(true);
    expect(preview?.content).toHaveLength(64_000);
    expect(await runFileAction(fake, text, 'save')).toEqual({ notice: 'File saved.' });
    expect(fake.downloadAttachment).toHaveBeenCalledWith('me@example.com', 'm', 'att', 'a.txt', { base64Data: undefined, saveAs: true });
  });
});
