export interface Employee {
  id: string;
  name: string;
  designation: string;
  email?: string;
  department: string;
  managerId?: string;
  image?: string;
  hasChildren: boolean;
  children?: Employee[];
}

export interface EmployeeNodeData {
  employee: Employee;
  isExpanded: boolean;
  isHighlighted: boolean;
  depth: number;
  directReportsCount: number;
  onExpandToggle: (employeeId: string) => void;
  onSelect: (employee: Employee) => void;
  [key: string]: unknown;
}

export interface OrganizationState {
  tree: Employee | null;
  flatEmployees: Employee[];
  /** Serializable IDs keep Redux state compatible with Immer and devtools. */
  expandedNodes: string[];
  selectedEmployee: Employee | null;
  searchQuery: string;
  searchResults: string[];
  loading: boolean;
  error: string | null;
  selectedNodeId: string | null;
  departments: string[];
}

export interface SearchFilters {
  query: string;
  department?: string;
  designation?: string;
}

export interface DepartmentStats {
  department: string;
  headCount: number;
  color: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
  timestamp: string;
}

export type OrganizationApiResponse = ApiResponse<Employee>;
export type EmployeeListApiResponse = ApiResponse<Employee[]>;
export type SearchApiResponse = ApiResponse<PaginatedResponse<Employee>>;
