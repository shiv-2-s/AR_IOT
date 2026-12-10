import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, QrCode, X } from 'lucide-react';

interface TeacherShareModalProps {
  sessionCode: string;
  boardName: string;
  onClose: () => void;
}

export const TeacherShareModal: React.FC<TeacherShareModalProps> = ({
  sessionCode,
  boardName,
  onClose,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const joinUrl = `${window.location.origin}/?join=${encodeURIComponent(sessionCode)}`;

  useEffect(() => {
    QRCode.toDataURL(joinUrl, {
      width: 320,
      margin: 2,
      color: { dark: '#09090b', light: '#ffffff' },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [joinUrl]);

  const copyText = async (text: string, which: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'code') {
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 1800);
      } else {
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 1800);
      }
    } catch {
      // Clipboard fallback ignored
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-3xl border border-zinc-200 bg-white p-6 shadow-2xl dark:border-neutral-800 dark:bg-[#111111]">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <QrCode className="h-5 w-5 text-zinc-950 dark:text-white" />
            <h3 className="text-base font-bold text-zinc-950 dark:text-white">
              Invite Students to Classroom
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-950 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-xs text-zinc-600 dark:text-neutral-400">
          Students can scan this QR code or enter the session code to join your{' '}
          <strong className="text-zinc-900 dark:text-neutral-200">{boardName}</strong> demonstration.
        </p>

        <div className="my-5 flex flex-col items-center rounded-2xl border border-zinc-200 bg-white p-4 dark:border-neutral-800">
          {qrDataUrl ? (
            <img src={qrDataUrl} alt={`QR Code for ${sessionCode}`} className="h-52 w-52" />
          ) : (
            <div className="flex h-52 w-52 items-center justify-center text-xs text-zinc-500">
              Generating QR...
            </div>
          )}
          <div className="mt-2 font-mono text-2xl font-bold tracking-[0.28em] text-zinc-950">
            {sessionCode}
          </div>
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => copyText(sessionCode, 'code')}
            className="flex w-full items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs font-medium text-zinc-800 hover:border-zinc-400 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-200 dark:hover:border-neutral-600"
          >
            <span>
              Session Code:{' '}
              <strong className="font-mono text-zinc-950 dark:text-white">{sessionCode}</strong>
            </span>
            <span className="flex items-center gap-1 text-cyan-600 dark:text-cyan-400">
              {copiedCode ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedCode ? 'Copied' : 'Copy Code'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => copyText(joinUrl, 'link')}
            className="flex w-full items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs font-medium text-zinc-800 hover:border-zinc-400 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-200 dark:hover:border-neutral-600"
          >
            <span className="truncate pr-3 text-zinc-500 dark:text-neutral-400">{joinUrl}</span>
            <span className="flex shrink-0 items-center gap-1 text-cyan-600 dark:text-cyan-400">
              {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedLink ? 'Copied' : 'Copy Link'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
