'use client';

import { ArrowRight, CalendarDays, ClipboardList } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { Pie, PieChart } from 'recharts';
import { getInspectionTypeLabel } from '@/components/inspections/inspection-form-schema';
import { issueStatuses } from '@/components/requests/issue-statuses';
import { useAssignedIssues } from '@/components/requests/request-status';
import { ChartContainer, type ChartConfig } from '@/components/ui/chart';
import { StatusIndicator, statusColors } from '@/components/ui/status-indicator';
import {
  useInspectionsFindAll,
  useInspectionsFindMine,
  useIssuesFindAll,
  useIssuesFindMine,
} from '@/lib/api/generated';
import type { IssueListItem } from '@/lib/api/models';
import { formatIssueNumber } from '@/lib/issue-number';
import { getPanelRole } from '@/lib/user-display';
import technicianImage from '../../../public/dashboard-technician.webp';
import { useAccount } from './account-shell';

const panelClassName = 'min-w-0 overflow-hidden rounded-xl border border-[#e1e8f1] bg-white';
const linkClassName = 'inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-sm text-[13px] font-medium text-[#175bc4] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0866f5]';
const headingClassName = 'text-[17px] font-semibold tracking-[-0.025em] text-[#263448]';
const messageClassName = 'px-5 py-6 text-sm text-[#526077]';
const dateFormatter = new Intl.DateTimeFormat('pl-PL', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Europe/Warsaw',
});
const numberFormatter = new Intl.NumberFormat('pl-PL');
const percentFormatter = new Intl.NumberFormat('pl-PL', { style: 'percent' });
const chartConfig = Object.fromEntries(
  Object.entries(issueStatuses).map(([status, { label, tone }]) => [
    status,
    { label, color: statusColors[tone] },
  ]),
) satisfies ChartConfig;

const dashboardCopy = {
  admin: {
    image: '/dashboard-building.webp',
    title: 'Panel administratora',
    description: 'Przejrzyj zgłoszenia mieszkańców i sprawdź terminy przeglądów technicznych.',
    primaryAction: 'Zgłoszenia',
    issuesTitle: 'Ostatnie zgłoszenia',
    issuesHref: '/requests',
    issuesEmpty: 'Brak zgłoszeń do wyświetlenia.',
    inspectionsTitle: 'Nadchodzące',
    inspectionsEmpty: 'Brak nadchodzących przeglądów.',
  },
  technician: {
    image: technicianImage,
    title: 'Panel technika',
    description: 'Sprawdź przydzielone zgłoszenia i zaplanuj pracę na podstawie terminów przeglądów.',
    primaryAction: 'Przypisane zgłoszenia',
    issuesTitle: 'Przypisane zgłoszenia',
    issuesHref: '/requests',
    issuesEmpty: 'Nie masz jeszcze przydzielonych zgłoszeń.',
    inspectionsTitle: 'Przeglądy do wykonania',
    inspectionsEmpty: 'Nie masz przeglądów do wykonania.',
  },
  resident: {
    image: '/dashboard-resident.webp',
    title: 'Panel mieszkańca',
    description: 'Sprawdź terminy przeglądów w Twoim budynku i śledź swoje zgłoszenia.',
    primaryAction: 'Zgłoś usterkę',
    issuesTitle: 'Moje ostatnie zgłoszenia',
    issuesHref: '/my-requests',
    issuesEmpty: 'Nie masz jeszcze zgłoszeń.',
    inspectionsTitle: 'Nadchodzące',
    inspectionsEmpty: 'Nie masz nadchodzących przeglądów.',
  },
};

