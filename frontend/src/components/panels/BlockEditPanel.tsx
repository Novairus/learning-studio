import { useEffect, useState, useCallback, useRef } from 'react';
import { useEditorStore } from '../../hooks/useEditorStore';
import { optionsApi, blocksApi } from '../../api/client';
import type { LearningBlock, BlockType, BlockOption, VideoAsset } from '../../types';
import VideoUploader from './VideoUploader';
import AISuggestionsModal, { type AISuggestionsValues, type AppliedSuggestions } from './AISuggestionsModal';
import {
  X, Trash2, Play, RotateCcw,
  Plus, Check, Star, Award, Loader2, Sparkles,
} from 'lucide-react';
import toast from 'react-hot-toast';

const DEBOUNCE_MS = 800;

export default function BlockEditPanel() {
  const {
    blocks, selectedBlockId, currentCourse, panelOpen,
    selectBlock, setPanelOpen, updateBlock, deleteBlock, loadBlocks, updateCourse,
  } = useEditorStore();

  const block = blocks.find(b => b.id === selectedBlockId) || null;

  // Local form state
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [blockType, setBlockType] = useState<BlockType>('content');
  const [questionText, setQuestionText] = useState('');
  const [isCertification, setIsCertification] = useState(false);
  const [correctNextId, setCorrectNextId] = useState<string | null>(null);
  const [incorrectNextId, setIncorrectNextId] = useState<string | null>(null);
  const [options, setOptions] = useState<BlockOption[]>([]);
  const [saving, setSaving] = useState(false);
  const [autoFilling, setAutoFilling] = useState(false);
  const [aiSuggestions, setAiSuggestions] = useState<AISuggestionsValues | null>(null);

  // Track which block we synced from, to avoid re-sync loops
  const syncedRef = useRef<string | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sync local state from selected block (only when block changes)
  useEffect(() => {
    if (block && syncedRef.current !== block.id + block.updated_at) {
      syncedRef.current = block.id + block.updated_at;
      setTitle(block.title);
      setSummary(block.summary || '');
      setBlockType(block.block_type);
      setQuestionText(block.question_text || '');
      setIsCertification(block.is_certification);
      setCorrectNextId(block.correct_next_block_id);
      setIncorrectNextId(block.incorrect_next_block_id);
      setOptions([...block.options]);
    }
  }, [block?.id, block?.updated_at]);

  // Auto-save debounce
  const autoSave = useCallback((data: Partial<LearningBlock>) => {
    if (!block) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      setSaving(true);
      try {
        // Mark synced to prevent loop when store updates
        const nextUpdated = Date.now().toString();
        syncedRef.current = block.id + nextUpdated;
        await updateBlock(block.id, data);
      } catch {
        toast.error('Error al guardar');
      }
      setSaving(false);
    }, DEBOUNCE_MS);
  }, [block, updateBlock]);

  // Field change handlers that trigger auto-save
  const handleTitleChange = (v: string) => {
    setTitle(v);
    autoSave({ title: v } as any);
  };
  const handleSummaryChange = (v: string) => {
    setSummary(v);
    autoSave({ summary: v || null } as any);
  };
  const handleBlockTypeChange = (v: BlockType) => {
    setBlockType(v);
    autoSave({ block_type: v } as any);
  };
  const handleQuestionTextChange = (v: string) => {
    setQuestionText(v);
    autoSave({ question_text: v || null } as any);
  };
  const handleCertificationChange = (v: boolean) => {
    setIsCertification(v);
    autoSave({ is_certification: v } as any);
  };
  const handleCorrectNextChange = (v: string | null) => {
    setCorrectNextId(v);
    autoSave({ correct_next_block_id: v } as any);
  };
  const handleIncorrectNextChange = (v: string | null) => {
    setIncorrectNextId(v);
    autoSave({ incorrect_next_block_id: v } as any);
  };

  const handleSetRoot = useCallback(async () => {
    if (!block || !currentCourse) return;
    await updateCourse({ root_block_id: block.id } as any);
    toast.success('Bloque inicial actualizado');
  }, [block, currentCourse, updateCourse]);

  const handleDelete = useCallback(async () => {
    if (!block) return;
    if (!confirm(`¿Eliminar el bloque "${block.title}"?`)) return;
    await deleteBlock(block.id);
  }, [block, deleteBlock]);

  const handleAIAutocomplete = useCallback(async () => {
    if (!block || !currentCourse) return;
    if (!block.video_asset) {
      toast.error('Asociá un video al bloque antes de autocompletar');
      return;
    }
    setAutoFilling(true);
    const toastId = toast.loading('Generando contenido con IA...');
    try {
      const result = await blocksApi.aiAutocomplete(currentCourse.id, block.id);
      const safe: AISuggestionsValues = {
        title: result.title ?? null,
        summary: result.summary ?? null,
        question: result.question ?? null,
        answers: Array.isArray(result.answers) ? result.answers : [],
      };
      const hasAny = safe.title || safe.summary || safe.question || safe.answers.length > 0;
      if (!hasAny) {
        toast('La IA no devolvió sugerencias', { id: toastId });
        return;
      }
      toast.dismiss(toastId);
      setAiSuggestions(safe);
    } catch (err: any) {
      const detail = err?.response?.data?.detail || 'Error al autocompletar con IA';
      toast.error(detail, { id: toastId });
    } finally {
      setAutoFilling(false);
    }
  }, [block, currentCourse]);

  const handleApplySuggestions = useCallback(
    async (selected: AppliedSuggestions) => {
      setAiSuggestions(null);
      if (!block || !currentCourse) return;

      const applied: string[] = [];
      const payload: Partial<LearningBlock> = {};

      if (selected.title !== undefined) {
        setTitle(selected.title);
        (payload as any).title = selected.title;
        applied.push('título');
      }
      if (selected.summary !== undefined) {
        setSummary(selected.summary);
        (payload as any).summary = selected.summary || null;
        applied.push('resumen');
      }
      if (selected.question !== undefined) {
        setQuestionText(selected.question);
        (payload as any).question_text = selected.question || null;
        applied.push('pregunta');
      }

      const hasFieldUpdates = Object.keys(payload).length > 0;
      const hasAnswerUpdates = selected.answers !== undefined && selected.answers.length > 0;

      if (!hasFieldUpdates && !hasAnswerUpdates) {
        toast('No se aplicó ningún campo');
        return;
      }

      // Cancel any in-flight debounce so it doesn't overwrite our batch save.
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }

      setSaving(true);
      try {
        if (hasFieldUpdates) {
          const nextUpdated = Date.now().toString();
          syncedRef.current = block.id + nextUpdated;
          await updateBlock(block.id, payload);
        }

        if (hasAnswerUpdates && selected.answers) {
          // Replace existing options with the suggested ones.
          await Promise.all(
            options.map(o => optionsApi.delete(currentCourse.id, block.id, o.id)),
          );
          const created = [] as BlockOption[];
          for (let i = 0; i < selected.answers.length; i++) {
            const a = selected.answers[i];
            const opt = await optionsApi.create(currentCourse.id, block.id, {
              label: a.label,
              is_correct: a.is_correct,
              order_index: i,
            });
            created.push(opt);
          }
          setOptions(created);
          await loadBlocks();
          applied.push('opciones');
        }

        toast.success(`Campos actualizados: ${applied.join(', ')}`);
      } catch {
        toast.error('Error al guardar');
      } finally {
        setSaving(false);
      }
    },
    [block, currentCourse, updateBlock, options, loadBlocks],
  );

  // Option management
  const handleAddOption = useCallback(async () => {
    if (!block || !currentCourse) return;
    try {
      const opt = await optionsApi.create(currentCourse.id, block.id, {
        label: `Opción ${options.length + 1}`,
        is_correct: false,
        order_index: options.length,
      });
      setOptions(prev => [...prev, opt]);
      await loadBlocks();
    } catch {
      toast.error('Error al agregar opción');
    }
  }, [block, currentCourse, options.length, loadBlocks]);

  const handleUpdateOption = useCallback(async (optionId: string, data: Partial<BlockOption>) => {
    if (!block || !currentCourse) return;
    try {
      const updated = await optionsApi.update(currentCourse.id, block.id, optionId, data);
      setOptions(prev => prev.map(o => o.id === optionId ? updated : o));
      await loadBlocks();
    } catch {
      toast.error('Error al actualizar opción');
    }
  }, [block, currentCourse, loadBlocks]);

  const handleDeleteOption = useCallback(async (optionId: string) => {
    if (!block || !currentCourse) return;
    try {
      await optionsApi.delete(currentCourse.id, block.id, optionId);
      setOptions(prev => prev.filter(o => o.id !== optionId));
      await loadBlocks();
    } catch {
      toast.error('Error al eliminar opción');
    }
  }, [block, currentCourse, loadBlocks]);

  if (!panelOpen || !block) return null;

  const isRoot = currentCourse?.root_block_id === block.id;
  const otherBlocks = blocks.filter(b => b.id !== selectedBlockId);

  return (
    <>
    <AISuggestionsModal
      open={aiSuggestions !== null}
      current={{ title, summary, question: questionText, optionsCount: options.length }}
      suggestions={aiSuggestions}
      onCancel={() => setAiSuggestions(null)}
      onApply={handleApplySuggestions}
    />
    <div className="w-[380px] h-full bg-white border-l border-slate-200 shadow-panel flex flex-col overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-slate-50/50">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="text-sm font-bold text-slate-700 truncate">Editar bloque</h2>
          {saving && (
            <span className="flex items-center gap-1 text-[10px] text-slate-400">
              <Loader2 size={10} className="animate-spin" /> Guardando...
            </span>
          )}
        </div>
        <button
          onClick={() => { selectBlock(null); setPanelOpen(false); }}
          className="p-1.5 hover:bg-slate-200 rounded-lg transition-colors flex-shrink-0"
        >
          <X size={16} className="text-slate-500" />
        </button>
      </div>

      {/* AI Autocomplete bar */}
      <div className="px-4 py-2.5 border-b border-slate-100 bg-gradient-to-r from-violet-50 to-brand-50">
        <button
          onClick={handleAIAutocomplete}
          disabled={autoFilling || !block.video_asset}
          title={!block.video_asset ? 'Asociá un video para usar esta función' : undefined}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg
                     bg-white border border-violet-200 text-violet-700 text-xs font-semibold
                     shadow-sm hover:bg-violet-50 hover:border-violet-300 transition-colors
                     disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {autoFilling ? (
            <>
              <Loader2 size={14} className="animate-spin" />
              Procesando audio del video...
            </>
          ) : (
            <>
              <Sparkles size={14} />
              Autocompletar con IA
            </>
          )}
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto">
        <div className="p-4 space-y-5">

          {/* Title */}
          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">
              Título del bloque
            </label>
            <input
              type="text"
              value={title}
              onChange={e => handleTitleChange(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm
                         focus:outline-none focus:ring-2 focus:ring-brand-200 focus:border-brand-400
                         placeholder-slate-400"
              placeholder="Ej: Introducción a la suma"
            />
          </div>

          {/* Summary */}
          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">
              Resumen
            </label>
            <textarea
              value={summary}
              onChange={e => handleSummaryChange(e.target.value)}
              rows={2}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm resize-none
                         focus:outline-none focus:ring-2 focus:ring-brand-200 focus:border-brand-400
                         placeholder-slate-400"
              placeholder="Descripción breve del contenido..."
            />
          </div>

          {/* Block type — simple toggle */}
          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">
              Tipo de bloque
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => handleBlockTypeChange('content')}
                className={`flex items-center gap-2 p-2.5 rounded-lg border text-left transition-all text-xs
                  ${blockType === 'content'
                    ? 'border-brand-400 bg-brand-50 text-brand-700 shadow-sm'
                    : 'border-slate-200 text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                  }`}
              >
                <Play size={14} />
                <span className="font-semibold">Contenido</span>
              </button>
              <button
                onClick={() => handleBlockTypeChange('remedial')}
                className={`flex items-center gap-2 p-2.5 rounded-lg border text-left transition-all text-xs
                  ${blockType === 'remedial'
                    ? 'border-coral-400 bg-orange-50 text-coral-600 shadow-sm'
                    : 'border-slate-200 text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                  }`}
              >
                <RotateCcw size={14} />
                <span className="font-semibold">Refuerzo</span>
              </button>
            </div>
          </div>

          {/* Video */}
          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">
              Video asociado
            </label>
            <VideoUploader
              currentAsset={block.video_asset}
              onUploaded={async (asset: VideoAsset) => {
                try {
                  await updateBlock(block.id, { video_asset_id: asset.id } as any);
                  await loadBlocks();
                } catch {
                  toast.error('Error al asociar el video');
                }
              }}
              onRemove={async () => {
                try {
                  await updateBlock(block.id, { video_asset_id: null } as any);
                  await loadBlocks();
                  toast.success('Video desvinculado');
                } catch {
                  toast.error('Error al desvincular');
                }
              }}
            />
          </div>

          {/* Root block + Certification row */}
          <div className="space-y-2">
            <div className="flex items-center justify-between p-3 bg-slate-50 rounded-lg border border-slate-100">
              <div className="flex items-center gap-2">
                <Star size={14} className={isRoot ? 'text-brand-500 fill-brand-500' : 'text-slate-400'} />
                <span className="text-xs font-medium text-slate-600">Bloque inicial</span>
              </div>
              {!isRoot ? (
                <button onClick={handleSetRoot} className="text-xs text-brand-600 font-semibold hover:underline">
                  Definir como inicio
                </button>
              ) : (
                <span className="text-xs text-brand-600 font-bold bg-brand-100 px-2 py-0.5 rounded">INICIO</span>
              )}
            </div>

            <div className="flex items-center justify-between p-3 bg-slate-50 rounded-lg border border-slate-100">
              <div className="flex items-center gap-2">
                <Award size={14} className={isCertification ? 'text-amber-500 fill-amber-500' : 'text-slate-400'} />
                <span className="text-xs font-medium text-slate-600">Punto de certificación</span>
              </div>
              <button
                onClick={() => handleCertificationChange(!isCertification)}
                className={`relative w-9 h-5 rounded-full transition-colors ${
                  isCertification ? 'bg-amber-500' : 'bg-slate-300'
                }`}
              >
                <span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${
                  isCertification ? 'translate-x-4' : ''
                }`} />
              </button>
            </div>
          </div>

          <hr className="border-slate-100" />

          {/* Question section — always visible */}
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">
                Pregunta al final del video
              </label>
              <textarea
                value={questionText}
                onChange={e => handleQuestionTextChange(e.target.value)}
                rows={2}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm resize-none
                           focus:outline-none focus:ring-2 focus:ring-amber-200 focus:border-amber-400
                           placeholder-slate-400"
                placeholder="¿Cuánto es 2 + 2?"
              />
            </div>

            {/* Options */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                  Opciones de respuesta
                </label>
                <button
                  onClick={handleAddOption}
                  disabled={options.length >= 6}
                  className="flex items-center gap-1 text-xs text-brand-600 font-semibold
                             hover:underline disabled:opacity-40 disabled:no-underline"
                >
                  <Plus size={12} /> Agregar
                </button>
              </div>

              <div className="space-y-2">
                {options.map((opt, i) => (
                  <div key={opt.id} className={`flex items-center gap-2 p-2 rounded-lg border transition-colors
                    ${opt.is_correct ? 'border-brand-300 bg-brand-50' : 'border-slate-200 bg-white'}`}
                  >
                    <button
                      onClick={() => handleUpdateOption(opt.id, { is_correct: !opt.is_correct })}
                      className={`w-6 h-6 rounded-full border-2 flex items-center justify-center flex-shrink-0 transition-colors
                        ${opt.is_correct
                          ? 'border-brand-500 bg-brand-500'
                          : 'border-slate-300 hover:border-brand-400'
                        }`}
                    >
                      {opt.is_correct && <Check size={12} className="text-white" />}
                    </button>
                    <input
                      type="text"
                      value={opt.label}
                      onChange={e => handleUpdateOption(opt.id, { label: e.target.value })}
                      className="flex-1 text-sm bg-transparent border-none outline-none placeholder-slate-400"
                      placeholder={`Opción ${i + 1}`}
                    />
                    <button
                      onClick={() => handleDeleteOption(opt.id)}
                      className="p-1 text-slate-400 hover:text-red-500 transition-colors"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
                {options.length === 0 && (
                  <p className="text-xs text-slate-400 text-center py-2">
                    Agregá opciones de respuesta
                  </p>
                )}
              </div>
            </div>

            <hr className="border-slate-100" />

            {/* Branching connections */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold text-slate-600 uppercase tracking-wide">
                Conexiones
              </h4>

              <div>
                <label className="flex items-center gap-1.5 text-xs font-medium text-brand-600 mb-1">
                  <span className="w-2 h-2 rounded-full bg-brand-500" />
                  Si responde correctamente →
                </label>
                <select
                  value={correctNextId || ''}
                  onChange={e => handleCorrectNextChange(e.target.value || null)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white
                             focus:outline-none focus:ring-2 focus:ring-brand-200"
                >
                  <option value="">Sin conexión (fin del recorrido)</option>
                  {otherBlocks.map(b => (
                    <option key={b.id} value={b.id}>{b.title}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-xs font-medium text-coral-600 mb-1">
                  <span className="w-2 h-2 rounded-full bg-coral-500" />
                  Si responde incorrectamente →
                </label>
                <select
                  value={incorrectNextId || ''}
                  onChange={e => handleIncorrectNextChange(e.target.value || null)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white
                             focus:outline-none focus:ring-2 focus:ring-coral-200"
                >
                  <option value="">Sin conexión (fin del recorrido)</option>
                  {otherBlocks.map(b => (
                    <option key={b.id} value={b.id}>{b.title}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between bg-slate-50/50">
        <button
          onClick={handleDelete}
          className="flex items-center gap-1.5 text-xs text-red-500 font-medium hover:text-red-600 transition-colors"
        >
          <Trash2 size={12} /> Eliminar bloque
        </button>
        <span className="text-[10px] text-slate-400">
          ID: {block.id.slice(0, 8)}...
        </span>
      </div>
    </div>
    </>
  );
}
