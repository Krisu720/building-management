'use client';

import { useQuery } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { StatusIndicator } from '@/components/ui/status-indicator';
import { apiFetch, getApiErrorMessage } from '@/lib/api/fetch';
import type { IssueListItem } from '@/lib/api/models';
import { formatIssueNumber } from '@/lib/issue-number';
import { issueStatuses } from './issue-statuses';

export const commonIssuesQueryKey = ['/api/issues/common'] as const;

type CommonIssue = Pick<IssueListItem, 'id' | 'number' | 'title' | 'description' | 'status'>;

export function CommonIssues({ buildingId }: { buildingId: string }) {
  const query = useQuery({
    queryKey: [...commonIssuesQueryKey, buildingId],
    queryFn: ({ signal }) => apiFetch<CommonIssue[]>('/api/issues/common', { signal }),
  });
  const issues = query.data ?? [];

  return (
    <details className="group rounded-md border border-[#dfe5ed] bg-[#f7f9fc] text-[13px] text-[#526077]">
      <summary className="flex min-h-9 cursor-pointer list-none items-center justify-between gap-2 rounded-md px-3 py-1.5 font-medium text-[#344054] focus-visible:outline-2 focus-visible:outline-[#0866f5] [&::-webkit-details-marker]:hidden">
        <span>Bieżące zgłoszenia części wspólnych{query.isSuccess && ` (${issues.length})`}</span>
        <ChevronDown size={15} aria-hidden="true" className="shrink-0 group-open:rotate-180" />
      </summary>
      {query.isPending ? (
        <p role="status" className="px-3 pb-2">Ładowanie zgłoszeń…</p>
      ) : query.isError ? (
        <div className="space-y-1 px-3 pb-2">
          <p role="alert">{getApiErrorMessage(query.error)}</p>
          <button type="button" onClick={() => void query.refetch()} className="underline">
            Spróbuj ponownie
          </button>
        </div>
      ) : issues.length ? (
        <ul aria-label="Bieżące zgłoszenia części wspólnych" className="max-h-48 divide-y divide-[#e5eaf1] overflow-y-auto border-t border-[#e5eaf1]">
          {issues.map((issue) => (
            <li key={issue.id} className="space-y-1 px-3 py-2">
              <p className="break-words font-medium text-[#263448]">{issue.title}</p>
              <p className="whitespace-pre-wrap break-words">{issue.description}</p>
              <p className="flex flex-wrap items-baseline gap-x-3">
                <span>{formatIssueNumber(issue.number)}</span>
                <StatusIndicator {...issueStatuses[issue.status]} />
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-3 pb-2">Brak otwartych zgłoszeń w Twoim budynku.</p>
      )}
    </details>
  );
}
