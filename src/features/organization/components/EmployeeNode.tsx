import { memo, useCallback, useMemo } from "react";
import { Handle, Position } from "@xyflow/react";
import type { NodeProps } from "@xyflow/react";
import { Box, Typography, Avatar, Chip, Badge } from "@mui/material";
import { ExpandMore, ExpandLess, People } from "@mui/icons-material";
import { motion } from "framer-motion";
import type { EmployeeNodeData } from "../types/employee";
import { getDepartmentColor, getDirectReportsCount } from "../utils/tree";

function EmployeeNodeComponent({ data, selected }: NodeProps) {
  const nodeData = data as unknown as EmployeeNodeData;
  const { employee, isExpanded, isHighlighted, depth } = nodeData;

  const departmentColor = useMemo(
    () => getDepartmentColor(employee.department),
    [employee.department],
  );

  const directReportsCount = useMemo(
    () => getDirectReportsCount(employee),
    [employee],
  );

  const handleExpandToggle = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      nodeData.onExpandToggle(employee.id);
    },
    [nodeData, employee.id],
  );

  const handleClick = useCallback(() => {
    nodeData.onSelect(employee);
  }, [nodeData, employee]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        nodeData.onSelect(employee);
      }
      if (e.key === "ArrowRight" && employee.hasChildren) {
        nodeData.onExpandToggle(employee.id);
      }
      if (e.key === "ArrowLeft" && isExpanded) {
        nodeData.onExpandToggle(employee.id);
      }
    },
    [nodeData, employee, isExpanded],
  );

  const initials = employee.name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  return (
    <>
      {depth > 0 && (
        <Handle
          type="target"
          position={Position.Top}
          style={{
            width: 8,
            height: 8,
            backgroundColor: departmentColor,
            border: "2px solid white",
          }}
        />
      )}

      <motion.div
        initial={{ opacity: 0, scale: 0.8 }}
        animate={{
          opacity: 1,
          scale: isHighlighted ? 1.05 : 1,
        }}
        transition={{ duration: 0.25, ease: [0.4, 0, 0.2, 1] }}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        tabIndex={0}
        role="button"
        aria-label={`${employee.name}, ${employee.designation}. ${directReportsCount} direct reports.`}
        aria-expanded={employee.hasChildren ? isExpanded : undefined}
        style={{
          width: 260,
          padding: 16,
          borderRadius: 12,
          backgroundColor: "#ffffff",
          cursor: "pointer",
          outline: "none",
          boxShadow: isHighlighted
            ? `0 0 0 3px ${departmentColor}, 0 8px 24px rgba(0,0,0,0.15)`
            : selected
              ? "0 0 0 2px #1976d2, 0 4px 16px rgba(0,0,0,0.1)"
              : "0 2px 8px rgba(0,0,0,0.08)",
          transition: "box-shadow 0.2s ease",
          borderLeft: `4px solid ${departmentColor}`,
          position: "relative",
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
          <Badge
            overlap="circular"
            anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
            badgeContent={
              employee.hasChildren ? (
                <Box
                  sx={{
                    width: 18,
                    height: 18,
                    borderRadius: "50%",
                    backgroundColor: departmentColor,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    border: "2px solid white",
                  }}
                >
                  <People sx={{ fontSize: 10, color: "white" }} />
                </Box>
              ) : null
            }
          >
            <Avatar
              sx={{
                width: 48,
                height: 48,
                bgcolor: departmentColor,
                fontSize: "0.9rem",
                fontWeight: 700,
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

          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography
              variant="subtitle2"
              sx={{
                fontWeight: 700,
                lineHeight: 1.3,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {employee.name}
            </Typography>
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{
                display: "block",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {employee.designation}
            </Typography>
          </Box>

          {employee.hasChildren && (
            <motion.button
              whileHover={{ scale: 1.15 }}
              whileTap={{ scale: 0.9 }}
              onClick={handleExpandToggle}
              aria-label={isExpanded ? "Collapse" : "Expand"}
              tabIndex={-1}
              style={{
                width: 28,
                height: 28,
                borderRadius: "50%",
                border: "none",
                backgroundColor: `${departmentColor}15`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                flexShrink: 0,
              }}
            >
              {isExpanded ? (
                <ExpandLess sx={{ fontSize: 16, color: departmentColor }} />
              ) : (
                <ExpandMore sx={{ fontSize: 16, color: departmentColor }} />
              )}
            </motion.button>
          )}
        </Box>

        <Box sx={{ display: "flex", alignItems: "center", gap: 1, mt: 1.5 }}>
          <Chip
            label={employee.department}
            size="small"
            sx={{
              height: 20,
              fontSize: "0.65rem",
              fontWeight: 600,
              backgroundColor: `${departmentColor}15`,
              color: departmentColor,
              "& .MuiChip-label": { px: 1 },
            }}
          />
          {directReportsCount > 0 && (
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ ml: "auto" }}
            >
              {directReportsCount} report{directReportsCount !== 1 ? "s" : ""}
            </Typography>
          )}
        </Box>
      </motion.div>

      {employee.hasChildren && (
        <Handle
          type="source"
          position={Position.Bottom}
          style={{
            width: 8,
            height: 8,
            backgroundColor: departmentColor,
            border: "2px solid white",
          }}
        />
      )}
    </>
  );
}

export const EmployeeNode = memo(EmployeeNodeComponent);
