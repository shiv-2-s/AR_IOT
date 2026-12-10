import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { CameraOff, QrCode, X } from 'lucide-react';

interface QrScannerModalProps {
  onDetected: (sessionCode: string) => void;
  onClose: () => void;
}

function extractSessionCode(raw: string): string | null {
  const trimmed = raw.trim();
  try {
    const url = new URL(trimmed);
    const joinParam = url.searchParams.get('join');
    if (joinParam) return joinParam.trim().toUpperCase();
  } catch {
    // Not a URL, check direct code
  }
  const match = trimmed.toUpperCase().match(/\b([A-Z0-9]{6})\b/);
  return match ? match[1] : null;
}

export const QrScannerModal: React.FC<QrScannerModalProps> = ({ onDetected, onClose }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let rafId = 0;
    let stopped = false;

    async function init() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Camera access is not supported in this browser context.');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (stopped) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        canvasRef.current = document.createElement('canvas');

        const scan = () => {
          if (stopped) return;
          const video = videoRef.current;
          const canvas = canvasRef.current;
          if (video && canvas && video.readyState >= 2 && video.videoWidth > 0) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const code = jsQR(imgData.data, imgData.width, imgData.height);
              if (code?.data) {
                const parsed = extractSessionCode(code.data);
                if (parsed) {
                  onDetected(parsed);
                  return;
                }
              }
            }
          }
          rafId = requestAnimationFrame(scan);
        };
        rafId = requestAnimationFrame(scan);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to access camera for QR scan.');
      }
    }

    init();

    return () => {
      stopped = true;
      cancelAnimationFrame(rafId);
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [onDetected]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <div className="flex items-center gap-2">
            <QrCode className="h-5 w-5 text-cyan-400" />
            <h3 className="text-sm font-bold text-white">Scan Classroom QR Code</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4">
          {error ? (
            <div className="flex flex-col items-center gap-3 rounded-xl border border-rose-500/30 bg-rose-950/30 p-6 text-center text-xs text-rose-200">
              <CameraOff className="h-8 w-8 text-rose-400" />
              <p>{error}</p>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-slate-800 px-4 py-2 font-medium text-white hover:bg-slate-700"
              >
                Enter Code Manually
              </button>
            </div>
          ) : (
            <div className="relative overflow-hidden rounded-xl border border-slate-700 bg-black aspect-[4/3]">
              <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-44 w-44 rounded-2xl border-2 border-cyan-400/80 shadow-[0_0_0_9999px_rgba(2,6,23,0.45)]" />
              </div>
              <div className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-slate-950/85 px-3 py-1 text-[11px] text-cyan-200">
                Align QR code inside frame
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
