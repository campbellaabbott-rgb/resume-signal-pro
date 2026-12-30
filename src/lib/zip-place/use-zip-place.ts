/**
 * The board page's ZIP read (free jobs R2): loads the ZIP table the first time the location holds a U.S. ZIP,
 * and re-renders once it is in, so the request and the notice both use the town rather than the state.
 * `pending` is true only while a bare ZIP waits for the table load to SETTLE: a failed load (offline, a stale
 * chunk after a deploy) ends it too, and the read then falls back to the ZIP's state, so a page that holds its
 * first request on `pending` is never held for good.
 */
import { useEffect, useState } from "react";
import { loadZipTable, readZip, zipInLocation, zipTableReady, type ZipRead } from "./index";

export function useZipPlace(location: string, country?: string): { read: ZipRead | null; pending: boolean } {
  const found = zipInLocation(location, country);
  const needsTable = !!found && !found.town && !zipTableReady();
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!needsTable) return;
    let live = true;
    void loadZipTable().finally(() => { if (live) setSettled(true); });
    return () => { live = false; };
  }, [needsTable]);
  return { read: readZip(location, country), pending: needsTable && !settled };
}
