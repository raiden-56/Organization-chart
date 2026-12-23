import { lazy, Suspense } from "react";
import { Provider } from "react-redux";
import { CssBaseline, ThemeProvider } from "@mui/material";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { store } from "./features/organization/store/store";
import { fetchOrganization } from "./features/organization/store/organizationSlice";
import { useAppDispatch, useAppSelector } from "./features/organization/hooks/useRedux";
import { AppShell } from "./features/organization/components/AppShell";
import { OrganizationPage } from "./features/organization/pages/OrganizationPage";
import { PeoplePage } from "./features/organization/pages/PeoplePage";
import { TeamsPage } from "./features/organization/pages/TeamsPage";
import { MyTeamsPage } from "./features/organization/pages/MyTeamsPage";
import { HelpPage } from "./features/organization/pages/HelpPage";
import { ErrorState } from "./shared/components/ErrorState";
import { LoadingSkeleton } from "./shared/components/LoadingSkeleton";
import theme from "./shared/theme/theme";

const AdminPage = lazy(() => import("./features/organization/pages/AdminPage"));

function Screens() {
  const dispatch = useAppDispatch();
  const status = useAppSelector((s) => s.organization.status);
  const error = useAppSelector((s) => s.organization.error);
  if (status === "loading") return <LoadingSkeleton />;
  if (status === "error") return <ErrorState message={error ?? ""} onRetry={() => void dispatch(fetchOrganization())} />;
  return (
    <Suspense fallback={<LoadingSkeleton />}>
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/organization" element={<OrganizationPage />} />
          <Route path="/people" element={<PeoplePage />} />
          <Route path="/teams" element={<TeamsPage />} />
          <Route path="/my-teams" element={<MyTeamsPage />} />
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
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <BrowserRouter><Screens /></BrowserRouter>
      </ThemeProvider>
    </Provider>
  );
}

export default App;
