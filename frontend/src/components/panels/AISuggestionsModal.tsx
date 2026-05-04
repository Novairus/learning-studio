import { useEffect, useMemo, useState } from 'react';
import { Sparkles, X, Check } from 'lucide-react';

export type AISuggestionField = 'title' | 'summary' | 'question' | 'answers';

export interface AISuggestedAnswer {
  label: string;
  is_correct: boolean;
}

export interface AISuggestionsValues {
  title: string | null;
  summary: string | null;
  question: string | null;
  answers: AISuggestedAnswer[];
}

interface FieldRow {
  key: AISuggestionField;
  label: string;
  current: string;
  suggested: string;
  hasContent: boolean;
  answers?: AISuggestedAnswer[];
}

export interface AppliedSuggestions {
  title?: string;
  summary?: string;
  question?: string;
  answers?: AISuggestedAnswer[];
}

interface Props {
  open: boolean;
  current: { title: string; summary: string; question: string; optionsCount: number };
  suggestions: AISuggestionsValues | null;
  onCancel: () => void;
  onApply: (selected: AppliedSuggestions) => void;
}

// Treat auto-generated "Bloque N" titles as empty so the user is not
// pestered to confirm overwriting placeholder content.
const DEFAULT_TITLE_PATTERN = /^bloque\s+\d+$/i;

function isDefaultOrEmpty(field: AISuggestionField, value: string): boolean {
  const trimmed = value.trim();
  if (trimmed.length === 0) return true;
  if (field === 'title' && DEFAULT_TITLE_PATTERN.test(trimmed)) return true;
  return false;
}

export default function AISuggestionsModal({
  open, current, suggestions, onCancel, onApply,
}: Props) {
  const rows = useMemo<FieldRow[]>(() => {
    if (!suggestions) return [];
    const items: FieldRow[] = [];
    const push = (key: AISuggestionField, label: string, currentValue: string, suggested: string | null) => {
      if (!suggested) return;
      items.push({
        key,
        label,
        current: currentValue,
        suggested,
        hasContent: !isDefaultOrEmpty(key, currentValue),
      });
    };
    push('title', 'Título del bloque', current.title, suggestions.title);
    push('summary', 'Resumen', current.summary, suggestions.summary);
    push('question', 'Pregunta al final del video', current.question, suggestions.question);
    if (suggestions.answers && suggestions.answers.length > 0) {
      items.push({
        key: 'answers',
        label: 'Opciones de respuesta',
        current: '',
        suggested: '',
        hasContent: current.optionsCount > 0,
        answers: suggestions.answers,
      });
    }
    return items;
  }, [suggestions, current.title, current.summary, current.question, current.optionsCount]);

  // Default selection: every field with a suggestion is checked.
  const [selected, setSelected] = useState<Record<AISuggestionField, boolean>>({
    title: true, summary: true, question: true, answers: true,
  });

  useEffect(() => {
    if (open) {
      setSelected({ title: true, summary: true, question: true, answers: true });
    }
  }, [open]);

  if (!open) return null;

  const toggle = (key: AISuggestionField) => {
    setSelected(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const handleApply = () => {
    const out: AppliedSuggestions = {};
    for (const row of rows) {
      if (!selected[row.key]) continue;
      if (row.key === 'answers') {
        out.answers = row.answers;
      } else if (row.key === 'title') {
        out.title = row.suggested;
      } else if (row.key === 'summary') {
        out.summary = row.suggested;
      } else if (row.key === 'question') {
        out.question = row.suggested;
      }
    }
    onApply(out);
  };

  const selectedCount = rows.filter(r => selected[r.key]).length;
  const hasOverwrites = rows.some(r => selected[r.key] && r.hasContent);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
      <div className="w-full max-w-xl bg-white rounded-2xl shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-gradient-to-r from-violet-50 to-brand-50">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-white shadow-sm">
              <Sparkles size={16} className="text-violet-600" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-800">Sugerencias de la IA</h3>
              <p className="text-xs text-slate-500">Elegí qué campos querés reemplazar</p>
            </div>
          </div>
          <button
            onClick={onCancel}
            className="p-1.5 hover:bg-white/60 rounded-lg transition-colors"
            aria-label="Cerrar"
          >
            <X size={16} className="text-slate-500" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {rows.length === 0 && (
            <p className="text-sm text-slate-500 text-center py-6">
              La IA no devolvió sugerencias para este video.
            </p>
          )}
          {rows.map(row => {
            const isSelected = selected[row.key];
            return (
              <label
                key={row.key}
                className={`block p-3 rounded-xl border cursor-pointer transition-all
                  ${isSelected
                    ? 'border-violet-300 bg-violet-50/50 shadow-sm'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
              >
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    onClick={() => toggle(row.key)}
                    className={`mt-0.5 w-5 h-5 rounded-md border-2 flex items-center justify-center flex-shrink-0 transition-colors
                      ${isSelected
                        ? 'border-violet-500 bg-violet-500'
                        : 'border-slate-300 hover:border-violet-400'
                      }`}
                    aria-label={`Seleccionar ${row.label}`}
                  >
                    {isSelected && <Check size={12} className="text-white" />}
                  </button>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1.5">
                      <span className="text-xs font-bold uppercase tracking-wide text-slate-600">
                        {row.label}
                      </span>
                      {row.hasContent && (
                        <span className="text-[10px] font-semibold text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded">
                          {row.key === 'answers' ? 'Reemplaza opciones' : 'Reemplaza'}
                        </span>
                      )}
                    </div>
                    {row.hasContent && row.key !== 'answers' && (
                      <div className="mb-2">
                        <p className="text-[10px] text-slate-400 uppercase tracking-wide mb-0.5">Actual</p>
                        <p className="text-xs text-slate-500 line-through">{row.current}</p>
                      </div>
                    )}
                    <div>
                      <p className="text-[10px] text-violet-600 uppercase tracking-wide mb-0.5">Sugerencia</p>
                      {row.key === 'answers' && row.answers ? (
                        <ul className="space-y-1">
                          {row.answers.map((a, idx) => (
                            <li
                              key={idx}
                              className={`flex items-center gap-2 text-sm rounded-md px-2 py-1 border
                                ${a.is_correct
                                  ? 'border-brand-300 bg-brand-50 text-brand-800'
                                  : 'border-slate-200 bg-white text-slate-700'
                                }`}
                            >
                              <span
                                className={`w-4 h-4 rounded-full border-2 flex items-center justify-center flex-shrink-0
                                  ${a.is_correct ? 'border-brand-500 bg-brand-500' : 'border-slate-300'}`}
                              >
                                {a.is_correct && <Check size={10} className="text-white" />}
                              </span>
                              <span className="flex-1">{a.label}</span>
                              {a.is_correct && (
                                <span className="text-[10px] font-bold text-brand-700">Correcta</span>
                              )}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-sm text-slate-800 whitespace-pre-wrap">{row.suggested}</p>
                      )}
                    </div>
                  </div>
                </div>
              </label>
            );
          })}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between gap-3">
          <span className="text-xs text-slate-500">
            {selectedCount === 0
              ? 'Ningún campo seleccionado'
              : `${selectedCount} de ${rows.length} ${selectedCount === 1 ? 'campo' : 'campos'}`}
            {hasOverwrites && selectedCount > 0 && (
              <span className="text-amber-700"> · sobrescribirá contenido</span>
            )}
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={onCancel}
              className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
            >
              Cancelar
            </button>
            <button
              onClick={handleApply}
              disabled={selectedCount === 0}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-700
                         rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Aplicar {selectedCount > 0 ? `(${selectedCount})` : ''}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
