import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FileStrip } from '../renderer/src/components/files/AttachmentShelf';
import { messageHeaderDate } from '../shared/dateFormat';
import { FilePreview } from '../renderer/src/components/files/FilePreview';
import { SHELF_PREVIEW_BYTES, type ShelfFile } from '../shared/attachmentShelf';

function exampleFile(overrides: Partial<ShelfFile>): ShelfFile {
  return {
    id: 'part', accountId: 'work@example.com', threadId: 'conversation', messageId: 'message', index: 0,
    senderName: 'John', senderEmail: 'john@example.com', receivedAt: '2026-03-03T13:03:00Z',
    filename: 'photo.jpg', mimeType: 'image/jpeg', sizeBytes: 1500, ...overrides,
  };
}

function render(overrides: Partial<ShelfFile>) {
  return renderToStaticMarkup(
    <FilePreview file={exampleFile(overrides)} subject="Invoice" onClose={() => undefined} onSource={() => undefined} />,
  );
}

describe('attachment dates', () => {
  it('distinguishes files with the same name by the source message date', () => {
    const first = exampleFile({ receivedAt: '2021-06-14T08:30:00' });
    const second = exampleFile({ messageId: 'earlier', receivedAt: '2021-05-10T18:12:00' });
    const html = renderToStaticMarkup(<FileStrip files={[first, second]} onPick={() => undefined} />);
    expect(html).toContain('>Jun 14, 2021</time>');
    expect(html).toContain('>May 10, 2021</time>');
    expect(html).toContain('Received Jun 14, 2021, 08:30');
    expect(render(first)).toContain(messageHeaderDate(first.receivedAt));
  });

  it('omits invalid dates while keeping the file usable', () => {
    const file = exampleFile({ receivedAt: 'invalid' });
    const html = renderToStaticMarkup(<FileStrip files={[file]} onPick={() => undefined} />);
    expect(html).not.toContain('<time');
    expect(html).toContain(file.filename);
    expect(render(file)).not.toContain('Invalid Date');
  });
});

describe('file preview permissions', () => {
  it('only renders in-memory thumbnails for raster images and keeps downloads explicit', () => {
    const cached = render({ thumbnail: 'YWJj' });
    expect(cached).toContain('src="data:image/jpeg;base64,YWJj"');
    expect(cached).not.toContain('Load preview');
    expect(cached).toContain('Open message');
    expect(cached).toContain('Save as');
    const remote = render({});
    expect(remote).not.toContain('<img');
    expect(remote).toContain('Load preview');
    expect(render({ sizeBytes: SHELF_PREVIEW_BYTES + 1 })).not.toContain('Load preview');
    expect(render({ sizeBytes: 0 })).not.toContain('Load preview');
  });

  it.each([
    ['image/svg+xml', 'logo.svg'],
    ['text/html', 'page.html'],
    ['application/x-msdownload', 'app.exe'],
  ])('does not render or launch %s', (mimeType, filename) => {
    const html = render({ mimeType, filename, thumbnail: 'YWJj' });
    expect(html).not.toContain('Open in default app');
    expect(html).not.toContain('Load preview');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<iframe');
    expect(html).toContain('Save as');
  });
});