function IssueStatusChart({ issues }: { issues: IssueListItem[] }) {
  const total = issues.length;
  const counts = new Map<string, number>();
  for (const { status } of issues) {
    counts.set(status, (counts.get(status) ?? 0) + 1);
  }
  const rows = Object.entries(issueStatuses)
    .map(([status, display]) => ({
      ...display,
      status,
      count: counts.get(status) ?? 0,
      fill: `var(--color-${status})`,
    }));
  const segments = rows.filter(({ count }) => count > 0);
  const legend = rows.filter(({ status, count }) => count > 0 || status === 'new' || status === 'in_progress' || status === 'resolved');

  return (
    <div className="flex flex-1 flex-wrap items-center justify-center gap-x-4 gap-y-3 px-4 py-5">
      <div className="relative size-36 shrink-0">
        <ChartContainer
          config={chartConfig}
          initialDimension={{ width: 144, height: 144 }}
          className="size-full aspect-square"
          aria-hidden="true"
        >
          <PieChart accessibilityLayer={false}>
            <Pie
              data={total ? segments : [{ label: 'Brak zgłoszeń', count: 1, fill: '#e8edf4' }]}
              dataKey="count"
              nameKey="label"
              innerRadius="68%"
              outerRadius="98%"
              startAngle={90}
              endAngle={-270}
              stroke="white"
              strokeWidth={total > 0 && segments.length > 1 ? 1 : 0}
              isAnimationActive={false}
            />
          </PieChart>
        </ChartContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[23px] font-semibold leading-none tabular-nums text-[#263448]">{numberFormatter.format(total)}</span>
          <span className="mt-1.5 max-w-16 text-center text-[11px] leading-tight text-[#526077]">Zgłoszenia łącznie</span>
        </div>
      </div>
      <ul className="min-w-36 flex-1 divide-y divide-[#edf0f5]" aria-label="Rozkład statusów">
        {legend.map(({ status, label, tone, count }) => (
          <li key={status} className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 py-2 text-[12px]">
            <StatusIndicator label={label} tone={tone} />
            <span className="ml-auto whitespace-nowrap tabular-nums text-[#526077]">
              <span className="font-medium text-[#263448]">{numberFormatter.format(count)}</span>{' '}
              ({percentFormatter.format(total ? count / total : 0)})
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Dashboard() {
  const { user } = useAccount();
  const role = getPanelRole(user.role);
  const copy = dashboardCopy[role];
  const allIssues = useIssuesFindAll(undefined, { query: { enabled: role === 'admin' } });
  const assignedIssues = useAssignedIssues(role === 'technician');
  const myIssues = useIssuesFindMine({ query: { enabled: role === 'resident' } });
  const issues = role === 'admin' ? allIssues : role === 'technician' ? assignedIssues : myIssues;

  return (
    <div className="min-h-[inherit]">
      <div className="mx-auto max-w-[1360px] space-y-5 px-4 py-5 sm:px-7 sm:py-7">
        <header className={panelClassName + ' grid min-h-[232px] min-[1150px]:grid-cols-[1.4fr_1fr]'}>
          <div className="flex flex-col items-start justify-center px-5 py-7 sm:px-8 sm:py-8">
            <h1 className="text-[30px] font-semibold leading-tight tracking-[-0.035em] text-[#1c2738] sm:text-[36px]">
              {copy.title}
            </h1>
            <p className="mt-2 max-w-sm text-sm leading-relaxed text-[#526077]">
              {copy.description}
            </p>
            <nav aria-label="Skróty panelu" className="mt-5 flex flex-wrap gap-2.5">
              <Link href="/requests" className="inline-flex min-h-10 items-center gap-2 rounded-md bg-[#0866f5] px-4 text-sm font-medium text-white transition-colors hover:bg-[#0057da] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0866f5]">
                <ClipboardList size={16} aria-hidden="true" /> {copy.primaryAction}
              </Link>
              <Link href="/inspections" className="inline-flex min-h-10 items-center gap-2 rounded-md border border-[#dce4f0] px-4 text-sm font-medium text-[#344054] transition-colors hover:bg-[#f2f6fd] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0866f5]">
                <CalendarDays size={16} aria-hidden="true" /> Przeglądy
              </Link>
            </nav>
          </div>
          <div className="relative min-h-32 bg-[#e7eef5] sm:min-h-40">
            <Image src={copy.image} alt="" fill sizes="(min-width: 1150px) 450px, 100vw" className="object-cover object-[center_55%]" />
          </div>
        </header>

        {role === 'resident' && <DashboardInspections role={role} userId={user.id} />}

        <div className="grid gap-5 min-[1150px]:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
          <section className={panelClassName} aria-labelledby="dashboard-issues">
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#edf0f5] px-5 py-3">
              <h2 id="dashboard-issues" className={headingClassName}>{copy.issuesTitle}</h2>
              <Link href={copy.issuesHref} className={linkClassName}>Zobacz wszystkie <ArrowRight size={15} aria-hidden="true" /></Link>
            </header>
            {issues.isPending ? (
              <p className={messageClassName} role="status">Ładowanie zgłoszeń…</p>
            ) : issues.isError ? (
              <p className={messageClassName} role="alert">Nie udało się pobrać zgłoszeń. <button className={linkClassName} type="button" onClick={() => void issues.refetch()}>Spróbuj ponownie</button></p>
            ) : issues.data.length ? (
              <table className="w-full table-fixed text-left text-[13px]" aria-labelledby="dashboard-issues">
                <thead className="bg-[#f7f9fc] text-[#526077]">
                  <tr>
                    <th scope="col" className="w-24 py-2.5 pl-5 font-medium sm:w-28">Numer</th>
                    <th scope="col" className="px-2 py-2.5 font-medium">Zgłoszenie</th>
                    <th scope="col" className="w-28 py-2.5 pr-4 font-medium sm:w-32">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y-2 divide-[#edf0f5]">
                  {issues.data.slice(0, 4).map((issue) => {
                    const status = issueStatuses[issue.status];
                    return (
                      <tr key={issue.id}>
                        <td className="py-3 pl-5 font-mono text-[#526077] tabular-nums">{formatIssueNumber(issue.number)}</td>
                        <td className="px-2 py-3">
                          <p className="font-medium wrap-break-word text-[#263448]">{issue.title}</p>
                          <p className="mt-0.5 text-xs wrap-break-word text-[#526077]">
                            {issue.building.name} · {issue.apartment ? `Mieszkanie ${issue.apartment.number}` : 'Część wspólna'}
                          </p>
                        </td>
                        <td className="py-3 pr-4">
                          <StatusIndicator {...status} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <p className={messageClassName}>{copy.issuesEmpty}</p>
            )}
          </section>

          <section className={panelClassName + ' flex flex-col'} aria-labelledby="dashboard-statuses">
            <header className="flex min-h-14 flex-wrap items-center justify-between gap-2 border-b border-[#edf0f5] px-5 py-3">
              <h2 id="dashboard-statuses" className={headingClassName}>Statusy zgłoszeń</h2>
            </header>
            {issues.isPending ? (
              <p className={messageClassName} role="status">Ładowanie statusów…</p>
            ) : issues.isError ? (
              <p className={messageClassName}>Podsumowanie jest niedostępne.</p>
            ) : (
              <IssueStatusChart issues={issues.data} />
            )}
          </section>
        </div>

        {role !== 'resident' && <DashboardInspections role={role} userId={user.id} />}
      </div>
    </div>
  );
}

function DashboardInspections({
  role,
  userId,
}: {
  role: ReturnType<typeof getPanelRole>;
  userId: string;
}) {
  const copy = dashboardCopy[role];
  const allInspections = useInspectionsFindAll({ query: { enabled: role === 'admin' } });
  const myInspections = useInspectionsFindMine({ query: { enabled: role !== 'admin' } });
  const inspections = role === 'admin' ? allInspections : myInspections;
  const groupByDeadline = role !== 'technician';
  const now = Date.now();
  const activeInspections = (inspections.data ?? []).filter((inspection) =>
    (inspection.status === 'scheduled' || inspection.status === 'in_progress') &&
    (role !== 'technician' || inspection.technicianId === userId),
  );
  const groups = [{
    title: copy.inspectionsTitle,
    empty: copy.inspectionsEmpty,
    overdue: false,
    items: (groupByDeadline ? activeInspections.filter(
      ({ scheduledAt }) => Date.parse(scheduledAt) >= now,
    ) : activeInspections).slice(0, 6),
  }];
  if (groupByDeadline) {
    groups.push({
      title: 'Po terminie',
      empty: 'Brak przeglądów po terminie.',
      overdue: true,
      items: activeInspections.filter(({ scheduledAt }) => Date.parse(scheduledAt) < now).slice(0, 6),
    });
  }

  return (
    <section className={panelClassName} aria-labelledby="dashboard-inspections">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#edf0f5] px-5 py-3">
        <h2 id="dashboard-inspections" className={headingClassName}>
          {groupByDeadline ? 'Terminy przeglądów' : copy.inspectionsTitle}
        </h2>
        <Link href="/inspections" className={linkClassName}>Zobacz harmonogram <ArrowRight size={15} aria-hidden="true" /></Link>
      </header>
      {inspections.isPending ? (
        <p className={messageClassName} role="status">Ładowanie przeglądów…</p>
      ) : inspections.isError ? (
        <p className={messageClassName} role="alert">Nie udało się pobrać przeglądów. <button className={linkClassName} type="button" onClick={() => void inspections.refetch()}>Spróbuj ponownie</button></p>
      ) : (
        <div className={groupByDeadline ? 'divide-y-2 divide-[#edf0f5]' : undefined}>
          {groups.map(({ title, empty, overdue, items }) => (
            <div key={title} className="min-w-0">
              {groupByDeadline && (
                <h3 className={`bg-[#f7f9fc] px-5 py-2 text-[13px] font-semibold ${overdue ? 'text-[#a03830]' : 'text-[#344054]'}`}>
                  {title}
                </h3>
              )}
              {items.length ? (
                <ul className="divide-y-2 divide-[#edf0f5]" aria-label={title}>
                  {items.map((inspection) => (
                    <li key={inspection.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-3 text-[13px]">
                      <div className="flex min-w-0 items-center gap-3">
                        <CalendarDays size={18} className="shrink-0 text-[#175bc4]" aria-hidden="true" />
                        <div className="min-w-0">
                          <p className="font-medium wrap-break-word text-[#263448]">{getInspectionTypeLabel(inspection)}</p>
                          <p className="mt-0.5 wrap-break-word text-[#526077]">
                            {inspection.building.name} · {inspection.apartment ? `Mieszkanie ${inspection.apartment.number}` : 'Część wspólna'}
                          </p>
                        </div>
                      </div>
                      <time dateTime={inspection.scheduledAt} className="pl-[30px] font-medium text-black sm:pl-0">
                        {dateFormatter.format(new Date(inspection.scheduledAt))}
                      </time>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={messageClassName}>{empty}</p>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
