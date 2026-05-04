import { ReactFlowProvider } from '@xyflow/react';
import { Toaster } from 'react-hot-toast';
import CourseSidebar from './components/layout/CourseSidebar';
import CourseTopBar from './components/layout/CourseTopBar';
import EditorCanvas from './components/canvas/EditorCanvas';
import BlockEditPanel from './components/panels/BlockEditPanel';
import { useEditorStore } from './hooks/useEditorStore';
import { BookOpen } from 'lucide-react';

export default function App() {
  const { currentCourse, loading } = useEditorStore();

  return (
    <ReactFlowProvider>
      <div className="h-screen w-screen flex overflow-hidden">
        {/* Course sidebar */}
        <CourseSidebar />

        {/* Main area */}
        <div className="flex-1 flex flex-col min-w-0">
          {currentCourse ? (
            <>
              <CourseTopBar />
              <div className="flex-1 flex min-h-0">
                {/* Canvas */}
                <div className="flex-1 min-w-0">
                  {loading ? (
                    <div className="w-full h-full flex items-center justify-center">
                      <div className="animate-pulse text-sm text-slate-400">Cargando...</div>
                    </div>
                  ) : (
                    <EditorCanvas />
                  )}
                </div>
                {/* Edit panel */}
                <BlockEditPanel />
              </div>
            </>
          ) : (
            /* Welcome screen */
            <div className="flex-1 flex items-center justify-center bg-canvas-bg">
              <div className="text-center max-w-md">
                <div className="w-20 h-20 bg-brand-100 rounded-3xl flex items-center justify-center mx-auto mb-6">
                  <BookOpen size={36} className="text-brand-500" />
                </div>
                <h2 className="text-2xl font-display font-bold text-slate-800 mb-2">
                  LearnPath Studio
                </h2>
                <p className="text-slate-500 mb-1 text-sm">
                  Herramienta visual para crear recorridos de aprendizaje interactivos.
                </p>
                <p className="text-slate-400 text-xs">
                  Seleccioná un recorrido o creá uno nuevo para empezar.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      <Toaster
        position="bottom-center"
        toastOptions={{
          duration: 3000,
          style: {
            borderRadius: '10px',
            background: '#1e293b',
            color: '#f1f5f9',
            fontSize: '13px',
            fontWeight: 500,
          },
        }}
      />
    </ReactFlowProvider>
  );
}
