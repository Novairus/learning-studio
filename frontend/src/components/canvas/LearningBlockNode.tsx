import { memo } from 'react';
import { Handle, Position } from '@xyflow/react';
import type { LearningBlock, BlockType } from '../../types';
import { Play, RotateCcw, Video, FileQuestion, Award } from 'lucide-react';

const TYPE_CONFIG: Record<BlockType, { icon: typeof Play; color: string; bg: string; label: string }> = {
  content: { icon: Play, color: 'text-brand-600', bg: 'bg-brand-50', label: 'Contenido' },
  remedial: { icon: RotateCcw, color: 'text-coral-600', bg: 'bg-orange-50', label: 'Refuerzo' },
};

const STATUS_DOT: Record<string, string> = {
  draft: 'bg-slate-300',
  incomplete: 'bg-amber-400',
  complete: 'bg-brand-400',
  error: 'bg-red-500',
};

interface Props {
  data: {
    block: LearningBlock;
    isRoot: boolean;
    isSelected: boolean;
    onSelect: (id: string) => void;
  };
}

function LearningBlockNode({ data }: Props) {
  const { block, isRoot, isSelected, onSelect } = data;
  const cfg = TYPE_CONFIG[block.block_type] || TYPE_CONFIG.content;
  const Icon = cfg.icon;

  const formatDuration = (s: number | null | undefined) => {
    if (!s) return null;
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${m}:${sec.toString().padStart(2, '0')}`;
  };

  const dur = block.video_asset?.duration_seconds
    ? formatDuration(block.video_asset.duration_seconds)
    : null;

  return (
    <div
      className={`
        group relative w-[240px] rounded-xl border-2 bg-white shadow-card
        transition-all duration-200 cursor-pointer select-none
        hover:shadow-card-hover
        ${isSelected ? 'border-brand-500 ring-2 ring-brand-200' : 'border-slate-200 hover:border-slate-300'}
        ${isRoot ? 'ring-2 ring-brand-200' : ''}
      `}
      onClick={() => onSelect(block.id)}
    >
      {/* Incoming handle */}
      <Handle
        type="target"
        position={Position.Top}
        className="!w-3 !h-3 !bg-slate-300 !border-2 !border-white !-top-1.5"
      />

      {/* Header */}
      <div className={`flex items-center gap-2 px-3 py-2 rounded-t-[10px] ${cfg.bg}`}>
        <Icon size={14} className={cfg.color} />
        <span className={`text-xs font-semibold uppercase tracking-wide ${cfg.color}`}>
          {cfg.label}
        </span>
        <div className="flex-1" />
        <div className={`w-2 h-2 rounded-full ${STATUS_DOT[block.status] || STATUS_DOT.draft}`} />
        {block.is_certification && (
          <span className="text-[10px] font-bold text-amber-600 bg-amber-100 px-1.5 py-0.5 rounded flex items-center gap-0.5">
            <Award size={9} /> CERT
          </span>
        )}
        {isRoot && (
          <span className="text-[10px] font-bold text-brand-600 bg-brand-100 px-1.5 py-0.5 rounded">
            INICIO
          </span>
        )}
      </div>

      {/* Body */}
      <div className="px-3 py-2.5 space-y-1.5">
        <h3 className="text-sm font-semibold text-slate-800 leading-tight truncate">
          {block.title}
        </h3>

        {block.summary && (
          <p className="text-xs text-slate-500 leading-relaxed line-clamp-2">
            {block.summary}
          </p>
        )}

        <div className="flex items-center gap-2 pt-1 flex-wrap">
          {block.video_asset_id ? (
            <span className="inline-flex items-center gap-1 text-[11px] text-brand-600 bg-brand-50 px-1.5 py-0.5 rounded">
              <Video size={10} /> {dur || 'Video'}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 bg-slate-50 px-1.5 py-0.5 rounded">
              <Video size={10} /> Sin video
            </span>
          )}

          <span className="inline-flex items-center gap-1 text-[11px] text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded">
            <FileQuestion size={10} />
            {block.options.length} opc.
          </span>
        </div>
      </div>

      {/* Output handles — always dual (correct / incorrect) */}
      <Handle
        type="source"
        position={Position.Bottom}
        id="correct"
        className="!w-3 !h-3 !bg-brand-500 !border-2 !border-white !-bottom-1.5"
        style={{ left: '35%' }}
      />
      <Handle
        type="source"
        position={Position.Bottom}
        id="incorrect"
        className="!w-3 !h-3 !bg-coral-500 !border-2 !border-white !-bottom-1.5"
        style={{ left: '65%' }}
      />
      <div className="flex justify-between px-6 pb-0.5">
        <span className="text-[9px] text-brand-500 font-medium">✓</span>
        <span className="text-[9px] text-coral-500 font-medium">✗</span>
      </div>
    </div>
  );
}

export default memo(LearningBlockNode);
