import type { ReactNode } from "react";
import { STAGE_LABEL } from "@/lib/format";

export function PageTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="mb-6">
      <h1 className="text-3xl font-black tracking-tight sm:text-4xl">{title}</h1>
      {subtitle && <p className="mt-1 text-steel">{subtitle}</p>}
    </div>
  );
}

export function Card({ title, children, className = "" }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-white/10 bg-white/5 p-5 ${className}`}>
      {title && <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-tiger">{title}</h2>}
      {children}
    </section>
  );
}

export function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/5 p-5">
      <p className="text-xs font-semibold uppercase tracking-wider text-steel">{label}</p>
      <p className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">{value}</p>
      {hint && <p className="mt-1 text-xs text-steel">{hint}</p>}
    </div>
  );
}

const STAGE_STYLE: Record<string, string> = {
  member: "bg-tiger text-ink",
  repeat_customer: "border border-tiger text-tiger",
  customer: "border border-white text-white",
  lapsed: "bg-steel/40 text-white",
  prospect: "border border-dashed border-steel text-steel",
};

export function StageBadge({ stage }: { stage: string }) {
  return (
    <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold ${STAGE_STYLE[stage] ?? ""}`}>
      {STAGE_LABEL[stage] ?? stage}
    </span>
  );
}

export function Pill({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <span
      className={`inline-block whitespace-nowrap rounded px-2 py-0.5 text-xs font-semibold ${
        ok ? "bg-tiger/20 text-tiger" : "bg-white/10 text-steel"
      }`}
    >
      {ok ? "✓" : "✗"} {children}
    </span>
  );
}

export function BarRow({ label, value, max, display }: { label: string; value: number; max: number; display: string }) {
  const width = max > 0 ? Math.max(2, Math.round((100 * value) / max)) : 0;
  return (
    <div className="mb-3 last:mb-0">
      <div className="mb-1 flex justify-between text-sm">
        <span>{label}</span>
        <span className="font-semibold">{display}</span>
      </div>
      <div className="h-2.5 rounded bg-white/10">
        <div className="h-2.5 rounded bg-tiger" style={{ width: `${width}%` }} />
      </div>
    </div>
  );
}

export function TableWrap({ children }: { children: ReactNode }) {
  return <div className="overflow-x-auto rounded-xl border border-white/10">{children}</div>;
}

export const th = "whitespace-nowrap bg-white/5 px-3 py-2 text-left text-xs font-bold uppercase tracking-wider text-steel";
export const td = "border-t border-white/10 px-3 py-2 text-sm align-top";
