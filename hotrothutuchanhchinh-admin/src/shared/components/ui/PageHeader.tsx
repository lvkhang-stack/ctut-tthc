import type { ReactNode } from 'react';

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  extra?: ReactNode;
}

export function PageHeader({ title, subtitle, extra }: PageHeaderProps) {
  return (
    <div className="mb-5 sm:mb-6 border-b border-[var(--app-border)] pb-3 sm:pb-4 min-w-0 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-3 sm:gap-4">
      <div className="min-w-0">
        <h1 className="m-0 text-lg sm:text-xl font-semibold tracking-tight text-[var(--app-text)] app-break-words">
          {title}
        </h1>
        {subtitle && (
          <p className="m-0 mt-1 text-xs sm:text-sm text-[var(--app-text-muted)] font-medium app-break-words">
            {subtitle}
          </p>
        )}
      </div>
      {extra ? <div className="shrink-0 w-full lg:w-auto">{extra}</div> : null}
    </div>
  );
}
