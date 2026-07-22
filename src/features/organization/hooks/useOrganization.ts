import { useCallback, useMemo } from "react";
import { useAppDispatch, useAppSelector } from "./useRedux";
import {
  fetchOrganization,
  toggleExpand,
  selectEmployee,
  setSearchQuery,
  clearSearch,
  expandAll,
  collapseAll,
  focusOnNode,
  addEmployee,
} from "../store/organizationSlice";
import type { Employee } from "../types/employee";

export function useOrganization() {
  const dispatch = useAppDispatch();
  const {
    tree,
    flatEmployees,
    expandedNodes,
    selectedEmployee,
    searchQuery,
    searchResults,
    loading,
    error,
    selectedNodeId,
  } = useAppSelector((state) => state.organization);

  const loadOrganization = useCallback(() => {
    dispatch(fetchOrganization());
  }, [dispatch]);

  const handleToggleExpand = useCallback(
    (nodeId: string) => {
      dispatch(toggleExpand(nodeId));
    },
    [dispatch],
  );

  const handleSelectEmployee = useCallback(
    (employee: Employee | null) => {
      dispatch(selectEmployee(employee));
    },
    [dispatch],
  );

  const handleSearch = useCallback(
    (query: string) => {
      dispatch(setSearchQuery(query));
    },
    [dispatch],
  );

  const handleClearSearch = useCallback(() => {
    dispatch(clearSearch());
  }, [dispatch]);

  const handleExpandAll = useCallback(() => {
    dispatch(expandAll());
  }, [dispatch]);

  const handleCollapseAll = useCallback(() => {
    dispatch(collapseAll());
  }, [dispatch]);

  const handleFocusNode = useCallback(
    (nodeId: string) => {
      dispatch(focusOnNode(nodeId));
    },
    [dispatch],
  );

  const handleAddEmployee = useCallback(
    (managerId: string, employee: Employee) => {
      dispatch(addEmployee({ managerId, employee }));
    },
    [dispatch],
  );

  const expandedCount = useMemo(() => expandedNodes.length, [expandedNodes]);

  return {
    tree,
    flatEmployees,
    expandedNodes,
    selectedEmployee,
    searchQuery,
    searchResults,
    loading,
    error,
    selectedNodeId,
    expandedCount,
    loadOrganization,
    toggleExpand: handleToggleExpand,
    selectEmployee: handleSelectEmployee,
    search: handleSearch,
    clearSearch: handleClearSearch,
    expandAll: handleExpandAll,
    collapseAll: handleCollapseAll,
    focusNode: handleFocusNode,
    addEmployee: handleAddEmployee,
  };
}
