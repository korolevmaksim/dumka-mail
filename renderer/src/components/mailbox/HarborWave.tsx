/** Minimal Harbor wave mark, rendered in currentColor for idle panes and decision attribution. */
export function HarborWave({ className = 'h-4 w-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 30 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <path d="M2 7 C11 10 16 0 28 4" />
      <path d="M2 13 C11 16 16 6 28 10" />
      <path d="M2 19 C11 22 16 12 28 16" />
    </svg>
  );
}
