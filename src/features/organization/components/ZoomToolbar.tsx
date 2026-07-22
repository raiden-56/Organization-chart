import { Box, IconButton, Tooltip, Divider, Button } from '@mui/material';
import {
  ZoomIn,
  ZoomOut,
  CenterFocusStrong,
  UnfoldMore,
  UnfoldLess,
} from '@mui/icons-material';
import { useOrganization } from '../hooks/useOrganization';

interface ZoomToolbarProps {
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFitView: () => void;
}

export function ZoomToolbar({ onZoomIn, onZoomOut, onFitView }: ZoomToolbarProps) {
  const { expandAll, collapseAll } = useOrganization();

  const buttonSx = {
    backgroundColor: 'background.paper',
    '&:hover': { backgroundColor: 'grey.100' },
    boxShadow: 1,
  };

  return (
    <Box
      sx={{
        position: 'absolute',
        bottom: 24,
        left: '50%',
        transform: 'translateX(-50%)',
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        p: 1,
        borderRadius: 3,
        backgroundColor: 'rgba(255,255,255,0.95)',
        backdropFilter: 'blur(8px)',
        boxShadow: '0 4px 20px rgba(0,0,0,0.12)',
        zIndex: 10,
        animation: 'slideUp 0.3s ease-out',
        '@keyframes slideUp': {
          from: { opacity: 0, transform: 'translateX(-50%) translateY(20px)' },
          to: { opacity: 1, transform: 'translateX(-50%) translateY(0)' },
        },
      }}
      role="toolbar"
      aria-label="Chart controls"
    >
      <Tooltip title="Zoom In">
        <IconButton
          onClick={onZoomIn}
          size="small"
          sx={buttonSx}
          aria-label="Zoom in"
        >
          <ZoomIn fontSize="small" />
        </IconButton>
      </Tooltip>

      <Tooltip title="Zoom Out">
        <IconButton
          onClick={onZoomOut}
          size="small"
          sx={buttonSx}
          aria-label="Zoom out"
        >
          <ZoomOut fontSize="small" />
        </IconButton>
      </Tooltip>

      <Tooltip title="Fit View">
        <IconButton
          onClick={onFitView}
          size="small"
          sx={buttonSx}
          aria-label="Fit view"
        >
          <CenterFocusStrong fontSize="small" />
        </IconButton>
      </Tooltip>

      <Divider orientation="vertical" flexItem sx={{ mx: 0.5 }} />

      <Tooltip title="Expand All">
        <Button
          size="small"
          startIcon={<UnfoldMore />}
          onClick={expandAll}
          sx={{ ...buttonSx, minWidth: 'auto', px: 1.5 }}
          aria-label="Expand all nodes"
        >
          Expand
        </Button>
      </Tooltip>

      <Tooltip title="Collapse All">
        <Button
          size="small"
          startIcon={<UnfoldLess />}
          onClick={collapseAll}
          sx={{ ...buttonSx, minWidth: 'auto', px: 1.5 }}
          aria-label="Collapse all nodes"
        >
          Collapse
        </Button>
      </Tooltip>
    </Box>
  );
}
