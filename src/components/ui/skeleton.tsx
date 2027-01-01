import { cn } from "@/lib/utils";

/** A placeholder bar: a muted fill with a light band sweeping across it
 * (skeleton-shimmer in src/index.css); reduced motion leaves the plain bar. */
function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("skeleton-shimmer rounded-md", className)} {...props} />;
}

export { Skeleton };
