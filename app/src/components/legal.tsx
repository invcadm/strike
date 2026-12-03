import type { ReactNode } from "react";
import { PageHead } from "./ui";

/** Shared shell for legal/policy pages. Keeps long-form copy readable. */
export function LegalPage({
  eyebrow,
  title,
  updated,
  children,
}: {
  eyebrow: string;
  title: string;
  updated: string;
  children: ReactNode;
}) {
  return (
    <article className="mx-auto max-w-3xl">
      <PageHead eyebrow={eyebrow} title={title}>
        <p className="num text-xs uppercase tracking-[0.14em] text-dim">Last updated {updated}</p>
      </PageHead>
      <div className="space-y-9 text-[15px] leading-relaxed text-muted [&_a]:text-fg [&_a]:underline [&_a]:decoration-line-strong [&_a]:underline-offset-4 [&_a:hover]:text-amber [&_code]:rounded [&_code]:border [&_code]:border-line [&_code]:bg-raise [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[12px] [&_code]:text-fg [&_h2]:mb-3 [&_h2]:font-display [&_h2]:text-xl [&_h2]:font-medium [&_h2]:tracking-tight [&_h2]:text-fg [&_h3]:mb-2 [&_h3]:font-medium [&_h3]:text-fg [&_li]:pl-1 [&_p]:max-w-none [&_strong]:text-fg [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5">
        {children}
      </div>
      <p className="mt-10 border-t border-line pt-4 text-[11px] leading-relaxed text-dim">
        This page is a template, not legal advice. Have counsel review it before real-money use.
      </p>
    </article>
  );
}