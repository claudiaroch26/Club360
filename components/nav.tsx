"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "Dashboard" },
  { href: "/fans", label: "Fans" },
  { href: "/segments", label: "Segments" },
  { href: "/journey", label: "Journey" },
  { href: "/data-quality", label: "Data Quality" },
];

export function Nav() {
  const path = usePathname();
  const active = (href: string) =>
    href === "/" ? path === "/" : href === "/fans" ? path.startsWith("/fan") : path.startsWith(href);
  return (
    <header className="border-b border-white/10 bg-black">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link href="/" className="text-xl font-black tracking-tight">
          CLUB<span className="text-tiger">360</span>
          <span className="ml-3 hidden text-xs font-semibold uppercase tracking-[0.25em] text-steel sm:inline">
            Madrid Tigers
          </span>
        </Link>
        <nav className="flex gap-1">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={`rounded px-3 py-1.5 text-sm font-semibold transition-colors ${
                active(l.href) ? "bg-tiger text-ink" : "text-white/80 hover:bg-white/10"
              }`}
            >
              {l.label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
