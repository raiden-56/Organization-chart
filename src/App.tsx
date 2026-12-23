import { lazy, Suspense, useEffect } from "react";
import { Provider } from "react-redux";
import { CssBaseline, ThemeProvider } from "@mui/material";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { store } from "./features/organization/store/store";
import { start } from "./features/organization/store/organizationSlice";
import { useAppDispatch, useAppSelector } from "./features/organization/hooks/useRedux";
import { AppShell } from "./features/organization/components/AppShell";
import { ErrorState } from "./shared/components/ErrorState";
import { LoadingSkeleton } from "./shared/components/LoadingSkeleton";
import theme from "./shared/theme/theme";

const pages = {
  OrganizationPage: () => import("./features/organization/pages/OrganizationPage"),
  PeoplePage: () => import("./features/organization/pages/PeoplePage"),
  TeamsPage: () => import("./features/organization/pages/TeamsPage"),
  MyTeamsPage: () => import("./features/organization/pages/MyTeamsPage"),
  InsightsPage: () => import("./features/organization/pages/InsightsPage"),
  ChangesPage: () => import("./features/organization/pages/ChangesPage"),
  AdminPage: () => import("./features/organization/pages/AdminPage"),
  HelpPage: () => import("./features/organization/pages/HelpPage"),
  EntryPages: () => import("./features/organization/pages/EntryPages"),
};
const OrganizationPage = lazy(pages.OrganizationPage);
const PeoplePage = lazy(pages.PeoplePage);
const TeamsPage = lazy(pages.TeamsPage);
const MyTeamsPage = lazy(pages.MyTeamsPage);
const InsightsPage = lazy(pages.InsightsPage);
const ChangesPage = lazy(pages.ChangesPage);
const AdminPage = lazy(pages.AdminPage);
const HelpPage = lazy(pages.HelpPage);
const EntryPages = lazy(pages.EntryPages);

/** The other pages are fetched once the first one is on screen, so moving between them doesn't wait. */
function usePagesAhead(ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => Object.values(pages).forEach((load) => void load().catch(() => {})), 2000);
    return () => clearTimeout(timer);
  }, [ready]);
}

function Screens() {
  const dispatch = useAppDispatch();
  const status = useAppSelector((s) => s.organization.status);
  const error = useAppSelector((s) => s.organization.error);
  const entry = useAppSelector((s) => s.organization.entry);
  usePagesAhead(status === "ready");
  if (status === "loading") return <LoadingSkeleton />;
  if (status === "error") return <ErrorState message={error ?? ""} onRetry={() => void dispatch(start())} />;
  if (entry) return <Suspense fallback={<LoadingSkeleton />}><EntryPages entry={entry} /></Suspense>;
  return (
    <Suspense fallback={<LoadingSkeleton />}>
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/organization" element={<OrganizationPage />} />
          <Route path="/people" element={<PeoplePage />} />
          <Route path="/teams" element={<TeamsPage />} />
          <Route path="/my-teams" element={<MyTeamsPage />} />
          <Route path="/insights" element={<InsightsPage />} />
          <Route path="/changes" element={<ChangesPage />} />
          <Route path="/admin" element={<Navigate to="/admin/overview" replace />} />
          <Route path="/admin/:tab" element={<AdminPage />} />
          <Route path="/help" element={<HelpPage />} />
          <Route path="*" element={<Navigate to="/organization" replace />} />
        </Route>
      </Routes>
    </Suspense>
  );
}

function App() {
  return (
    <Provider store={store}>
      <ThemeProvider theme={theme} defaultMode="system">
        <CssBaseline enableColorScheme />
        <BrowserRouter><Screens /></BrowserRouter>
      </ThemeProvider>
    </Provider>
  );
}

export default App;
