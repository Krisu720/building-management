export const statusColors = {
  blue: '#78a9f6',
  amber: '#f2bf63',
  green: '#69bc94',
  red: '#eb8e93',
  gray: '#a8b3c5',
};

export type StatusLabel = {
  label: string;
  tone: keyof typeof statusColors;
};

export function StatusIndicator({ label, tone }: StatusLabel) {
  return (
    <span className="inline-flex shrink-0 items-center gap-2 text-[13px] font-medium text-[#344054]">
      <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: statusColors[tone] }} />
      {label}
    </span>
  );
}
