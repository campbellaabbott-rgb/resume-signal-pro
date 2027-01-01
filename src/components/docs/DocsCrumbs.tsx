// The docs pages' breadcrumb trail, in a file of its own so /docs loads it
// without the step-formatting helpers (and their config) the MCP page needs.
import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";

export function DocsCrumbs({ items }: { items: ReadonlyArray<{ name: string; path?: string }> }) {
  return (
    <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground mb-6">
      <ol className="flex flex-wrap items-center gap-1">
        {items.map((it, i) => (
          <li key={it.name} className="flex items-center gap-1">
            {i > 0 && <ChevronRight className="w-3.5 h-3.5" aria-hidden />}
            {it.path && i < items.length - 1 ? <Link to={it.path} className="hover:text-foreground hover:underline">{it.name}</Link> : <span aria-current="page" className="text-foreground">{it.name}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}
