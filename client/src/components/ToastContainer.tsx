import React from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import type { ToastMessage } from '../types/market';

interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export const ToastContainer: React.FC<ToastContainerProps> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 max-w-sm w-full pointer-events-none">
      {toasts.map((t) => {
        const styles =
          t.type === 'success'
            ? 'bg-[#0f2419] border-emerald-500/60 text-emerald-100'
            : t.type === 'error'
            ? 'bg-[#2a1216] border-rose-500/60 text-rose-100'
            : t.type === 'warning'
            ? 'bg-[#29200e] border-amber-500/60 text-amber-100'
            : 'bg-[#111c2e] border-sky-500/60 text-sky-100';

        const Icon =
          t.type === 'success'
            ? CheckCircle2
            : t.type === 'error'
            ? XCircle
            : t.type === 'warning'
            ? AlertTriangle
            : Info;

        return (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start gap-2.5 p-3 rounded-md border shadow-xl backdrop-blur-sm ${styles}`}
          >
            <Icon className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <div className="text-xs font-bold leading-snug">{t.title}</div>
              {t.description && <div className="text-[11px] opacity-85 mt-0.5 leading-snug">{t.description}</div>}
            </div>
            <button onClick={() => onDismiss(t.id)} className="opacity-60 hover:opacity-100">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
