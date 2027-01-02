// Lets the command palette open the file browser of the list on screen.
let opener: (() => boolean) | null = null;

export function registerFileBrowser(open: () => boolean): () => void {
  opener = open;
  return () => { if (opener === open) opener = null; };
}

export function canBrowseFiles(): boolean {
  return opener !== null;
}

export function openFileBrowser(): boolean {
  return opener?.() ?? false;
}
