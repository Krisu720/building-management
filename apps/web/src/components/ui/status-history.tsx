'use client';

import { useQuery } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { apiFetch, getApiErrorMessage } from '@/lib/api/fetch';
import { StatusIndicator, type StatusLabel } from './status-indicator';

type HistoryResource = 'issues' | 'inspections';

type HistoryEntry = {
  id: string;
  status: string;
  changedAt: string;
  scheduledAt?: string;
};

const dateFormatter = new Intl.DateTimeFormat('pl-PL', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Europe/Warsaw',
});

export function statusHistoryQueryKey(resource: HistoryResource, id: string) {
  return [`/api/${resource}/${encodeURIComponent(id)}/history`] as const;
}

export function StatusHistory({
  resource,
  id,
  statuses,
}: {
  resource: HistoryResource;
  id: string;
  statuses: Readonly<Partial<Record<string, StatusLabel>>>;
}) {
  const [open, setOpen] = useState(false);
  const queryKey = statusHistoryQueryKey(resource, id);
  const history = useQuery({
    queryKey,
    queryFn: ({ signal }) => apiFetch<HistoryEntry[]>(queryKey[0], { signal }),
    enabled: open,
  });

  return (
    <details className="group mt-4 border-t border-[#edf0f5] pt-2 text-[13px] text-[#526077]" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="inline-flex min-h-9 cursor-pointer list-none items-center gap-2 rounded-md px-2 font-medium text-[#344054] hover:bg-[#f6f8fb] focus-visible:outline-2 focus-visible:outline-[#0866f5] [&::-webkit-details-marker]:hidden">
        Historia zmian
        <ChevronDown size={15} aria-hidden="true" className="shrink-0 group-open:rotate-180" />
      </summary>
      {open && (
        <div className="mt-1 px-2">
          {history.isPending ? (
            <p role="status">Ładowanie historii…</p>
          ) : history.isError ? (
            <div className="space-y-1">
              <p role="alert" className="text-[#a03830]">{getApiErrorMessage(history.error)}</p>
              <button type="button" onClick={() => void history.refetch()} className="underline">
                Spróbuj ponownie
              </button>
            </div>
          ) : history.data.length ? (
            <ol className="divide-y divide-[#edf0f5]" aria-label="Historia zmian">
              {history.data.map(({ id, status, changedAt, scheduledAt }) => (
                <li key={id} className="py-2">
                  <div className="flex flex-wrap items-baseline gap-x-3">
                    <StatusIndicator {...(statuses[status] ?? { label: status, tone: 'gray' })} />
                    <time dateTime={changedAt}>{dateFormatter.format(new Date(changedAt))}</time>
                  </div>
                  {scheduledAt && (
                    <p>
                      Termin{' '}
                      <time dateTime={scheduledAt}>{dateFormatter.format(new Date(scheduledAt))}</time>
                    </p>
                  )}
                </li>
              ))}
            </ol>
          ) : (
            <p>Brak wpisów w historii.</p>
          )}
        </div>
      )}
    </details>
  );
}
