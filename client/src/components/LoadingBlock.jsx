export default function LoadingBlock({ label = 'Loading...' }) {
  return (
    <div className="status-banner status-banner-info">
      <div className="flex items-center gap-3">
        <div className="h-2.5 w-2.5 animate-pulse rounded-full bg-[var(--color-primary)]" />
        <span>{label}</span>
      </div>
    </div>
  );
}
