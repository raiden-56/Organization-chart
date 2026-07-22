import type { Employee, ApiResponse, SearchFilters } from '../types/employee';
import { MOCK_ORGANIZATION } from '../constants/mockData';

const SIMULATED_DELAY = 800;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function simulateError(): boolean {
  return Math.random() < 0.05;
}

function buildApiResponse<T>(data: T, message?: string): ApiResponse<T> {
  return {
    success: true,
    data,
    message,
    timestamp: new Date().toISOString(),
  };
}

function findInTree(node: Employee, id: string): Employee | null {
  if (node.id === id) return node;
  if (node.children) {
    for (const child of node.children) {
      const found = findInTree(child, id);
      if (found) return found;
    }
  }
  return null;
}

function flattenTree(node: Employee): Employee[] {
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

function collectDepartments(node: Employee, departments: Set<string> = new Set()): Set<string> {
  departments.add(node.department);
  if (node.children) {
    for (const child of node.children) {
      collectDepartments(child, departments);
    }
  }
  return departments;
}

function filterEmployees(
  employees: Employee[],
  filters: SearchFilters
): Employee[] {
  return employees.filter((emp) => {
    const matchesQuery = !filters.query ||
      emp.name.toLowerCase().includes(filters.query.toLowerCase()) ||
      emp.designation.toLowerCase().includes(filters.query.toLowerCase()) ||
      emp.department.toLowerCase().includes(filters.query.toLowerCase());

    const matchesDepartment = !filters.department ||
      emp.department === filters.department;

    const matchesDesignation = !filters.designation ||
      emp.designation.toLowerCase().includes(filters.designation.toLowerCase());

    return matchesQuery && matchesDepartment && matchesDesignation;
  });
}

// ─── Mock API Implementation ───────────────────────────────────────────────────
// Replace these functions with real HTTP calls when backend is ready.

async function fetchOrganizationTree(): Promise<ApiResponse<Employee>> {
  await delay(SIMULATED_DELAY);
  if (simulateError()) {
    throw new Error('Failed to fetch organization tree. Please try again.');
  }
  return buildApiResponse(structuredClone(MOCK_ORGANIZATION));
}

async function fetchEmployeeById(id: string): Promise<ApiResponse<Employee | null>> {
  await delay(SIMULATED_DELAY / 2);
  if (simulateError()) {
    throw new Error(`Failed to fetch employee ${id}.`);
  }
  const tree = structuredClone(MOCK_ORGANIZATION);
  return buildApiResponse(findInTree(tree, id));
}

async function fetchChildrenOf(employeeId: string): Promise<ApiResponse<Employee[]>> {
  await delay(SIMULATED_DELAY / 2);
  if (simulateError()) {
    throw new Error(`Failed to fetch reports for employee ${employeeId}.`);
  }
  const tree = structuredClone(MOCK_ORGANIZATION);
  const parent = findInTree(tree, employeeId);
  return buildApiResponse(parent?.children ?? []);
}

async function searchEmployees(
  filters: SearchFilters
): Promise<ApiResponse<Employee[]>> {
  await delay(SIMULATED_DELAY / 3);
  if (simulateError()) {
    throw new Error('Search failed. Please try again.');
  }
  const tree = structuredClone(MOCK_ORGANIZATION);
  const flat = flattenTree(tree);
  return buildApiResponse(filterEmployees(flat, filters));
}

async function fetchDepartments(): Promise<ApiResponse<string[]>> {
  await delay(SIMULATED_DELAY / 3);
  if (simulateError()) {
    throw new Error('Failed to fetch departments.');
  }
  const tree = structuredClone(MOCK_ORGANIZATION);
  const departments = Array.from(collectDepartments(tree)).sort();
  return buildApiResponse(departments);
}

async function fetchDepartmentStats(): Promise<
  ApiResponse<Record<string, number>>
> {
  await delay(SIMULATED_DELAY / 3);
  if (simulateError()) {
    throw new Error('Failed to fetch department stats.');
  }
  const tree = structuredClone(MOCK_ORGANIZATION);
  const flat = flattenTree(tree);
  const stats: Record<string, number> = {};
  flat.forEach((emp) => {
    stats[emp.department] = (stats[emp.department] || 0) + 1;
  });
  return buildApiResponse(stats);
}

// ─── Repository Export ──────────────────────────────────────────────────────────

export const organizationApi = {
  fetchOrganizationTree,
  fetchEmployeeById,
  fetchChildrenOf,
  searchEmployees,
  fetchDepartments,
  fetchDepartmentStats,
};

// ─── Future REST Implementation ─────────────────────────────────────────────────
// Uncomment and adapt when backend API is ready:
//
// import { httpClient } from '../../../shared/services/httpClient';
//
// async function fetchOrganizationTree(): Promise<ApiResponse<Employee>> {
//   return httpClient.get<ApiResponse<Employee>>('/organization/tree');
// }
//
// async function fetchEmployeeById(id: string): Promise<ApiResponse<Employee | null>> {
//   return httpClient.get<ApiResponse<Employee | null>>(`/employees/${id}`);
// }
//
// async function fetchChildrenOf(employeeId: string): Promise<ApiResponse<Employee[]>> {
//   return httpClient.get<ApiResponse<Employee[]>>(`/employees/${employeeId}/reports`);
// }
//
// async function searchEmployees(
//   filters: SearchFilters
// ): Promise<ApiResponse<Employee[]>> {
//   const params = new URLSearchParams();
//   if (filters.query) params.set('q', filters.query);
//   if (filters.department) params.set('department', filters.department);
//   if (filters.designation) params.set('designation', filters.designation);
//   return httpClient.get<ApiResponse<Employee[]>>(
//     `/employees/search?${params.toString()}`
//   );
// }
//
// async function fetchDepartments(): Promise<ApiResponse<string[]>> {
//   return httpClient.get<ApiResponse<string[]>>('/departments');
// }
//
// async function fetchDepartmentStats(): Promise<ApiResponse<Record<string, number>>> {
//   return httpClient.get<ApiResponse<Record<string, number>>>('/departments/stats');
// }
