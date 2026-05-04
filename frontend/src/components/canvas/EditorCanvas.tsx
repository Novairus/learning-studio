import { useCallback, useEffect } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
  BackgroundVariant,
  type Node,
  type Edge,
  type Connection,
  type NodeTypes,
  MarkerType,
  Panel,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

import LearningBlockNode from './LearningBlockNode';
import { useEditorStore } from '../../hooks/useEditorStore';
import type { LearningBlock } from '../../types';
import { Plus, CheckSquare, AlertTriangle } from 'lucide-react';
import toast from 'react-hot-toast';

const nodeTypes: NodeTypes = {
  learningBlock: LearningBlockNode as any,
};

const EDGE_STYLES = {
  correct: { stroke: '#358764', strokeWidth: 2.5 },
  incorrect: { stroke: '#E8714D', strokeWidth: 2.5 },
  default: { stroke: '#94a3b8', strokeWidth: 2, strokeDasharray: '6 4' },
};

const EDGE_MARKERS = {
  correct: { type: MarkerType.ArrowClosed, color: '#358764', width: 16, height: 16 },
  incorrect: { type: MarkerType.ArrowClosed, color: '#E8714D', width: 16, height: 16 },
  default: { type: MarkerType.ArrowClosed, color: '#94a3b8', width: 16, height: 16 },
};

const EDGE_LABELS: Record<string, string> = {
  correct: 'Correcto',
  incorrect: 'Incorrecto',
  default: 'Continuar',
};

