import { cn } from "@/lib/utils";

export function formatFcfa(amount: number): string {
  return `${Math.round(amount).toLocaleString("fr-FR")} FCFA`;
}

export function ChimMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className={cn("size-8 shrink-0", className)}
    >
      <rect width="36" height="36" rx="10" fill="#D91E18" />
      <path
        d="M18.6 7.5C18.6 7.5 24.5 12.2 24.5 18.2C24.5 22.1 21.7 25.4 18 25.4C14.3 25.4 11.5 22.1 11.5 18.2C11.5 15.6 12.9 13.1 14.3 11.6C14.3 13.8 15.7 15.1 17 15.1C15.9 12.2 17.2 9.4 18.6 7.5Z"
        fill="#FFC700"
      />
      <path
        d="M11 27.8H25"
        stroke="#FFF7EB"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}
