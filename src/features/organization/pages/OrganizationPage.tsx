import { useEffect } from 'react';
import { Box, Typography } from '@mui/material';
import { useOrganization } from '../hooks/useOrganization';
import { OrganizationChart } from '../components/OrganizationChart';
import { LoadingSkeleton } from '../../../shared/components/LoadingSkeleton';
import { ErrorState } from '../../../shared/components/ErrorState';
import { EmptyState } from '../../../shared/components/EmptyState';

export function OrganizationPage() {
  const { loadOrganization, loading, error, tree } = useOrganization();

  useEffect(() => {
    loadOrganization();
  }, [loadOrganization]);

  return (
    <Box sx={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
      <Box
        sx={{
          p: 2,
          borderBottom: 1,
          borderColor: 'divider',
          backgroundColor: 'background.paper',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <Typography variant="h5" sx={{ fontWeight: 700 }}>
          Organization Chart
        </Typography>
      </Box>
      <Box sx={{ flex: 1, overflow: 'hidden' }}>
        {loading && <LoadingSkeleton />}
        {!loading && error && <ErrorState message={error} onRetry={loadOrganization} />}
        {!loading && !error && !tree && (
          <EmptyState
            title="No organization data"
            description="Click the button below to load the organization chart."
            actionLabel="Load Organization"
            onAction={loadOrganization}
          />
        )}
        {!loading && !error && tree && <OrganizationChart />}
      </Box>
    </Box>
  );
}
