import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FileStrip, STRIP_SEARCH_ROWS } from '../renderer/src/components/files/FileStrip';
import { FileBrowserList } from '../renderer/src/components/files/FileBrowserList';
import { formatFullDateTime } from '../shared/dateFormat';
import { FilePreview } from '../renderer/src/components/files/FilePreview';
import { SHELF_PREVIEW_BYTES, type ShelfFile } from '../shared/attachmentShelf';

function exampleFile(overrides: Partial<ShelfFile>): ShelfFile {
  return {
    id: 'part', accountId: 'work@example.com', threadId: 'conversation', messageId: 'message', index: 0,
    senderName: 'John', senderEmail: 'john@example.com', receivedAt: '2026-03-03T13:03:00Z',
    filename: 'photo.jpg', mimeType: 'image/jpeg', sizeBytes: 1500, ...overrides,
  };
}
const noop = () => undefined;

function render(overrides: Partial<ShelfFile>, autoLoad = false) {
  return renderToStaticMarkup(
    <FilePreview file={exampleFile(overrides)} subject="Invoice" onClose={noop} onSource={noop} autoLoad={autoLoad}
      position={{ index: 0, total: 3 }} onStep={noop} />,
  );
}

describe('attachment dates', () => {
  it('always shows the date and the time of the source message', () => {
    const first = exampleFile({ receivedAt: '2021-06-14T08:30:00' });
    const second = exampleFile({ messageId: 'earlier', receivedAt: '2021-05-10T18:12:00' });
    const html = renderToStaticMarkup(<FileStrip files={[first, second]} onPick={noop} />);
    expect(html).toContain('>Jun 14, 2021, 08:30</time>');
    expect(html).toContain('>May 10, 2021, 18:12</time>');
    expect(html).toContain('Received Jun 14, 2021, 08:30');
    expect(render(first)).toContain(formatFullDateTime(first.receivedAt));
    const browser = renderToStaticMarkup(<FileBrowserList all={[first]} files={[first]} scope="in Inbox" type={null} selectedId={null}
      subjectOf={() => 'Invoice'} onType={noop} onPick={noop} onClose={noop} />);
    expect(browser).toContain('>Jun 14, 2021, 08:30</time>');
    expect(browser).toContain('Earlier');
  });

  it('omits invalid dates while keeping the file usable', () => {
    const file = exampleFile({ receivedAt: 'invalid' });
    const html = renderToStaticMarkup(<FileStrip files={[file]} onPick={noop} />);
    expect(html).not.toContain('<time');
    expect(html).toContain(file.filename);
    expect(render(file)).not.toContain('Invalid Date');
  });
});

describe('file strip', () => {
  const files = Array.from({ length: 8 }, (_, index) => exampleFile({ index, filename: `f${index}.jpg` }));
  const rows = (html: string) => html.match(/data-file-row/g)?.length ?? 0;

  it('shows three rows, six in search, and the full count', () => {
    const html = renderToStaticMarkup(<FileStrip files={files} onPick={noop} onSeeAll={noop} />);
    expect(rows(html)).toBe(3);
    expect(html).toContain('Recent files');
    expect(html).toContain('<em>8</em>');
    expect(html).toContain('dm-files-toggle');
    expect(html).toContain('See all');
    expect(rows(renderToStaticMarkup(<FileStrip files={files} rows={STRIP_SEARCH_ROWS} onPick={noop} />))).toBe(6);
  });

  it('keeps its header when collapsed, hides a filtered sender and renders nothing when empty', () => {
    const collapsed = renderToStaticMarkup(<FileStrip files={files} expanded={false} onPick={noop} />);
    expect(rows(collapsed)).toBe(0);
    expect(collapsed).toContain('aria-expanded="false"');
    expect(renderToStaticMarkup(<FileStrip files={files} hideSender onPick={noop} />)).not.toContain('dm-file-who');
    expect(renderToStaticMarkup(<FileStrip files={[]} onPick={noop} />)).toBe('');
  });
});

describe('file preview permissions', () => {
  it('only renders in-memory thumbnails for raster images and keeps downloads explicit', () => {
    const cached = render({ thumbnail: 'YWJj' });
    expect(cached).toContain('src="data:image/jpeg;base64,YWJj"');
    expect(cached).not.toContain('Load preview');
    expect(cached).toContain('Open conversation: Invoice');
    expect(cached).toContain('Save as');
    expect(cached).toContain('1 of 3');
    const remote = render({});
    expect(remote).not.toContain('<img');
    expect(remote).toContain('Load preview');
    expect(render({ sizeBytes: SHELF_PREVIEW_BYTES + 1 })).not.toContain('Load preview');
    expect(render({ sizeBytes: 0 })).not.toContain('Load preview');
  });

  it('loads on its own only small raster images that were chosen', () => {
    expect(render({}, true)).toContain('Loading preview');
    expect(render({})).not.toContain('Loading preview');
    expect(render({ sizeBytes: SHELF_PREVIEW_BYTES + 1 }, true)).not.toContain('Loading preview');
    expect(render({ mimeType: 'text/plain', filename: 'a.txt' }, true)).toContain('Load preview');
  });

  it('offers Open as the main action for a PDF and never frames it', () => {
    const html = render({ mimeType: 'application/pdf', filename: 'a.pdf' }, true);
    expect(html).not.toMatch(/<(iframe|embed|object|webview|img)/);
    expect(html).toMatch(/ui-btn-primary"[^>]*title="Open in default app"/);
  });

  it.each([
    ['image/svg+xml', 'logo.svg'],
    ['text/html', 'page.html'],
    ['application/x-msdownload', 'app.exe'],
  ])('does not render or launch %s', (mimeType, filename) => {
    const html = render({ mimeType, filename, thumbnail: 'YWJj' }, true);
    expect(html).not.toContain('Open in default app');
    expect(html).not.toContain('Load preview');
    expect(html).not.toContain('Loading preview');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<iframe');
    expect(html).toContain('Save as');
  });
});
