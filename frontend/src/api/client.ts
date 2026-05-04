import axios from 'axios';
import type { Course, LearningBlock, BlockOption, VideoAsset, CourseValidation, GraphVisualization } from '../types';

const api = axios.create({
  baseURL: '/api/v1',
  headers: { 'Content-Type': 'application/json' },
});

// ── Courses ──────────────────────────────────

export const coursesApi = {
  list: () => api.get<{ courses: Course[]; total: number }>('/courses').then(r => r.data),
  get: (id: string) => api.get<Course>(`/courses/${id}`).then(r => r.data),
  create: (data: { title: string; description?: string }) =>
    api.post<Course>('/courses', data).then(r => r.data),
  update: (id: string, data: Partial<Course>) =>
    api.patch<Course>(`/courses/${id}`, data).then(r => r.data),
  delete: (id: string) => api.delete(`/courses/${id}`),
};

// ── Blocks ──────────────────────────────────

export const blocksApi = {
  list: (courseId: string) =>
    api.get<LearningBlock[]>(`/courses/${courseId}/blocks`).then(r => r.data),
  get: (courseId: string, blockId: string) =>
    api.get<LearningBlock>(`/courses/${courseId}/blocks/${blockId}`).then(r => r.data),
  create: (courseId: string, data: Partial<LearningBlock>) =>
    api.post<LearningBlock>(`/courses/${courseId}/blocks`, data).then(r => r.data),
  update: (courseId: string, blockId: string, data: Partial<LearningBlock>) =>
    api.patch<LearningBlock>(`/courses/${courseId}/blocks/${blockId}`, data).then(r => r.data),
  delete: (courseId: string, blockId: string) =>
    api.delete(`/courses/${courseId}/blocks/${blockId}`),
  updatePositions: (courseId: string, positions: { id: string; position_x: number; position_y: number }[]) =>
    api.put(`/courses/${courseId}/blocks/positions`, { positions }),
  aiAutocomplete: (courseId: string, blockId: string) =>
    api.post<{
      title: string | null;
      summary: string | null;
      question: string | null;
      answers: { label: string; is_correct: boolean }[];
    }>(
      `/courses/${courseId}/blocks/${blockId}/ai-autocomplete`,
      {},
      { timeout: 5 * 60 * 1000 },
    ).then(r => r.data),
};

// ── Options ──────────────────────────────────

export const optionsApi = {
  create: (courseId: string, blockId: string, data: { label: string; is_correct: boolean; order_index: number }) =>
    api.post<BlockOption>(`/courses/${courseId}/blocks/${blockId}/options`, data).then(r => r.data),
  update: (courseId: string, blockId: string, optionId: string, data: Partial<BlockOption>) =>
    api.patch<BlockOption>(`/courses/${courseId}/blocks/${blockId}/options/${optionId}`, data).then(r => r.data),
  delete: (courseId: string, blockId: string, optionId: string) =>
    api.delete(`/courses/${courseId}/blocks/${blockId}/options/${optionId}`),
};

// ── Graph ──────────────────────────────────

export const graphApi = {
  visualization: (courseId: string) =>
    api.get<GraphVisualization>(`/courses/${courseId}/graph/visualization`).then(r => r.data),
  validate: (courseId: string) =>
    api.get<CourseValidation>(`/courses/${courseId}/graph/validate`).then(r => r.data),
  playback: (courseId: string) =>
    api.get(`/courses/${courseId}/graph/playback`).then(r => r.data),
};

// ── Videos ──────────────────────────────────

export const videosApi = {
  list: () => api.get<VideoAsset[]>('/videos').then(r => r.data),

  /** Step 1: Get a one-time upload URL from Cloudflare (via our backend). */
  requestUpload: (filename: string, maxDurationSeconds = 3600) =>
    api.post<{ uid: string; upload_url: string }>('/videos/request-upload', {
      filename,
      max_duration_seconds: maxDurationSeconds,
    }).then(r => r.data),

  /**
   * Step 2: Upload the file directly to Cloudflare.
   * Returns an XMLHttpRequest for progress tracking.
   */
  uploadToCloudflare: (
    uploadUrl: string,
    file: File,
    onProgress?: (pct: number) => void,
  ): Promise<void> => {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const formData = new FormData();
      formData.append('file', file);

      xhr.upload.addEventListener('progress', (e) => {
        if (e.lengthComputable && onProgress) {
          onProgress(Math.round((e.loaded / e.total) * 100));
        }
      });

      xhr.addEventListener('load', () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve();
        } else {
          reject(new Error(`Upload falló con status ${xhr.status}`));
        }
      });
      xhr.addEventListener('error', () => reject(new Error('Error de red al subir')));
      xhr.addEventListener('abort', () => reject(new Error('Upload cancelado')));

      xhr.open('POST', uploadUrl);
      xhr.send(formData);
    });
  },

  /** Step 3: Confirm upload — backend fetches metadata from CF and saves to DB. */
  confirmUpload: (providerUid: string) =>
    api.post<{ video_asset: VideoAsset; ready_to_stream: boolean }>(
      `/videos/${providerUid}/confirm`
    ).then(r => r.data),

  /** Poll video processing status. */
  checkStatus: (providerUid: string) =>
    api.get<{
      provider_asset_id: string;
      ready_to_stream: boolean;
      duration_seconds: number | null;
      playback_url: string | null;
      thumbnail_url: string | null;
    }>(`/videos/${providerUid}/status`).then(r => r.data),

  register: (data: { provider_asset_id: string; playback_url?: string; thumbnail_url?: string; duration_seconds?: number; title?: string }) =>
    api.post<VideoAsset>('/videos', data).then(r => r.data),
  syncFromProvider: () => api.post('/videos/sync-from-provider').then(r => r.data),
  listFromProvider: () => api.get('/videos/provider/list').then(r => r.data),
};

export default api;
