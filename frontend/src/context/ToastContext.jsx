import React, { createContext, useContext, useState, useCallback } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback((message, type = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => dismiss(id), 4200);
  }, [dismiss]);

  const iconStyle = {
    success: 'bg-[#E3EFEC] text-[#4B7B8F]',
    error: 'bg-[#C62828]/12 text-[#C62828]',
    info: 'bg-[#E1EEF3] text-[#6D9DB1]',
  };
  const icons = {
    success: <CheckCircle2 className="h-4 w-4 shrink-0" />,
    error: <AlertCircle className="h-4 w-4 shrink-0" />,
    info: <Info className="h-4 w-4 shrink-0" />,
  };

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div className="fixed bottom-5 right-5 z-[100] flex flex-col gap-2.5 max-w-sm w-full pointer-events-none px-4 sm:px-0">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto flex items-center gap-3 rounded-2xl border border-[#371E3B]/10 bg-[#FFFCF4] p-3.5 shadow-lift text-sm text-[#371E3B] anim-page"
          >
            <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${iconStyle[t.type] || iconStyle.info}`}>
              {icons[t.type] || icons.info}
            </span>
            <p className="flex-1 text-xs font-medium leading-snug">{t.message}</p>
            <button onClick={() => dismiss(t.id)} className="rounded-lg p-1 text-[#716893] hover:bg-[#F0E3B7]/60 hover:text-[#371E3B]">
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}
