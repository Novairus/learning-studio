import { useState, useCallback, useRef, useEffect } from 'react';
import { videosApi } from '../../api/client';
import type { VideoAsset } from '../../types';
import {
  Upload, CheckCircle2, Loader2, AlertCircle, Film, X,
} from 'lucide-react';
import toast from 'react-hot-toast';

type UploadStage = 'idle' | 'requesting' | 'uploading' | 'confirming' | 'processing' | 'done' | 'error';

interface Props {
  /** Called when the video is fully uploaded, confirmed and saved in the DB. */
  onUploaded: (asset: VideoAsset) => void;
  /** Current video asset (if block already has one). */
  currentAsset?: VideoAsset | null;
  /** Called when user wants to remove the current video. */
  onRemove?: () => void;
}

const ACCEPTED_TYPES = '.mp4,.webm,.mov,.mkv,.avi,.m4v';
const MAX_SIZE_MB = 200;
const POLL_INTERVAL = 3000;
const MAX_POLLS = 60; // ~3 min max

export default function VideoUploader({ onUploaded, currentAsset, onRemove }: Props) {
  const [stage, setStage] = useState<UploadStage>('idle');
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [providerUid, setProviderUid] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pollCountRef = useRef(0);

  // Cleanup poll on unmount
  useEffect(() => {
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);

  const resetState = useCallback(() => {
    setStage('idle');
    setProgress(0);
    setError(null);
    setSelectedFile(null);
    setProviderUid(null);
    if (pollRef.current) clearInterval(pollRef.current);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }, []);

  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > MAX_SIZE_MB * 1024 * 1024) {
      setError(`El archivo supera ${MAX_SIZE_MB} MB. Usá un archivo más chico.`);
      return;
    }

    setSelectedFile(file);
    setError(null);
  }, []);

  const startUpload = useCallback(async () => {
    if (!selectedFile) return;

    setError(null);

    try {
      // Step 1: Request upload URL from our backend → Cloudflare
      setStage('requesting');
      const { uid, upload_url } = await videosApi.requestUpload(
        selectedFile.name,
        3600, // 1h max duration
      );
      setProviderUid(uid);

      // Step 2: Upload directly to Cloudflare
      setStage('uploading');
      setProgress(0);
      await videosApi.uploadToCloudflare(upload_url, selectedFile, setProgress);

      // Step 3: Confirm — backend fetches metadata from CF, saves to DB
      setStage('confirming');
      const { video_asset, ready_to_stream } = await videosApi.confirmUpload(uid);

      if (ready_to_stream) {
        setStage('done');
        onUploaded(video_asset);
        toast.success('Video subido y listo');
        return;
      }

      // Step 4: Poll until ready
      setStage('processing');
      pollCountRef.current = 0;
      pollRef.current = setInterval(async () => {
        pollCountRef.current++;
        if (pollCountRef.current > MAX_POLLS) {
          clearInterval(pollRef.current!);
          // Still usable, just not fully processed yet
          setStage('done');
          onUploaded(video_asset);
          toast.success('Video guardado. Puede tardar unos minutos en estar listo para reproducir.');
          return;
        }

        try {
          const status = await videosApi.checkStatus(uid);
          if (status.ready_to_stream) {
            clearInterval(pollRef.current!);
            // Re-confirm to update local DB with final metadata
            const updated = await videosApi.confirmUpload(uid);
            setStage('done');
            onUploaded(updated.video_asset);
            toast.success('Video procesado y listo');
          }
        } catch {
          // Ignore poll errors, keep trying
        }
      }, POLL_INTERVAL);
    } catch (err: any) {
      setStage('error');
      const msg = err?.response?.data?.detail || err?.message || 'Error desconocido';
      setError(msg);
      toast.error('Error al subir el video');
    }
  }, [selectedFile, onUploaded]);

  const formatSize = (bytes: number) => {
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const formatDuration = (s: number | null | undefined) => {
    if (!s) return null;
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${m}:${sec.toString().padStart(2, '0')}`;
  };

  // ── Show current video ──
  if (currentAsset && stage === 'idle') {
    return (
      <div className="space-y-2">
        <div className="flex items-center gap-3 p-3 bg-brand-50 rounded-lg border border-brand-100">
          {currentAsset.thumbnail_url ? (
            <img
              src={currentAsset.thumbnail_url}
              alt=""
              className="w-16 h-10 object-cover rounded bg-slate-200"
            />
          ) : (
            <div className="w-16 h-10 bg-brand-200 rounded flex items-center justify-center">
              <Film size={18} className="text-brand-600" />
            </div>
          )}
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-slate-700 truncate">
              {currentAsset.title || currentAsset.provider_asset_id}
            </p>
            <p className="text-[11px] text-slate-500">
              {formatDuration(currentAsset.duration_seconds) || 'Duración desconocida'}
              {currentAsset.provider === 'cloudflare_stream' && ' · Cloudflare Stream'}
            </p>
          </div>
          {onRemove && (
            <button
              onClick={onRemove}
              className="p-1.5 text-slate-400 hover:text-red-500 rounded transition-colors"
              title="Quitar video"
            >
              <X size={14} />
            </button>
          )}
        </div>
        <button
          onClick={() => fileInputRef.current?.click()}
          className="w-full text-xs text-brand-600 font-medium hover:underline text-center py-1"
        >
          Cambiar video
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept={ACCEPTED_TYPES}
          onChange={handleFileSelect}
          className="hidden"
        />
      </div>
    );
  }

  // ── Upload states ──
  return (
    <div className="space-y-3">
      {/* Drop zone / file selector */}
      {(stage === 'idle' || stage === 'error') && !selectedFile && (
        <button
          onClick={() => fileInputRef.current?.click()}
          className="w-full p-4 border-2 border-dashed border-slate-200 rounded-lg
                     hover:border-brand-300 hover:bg-brand-50/30 transition-all
                     text-center group cursor-pointer"
        >
          <Upload
            size={24}
            className="text-slate-300 group-hover:text-brand-400 mx-auto mb-2 transition-colors"
          />
          <p className="text-sm font-medium text-slate-500 group-hover:text-slate-700">
            Seleccionar video
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            MP4, WebM, MOV · Hasta {MAX_SIZE_MB} MB
          </p>
        </button>
      )}

      {/* File selected, ready to upload */}
      {stage === 'idle' && selectedFile && (
        <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-brand-100 rounded-lg flex items-center justify-center">
              <Film size={18} className="text-brand-500" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-slate-700 truncate">
                {selectedFile.name}
              </p>
              <p className="text-[11px] text-slate-400">
                {formatSize(selectedFile.size)}
              </p>
            </div>
            <button
              onClick={resetState}
              className="p-1 text-slate-400 hover:text-slate-600"
            >
              <X size={14} />
            </button>
          </div>
          <button
            onClick={startUpload}
            className="w-full mt-3 py-2 bg-brand-600 text-white text-sm font-semibold
                       rounded-lg hover:bg-brand-700 transition-colors flex items-center justify-center gap-2"
          >
            <Upload size={14} /> Subir a Cloudflare
          </button>
        </div>
      )}

      {/* Requesting upload URL */}
      {stage === 'requesting' && (
        <div className="p-4 text-center">
          <Loader2 size={20} className="animate-spin text-brand-500 mx-auto mb-2" />
          <p className="text-xs text-slate-500">Preparando upload...</p>
        </div>
      )}

      {/* Uploading with progress */}
      {stage === 'uploading' && (
        <div className="p-3 bg-brand-50 rounded-lg border border-brand-100">
          <div className="flex items-center gap-2 mb-2">
            <Loader2 size={14} className="animate-spin text-brand-500" />
            <span className="text-xs font-semibold text-brand-700">
              Subiendo... {progress}%
            </span>
          </div>
          <div className="w-full h-2 bg-brand-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-brand-500 rounded-full transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
          {selectedFile && (
            <p className="text-[10px] text-slate-400 mt-1.5 truncate">
              {selectedFile.name} · {formatSize(selectedFile.size)}
            </p>
          )}
        </div>
      )}

      {/* Confirming with backend */}
      {stage === 'confirming' && (
        <div className="p-4 text-center">
          <Loader2 size={20} className="animate-spin text-brand-500 mx-auto mb-2" />
          <p className="text-xs text-slate-500">Registrando video...</p>
        </div>
      )}

      {/* Processing on Cloudflare side */}
      {stage === 'processing' && (
        <div className="p-3 bg-amber-50 rounded-lg border border-amber-100">
          <div className="flex items-center gap-2">
            <Loader2 size={14} className="animate-spin text-amber-500" />
            <span className="text-xs font-semibold text-amber-700">
              Cloudflare está procesando el video...
            </span>
          </div>
          <p className="text-[10px] text-amber-600 mt-1">
            Esto puede tardar unos segundos a minutos según el tamaño.
          </p>
        </div>
      )}

      {/* Done */}
      {stage === 'done' && (
        <div className="p-3 bg-brand-50 rounded-lg border border-brand-200 flex items-center gap-2">
          <CheckCircle2 size={16} className="text-brand-500" />
          <span className="text-xs font-semibold text-brand-700">Video listo</span>
        </div>
      )}

      {/* Error */}
      {stage === 'error' && error && (
        <div className="p-3 bg-red-50 rounded-lg border border-red-100">
          <div className="flex items-center gap-2 mb-1">
            <AlertCircle size={14} className="text-red-500" />
            <span className="text-xs font-semibold text-red-700">Error</span>
          </div>
          <p className="text-xs text-red-600">{error}</p>
          <button
            onClick={resetState}
            className="mt-2 text-xs text-red-600 font-medium hover:underline"
          >
            Intentar de nuevo
          </button>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPTED_TYPES}
        onChange={handleFileSelect}
        className="hidden"
      />
    </div>
  );
}
