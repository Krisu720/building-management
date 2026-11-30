'use client';

import { Popover } from '@base-ui/react/popover';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { statusHistoryQueryKey } from '@/components/ui/status-history';
import { apiFetch, getApiErrorMessage } from '@/lib/api/fetch';
import { getIssuesFindAllQueryKey, getIssuesFindMineQueryKey } from '@/lib/api/generated';
import type { IssueListItem } from '@/lib/api/models';
import { commonIssuesQueryKey } from './common-issues';
import { assignedIssuesQueryKey } from './request-status';

const buttonClassName =
  'min-h-9 rounded-md border px-3 text-[13px] font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0866f5] disabled:opacity-50';

const actions = {
  cancel: {
    label: 'Anuluj zgłoszenie',
    title: 'Anulować zgłoszenie?',
    description: 'Zgłoszenie otrzyma status „Anulowane”.',
    confirm: 'Potwierdź anulowanie',
    pending: 'Anulowanie…',
    triggerClassName: 'border-[#e6c4c1] text-[#a03830] hover:bg-[#fff2f1]',
    confirmClassName: 'border-[#a03830] bg-[#a03830] text-white enabled:hover:bg-[#8b302a]',
  },
  reopen: {
    label: 'Otwórz ponownie',
    title: 'Otworzyć zgłoszenie ponownie?',
    description: 'Jeśli usterka nadal występuje, możesz przywrócić zgłoszeniu status „Nowe”.',
    confirm: 'Otwórz zgłoszenie ponownie',
    pending: 'Otwieranie…',
    triggerClassName: 'border-[#dce8fc] text-[#0866f5] hover:bg-[#f6f9ff]',
    confirmClassName: 'border-[#0866f5] bg-[#0866f5] text-white enabled:hover:bg-[#0057dc]',
  },
};

export function ResidentRequestAction({
  issue,
  action,
}: {
  issue: IssueListItem;
  action: keyof typeof actions;
}) {
  const copy = actions[action];
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const queryKey = getIssuesFindMineQueryKey();
  const update = useMutation({
    mutationFn: () =>
      apiFetch<IssueListItem>(`/api/issues/${encodeURIComponent(issue.id)}/${action}`, {
        method: 'PATCH',
      }),
    onSuccess: async (updated) => {
      await queryClient.cancelQueries({ queryKey });
      setOpen(false);
      queryClient.setQueryData<IssueListItem[]>(queryKey, (current) =>
        current?.map((item) => (item.id === updated.id ? updated : item)),
      );
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({ queryKey: getIssuesFindAllQueryKey() });
      void queryClient.invalidateQueries({ queryKey: assignedIssuesQueryKey });
      void queryClient.invalidateQueries({ queryKey: commonIssuesQueryKey });
      void queryClient.invalidateQueries({ queryKey: statusHistoryQueryKey('issues', updated.id) });
    },
  });

  return (
    <div>
      <Popover.Root
        modal="trap-focus"
        open={open}
        onOpenChange={(nextOpen) => {
          if (update.isPending) return;
          if (nextOpen) update.reset();
          setOpen(nextOpen);
        }}
      >
        <Popover.Trigger
          type="button"
          className={buttonClassName + ' ' + copy.triggerClassName}
        >
          {copy.label}
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Positioner align="end" sideOffset={8} className="z-[70]">
            <Popover.Popup
              aria-busy={update.isPending}
              className="max-h-(--available-height) w-80 max-w-(--available-width) space-y-3 overflow-y-auto rounded-xl border border-[#e5eaf1] bg-white p-4 text-sm text-[#526077]"
            >
              <Popover.Title className="font-semibold text-[#263448]">{copy.title}</Popover.Title>
              <Popover.Description>{copy.description}</Popover.Description>
              {update.isError && <p role="alert" className="text-[#a03830]">{getApiErrorMessage(update.error)}</p>}
              <div className="flex flex-wrap gap-2">
                <Popover.Close
                  type="button"
                  disabled={update.isPending}
                  className={buttonClassName + ' border-[#dfe5ed] enabled:hover:bg-[#f6f8fb]'}
                >
                  Wróć
                </Popover.Close>
                <button
                  type="button"
                  disabled={update.isPending}
                  onClick={() => update.mutate()}
                  className={buttonClassName + ' ' + copy.confirmClassName}
                >
                  {update.isPending ? copy.pending : copy.confirm}
                </button>
              </div>
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}
