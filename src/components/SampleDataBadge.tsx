import { copy } from "@/shared/copy";

export function SampleDataBadge({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <span
      data-testid="sample-data-badge"
      className="inline-flex items-center rounded-[4px] border px-1.5 py-0.5 text-[11px] font-medium leading-[14px] tracking-[0.04em]"
      style={{
        color: "var(--warn)",
        borderColor: "var(--warn)",
      }}
    >
      {copy.sampleData}
    </span>
  );
}
