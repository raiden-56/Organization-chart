export const NODE_WIDTH = 280;
export const NODE_HEIGHT = 120;
export const HORIZONTAL_SPACING = 80;
export const VERTICAL_SPACING = 150;

export const ANIMATION_DURATION = 300;
export const ANIMATION_EASING = [0.4, 0, 0.2, 1] as const;

export const DEPARTMENT_COLORS: Record<string, string> = {
  Executive: "#b71c1c",
  Engineering: "#1976d2",
  Product: "#7b1fa2",
  Design: "#9c27b0",
  "Data Science": "#00838f",
  Finance: "#00796b",
  "Human Resources": "#d32f2f",
  Operations: "#5d4037",
  Marketing: "#f57c00",
  Sales: "#388e3c",
  "Customer Success": "#6a1b9a",
  IT: "#283593",
  Security: "#37474f",
  Legal: "#455a64",
};

export const DEFAULT_DEPARTMENT_COLOR = "#616161";

export const ORGANIZATION_DEPARTMENTS = [
  "Engineering",
  "Product",
  "Design",
  "Finance",
  "Human Resources",
  "Operations",
  "Marketing",
  "Sales",
  "Customer Success",
  "IT",
  "Security",
  "Legal",
] as const;

export const ORGANIZATION_ROLES = [
  "Manager",
  "Senior Manager",
  "Team Lead",
  "Senior Specialist",
  "Specialist",
  "Analyst",
  "Coordinator",
  "Associate",
  "Intern",
] as const;

export const TREE_LAYOUT_CONFIG = {
  nodeSize: {
    width: NODE_WIDTH + HORIZONTAL_SPACING,
    height: NODE_HEIGHT + VERTICAL_SPACING,
  },
  orientation: "horizontal" as const,
  translateX: 200,
  translateY: 300,
};
