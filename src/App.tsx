import { Provider } from 'react-redux';
import { ThemeProvider, CssBaseline } from '@mui/material';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { store } from './features/organization/store/store';
import theme from './shared/theme/theme';
import { OrganizationPage } from './features/organization/pages/OrganizationPage';

function App() {
  return (
    <Provider store={store}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<Navigate to="/organization" replace />} />
            <Route path="/organization" element={<OrganizationPage />} />
            <Route path="*" element={<Navigate to="/organization" replace />} />
          </Routes>
        </BrowserRouter>
      </ThemeProvider>
    </Provider>
  );
}

export default App;
