import { useMemo, useCallback, useState } from "react";
import {
  Drawer,
  Box,
  Typography,
  Avatar,
  Chip,
  IconButton,
  Divider,
  List,
  ListItem,
  ListItemAvatar,
  ListItemText,
  Badge,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
} from "@mui/material";
import {
  Add,
  Close,
  ArrowUpward,
  People,
  BusinessCenter,
} from "@mui/icons-material";
import type { Employee } from "../types/employee";
import { getDepartmentColor, getDirectReportsCount } from "../utils/tree";
import { useOrganization } from "../hooks/useOrganization";
import { ORGANIZATION_DEPARTMENTS, ORGANIZATION_ROLES } from "../constants";

interface EmployeeDetailsDrawerProps {
  open: boolean;
  employee: Employee | null;
  onClose: () => void;
}

function getInitials(name: string): string {
  return name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}

export function EmployeeDetailsDrawer({
  open,
  employee,
  onClose,
}: EmployeeDetailsDrawerProps) {
  const { flatEmployees, selectEmployee, focusNode, addEmployee } =
    useOrganization();
  const [addUserOpen, setAddUserOpen] = useState(false);
  const [newUserName, setNewUserName] = useState("");
  const [newUserEmail, setNewUserEmail] = useState("");
  const [newUserDepartment, setNewUserDepartment] = useState("");
  const [newUserRole, setNewUserRole] = useState("");

  const manager = useMemo(() => {
    if (!employee?.managerId) return null;
    return (
      flatEmployees.find((emp: Employee) => emp.id === employee.managerId) ??
      null
    );
  }, [employee, flatEmployees]);

  const directReports = useMemo(() => {
    if (!employee?.children) return [];
    return employee.children;
  }, [employee]);

  const departmentColor = useMemo(
    () => getDepartmentColor(employee?.department ?? ""),
    [employee],
  );

  const directReportsCount = useMemo(
    () => (employee ? getDirectReportsCount(employee) : 0),
    [employee],
  );

  const handleEmployeeClick = useCallback(
    (emp: Employee) => {
      selectEmployee(emp);
      focusNode(emp.id);
    },
    [selectEmployee, focusNode],
  );

  const handleAddUser = useCallback(() => {
    if (
      !employee ||
      !newUserName.trim() ||
      !newUserEmail.trim().includes("@") ||
      !newUserDepartment ||
      !newUserRole
    )
      return;

    const newEmployee: Employee = {
      id: `employee-${Date.now()}`,
      name: newUserName.trim(),
      email: newUserEmail.trim(),
      designation: newUserRole,
      department: newUserDepartment,
      managerId: employee.id,
      hasChildren: false,
      children: [],
    };

    addEmployee(employee.id, newEmployee);
    setNewUserName("");
    setNewUserEmail("");
    setNewUserDepartment("");
    setNewUserRole("");
    setAddUserOpen(false);
  }, [
    addEmployee,
    employee,
    newUserDepartment,
    newUserEmail,
    newUserName,
    newUserRole,
  ]);

  const initials = employee ? getInitials(employee.name) : "";

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      slotProps={{
        paper: {
          sx: {
            width: { xs: "100%", sm: 400 },
            borderTopLeftRadius: 16,
            borderBottomLeftRadius: 16,
          },
        },
      }}
    >
      {employee && (
        <Box sx={{ height: "100%", display: "flex", flexDirection: "column" }}>
          <Box
            sx={{
              p: 3,
              background: `linear-gradient(135deg, ${departmentColor}15, ${departmentColor}05)`,
              borderBottom: `2px solid ${departmentColor}30`,
            }}
          >
            <Box
              sx={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
              }}
            >
              <Badge
                overlap="circular"
                anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
                badgeContent={
                  directReportsCount > 0 ? (
                    <Chip
                      label={directReportsCount}
                      size="small"
                      sx={{
                        height: 22,
                        fontSize: "0.7rem",
                        fontWeight: 700,
                        backgroundColor: departmentColor,
                        color: "white",
                      }}
                    />
                  ) : null
                }
              >
                <Avatar
                  sx={{
                    width: 72,
                    height: 72,
                    bgcolor: departmentColor,
                    fontSize: "1.4rem",
                    fontWeight: 700,
                    boxShadow: `0 4px 12px ${departmentColor}40`,
                  }}
                >
                  {employee.image ? (
                    <img
                      src={employee.image}
                      alt={employee.name}
                      style={{
                        width: "100%",
                        height: "100%",
                        objectFit: "cover",
                        borderRadius: "50%",
                      }}
                    />
                  ) : (
                    initials
                  )}
                </Avatar>
              </Badge>
              <IconButton onClick={onClose} aria-label="Close details">
                <Close />
              </IconButton>
            </Box>

            <Typography variant="h5" sx={{ mt: 2, fontWeight: 700 }}>
              {employee.name}
            </Typography>
            <Typography variant="body1" color="text.secondary">
              {employee.designation}
            </Typography>
            <Chip
              label={employee.department}
              size="small"
              sx={{
                mt: 1.5,
                fontWeight: 600,
                backgroundColor: `${departmentColor}20`,
                color: departmentColor,
              }}
            />

            <Button
              variant="contained"
              size="small"
              startIcon={<Add />}
              onClick={() => setAddUserOpen(true)}
              sx={{ mt: 2, borderRadius: 2, textTransform: "none" }}
            >
              Add user under this role
            </Button>
          </Box>

          <Box sx={{ flex: 1, overflow: "auto", p: 3 }}>
            {manager && (
              <Box sx={{ mb: 3 }}>
                <Typography
                  variant="subtitle2"
                  color="text.secondary"
                  sx={{
                    mb: 1,
                    display: "flex",
                    alignItems: "center",
                    gap: 0.5,
                  }}
                >
                  <ArrowUpward sx={{ fontSize: 14 }} />
                  Reports To
                </Typography>
                <List dense disablePadding>
                  <ListItem
                    onClick={() => handleEmployeeClick(manager)}
                    sx={{
                      borderRadius: 2,
                      cursor: "pointer",
                      border: "1px solid",
                      borderColor: "grey.200",
                      "&:hover": { backgroundColor: "grey.50" },
                    }}
                  >
                    <ListItemAvatar>
                      <Avatar
                        sx={{
                          width: 40,
                          height: 40,
                          bgcolor: getDepartmentColor(manager.department),
                          fontSize: "0.8rem",
                          fontWeight: 700,
                        }}
                      >
                        {getInitials(manager.name)}
                      </Avatar>
                    </ListItemAvatar>
                    <ListItemText
                      primary={manager.name}
                      secondary={manager.designation}
                    />
                  </ListItem>
                </List>
              </Box>
            )}

            <Divider sx={{ my: 2 }} />

            <Box sx={{ display: "flex", gap: 3, mb: 3 }}>
              <Box sx={{ flex: 1 }}>
                <Typography variant="caption" color="text.secondary">
                  Employee ID
                </Typography>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  #{employee.id}
                </Typography>
              </Box>
              <Box sx={{ flex: 1 }}>
                <Typography variant="caption" color="text.secondary">
                  Direct Reports
                </Typography>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  {directReportsCount}
                </Typography>
              </Box>
            </Box>

            {employee.email && (
              <Box sx={{ mb: 3 }}>
                <Typography variant="caption" color="text.secondary">
                  Email address
                </Typography>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  {employee.email}
                </Typography>
              </Box>
            )}

            {directReports.length > 0 && (
              <Box>
                <Typography
                  variant="subtitle2"
                  color="text.secondary"
                  sx={{
                    mb: 1,
                    display: "flex",
                    alignItems: "center",
                    gap: 0.5,
                  }}
                >
                  <People sx={{ fontSize: 14 }} />
                  Direct Reports ({directReports.length})
                </Typography>
                <List dense disablePadding sx={{ mt: 1 }}>
                  {directReports.map((report) => {
                    const reportColor = getDepartmentColor(report.department);
                    return (
                      <ListItem
                        key={report.id}
                        onClick={() => handleEmployeeClick(report)}
                        sx={{
                          borderRadius: 2,
                          cursor: "pointer",
                          mb: 0.5,
                          border: "1px solid",
                          borderColor: "grey.100",
                          "&:hover": { backgroundColor: "grey.50" },
                        }}
                      >
                        <ListItemAvatar>
                          <Avatar
                            sx={{
                              width: 36,
                              height: 36,
                              bgcolor: reportColor,
                              fontSize: "0.7rem",
                              fontWeight: 700,
                            }}
                          >
                            {getInitials(report.name)}
                          </Avatar>
                        </ListItemAvatar>
                        <ListItemText
                          primary={report.name}
                          secondary={
                            <Box
                              sx={{
                                display: "flex",
                                alignItems: "center",
                                gap: 0.5,
                              }}
                            >
                              <BusinessCenter sx={{ fontSize: 10 }} />
                              {report.designation}
                            </Box>
                          }
                        />
                        {report.hasChildren && (
                          <Chip
                            label={`${report.children?.length ?? 0} reports`}
                            size="small"
                            sx={{
                              height: 20,
                              fontSize: "0.6rem",
                              backgroundColor: `${reportColor}15`,
                              color: reportColor,
                            }}
                          />
                        )}
                      </ListItem>
                    );
                  })}
                </List>
              </Box>
            )}

            {directReports.length === 0 && !manager && (
              <Box sx={{ textAlign: "center", py: 4 }}>
                <BusinessCenter
                  sx={{ fontSize: 40, color: "text.secondary", opacity: 0.5 }}
                />
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ mt: 1 }}
                >
                  This is the root of the organization chart.
                </Typography>
              </Box>
            )}
          </Box>
        </Box>
      )}

      <Dialog
        open={addUserOpen}
        onClose={() => setAddUserOpen(false)}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle>Add user under {employee?.name}</DialogTitle>
        <DialogContent sx={{ display: "grid", gap: 2, pt: "8px !important" }}>
          <TextField
            autoFocus
            label="Full name"
            value={newUserName}
            onChange={(event) => setNewUserName(event.target.value)}
            required
          />
          <TextField
            label="Email address"
            type="email"
            value={newUserEmail}
            onChange={(event) => setNewUserEmail(event.target.value)}
            required
          />
          <FormControl fullWidth required>
            <InputLabel id="new-user-department-label">Department</InputLabel>
            <Select
              labelId="new-user-department-label"
              label="Department"
              value={newUserDepartment}
              onChange={(event) => setNewUserDepartment(event.target.value)}
            >
              {ORGANIZATION_DEPARTMENTS.map((department) => (
                <MenuItem key={department} value={department}>
                  {department}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <FormControl fullWidth required>
            <InputLabel id="new-user-role-label">Role</InputLabel>
            <Select
              labelId="new-user-role-label"
              label="Role"
              value={newUserRole}
              onChange={(event) => setNewUserRole(event.target.value)}
            >
              {ORGANIZATION_ROLES.map((role) => (
                <MenuItem key={role} value={role}>
                  {role}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setAddUserOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            onClick={handleAddUser}
            disabled={
              !newUserName.trim() ||
              !newUserEmail.trim().includes("@") ||
              !newUserDepartment ||
              !newUserRole
            }
          >
            Add user
          </Button>
        </DialogActions>
      </Dialog>
    </Drawer>
  );
}
