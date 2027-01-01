import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FilePreview } from '../renderer/src/components/files/FilePreview';
import { SHELF_PREVIEW_BYTES, type ShelfFile } from '../shared/attachmentShelf';

function render(overrides: Partial<ShelfFile>) {
  const file: ShelfFile = {
    id: 'part', accountId: 'work@example.com', threadId: 'conversation', messageId: 'message', index: 0,
    senderName: 'John', senderEmail: 'john@example.com', receivedAt: '2026-03-03T13:03:00Z',
    filename: 'photo.jpg', mimeType: 'image/jpeg', sizeBytes: 1500, ...overrides,
  };
  return renderToStaticMarkup(
    <FilePreview file={file} subject="Invoice" onClose={() => undefined} onSource={() => undefined} />,
  );
}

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
