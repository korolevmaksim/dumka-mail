/** Why a question was refused or stopped. Also recognised in the renderer, where IPC keeps only the text of an error. */
export const MAIL_ACCESS_CHANGED_MESSAGE = 'Mail access for an account in this question is off or has changed. Check the access and ask again';

export function isMailAccessError(error: unknown): boolean {
  return (error instanceof Error ? error.message : String(error)).includes(MAIL_ACCESS_CHANGED_MESSAGE);
}
