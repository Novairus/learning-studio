import { useEffect, useState } from 'react';
import { useEditorStore } from '../../hooks/useEditorStore';
import {
  BookOpen, Plus, ChevronRight, Trash2, LayoutGrid,
} from 'lucide-react';

export default function CourseSidebar() {
  const { courses, currentCourse, loadCourses, selectCourse, createCourse, deleteCourse } = useEditorStore();
  const [showNew, setShowNew] = useState(false);
  const [newTitle, setNewTitle] = useState('');

  useEffect(() => {
    loadCourses();
  }, []);

  const handleCreate = async () => {
    if (!newTitle.trim()) return;
    const course = await createCourse(newTitle.trim());
    setNewTitle('');
    setShowNew(false);
    selectCourse(course.id);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') handleCreate();
    if (e.key === 'Escape') setShowNew(false);
  };

  return (
    <div className="w-[260px] h-full bg-white border-r border-slate-200 flex flex-col">
      {/* Header */}
      <div className="px-4 py-4 border-b border-slate-100">
        <div className="flex items-center gap-2.5 mb-1">
          <div className="w-8 h-8 bg-brand-600 rounded-lg flex items-center justify-center">
            <LayoutGrid size={16} className="text-white" />
          </div>
          <div>
            <h1 className="text-sm font-bold text-slate-800 leading-tight font-display">
              LearnPath
            </h1>
            <p className="text-[10px] text-slate-400 font-medium uppercase tracking-widest">
              Studio
            </p>
          </div>
        </div>
      </div>

      {/* Course list */}
      <div className="flex-1 overflow-y-auto">
        <div className="px-3 py-3">
          <div className="flex items-center justify-between mb-2 px-1">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              Mis recorridos
            </span>
            <button
              onClick={() => setShowNew(true)}
              className="p-1 hover:bg-brand-50 rounded transition-colors"
            >
              <Plus size={14} className="text-brand-600" />
            </button>
          </div>

          {showNew && (
            <div className="mb-2">
              <input
                type="text"
                value={newTitle}
                onChange={e => setNewTitle(e.target.value)}
                onKeyDown={handleKeyDown}
                autoFocus
                placeholder="Nombre del recorrido..."
                className="w-full px-3 py-2 text-sm border border-brand-300 rounded-lg
                           focus:outline-none focus:ring-2 focus:ring-brand-200 placeholder-slate-400"
              />
              <div className="flex gap-1.5 mt-1.5">
                <button
                  onClick={handleCreate}
                  className="flex-1 py-1.5 bg-brand-600 text-white text-xs font-semibold rounded-lg hover:bg-brand-700"
                >
                  Crear
                </button>
                <button
                  onClick={() => setShowNew(false)}
                  className="px-3 py-1.5 text-xs text-slate-500 hover:bg-slate-100 rounded-lg"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}

          <div className="space-y-0.5">
            {courses.map(course => {
              const active = currentCourse?.id === course.id;
              return (
                <button
                  key={course.id}
                  onClick={() => selectCourse(course.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-left transition-all group
                    ${active
                      ? 'bg-brand-50 text-brand-700 border border-brand-200'
                      : 'text-slate-600 hover:bg-slate-50 border border-transparent'
                    }`}
                >
                  <BookOpen size={14} className={active ? 'text-brand-500' : 'text-slate-400'} />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{course.title}</p>
                    <p className="text-[10px] text-slate-400 capitalize">{course.status}</p>
                  </div>
                  {active ? (
                    <ChevronRight size={14} className="text-brand-400" />
                  ) : (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        if (confirm(`¿Eliminar "${course.title}"?`)) deleteCourse(course.id);
                      }}
                      className="p-1 opacity-0 group-hover:opacity-100 hover:text-red-500 transition-all"
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </button>
              );
            })}

            {courses.length === 0 && !showNew && (
              <div className="text-center py-8">
                <BookOpen size={24} className="text-slate-300 mx-auto mb-2" />
                <p className="text-xs text-slate-400">
                  No tenés recorridos aún
                </p>
                <button
                  onClick={() => setShowNew(true)}
                  className="mt-2 text-xs text-brand-600 font-semibold hover:underline"
                >
                  Crear el primero
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="px-4 py-3 border-t border-slate-100">
        <p className="text-[10px] text-slate-400 text-center">
          LearnPath Studio v0.1
        </p>
      </div>
    </div>
  );
}
