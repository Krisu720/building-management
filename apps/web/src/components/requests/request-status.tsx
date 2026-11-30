'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { statusHistoryQueryKey } from '@/components/ui/status-history';
import { apiFetch, getApiErrorMessage } from '@/lib/api/fetch';
import { getIssuesFindAllQueryKey, getIssuesFindMineQueryKey } from '@/lib/api/generated';
import type { IssueListItem } from '@/lib/api/models';

export const assignedIssuesQueryKey = ['/api/issues/assigned'] as const;

export function useAssignedIssues(enabled: boolean) {
  return useQuery({
    queryKey: assignedIssuesQueryKey,
    queryFn: ({ signal }) => apiFetch<IssueListItem[]>(assignedIssuesQueryKey[0], { signal }),
    enabled,
    staleTime: 0,
  });
}

const statusActions = [
  { status: 'in_progress', label: 'Oznacz jako w trakcie' },
  { status: 'resolved', label: 'Oznacz jako zakończone' },
] as const;

export function RequestStatus({ issue }: { issue: IssueListItem }) {
  const queryClient = useQueryClient();
  const update = useMutation({
    mutationFn: (status: (typeof statusActions)[number]['status']) =>
      apiFetch<IssueListItem>(`/api/issues/${encodeURIComponent(issue.id)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      }),
    onSuccess: async (updated) => {
      await queryClient.cancelQueries({ queryKey: assignedIssuesQueryKey });
      queryClient.setQueryData<IssueListItem[]>(assignedIssuesQueryKey, (current) =>
        current?.map((item) => (item.id === updated.id ? updated : item)),
      );
      void queryClient.invalidateQueries({ queryKey: assignedIssuesQueryKey });
      void queryClient.invalidateQueries({ queryKey: getIssuesFindMineQueryKey() });
      void queryClient.invalidateQueries({ queryKey: statusHistoryQueryKey('issues', updated.id) });
      await queryClient.invalidateQueries({ queryKey: getIssuesFindAllQueryKey() });
    },
  });

  return (
    <div className="mt-4" aria-busy={update.isPending}>
      <div className="flex flex-wrap gap-2">
        {statusActions.map(({ status, label }) => (
          <button
            key={status}
            type="button"
            disabled={update.isPending || issue.status === status}
            onClick={() => update.mutate(status)}
            className="min-h-9 rounded-md border border-[#dfe5ed] bg-white px-3 text-[13px] font-medium text-[#344054] enabled:hover:bg-[#f6f8fb] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0866f5] disabled:opacity-50"
          >
            {update.isPending && update.variables === status ? 'Zapisywanie…' : label}
          </button>
        ))}
      </div>
      {update.isError && (
        <p role="alert" className="mt-2 text-[13px] text-[#a03830]">
          {getApiErrorMessage(update.error)}
        </p>
      )}
    </div>
  );
}
