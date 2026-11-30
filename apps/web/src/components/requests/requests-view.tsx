'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, ChevronDown, ClipboardList, Search } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useAccount } from '@/components/account/account-shell';
import { StatusHistory } from '@/components/ui/status-history';
import { getPanelRole } from '@/lib/user-display';
import {
  formatIssueNumber,
  matchesIssueNumberQuery,
} from '@/lib/issue-number';
import { MaintenanceRequestForm } from './maintenance-request-form';
import { RequestPhotos } from './request-photos';
import { ResidentRequestAction } from './resident-request-action';
import { assignedIssuesQueryKey, RequestStatus } from './request-status';
import { RequestTechnician } from './request-technician';
import { useIssuesFindAll, useIssuesFindMine } from '@/lib/api/generated';
import { apiFetch, getApiErrorMessage } from '@/lib/api/fetch';
import type { IssueListItem } from '@/lib/api/models';

const issueStatuses = {
  new: {
    label: 'Nowe',
    className: 'border-[#dce8fc] bg-[#f6f9ff] text-[#0866f5]',
  },
  in_progress: {
    label: 'W trakcie',
    className: 'border-[#f4e2b8] bg-[#fffaf0] text-[#966414]',
  },
  resolved: {
    label: 'Zakończone',
    className: 'border-[#d8eadf] bg-[#f3faf6] text-[#26734b]',
  },
  rejected: {
    label: 'Odrzucone',
    className: 'border-[#f0d2ce] bg-[#fff6f4] text-[#a03830]',
  },
  cancelled: {
    label: 'Anulowane',
    className: 'border-[#e5eaf1] bg-[#f7f8fa] text-[#526077]',
  },
} satisfies Record<
  IssueListItem['status'],
  { label: string; className: string }
>;

const residentActions: Partial<Record<IssueListItem['status'], 'cancel' | 'reopen'>> = {
  new: 'cancel',
  resolved: 'reopen',
};

const filterSelectClassName =
  'h-9 w-full min-w-0 appearance-none truncate rounded-md border border-[#dfe5ed] bg-white pl-2 pr-8 text-[13px] text-[#344054] focus-visible:outline-2 focus-visible:outline-[#0866f5]';
const filterArrowClassName =
  'pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#526077]';

const dateFormatter = new Intl.DateTimeFormat('pl-PL', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Europe/Warsaw',
});

function RequestItem({
  issue,
  personal,
  canAssign,
  canUpdateStatus,
}: {
  issue: IssueListItem;
  personal: boolean;
  canAssign: boolean;
  canUpdateStatus: boolean;
}) {
  const status = issueStatuses[issue.status];
  const residentAction = residentActions[issue.status];

  return (
    <li className="min-w-0 px-6 py-5 max-[560px]:px-4">
      <article aria-labelledby={'issue-' + issue.id}>
        <div className="flex items-start justify-between gap-4 max-[560px]:flex-col max-[560px]:gap-2">
          <h3
            id={'issue-' + issue.id}
            className="min-w-0 break-words text-[16px] font-semibold leading-relaxed text-[#263448]"
          >
            {issue.title}
          </h3>
          <div className="flex max-w-full shrink-0 flex-col items-end gap-2 max-[560px]:self-end">
            <span
              className={
                'shrink-0 rounded-md border px-2.5 py-1 text-[12px] font-medium ' +
                status.className
              }
            >
              {status.label}
            </span>
            {personal && residentAction && (
              <ResidentRequestAction key={residentAction} issue={issue} action={residentAction} />
            )}
          </div>
        </div>
        <p className="mt-2 whitespace-pre-wrap break-words text-[14px] leading-[1.7] text-[#526077]">
          {issue.description}
        </p>
        <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 text-[13px] max-[560px]:grid-cols-1">
          <div className="min-w-0">
            <dt className="text-[#8792a2]">Lokalizacja</dt>
            <dd className="mt-1 break-words leading-relaxed text-[#526077]">
              {issue.building.name} — {issue.building.address}
              <span className="block">
                {issue.apartment
                  ? 'Mieszkanie ' + issue.apartment.number
                  : 'Część wspólna'}
              </span>
            </dd>
          </div>
          <div>
            <dt className="text-[#8792a2]">Data zgłoszenia</dt>
            <dd className="mt-1 text-[#526077]">
              <time dateTime={issue.createdAt}>
                {dateFormatter.format(new Date(issue.createdAt))}
              </time>
            </dd>
          </div>
          {!personal && (
            <div className="min-w-0">
              <dt className="text-[#8792a2]">Zgłaszający</dt>
              <dd className="mt-1 break-words leading-relaxed text-[#526077]">
                {issue.reporter ? (
                  <>
                    {issue.reporter.name}
                    <span className="block break-all text-[#8792a2]">
                      {issue.reporter.email}
                    </span>
                  </>
                ) : (
                  'Brak danych zgłaszającego'
                )}
              </dd>
            </div>
          )}
          <div className="min-w-0">
            <dt className="text-[#8792a2]">Numer zgłoszenia</dt>
            <dd className="mt-1 font-mono text-[13px] font-medium text-[#263448] tabular-nums">
              {formatIssueNumber(issue.number)}
            </dd>
          </div>
          {!personal && !!issue.photos?.length && (
            <div className="min-w-0">
              <dt className="sr-only">Zdjęcia zgłoszenia</dt>
              <dd>
                <RequestPhotos photos={issue.photos} />
              </dd>
            </div>
          )}
          <div className={personal ? 'min-w-0' : 'min-w-0 min-[561px]:col-start-2'}>
            <dt className="text-[#8792a2]">Pracownik techniczny</dt>
            <dd className="mt-1 break-words text-[#526077]">
              {canAssign && issue.status !== 'cancelled'
                ? <RequestTechnician issue={issue} />
                : issue.technician?.name ?? 'Bez przypisania'}
            </dd>
          </div>
        </dl>
        {canUpdateStatus && issue.status !== 'cancelled' && issue.status !== 'rejected' && (
          <RequestStatus issue={issue} />
        )}
        {personal && !!issue.photos?.length && (
          <div className="mt-4">
            <RequestPhotos photos={issue.photos} />
          </div>
        )}
        <StatusHistory resource="issues" id={issue.id} statuses={issueStatuses} />
      </article>
    </li>
  );
}

