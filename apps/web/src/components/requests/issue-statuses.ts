import type { StatusLabel } from '@/components/ui/status-indicator';
import type { IssueListItem } from '@/lib/api/models';

export const issueStatuses = {
  new: { label: 'Nowe', tone: 'blue' },
  in_progress: { label: 'W trakcie', tone: 'amber' },
  resolved: { label: 'Zakończone', tone: 'green' },
  rejected: { label: 'Odrzucone', tone: 'red' },
  cancelled: { label: 'Anulowane', tone: 'gray' },
} satisfies Record<IssueListItem['status'], StatusLabel>;
