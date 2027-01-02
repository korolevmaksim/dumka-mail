import { useEffect, useState } from 'react';
import type { EmailAddressSuggestion, Recipient } from '../../../shared/types';
import { RecipientField } from './compose/RecipientField';
import '../calendar/calendarUi';

interface CalendarParticipantPickerProps {
  accountId: string;
  recipients: Recipient[];
  onChange: (recipients: Recipient[]) => void;
}

export function CalendarParticipantPicker({ accountId, recipients, onChange }: CalendarParticipantPickerProps) {
  const [suggestions, setSuggestions] = useState<EmailAddressSuggestion[]>([]);

  useEffect(() => {
    if (!accountId) {
      setSuggestions([]);
      return;
    }
    let active = true;
    void window.electronAPI.listEmailSuggestions(accountId, 250)
      .then(items => { if (active) setSuggestions(items); })
      .catch(error => {
        console.error('Calendar participant suggestions failed:', error);
        if (active) setSuggestions([]);
      });
    return () => { active = false; };
  }, [accountId]);

  return (
    <div
      className="dm-calendar-participant-picker"
      onClick={event => {
        const target = event.target as HTMLElement;
        if (target.closest('button, input, [role="listbox"]')) return;
        event.currentTarget.querySelector<HTMLInputElement>('input[role="combobox"]')?.focus();
      }}
    >
      <RecipientField
        variant="form"
        label="Guests"
        recipients={recipients}
        suggestions={suggestions}
        excludedEmails={accountId ? [accountId] : []}
        placeholder="Add people"
        onChange={onChange}
      />
    </div>
  );
}