function RequestList({ role }: { role: ReturnType<typeof getPanelRole> }) {
  const [numberFilter, setNumberFilter] = useState('');
  const [buildingFilter, setBuildingFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const personal = role === 'resident';
  const assigned = role === 'technician';
  const canAssign = role === 'admin';
  const allIssues = useIssuesFindAll(undefined, {
    query: { enabled: canAssign, staleTime: 0 },
  });
  const myIssues = useIssuesFindMine({
    query: { enabled: personal, staleTime: 0 },
  });
  const assignedIssues = useQuery({
    queryKey: assignedIssuesQueryKey,
    queryFn: ({ signal }) => apiFetch<IssueListItem[]>('/api/issues/assigned', { signal }),
    enabled: assigned,
    staleTime: 0,
  });
  const query = assigned ? assignedIssues : personal ? myIssues : allIssues;
  const listLabel = assigned ? 'Przypisane zgłoszenia' : personal ? 'Moje zgłoszenia' : 'Zgłoszenia mieszkańców';
  const issues = query.data ?? [];
  const buildings = canAssign
    ? [...new Map(issues.map(({ building }) => [building.id, building])).values()]
        .sort((a, b) => a.name.localeCompare(b.name, 'pl') || a.address.localeCompare(b.address, 'pl'))
    : [];
  const filteredIssues = personal
    ? issues
    : issues.filter((issue) =>
        matchesIssueNumberQuery(issue.number, numberFilter) &&
        (!buildingFilter || issue.building.id === buildingFilter) &&
        (!statusFilter || issue.status === statusFilter),
      );

  return (
    <div className="mx-auto max-w-[1360px] px-7 pb-5 pt-7 max-[1100px]:px-8 max-[800px]:px-5 max-[560px]:px-4">
      <header className="mb-6">
        <h1 className="text-[29px] font-medium leading-[1.3] tracking-[-0.65px] text-[#1c2738] max-[560px]:text-[27px]">
          {canAssign ? 'Zgłoszenia' : listLabel}
        </h1>
        <p className="mt-2 text-[14px] leading-[1.7] text-[#7a8799]">
          {assigned
            ? 'Zgłoszenia usterek przydzielone do Ciebie.'
            : personal
            ? 'Twoje zgłoszenia usterek i ich statusy.'
            : 'Zgłoszenia usterek od mieszkańców.'}
        </p>
      </header>

      <section
        className="overflow-hidden rounded-xl border border-[#e5eaf1] bg-white"
        aria-labelledby="requests-list-heading"
      >
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#edf0f5] px-6 py-4 max-[560px]:px-4">
          <div className="flex items-center gap-2.5">
            <ClipboardList
              size={20}
              strokeWidth={1.7}
              className="shrink-0 text-[#0866f5]"
              aria-hidden="true"
            />
            <h2
              id="requests-list-heading"
              className="text-[17px] font-semibold tracking-[-0.3px] text-[#263448]"
            >
              Lista zgłoszeń
            </h2>
          </div>
          {!personal && (
            <div className={canAssign
              ? 'ml-auto grid w-full max-w-[580px] grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,1.1fr)] items-center gap-2'
              : 'w-full max-w-[240px] max-[560px]:max-w-none'}>
              {canAssign && (
                <>
                  <div className="relative min-w-0">
                    <select
                      aria-label="Filtruj po budynku"
                      className={filterSelectClassName}
                      value={buildingFilter}
                      onChange={(event) => setBuildingFilter(event.target.value)}
                    >
                      <option value="">Wszystkie budynki</option>
                      {buildings.map(({ id, name, address }) => (
                        <option key={id} value={id}>{name} — {address}</option>
                      ))}
                    </select>
                    <ChevronDown size={15} aria-hidden="true" className={filterArrowClassName} />
                  </div>
                  <div className="relative min-w-0">
                    <select
                      aria-label="Filtruj po statusie"
                      className={filterSelectClassName}
                      value={statusFilter}
                      onChange={(event) => setStatusFilter(event.target.value)}
                    >
                      <option value="">Wszystkie statusy</option>
                      {Object.entries(issueStatuses)
                        .filter(([value]) => value !== 'rejected' && value !== 'in_progress')
                        .map(([value, { label }]) => (
                          <option key={value} value={value}>{label}</option>
                        ))}
                    </select>
                    <ChevronDown size={15} aria-hidden="true" className={filterArrowClassName} />
                  </div>
                </>
              )}
              <div className="relative min-w-0">
                <Search
                  size={15}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#8792a2]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={numberFilter}
                  onChange={(event) => setNumberFilter(event.target.value)}
                  aria-label="Szukaj po numerze zgłoszenia"
                  placeholder="Szukaj nr, np. #1001"
                  className="h-9 w-full rounded-md border border-[#dfe5ed] bg-white pl-8 pr-3 text-[13px] text-[#344054] outline-none transition-[border-color,box-shadow] duration-150 placeholder:text-[#9aa5b4] focus:border-[#70a8fa] focus:shadow-[0_0_0_3px_#0866f510]"
                />
              </div>
            </div>
          )}
        </header>
        {query.isPending ? (
          <p
            role="status"
            className="px-6 py-12 text-center text-[14px] text-[#8792a2]"
          >
            Ładowanie zgłoszeń…
          </p>
        ) : query.isError ? (
          <div role="alert" className="px-6 py-10 text-center">
            <p className="text-[14px] text-[#a03830]">
              {getApiErrorMessage(query.error)}
            </p>
            <button
              type="button"
              disabled={query.isFetching}
              onClick={() => void query.refetch()}
              className="mt-4 rounded-md border border-[#dfe5ed] px-4 py-2 text-[14px] text-[#526077] transition-colors duration-150 enabled:hover:bg-[#f6f8fb] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6ea8ff]"
            >
              {query.isFetching ? 'Ładowanie…' : 'Spróbuj ponownie'}
            </button>
          </div>
        ) : filteredIssues.length ? (
          <ul
            aria-label={listLabel}
            className="divide-y divide-[#edf0f5]"
          >
            {filteredIssues.map((issue) => (
              <RequestItem
                key={issue.id}
                issue={issue}
                personal={personal}
                canAssign={canAssign}
                canUpdateStatus={assigned}
              />
            ))}
          </ul>
        ) : issues.length || buildingFilter || statusFilter ? (
          <div className="px-6 py-12 text-center">
            <p className="text-[14px] text-[#526077]">
              {buildingFilter || statusFilter
                ? 'Brak zgłoszeń pasujących do wybranych filtrów.'
                : `Brak zgłoszeń o numerze pasującym do „${numberFilter.trim()}”.`}
            </p>
            <button
              type="button"
              onClick={() => {
                setNumberFilter('');
                setBuildingFilter('');
                setStatusFilter('');
              }}
              className="mt-4 rounded-md border border-[#dfe5ed] px-4 py-2 text-[14px] text-[#526077] transition-colors duration-150 hover:bg-[#f6f8fb] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6ea8ff]"
            >
              {canAssign ? 'Wyczyść filtry' : 'Wyczyść filtr'}
            </button>
          </div>
        ) : (
          <div className="flex min-h-[330px] flex-col items-center justify-center px-6 py-12 text-center">
            <span className="grid size-14 place-items-center rounded-xl border border-[#e8edf3] text-[#8794a6]">
              <ClipboardList size={26} strokeWidth={1.5} aria-hidden="true" />
            </span>
            <h3 className="mt-5 text-[17px] font-medium text-[#344054]">
              Brak zgłoszeń do wyświetlenia
            </h3>
            <p className="mt-2 max-w-[340px] text-[14px] leading-[1.7] text-[#8792a2]">
              {assigned
                ? 'Nie masz jeszcze przypisanych zgłoszeń.'
                : personal
                ? 'Tutaj pojawią się Twoje zgłoszenia po wysłaniu ich do administracji.'
                : 'W tym miejscu pojawią się zgłoszenia usterek przesłane przez mieszkańców.'}
            </p>
            {personal && (
              <Link
                href="/requests"
                className="mt-6 inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[#0866f5] px-4 text-[14px] font-medium text-white transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-[#0057dc] active:not-focus-visible:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6ea8ff] motion-reduce:transform-none"
              >
                Zgłoś usterkę <ArrowRight size={16} aria-hidden="true" />
              </Link>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

export function RequestsView() {
  const { user } = useAccount();
  const role = getPanelRole(user.role);
  return role === 'resident' ? <MaintenanceRequestForm /> : <RequestList role={role} />;
}

export function MyRequestsView() {
  const { user } = useAccount();
  const router = useRouter();
  const role = getPanelRole(user.role);

  useEffect(() => {
    if (role !== 'resident') router.replace('/requests');
  }, [role, router]);

  return role === 'resident' ? <RequestList role={role} /> : null;
}
