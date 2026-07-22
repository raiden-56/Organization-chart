import type { Employee } from '../types/employee';
import { DEPARTMENT_COLORS, DEFAULT_DEPARTMENT_COLOR } from '../constants';

export function getDepartmentColor(department: string): string {
  return DEPARTMENT_COLORS[department] || DEFAULT_DEPARTMENT_COLOR;
}

export function flattenTree(node: Employee): Employee[] {
  const result: Employee[] = [];
  const stack: Employee[] = [node];

  while (stack.length > 0) {
    const current = stack.pop()!;
    result.push(current);

    if (current.children) {
      for (let i = current.children.length - 1; i >= 0; i--) {
        stack.push(current.children[i]);
      }
    }
  }

  return result;
}

export function findEmployeeById(
  node: Employee,
  id: string
): Employee | null {
  if (node.id === id) return node;

  if (node.children) {
    for (const child of node.children) {
      const found = findEmployeeById(child, id);
      if (found) return found;
    }
  }

  return null;
}

export function findEmployeePath(
  node: Employee,
  targetId: string,
  path: Employee[] = []
): Employee[] | null {
  if (node.id === targetId) return [...path, node];

  if (node.children) {
    for (const child of node.children) {
      const result = findEmployeePath(child, targetId, [...path, node]);
      if (result) return result;
    }
  }

  return null;
}

export function searchEmployees(
  employees: Employee[],
  query: string
): string[] {
  if (!query.trim()) return [];

  const lowerQuery = query.toLowerCase();
  return employees
    .filter(
      (emp) =>
        emp.name.toLowerCase().includes(lowerQuery) ||
        emp.designation.toLowerCase().includes(lowerQuery) ||
        emp.department.toLowerCase().includes(lowerQuery)
    )
    .map((emp) => emp.id);
}

export function getDirectReportsCount(employee: Employee): number {
  return employee.children?.length ?? 0;
}

export function getAncestorIds(
  tree: Employee,
  targetId: string
): string[] {
  const path = findEmployeePath(tree, targetId);
  if (!path) return [];
  return path.map((emp) => emp.id);
}
