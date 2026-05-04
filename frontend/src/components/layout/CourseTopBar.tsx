import { useState } from 'react';
import { useEditorStore } from '../../hooks/useEditorStore';
import { Settings, Download, Eye } from 'lucide-react';
import { graphApi } from '../../api/client';
import toast from 'react-hot-toast';

export default function CourseTopBar() {
  const { currentCourse, blocks, updateCourse } = useEditorStore();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState('');

  if (!currentCourse) return null;

  const handleStartEdit = () => {
    setTitle(currentCourse.title);
    setEditing(true);
  };

  const handleSaveTitle = async () => {
    if (title.trim() && title !== currentCourse.title) {
      await updateCourse({ title: title.trim() } as any);
    }
    setEditing(false);
  };

  const handleExport = async () => {
    try {
      const data = await graphApi.playback(currentCourse.id);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${currentCourse.title.replace(/\s+/g, '_')}_graph.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Grafo exportado');
    } catch {
      toast.error('Error al exportar');
    }
  };

  return (
    <div className="h-12 bg-white border-b border-slate-200 flex items-center justify-between px-4">
      <div className="flex items-center gap-3">
        {editing ? (
          <input
            type="text"
            value={title}
            onChange={e => setTitle(e.target.value)}
            onBlur={handleSaveTitle}
            onKeyDown={e => e.key === 'Enter' && handleSaveTitle()}
            autoFocus
            className="text-sm font-semibold text-slate-800 border border-brand-300 rounded px-2 py-1
                       focus:outline-none focus:ring-2 focus:ring-brand-200"
          />
        ) : (
          <h2
            className="text-sm font-semibold text-slate-800 cursor-pointer hover:text-brand-600 transition-colors"
            onClick={handleStartEdit}
          >
            {currentCourse.title}
          </h2>
        )}
        <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full
          ${currentCourse.status === 'published'
            ? 'bg-brand-100 text-brand-600'
            : currentCourse.status === 'archived'
            ? 'bg-slate-100 text-slate-500'
            : 'bg-amber-100 text-amber-600'
          }`}>
          {currentCourse.status === 'draft' ? 'Borrador' : currentCourse.status === 'published' ? 'Publicado' : 'Archivado'}
        </span>
        <span className="text-xs text-slate-400">
          {blocks.length} bloque{blocks.length !== 1 ? 's' : ''}
        </span>
      </div>

      <div className="flex items-center gap-2">
        <button
          onClick={handleExport}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-slate-600 font-medium
                     hover:bg-slate-50 rounded-lg border border-slate-200 transition-colors"
        >
          <Download size={13} /> Exportar JSON
        </button>
      </div>
    </div>
  );
}
