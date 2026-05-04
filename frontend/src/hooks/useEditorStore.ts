import { create } from 'zustand';
import type { Course, LearningBlock, ValidationIssue } from '../types';
import { coursesApi, blocksApi, graphApi } from '../api/client';
import toast from 'react-hot-toast';

interface EditorState {
  // Data
  courses: Course[];
  currentCourse: Course | null;
  blocks: LearningBlock[];
  selectedBlockId: string | null;
  validation: { is_valid: boolean; issues: ValidationIssue[] } | null;

  // UI
  loading: boolean;
  panelOpen: boolean;

  // Actions
  loadCourses: () => Promise<void>;
  selectCourse: (id: string) => Promise<void>;
  createCourse: (title: string, description?: string) => Promise<Course>;
  updateCourse: (data: Partial<Course>) => Promise<void>;
  deleteCourse: (id: string) => Promise<void>;

  loadBlocks: () => Promise<void>;
  createBlock: (data: Partial<LearningBlock>) => Promise<LearningBlock>;
  updateBlock: (blockId: string, data: Partial<LearningBlock>) => Promise<void>;
  deleteBlock: (blockId: string) => Promise<void>;

  selectBlock: (id: string | null) => void;
  setPanelOpen: (open: boolean) => void;

  validateGraph: () => Promise<void>;
  savePositions: (positions: { id: string; position_x: number; position_y: number }[]) => Promise<void>;
}

export const useEditorStore = create<EditorState>((set, get) => ({
  courses: [],
  currentCourse: null,
  blocks: [],
  selectedBlockId: null,
  validation: null,
  loading: false,
  panelOpen: false,

  loadCourses: async () => {
    try {
      const data = await coursesApi.list();
      set({ courses: data.courses });
    } catch (e) {
      toast.error('Error al cargar cursos');
    }
  },

  selectCourse: async (id: string) => {
    set({ loading: true, selectedBlockId: null, panelOpen: false, validation: null });
    try {
      const course = await coursesApi.get(id);
      const blocks = await blocksApi.list(id);
      set({ currentCourse: course, blocks, loading: false });
    } catch (e) {
      toast.error('Error al cargar el curso');
      set({ loading: false });
    }
  },

  createCourse: async (title, description) => {
    const course = await coursesApi.create({ title, description });
    set(s => ({ courses: [course, ...s.courses] }));
    toast.success('Curso creado');
    return course;
  },

  updateCourse: async (data) => {
    const { currentCourse } = get();
    if (!currentCourse) return;
    const updated = await coursesApi.update(currentCourse.id, data);
    set(s => ({
      currentCourse: updated,
      courses: s.courses.map(c => (c.id === updated.id ? updated : c)),
    }));
  },

  deleteCourse: async (id) => {
    await coursesApi.delete(id);
    set(s => ({
      courses: s.courses.filter(c => c.id !== id),
      currentCourse: s.currentCourse?.id === id ? null : s.currentCourse,
      blocks: s.currentCourse?.id === id ? [] : s.blocks,
    }));
    toast.success('Curso eliminado');
  },

  loadBlocks: async () => {
    const { currentCourse } = get();
    if (!currentCourse) return;
    const blocks = await blocksApi.list(currentCourse.id);
    set({ blocks });
  },

  createBlock: async (data) => {
    const { currentCourse } = get();
    if (!currentCourse) throw new Error('No course selected');
    const block = await blocksApi.create(currentCourse.id, data);
    set(s => ({ blocks: [...s.blocks, block] }));
    // Refresh course to get updated root_block_id
    const course = await coursesApi.get(currentCourse.id);
    set({ currentCourse: course });
    return block;
  },

  updateBlock: async (blockId, data) => {
    const { currentCourse } = get();
    if (!currentCourse) return;
    const updated = await blocksApi.update(currentCourse.id, blockId, data);
    set(s => ({
      blocks: s.blocks.map(b => (b.id === updated.id ? updated : b)),
    }));
  },

  deleteBlock: async (blockId) => {
    const { currentCourse } = get();
    if (!currentCourse) return;
    await blocksApi.delete(currentCourse.id, blockId);
    // Reload all blocks and course to get clean state
    const [blocks, course] = await Promise.all([
      blocksApi.list(currentCourse.id),
      coursesApi.get(currentCourse.id),
    ]);
    set(s => ({
      blocks,
      currentCourse: course,
      selectedBlockId: s.selectedBlockId === blockId ? null : s.selectedBlockId,
      panelOpen: s.selectedBlockId === blockId ? false : s.panelOpen,
    }));
    toast.success('Bloque eliminado');
  },

  selectBlock: (id) => {
    set({ selectedBlockId: id, panelOpen: !!id });
  },

  setPanelOpen: (open) => set({ panelOpen: open }),

  validateGraph: async () => {
    const { currentCourse } = get();
    if (!currentCourse) return;
    try {
      const result = await graphApi.validate(currentCourse.id);
      set({ validation: result });
      if (result.is_valid) {
        toast.success('El grafo es válido');
      } else {
        toast('Se encontraron problemas en el grafo', { icon: '⚠️' });
      }
    } catch {
      toast.error('Error al validar');
    }
  },

  savePositions: async (positions) => {
    const { currentCourse } = get();
    if (!currentCourse) return;
    // Update local state immediately so useEffect doesn't reset them
    set(s => ({
      blocks: s.blocks.map(b => {
        const pos = positions.find(p => p.id === b.id);
        return pos ? { ...b, position_x: pos.position_x, position_y: pos.position_y } : b;
      }),
    }));
    // Persist to backend
    try {
      await blocksApi.updatePositions(currentCourse.id, positions);
    } catch {
      // silent - positions are UX convenience
    }
  },
}));