export default function EditorCanvas() {
  const {
    blocks, currentCourse, selectedBlockId,
    selectBlock, createBlock, updateBlock, savePositions, validateGraph, validation,
  } = useEditorStore();

  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);

  // Convert blocks → React Flow nodes
  // IMPORTANT: preserve React Flow's position for existing nodes
  useEffect(() => {
    setNodes(prevNodes => {
      const prevMap = new Map(prevNodes.map(n => [n.id, n]));
      return blocks.map((b) => {
        const existing = prevMap.get(b.id);
        return {
          id: b.id,
          type: 'learningBlock',
          position: existing
            ? existing.position
            : { x: b.position_x, y: b.position_y },
          data: {
            block: b,
            isRoot: currentCourse?.root_block_id === b.id,
            isSelected: selectedBlockId === b.id,
            onSelect: selectBlock,
          },
        };
      });
    });
  }, [blocks, currentCourse?.root_block_id, selectedBlockId]);

  // Convert blocks → React Flow edges
  useEffect(() => {
    const rfEdges: Edge[] = [];
    for (const b of blocks) {
      if (b.correct_next_block_id) {
        rfEdges.push({
          id: `e-${b.id}-correct`,
          source: b.id,
          sourceHandle: 'correct',
          target: b.correct_next_block_id,
          style: EDGE_STYLES.correct,
          markerEnd: EDGE_MARKERS.correct,
          label: EDGE_LABELS.correct,
          className: 'edge-correct',
          labelStyle: { fill: '#358764', fontSize: 11, fontWeight: 600 },
        });
      }
      if (b.incorrect_next_block_id) {
        rfEdges.push({
          id: `e-${b.id}-incorrect`,
          source: b.id,
          sourceHandle: 'incorrect',
          target: b.incorrect_next_block_id,
          style: EDGE_STYLES.incorrect,
          markerEnd: EDGE_MARKERS.incorrect,
          label: EDGE_LABELS.incorrect,
          className: 'edge-incorrect',
          labelStyle: { fill: '#E8714D', fontSize: 11, fontWeight: 600 },
        });
      }
    }
    setEdges(rfEdges);
  }, [blocks]);

  // Handle new connections via drag
  const onConnect = useCallback(async (connection: Connection) => {
    if (!connection.source || !connection.target) return;
    const handleId = connection.sourceHandle || 'correct';
    const fieldMap: Record<string, string> = {
      correct: 'correct_next_block_id',
      incorrect: 'incorrect_next_block_id',
    };
    const field = fieldMap[handleId];
    if (!field) return;
    try {
      await updateBlock(connection.source, { [field]: connection.target } as any);
      toast.success(`Conexión "${EDGE_LABELS[handleId]}" creada`);
    } catch {
      toast.error('Error al crear conexión');
    }
  }, [updateBlock]);

  // Save position when drag stops
  const onNodeDragStop = useCallback((_: any, node: Node) => {
    savePositions([{
      id: node.id,
      position_x: node.position.x,
      position_y: node.position.y,
    }]);
  }, [savePositions]);

  // Add new block
  const handleAddBlock = useCallback(async () => {
    if (!currentCourse) return;
    const count = blocks.length;
    // Auto-position in a grid
    const col = count % 3;
    const row = Math.floor(count / 3);
    try {
      const block = await createBlock({
        title: `Bloque ${count + 1}`,
        position_x: 100 + col * 320,
        position_y: 100 + row * 260,
      });
      selectBlock(block.id);
    } catch {
      toast.error('Error al crear bloque');
    }
  }, [currentCourse, blocks.length, createBlock, selectBlock]);

  const onPaneClick = useCallback(() => {
    selectBlock(null);
  }, [selectBlock]);

  const issueCount = validation?.issues?.length || 0;
  const errorCount = validation?.issues?.filter(i => i.severity === 'error').length || 0;

  return (
    <div className="w-full h-full relative">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onNodeDragStop={onNodeDragStop}
        onPaneClick={onPaneClick}
        nodeTypes={nodeTypes}
        fitView
        fitViewOptions={{ padding: 0.3 }}
        snapToGrid
        snapGrid={[20, 20]}
        minZoom={0.2}
        maxZoom={2}
        deleteKeyCode={null}
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1.5} color="#D4D0C8" />
        <Controls showInteractive={false} />
        <MiniMap
          nodeStrokeWidth={3}
          nodeColor={(n) => {
            const b = (n.data as any)?.block as LearningBlock | undefined;
            if (!b) return '#e2e8f0';
            if (b.block_type === 'remedial') return '#E8714D';
            return '#358764';
          }}
          zoomable
          pannable
        />

        {/* Floating toolbar */}
        <Panel position="top-right" className="flex gap-2">
          <button
            onClick={handleAddBlock}
            className="flex items-center gap-2 px-4 py-2.5 bg-brand-600 text-white rounded-lg
                       shadow-md hover:bg-brand-700 transition-colors text-sm font-semibold"
          >
            <Plus size={16} /> Agregar bloque
          </button>
          <button
            onClick={validateGraph}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-lg shadow-md transition-colors
                       text-sm font-semibold border
                       ${validation?.is_valid === false
                         ? 'bg-amber-50 border-amber-300 text-amber-700 hover:bg-amber-100'
                         : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                       }`}
          >
            <CheckSquare size={16} />
            Validar
            {issueCount > 0 && (
              <span className={`text-xs px-1.5 py-0.5 rounded-full font-bold
                ${errorCount > 0 ? 'bg-red-100 text-red-600' : 'bg-amber-100 text-amber-600'}`}>
                {issueCount}
              </span>
            )}
          </button>
        </Panel>

        {/* Validation results overlay */}
        {validation && !validation.is_valid && (
          <Panel position="bottom-right" className="max-w-sm">
            <div className="bg-white rounded-xl shadow-panel border border-slate-200 p-3 max-h-64 overflow-y-auto">
              <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-2 flex items-center gap-1.5">
                <AlertTriangle size={12} className="text-amber-500" />
                Problemas encontrados ({validation.issues.length})
              </h4>
              <div className="space-y-1.5">
                {validation.issues.map((issue, i) => (
                  <div
                    key={i}
                    className={`text-xs p-2 rounded-lg cursor-pointer hover:opacity-80 transition-opacity
                      ${issue.severity === 'error'
                        ? 'bg-red-50 text-red-700 border border-red-100'
                        : 'bg-amber-50 text-amber-700 border border-amber-100'
                      }`}
                    onClick={() => issue.block_id && selectBlock(issue.block_id)}
                  >
                    {issue.message}
                  </div>
                ))}
              </div>
            </div>
          </Panel>
        )}
      </ReactFlow>

      {/* Empty state */}
      {blocks.length === 0 && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="text-center pointer-events-auto">
            <div className="w-16 h-16 bg-brand-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
              <Plus size={28} className="text-brand-500" />
            </div>
            <h3 className="text-lg font-semibold text-slate-700 mb-1">
              Comenzá tu recorrido
            </h3>
            <p className="text-sm text-slate-500 mb-4 max-w-xs">
              Agregá el primer bloque de aprendizaje para empezar a construir el camino.
            </p>
            <button
              onClick={handleAddBlock}
              className="px-5 py-2.5 bg-brand-600 text-white rounded-lg font-semibold
                         hover:bg-brand-700 transition-colors text-sm shadow-md"
            >
              Crear primer bloque
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
