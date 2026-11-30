import { Construction } from 'lucide-react';

interface NotImplementedNoticeProps {
  readonly feature: string;
  readonly phase: string;
  readonly summary: string;
}

export function NotImplementedNotice({ feature, phase, summary }: NotImplementedNoticeProps) {
  return (
    <div className="mx-auto mt-10 max-w-xl rounded-xl border border-amber-500/30 bg-amber-500/10 p-6 text-slate-900 dark:text-slate-100">
      <div className="flex items-start gap-3">
        <Construction className="mt-0.5 h-6 w-6 shrink-0 text-amber-500" />
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold">{feature}</h2>
            <span className="rounded bg-amber-500/20 px-2 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-300">
              Not implemented yet · {phase}
            </span>
          </div>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{summary}</p>
        </div>
      </div>
    </div>
  );
}
