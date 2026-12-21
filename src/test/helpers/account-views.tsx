import { useEffect, useState, type ReactNode } from "react";
import { act } from "@testing-library/react";
import { MemoryRouter, useNavigate, type NavigateFunction } from "react-router-dom";
import { ACCOUNT_VIEWS, accountViewHref, type AccountViewName } from "@/lib/account-views";

let go: NavigateFunction | null = null;

/** Opens each view once, as a person clicking through does, and stops at `end`. */
function OpenEveryView({ end }: { end: AccountViewName }) {
  const navigate = useNavigate();
  go = navigate;
  const [step, setStep] = useState(0);
  const path = [...ACCOUNT_VIEWS, end];
  useEffect(() => {
    if (step >= path.length) return;
    navigate(accountViewHref(path[step]));
    setStep(step + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one move per step
  }, [step]);
  return null;
}

/** <Account/> with every view mounted, for a test of what the page does rather than where it sits. */
export function EveryAccountView({ children, end = "applications" }: { children: ReactNode; end?: AccountViewName }) {
  return <MemoryRouter initialEntries={["/account"]}>{children}<OpenEveryView end={end} /></MemoryRouter>;
}

export const openView = async (view: AccountViewName) => { await act(async () => { go!(accountViewHref(view)); }); };
