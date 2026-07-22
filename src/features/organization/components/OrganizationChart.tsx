import { useCallback, useEffect, useRef, useState } from "react";
import {
  ReactFlow,
  Background,
  BackgroundVariant,
  useNodesState,
  useEdgesState,
  useReactFlow,
  ReactFlowProvider,
} from "@xyflow/react";
import type { Node, Edge } from "@xyflow/react";
import { MarkerType } from "@xyflow/react";
import { Box } from "@mui/material";
import type { Employee, EmployeeNodeData } from "../types/employee";
import { EmployeeNode } from "./EmployeeNode";
import { ZoomToolbar } from "./ZoomToolbar";
import { Breadcrumb } from "./Breadcrumb";
import { EmployeeDetailsDrawer } from "./EmployeeDetailsDrawer";
import { SearchBar } from "./SearchBar";
import { useOrganization } from "../hooks/useOrganization";

const nodeTypes = {
  employee: EmployeeNode,
};

const NODE_W = 280;
const NODE_H = 130;
const H_GAP = 80;
const V_GAP = 60;

function buildFlowData(
  tree: Employee,
  expandedNodes: string[],
  searchResults: string[],
  onToggleExpand: (id: string) => void,
  onSelectEmployee: (emp: Employee) => void,
): { nodes: Node[]; edges: Edge[] } {
  const nodes: Node[] = [];
  const edges: Edge[] = [];

  function measureSubtree(node: Employee): number {
    if (!node.children || !expandedNodes.includes(node.id)) {
      return NODE_W;
    }
    let totalWidth = 0;
    for (const child of node.children) {
      totalWidth += measureSubtree(child);
    }
    totalWidth += (node.children.length - 1) * H_GAP;
    return Math.max(NODE_W, totalWidth);
  }

  function layout(
    node: Employee,
    x: number,
    y: number,
    depth: number,
    parentId: string | null,
  ) {
    const subtreeWidth = measureSubtree(node);
    const nodeX = x + subtreeWidth / 2 - NODE_W / 2;
    const nodeY = y;

    nodes.push({
      id: node.id,
      type: "employee",
      position: { x: nodeX, y: nodeY },
      data: {
        employee: node,
        isExpanded: expandedNodes.includes(node.id),
        isHighlighted: searchResults.includes(node.id),
        depth,
        directReportsCount: node.children?.length ?? 0,
        onExpandToggle: onToggleExpand,
        onSelect: onSelectEmployee,
      } as unknown as Record<string, unknown>,
    });

    if (parentId) {
      edges.push({
        id: `${parentId}-${node.id}`,
        source: parentId,
        target: node.id,
        type: "smoothstep",
        animated: false,
        markerEnd: { type: MarkerType.ArrowClosed, width: 12, height: 12 },
        style: {
          stroke: "#b0bec5",
          strokeWidth: 2,
        },
      });
    }

    if (node.children && expandedNodes.includes(node.id)) {
      let childX = x;
      const childY = y + NODE_H + V_GAP;

      for (const child of node.children) {
        const childWidth = measureSubtree(child);
        layout(child, childX, childY, depth + 1, node.id);
        childX += childWidth + H_GAP;
      }
    }
  }

  layout(tree, 0, 0, 0, null);
  return { nodes, edges };
}

