import { useEffect, useRef, useState } from 'react';
import { Download, Film, Share2, X } from 'lucide-react';
import {
  renderReplayToMp4,
  RenderedVideoResult,
  VideoRenderProgress,
} from '../engine/videoRenderer';
import { ReplayRecord } from '../types/oran';

interface VideoExportModalProps {
  open: boolean;
  replay: ReplayRecord | null;
  onClose: () => void;
}

export function VideoExportModal({ open, replay, onClose }: VideoExportModalProps) {
  const [progress, setProgress] = useState<VideoRenderProgress>({
    phase: 'PREPARING',
    pct: 0,
    label: '[----------------] encoding 0%',
  });
  const [result, setResult] = useState<RenderedVideoResult | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open || !replay) return;

    const controller = new AbortController();
    abortRef.current = controller;
    setResult(null);
    setError(null);
    setShareNote(null);
    setProgress({
      phase: 'PREPARING',
      pct: 0,
      label: '[----------------] encoding 0%',
    });

    let objectUrl: string | null = null;
    renderReplayToMp4(replay, setProgress, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(res.blob);
        setPreviewUrl(objectUrl);
        setResult(res);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Gagal merender video replay.');
      });

    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [open, replay]);

  if (!open || !replay) return null;

  const handleDownload = () => {
    if (!result || !previewUrl) return;
    const a = document.createElement('a');
    a.href = previewUrl;
    a.download = result.filename;
    a.click();
  };

  const handleShare = async () => {
    if (!result) return;
    setShareNote(null);
    try {
      const file = new File([result.blob], result.filename, { type: result.mimeType });
      if (typeof navigator !== 'undefined' && navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `O-RAN SysAdmin Level ${replay.level}`,
          text: replay.victory
            ? `MISSION COMPLETE Lv.${replay.level} — Skor ${replay.score}!`
            : `SERVER DOWN Lv.${replay.level} — Rekaman Insiden O-RAN`,
        });
      } else {
        setShareNote('Browser ini belum mendukung Web Share file langsung—gunakan tombol Download MP4.');
      }
    } catch {
      setShareNote('Berbagi dibatalkan.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4">
      <div className="w-full max-w-xl border border-[#00e5ff] bg-black p-5 text-xs text-[#00ff41]">
        <div className="flex items-center justify-between border-b border-[#00ff41]/30 pb-3">
          <div className="flex items-center gap-2 font-bold text-[#00e5ff]">
            <Film className="h-4 w-4" />
            <span>EXPORT REPLAY VIDEO 1080P / 30FPS (4X SPEED)</span>
          </div>
          <button
            type="button"
            onClick={() => {
              abortRef.current?.abort();
              onClose();
            }}
            aria-label="Tutup"
            className="min-h-[36px] border border-[#00ff41]/35 px-2 text-[#00ff41] hover:bg-[#00ff41]/15"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="my-4 space-y-3">
          <div className="border border-[#00ff41]/30 bg-[#020803] p-3 font-mono">
            <div className="text-[11px] text-[#00ff41]/70">
              Level {replay.level} · {replay.victory ? 'MISSION COMPLETE' : 'SERVER DOWN'} · Seed {replay.seed}
            </div>
            <div className="mt-2 text-sm font-bold text-[#ffb000] tabular-nums">
              {progress.label}
            </div>
            <div className="mt-2 h-2.5 w-full border border-[#00ff41]/35 bg-black">
              <div
                style={{ width: `${progress.pct}%` }}
                className="h-full bg-[#00ff41] transition-all duration-150"
              />
            </div>
            <div className="mt-1.5 text-[11px] text-[#00e5ff]">
              {progress.phase === 'RECORDING' && 'Merekam canvas CRT 1920x1080 @ 30fps...'}
              {progress.phase === 'TRANSCODING' && 'Mengonversi stream ke MP4 (H.264)...'}
              {progress.phase === 'PREPARING' && 'Menyiapkan frame deterministik...'}
              {progress.phase === 'DONE' && `Siap diunduh: ${result?.filename ?? ''}`}
            </div>
          </div>

          {error && (
            <div className="border border-[#ff0033] bg-[#ff0033]/10 p-3 text-[#ff0033]">
              [ERROR RENDER] {error}
            </div>
          )}

          {result && previewUrl && (
            <div className="space-y-3">
              <video
                src={previewUrl}
                controls
                playsInline
                className="aspect-video w-full border border-[#00ff41]/45 bg-black"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleDownload}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 border border-[#00ff41] bg-[#00ff41]/15 px-4 py-2 font-bold text-[#00ff41] hover:bg-[#00ff41]/25"
                >
                  <Download className="h-4 w-4" />
                  <span>SIMPAN VIDEO ({result.filename})</span>
                </button>
                <button
                  type="button"
                  onClick={handleShare}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 border border-[#00e5ff] bg-[#00e5ff]/10 px-4 py-2 font-bold text-[#00e5ff] hover:bg-[#00e5ff]/20"
                >
                  <Share2 className="h-4 w-4" />
                  <span>SHARE</span>
                </button>
              </div>
              {shareNote && <div className="text-[11px] text-[#ffb000]">{shareNote}</div>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
