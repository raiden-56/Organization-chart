import { useState, useCallback, useRef, useEffect } from 'react';
import {
  Box,
  TextField,
  InputAdornment,
  IconButton,
  List,
  ListItemButton,
  ListItemText,
  ListItemIcon,
  Paper,
  Typography,
  Chip,
  ClickAwayListener,
} from '@mui/material';
import { Search, Person, Clear } from '@mui/icons-material';
import { useOrganization } from '../hooks/useOrganization';
import type { Employee } from '../types/employee';
import { getDepartmentColor } from '../utils/tree';

export function SearchBar() {
  const { flatEmployees, searchResults, search, clearSearch, selectEmployee, focusNode } =
    useOrganization();
  const [isOpen, setIsOpen] = useState(false);
  const [localQuery, setLocalQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  const handleInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const value = e.target.value;
      setLocalQuery(value);

      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }

      debounceRef.current = setTimeout(() => {
        search(value);
      }, 200);
    },
    [search]
  );

  const handleClear = useCallback(() => {
    setLocalQuery('');
    clearSearch();
    setIsOpen(false);
    inputRef.current?.focus();
  }, [clearSearch]);

  const handleSelectEmployee = useCallback(
    (employee: Employee) => {
      selectEmployee(employee);
      focusNode(employee.id);
      setIsOpen(false);
      setLocalQuery('');
      clearSearch();
    },
    [selectEmployee, focusNode, clearSearch]
  );

  const matchedEmployees = flatEmployees.filter((emp: Employee) =>
    searchResults.includes(emp.id)
  );

  useEffect(() => {
    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
    };
  }, []);

  return (
    <ClickAwayListener onClickAway={() => setIsOpen(false)}>
      <Box sx={{ position: 'relative', width: '100%', maxWidth: 400 }}>
        <TextField
          fullWidth
          size="small"
          placeholder="Search employees..."
          value={localQuery}
          onChange={handleInputChange}
          onFocus={() => { if (localQuery) setIsOpen(true); }}
          inputRef={inputRef}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <Search color="action" />
                </InputAdornment>
              ),
              endAdornment: localQuery ? (
                <InputAdornment position="end">
                  <IconButton size="small" onClick={handleClear} aria-label="Clear search">
                    <Clear fontSize="small" />
                  </IconButton>
                </InputAdornment>
              ) : undefined,
            },
          }}
          sx={{
            '& .MuiOutlinedInput-root': {
              borderRadius: 3,
              backgroundColor: 'background.paper',
            },
          }}
          aria-label="Search employees"
          aria-expanded={isOpen}
          aria-controls="search-results-list"
        />

        {isOpen && matchedEmployees.length > 0 && (
          <Paper
            id="search-results-list"
            role="listbox"
            sx={{
              position: 'absolute',
              top: '100%',
              left: 0,
              right: 0,
              mt: 1,
              zIndex: 1300,
              maxHeight: 320,
              overflow: 'auto',
              boxShadow: '0 4px 20px rgba(0,0,0,0.15)',
              animation: 'fadeIn 0.15s ease-in-out',
              '@keyframes fadeIn': {
                from: { opacity: 0, transform: 'translateY(-4px)' },
                to: { opacity: 1, transform: 'translateY(0)' },
              },
            }}
          >
            <List dense disablePadding>
              {matchedEmployees.map((employee: Employee) => (
                <ListItemButton
                  key={employee.id}
                  onClick={() => handleSelectEmployee(employee)}
                  role="option"
                >
                  <ListItemIcon sx={{ minWidth: 36 }}>
                    <Person fontSize="small" />
                  </ListItemIcon>
                  <ListItemText
                    primary={employee.name}
                    secondary={
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.5 }}>
                        <Typography variant="caption" color="text.secondary">
                          {employee.designation}
                        </Typography>
                        <Chip
                          label={employee.department}
                          size="small"
                          sx={{
                            height: 18,
                            fontSize: '0.65rem',
                            backgroundColor: getDepartmentColor(employee.department),
                            color: 'white',
                          }}
                        />
                      </Box>
                    }
                  />
                </ListItemButton>
              ))}
            </List>
          </Paper>
        )}

        {isOpen && localQuery && matchedEmployees.length === 0 && (
          <Paper
            sx={{
              position: 'absolute',
              top: '100%',
              left: 0,
              right: 0,
              mt: 1,
              zIndex: 1300,
              p: 2,
              textAlign: 'center',
              animation: 'fadeIn 0.15s ease-in-out',
              '@keyframes fadeIn': {
                from: { opacity: 0, transform: 'translateY(-4px)' },
                to: { opacity: 1, transform: 'translateY(0)' },
              },
            }}
          >
            <Typography variant="body2" color="text.secondary">
              No employees found matching &quot;{localQuery}&quot;
            </Typography>
          </Paper>
        )}
      </Box>
    </ClickAwayListener>
  );
}
