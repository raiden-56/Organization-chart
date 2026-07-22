import { useMemo, useCallback } from 'react';
import { Box, Breadcrumbs, Link, Chip } from '@mui/material';
import { ChevronRight } from '@mui/icons-material';
import { useOrganization } from '../hooks/useOrganization';
import { findEmployeePath, getDepartmentColor } from '../utils/tree';
import type { Employee } from '../types/employee';

interface BreadcrumbProps {
  employeeId: string | null;
}

export function Breadcrumb({ employeeId }: BreadcrumbProps) {
  const { tree, selectEmployee, focusNode } = useOrganization();

  const path = useMemo(() => {
    if (!tree || !employeeId) return [];
    return findEmployeePath(tree, employeeId) ?? [];
  }, [tree, employeeId]);

  const handleNavigate = useCallback(
    (emp: Employee) => {
      selectEmployee(emp);
      focusNode(emp.id);
    },
    [selectEmployee, focusNode]
  );

  if (path.length === 0) return null;

  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        py: 1,
        px: 2,
        backgroundColor: 'rgba(255,255,255,0.9)',
        backdropFilter: 'blur(8px)',
        borderRadius: 2,
        boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
        overflow: 'auto',
        whiteSpace: 'nowrap',
        animation: 'fadeIn 0.2s ease-in-out',
        '@keyframes fadeIn': {
          from: { opacity: 0, transform: 'translateY(-4px)' },
          to: { opacity: 1, transform: 'translateY(0)' },
        },
      }}
      aria-label="Organization hierarchy"
    >
      <Breadcrumbs
        separator={<ChevronRight sx={{ fontSize: 16 }} />}
        maxItems={5}
      >
        {path.map((emp, index) => {
          const isLast = index === path.length - 1;
          const color = getDepartmentColor(emp.department);

          return isLast ? (
            <Chip
              key={emp.id}
              label={emp.name}
              size="small"
              sx={{
                fontWeight: 700,
                fontSize: '0.75rem',
                height: 28,
                backgroundColor: color,
                color: 'white',
              }}
            />
          ) : (
            <Link
              key={emp.id}
              component="button"
              variant="body2"
              underline="hover"
              onClick={() => handleNavigate(emp)}
              sx={{
                fontWeight: 500,
                color: 'text.secondary',
                cursor: 'pointer',
                '&:hover': { color },
              }}
            >
              {emp.name}
            </Link>
          );
        })}
      </Breadcrumbs>
    </Box>
  );
}
