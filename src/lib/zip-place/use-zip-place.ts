/**
 * The board page's ZIP read (free jobs R2): loads the ZIP table the first time the location holds a U.S. ZIP,
 * and re-renders once it is in, so the request and the notice both use the town rather than the state.
 * `pending` is true while a bare ZIP waits for the table; the page holds that one request until it is false.
 */
import { useEffect, useState } from "react";
import { loadZipTable, readZip, zipInLocation, zipTableReady, type ZipRead } from "./index";

export function useZipPlace(location: string, country?: string): { read: ZipRead | null; pending: boolean } {
  const found = zipInLocation(location, country);
  const needsTable = !!found && !found.town && !zipTableReady();
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!needsTable) return;
    let live = true;
    void loadZipTable().then(() => { if (live) setTick((n) => n + 1); });
    return () => { live = false; };
  }, [needsTable]);
  return { read: readZip(location, country), pending: needsTable };
}