function OrgChartInner({
  tree,
  expandedNodes,
  searchResults,
  selectedNodeId,
  onToggleExpand,
  onSelectEmployee,
}: {
  tree: Employee;
  expandedNodes: string[];
  searchResults: string[];
  selectedNodeId: string | null;
  onToggleExpand: (id: string) => void;
  onSelectEmployee: (emp: Employee) => void;
}) {
  const { fitView, getNode, getZoom, setCenter, zoomIn, zoomOut } =
    useReactFlow();
  const [flowNodes, setFlowNodes, onNodesChange] = useNodesState([] as Node[]);
  const [flowEdges, setFlowEdges, onEdgesChange] = useEdgesState([] as Edge[]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedEmployee, setSelectedEmployee] = useState<Employee | null>(
    null,
  );
  const prevSelectedNodeId = useRef<string | null>(null);
  const previousExpandedNodes = useRef<string[]>(expandedNodes);
  const pendingCenterNodeId = useRef<string | null>(null);
  const previousFlowNodes = useRef<Node[]>([]);

  useEffect(() => {
    const { nodes, edges } = buildFlowData(
      tree,
      expandedNodes,
      searchResults,
      onToggleExpand,
      onSelectEmployee,
    );
    previousFlowNodes.current = flowNodes;
    setFlowNodes(nodes);
    setFlowEdges(edges);
  }, [
    tree,
    expandedNodes,
    searchResults,
    onToggleExpand,
    onSelectEmployee,
    setFlowNodes,
    setFlowEdges,
  ]);

  useEffect(() => {
    pendingCenterNodeId.current =
      expandedNodes.find(
        (nodeId) => !previousExpandedNodes.current.includes(nodeId),
      ) ?? null;
    previousExpandedNodes.current = expandedNodes;
  }, [expandedNodes]);

  useEffect(() => {
    const expandedNodeId = pendingCenterNodeId.current;
    if (!expandedNodeId || flowNodes === previousFlowNodes.current) return;

    // Wait until React Flow has measured the newly rendered node, then keep
    // the expanded manager centered without changing the user's zoom level.
    const frame = requestAnimationFrame(() => {
      const node = getNode(expandedNodeId);
      if (!node) return;

      const width = node.measured?.width ?? NODE_W;
      const height = node.measured?.height ?? NODE_H;
      setCenter(node.position.x + width / 2, node.position.y + height / 2, {
        zoom: getZoom(),
        duration: 450,
      });
      pendingCenterNodeId.current = null;
    });

    return () => cancelAnimationFrame(frame);
  }, [flowNodes, getNode, getZoom, setCenter]);

  useEffect(() => {
    if (selectedNodeId && selectedNodeId !== prevSelectedNodeId.current) {
      setTimeout(() => {
        fitView({
          nodes: [{ id: selectedNodeId }],
          duration: 400,
          padding: 0.5,
        });
      }, 100);
      prevSelectedNodeId.current = selectedNodeId;
    }
  }, [selectedNodeId, fitView]);

  const handleNodeClick = useCallback(
    (_: React.MouseEvent, node: Node) => {
      const nodeData = node.data as unknown as EmployeeNodeData;
      setSelectedEmployee(nodeData.employee);
      setDrawerOpen(true);
      onSelectEmployee(nodeData.employee);
    },
    [onSelectEmployee],
  );

  const handleCloseDrawer = useCallback(() => {
    setDrawerOpen(false);
    setSelectedEmployee(null);
  }, []);

  return (
    <Box sx={{ width: "100%", height: "100%", position: "relative" }}>
      <Box
        sx={{
          position: "absolute",
          top: 16,
          left: 16,
          right: 16,
          zIndex: 10,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: 2,
          flexWrap: "wrap",
        }}
      >
        <Breadcrumb employeeId={selectedNodeId} />
        <SearchBar />
      </Box>

      <ReactFlow
        nodes={flowNodes}
        edges={flowEdges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeClick={handleNodeClick}
        nodeTypes={nodeTypes}
        fitView
        fitViewOptions={{ padding: 0.3 }}
        minZoom={0.1}
        maxZoom={2}
        defaultEdgeOptions={{
          type: "smoothstep",
          style: { stroke: "#b0bec5", strokeWidth: 2 },
        }}
        proOptions={{ hideAttribution: true }}
        aria-label="Organization chart"
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={20}
          size={1}
          color="#e0e0e0"
        />
      </ReactFlow>

      <ZoomToolbar
        onZoomIn={() => {
          zoomIn({ duration: 300 });
        }}
        onZoomOut={() => {
          zoomOut({ duration: 300 });
        }}
        onFitView={() => {
          fitView({ duration: 400, padding: 0.3 });
        }}
      />

      <EmployeeDetailsDrawer
        open={drawerOpen}
        employee={selectedEmployee}
        onClose={handleCloseDrawer}
      />
    </Box>
  );
}

export function OrganizationChart() {
  const {
    tree,
    expandedNodes,
    searchResults,
    selectedNodeId,
    toggleExpand,
    selectEmployee,
  } = useOrganization();

  if (!tree) return null;

  return (
    <ReactFlowProvider>
      <OrgChartInner
        tree={tree}
        expandedNodes={expandedNodes}
        searchResults={searchResults}
        selectedNodeId={selectedNodeId}
        onToggleExpand={toggleExpand}
        onSelectEmployee={selectEmployee}
      />
    </ReactFlowProvider>
  );
}
