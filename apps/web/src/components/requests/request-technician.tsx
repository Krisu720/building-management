'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { apiFetch, getApiErrorMessage } from '@/lib/api/fetch';
import {
  getIssuesFindAllQueryKey,
  getIssuesFindMineQueryKey,
  useUsersFindAll,
} from '@/lib/api/generated';
import type { IssueListItem } from '@/lib/api/models';

export function RequestTechnician({ issue }: { issue: IssueListItem }) {
  const [draftId, setDraftId] = useState<string>();
  const queryClient = useQueryClient();
  const technicians = useUsersFindAll({ role: 'technician' });
  const assignment = useMutation({
    mutationFn: (technicianId: string | null) =>
      apiFetch<IssueListItem>(`/api/issues/${encodeURIComponent(issue.id)}/assign`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ technicianId }),
      }),
    onSuccess: async (updated) => {
      const queryKey = getIssuesFindAllQueryKey();
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueriesData<IssueListItem[]>({ queryKey }, (current) =>
        current?.map((item) => (item.id === updated.id ? updated : item)),
      );
      setDraftId(undefined);
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({ queryKey: getIssuesFindMineQueryKey() });
    },
  });

  const options = technicians.data ?? [];
  const savedId = issue.technicianId ?? '';
  const selectedId = draftId ?? savedId;
  const selectionIsValid = !selectedId || options.some(({ id }) => id === selectedId);
  const canSave =
    technicians.isSuccess && !assignment.isPending && selectedId !== savedId && selectionIsValid;

  return (
    <>
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (canSave) assignment.mutate(selectedId || null);
        }}
      >
        <div className="relative w-full max-w-xs">
          <select
            aria-label={`Pracownik techniczny, zgłoszenie #${issue.number}`}
            aria-busy={assignment.isPending}
            className="min-h-9 w-full appearance-none rounded-md border border-[#dfe5ed] bg-white pl-3 pr-9 text-[#344054] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0866f5] disabled:bg-[#f7f8fa]"
            value={selectedId}
            disabled={!technicians.isSuccess || assignment.isPending || (!options.length && !savedId)}
            onChange={(event) => {
              assignment.reset();
              setDraftId(event.target.value);
            }}
          >
            <option value="">Bez przypisania</option>
            {issue.technician && !options.some(({ id }) => id === issue.technicianId) && (
              <option value={issue.technician.id}>{issue.technician.name}</option>
            )}
            {options.map(({ id, name, email }) => (
              <option key={id} value={id}>{name} ({email})</option>
            ))}
          </select>
          <ChevronDown
            size={15}
            aria-hidden="true"
            className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#526077]"
          />
        </div>
        <button
          type="submit"
          disabled={!canSave}
          className="min-h-9 rounded-md bg-[#0866f5] px-3 font-medium text-white enabled:hover:bg-[#0057dc] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0866f5] disabled:bg-[#f1f4f8] disabled:text-[#526077]"
        >
          {assignment.isPending ? 'Zapisywanie…' : 'Zapisz'}
        </button>
      </form>
      {technicians.isPending && <p className="mt-1">Ładowanie pracowników…</p>}
      {technicians.isSuccess && !options.length && (
        <p className="mt-1">Brak pracowników technicznych do wyboru.</p>
      )}
      {technicians.isError && (
        <p role="alert" className="mt-1 text-[#a03830]">
          {getApiErrorMessage(technicians.error)}{' '}
          <button type="button" className="underline" onClick={() => void technicians.refetch()}>
            Spróbuj ponownie
          </button>
        </p>
      )}
      {assignment.isError && (
        <p role="alert" className="mt-1 text-[#a03830]">
          {getApiErrorMessage(assignment.error)}
        </p>
      )}
    </>
  );
}
