export function CardSkeleton() {
  return (
    <div
      className="flex h-[calc(100dvh-56px)] flex-col justify-between px-5 pt-4 pb-6"
      aria-busy="true"
      aria-label="Loading market"
    >
      <div>
        <div className="h-4 w-36 rounded" style={{ backgroundColor: "var(--card)" }} />
        <div className="mt-4 space-y-2.5">
          <div className="h-7 w-full rounded" style={{ backgroundColor: "var(--card)" }} />
          <div className="h-7 w-4/5 rounded" style={{ backgroundColor: "var(--card)" }} />
          <div className="h-7 w-3/5 rounded" style={{ backgroundColor: "var(--card)" }} />
        </div>
        <div className="mt-8 space-y-5">
          <div>
            <div className="h-5 w-full rounded" style={{ backgroundColor: "var(--card)" }} />
            <div className="mt-2 h-1 w-full rounded" style={{ backgroundColor: "var(--card-2)" }} />
          </div>
          <div>
            <div className="h-5 w-full rounded" style={{ backgroundColor: "var(--card)" }} />
            <div className="mt-2 h-1 w-full rounded" style={{ backgroundColor: "var(--card-2)" }} />
          </div>
        </div>
        <div className="mt-8 h-14 w-full rounded" style={{ backgroundColor: "var(--card)" }} />
      </div>
      <div className="flex justify-center gap-8 pb-2">
        <div className="h-14 w-14 rounded-full" style={{ backgroundColor: "var(--card)" }} />
        <div className="h-14 w-14 rounded-full" style={{ backgroundColor: "var(--card)" }} />
      </div>
    </div>
  );
}
