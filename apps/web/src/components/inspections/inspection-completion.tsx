'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { statusHistoryQueryKey } from '@/components/ui/status-history';
import { apiFetch, getApiErrorMessage } from '@/lib/api/fetch';
import { getInspectionsFindAllQueryKey, getInspectionsFindMineQueryKey } from '@/lib/api/generated';
import type { InspectionListItem } from '@/lib/api/models';

const resultLimit = 2000;

export function InspectionCompletion({ inspection }: { inspection: InspectionListItem }) {
  const inputId = useId();
  const [result, setResult] = useState(inspection.result ?? '');
  const queryClient = useQueryClient();
  const queryKey = getInspectionsFindMineQueryKey();
  const completion = useMutation({
    mutationFn: (result: string) =>
      apiFetch<InspectionListItem>(`/api/inspections/${encodeURIComponent(inspection.id)}/complete`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ result }),
      }),
    onSuccess: async (updated) => {
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<InspectionListItem[]>(queryKey, (current) =>
        current?.map((item) => (item.id === updated.id ? updated : item)),
      );
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({ queryKey: getInspectionsFindAllQueryKey() });
      void queryClient.invalidateQueries({ queryKey: statusHistoryQueryKey('inspections', updated.id) });
    },
  });

  const canSave = !!result.trim() && result.trim().length <= resultLimit && !completion.isPending;

  return (
    <form
      className="mt-4 space-y-2 border-t border-[#edf0f5] pt-3 text-[13px]"
      aria-busy={completion.isPending}
      onSubmit={(event) => {
        event.preventDefault();
        if (canSave) completion.mutate(result.trim());
      }}
    >
      <label htmlFor={inputId} className="block font-medium text-[#263448]">
        Wynik przeglądu
      </label>
      <textarea
        id={inputId}
        rows={3}
        required
        maxLength={resultLimit}
        readOnly={completion.isPending}
        value={result}
        onChange={(event) => setResult(event.target.value)}
        placeholder="Opisz wynik przeglądu"
        className="block w-full max-w-2xl rounded-md border border-[#dfe5ed] px-3 py-2 text-[#344054] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0866f5]"
      />
      {completion.isError && (
        <p role="alert" className="text-[#a03830]">{getApiErrorMessage(completion.error)}</p>
      )}
      <button
        type="submit"
        disabled={!canSave}
        className="min-h-9 rounded-md bg-[#0866f5] px-3 font-medium text-white enabled:hover:bg-[#0057dc] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0866f5] disabled:bg-[#f1f4f8] disabled:text-[#526077]"
      >
        {completion.isPending ? 'Zapisywanie…' : 'Zapisz i oznacz jako wykonany'}
      </button>
    </form>
  );
}
