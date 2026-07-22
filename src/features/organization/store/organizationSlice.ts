import { createSlice, createAsyncThunk } from "@reduxjs/toolkit";
import type { PayloadAction } from "@reduxjs/toolkit";
import type { Employee, OrganizationState } from "../types/employee";
import { organizationApi } from "../api/organizationApi";
import { flattenTree, searchEmployees, getAncestorIds } from "../utils/tree";

const initialState: OrganizationState = {
  tree: null,
  flatEmployees: [],
  expandedNodes: [],
  selectedEmployee: null,
  searchQuery: "",
  searchResults: [],
  loading: false,
  error: null,
  selectedNodeId: null,
  departments: [],
};

function appendEmployee(
  node: Employee,
  managerId: string,
  employee: Employee,
): Employee {
  if (node.id === managerId) {
    return {
      ...node,
      hasChildren: true,
      children: [...(node.children ?? []), employee],
    };
  }

  if (!node.children) return node;

  return {
    ...node,
    children: node.children.map((child) =>
      appendEmployee(child, managerId, employee),
    ),
  };
}

export const fetchOrganization = createAsyncThunk(
  "organization/fetchTree",
  async () => {
    const response = await organizationApi.fetchOrganizationTree();
    return response.data;
  },
);

export const fetchDepartments = createAsyncThunk(
  "organization/fetchDepartments",
  async () => {
    const response = await organizationApi.fetchDepartments();
    return response.data;
  },
);

const organizationSlice = createSlice({
  name: "organization",
  initialState,
  reducers: {
    toggleExpand(state, action: PayloadAction<string>) {
      const nodeId = action.payload;
      const index = state.expandedNodes.indexOf(nodeId);
      if (index >= 0) {
        state.expandedNodes.splice(index, 1);
      } else {
        state.expandedNodes.push(nodeId);
      }
    },

    expandNode(state, action: PayloadAction<string>) {
      if (!state.expandedNodes.includes(action.payload)) {
        state.expandedNodes.push(action.payload);
      }
    },

    collapseNode(state, action: PayloadAction<string>) {
      state.expandedNodes = state.expandedNodes.filter(
        (id) => id !== action.payload,
      );
    },

    expandAll(state) {
      if (!state.tree) return;
      const flat = flattenTree(state.tree);
      flat.forEach((emp) => {
        if (emp.hasChildren) {
          if (!state.expandedNodes.includes(emp.id)) {
            state.expandedNodes.push(emp.id);
          }
        }
      });
    },

    collapseAll(state) {
      state.expandedNodes = [];
    },

    selectEmployee(state, action: PayloadAction<Employee | null>) {
      state.selectedEmployee = action.payload;
      state.selectedNodeId = action.payload?.id ?? null;
    },

    setSearchQuery(state, action: PayloadAction<string>) {
      state.searchQuery = action.payload;
      if (state.flatEmployees.length > 0) {
        state.searchResults = searchEmployees(
          state.flatEmployees,
          action.payload,
        );
      }
    },

    clearSearch(state) {
      state.searchQuery = "";
      state.searchResults = [];
    },

    focusOnNode(state, action: PayloadAction<string>) {
      const nodeId = action.payload;
      if (state.tree) {
        const ancestors = getAncestorIds(state.tree, nodeId);
        ancestors.forEach((id) => {
          if (!state.expandedNodes.includes(id)) {
            state.expandedNodes.push(id);
          }
        });
      }
      state.selectedNodeId = nodeId;
    },

    addEmployee(
      state,
      action: PayloadAction<{ managerId: string; employee: Employee }>,
    ) {
      if (!state.tree) return;

      state.tree = appendEmployee(
        state.tree,
        action.payload.managerId,
        action.payload.employee,
      );
      state.flatEmployees = flattenTree(state.tree);

      if (!state.expandedNodes.includes(action.payload.managerId)) {
        state.expandedNodes.push(action.payload.managerId);
      }
    },
  },

  extraReducers: (builder) => {
    builder
      .addCase(fetchOrganization.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchOrganization.fulfilled, (state, action) => {
        state.loading = false;
        state.tree = action.payload;
        state.flatEmployees = flattenTree(action.payload);

        if (action.payload.id) {
          if (!state.expandedNodes.includes(action.payload.id)) {
            state.expandedNodes.push(action.payload.id);
          }
        }
      })
      .addCase(fetchOrganization.rejected, (state, action) => {
        state.loading = false;
        state.error = action.error.message ?? "An unexpected error occurred.";
      })
      .addCase(fetchDepartments.fulfilled, (state, action) => {
        state.departments = action.payload;
      });
  },
});

export const {
  toggleExpand,
  expandNode,
  collapseNode,
  expandAll,
  collapseAll,
  selectEmployee,
  setSearchQuery,
  clearSearch,
  focusOnNode,
  addEmployee,
} = organizationSlice.actions;

export default organizationSlice.reducer;
