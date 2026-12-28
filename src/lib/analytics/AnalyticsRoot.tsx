/**
 * Mounted once inside the router (src/App.tsx): starts the analytics and
 * records every route change as a page view. Renders nothing.
 */
import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { notePage, startAnalytics } from "./index";

export function AnalyticsRoot(): null {
  const { pathname } = useLocation();
  useEffect(() => {
    startAnalytics();
  }, []);
  useEffect(() => {
    notePage(pathname);
  }, [pathname]);
  return null;
}
