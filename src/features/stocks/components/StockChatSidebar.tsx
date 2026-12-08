import React, { useEffect, useRef, useState } from 'react';
import { Maximize2, MessageSquare, Minimize2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import Chat from '@/components/stockDriving/Chat';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface StockChatSidebarProps {
  isOpen: boolean;
  ticker: string;
  panelPositionClass: string;
  onToggle: () => void;
}

// The chat's width on large screens: dragged by its left edge, remembered in this browser.
const WIDTH_KEY = 'spi_chat_width';
const MIN_WIDTH = 380;

function storedWidth(): number | null {
  try {
    const v = Number(localStorage.getItem(WIDTH_KEY));
    return v >= MIN_WIDTH ? v : null;
  } catch {
    return null;
  }
}

export const StockChatSidebar: React.FC<StockChatSidebarProps> = ({
  isOpen,
  ticker,
  panelPositionClass,
  onToggle,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [full, setFull] = useState(false);
  const [width, setWidth] = useState<number | null>(storedWidth);
  const dragging = useRef(false);

  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (!dragging.current) return;
      setWidth(Math.min(window.innerWidth, Math.max(MIN_WIDTH, window.innerWidth - e.clientX)));
    };
    const up = () => {
      if (!dragging.current) return;
      dragging.current = false;
      document.body.style.userSelect = '';
      setWidth((w) => {
        try {
          if (w) localStorage.setItem(WIDTH_KEY, String(Math.round(w)));
        } catch {
          // storage unavailable: the width just isn't remembered
        }
        return w;
      });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }, []);

  const startDrag = (e: React.PointerEvent) => {
    e.preventDefault();
    dragging.current = true;
    document.body.style.userSelect = 'none';
  };

  const widthStyle = { '--chat-w': width ? `${width}px` : 'min(1000px, 82vw)' } as React.CSSProperties;

  return (
    <>
      {!isOpen && (
        <Button
          onClick={onToggle}
          className="fixed bottom-5 right-5 z-50 h-12 w-12 rounded-full border border-white/20 bg-[linear-gradient(180deg,rgba(255,255,255,0.08),rgba(255,255,255,0.02))] text-[var(--foreground)] shadow-[0_18px_40px_rgba(0,0,0,0.24)] backdrop-blur-xl hover:border-[var(--accent)]/60 hover:bg-[var(--accent)] hover:text-black sm:bottom-20 sm:right-20 sm:h-14 sm:w-14"
          size="icon"
        >
          <MessageSquare className="w-5 h-5 sm:w-6 sm:h-6" />
        </Button>
      )}

      <div
        style={widthStyle}
        className={`fixed right-0 z-40 max-w-[100vw] border-l border-white/12 bg-[linear-gradient(180deg,rgba(12,12,12,0.98),rgba(0,0,0,0.97))] shadow-[0_26px_52px_rgba(0,0,0,0.3)] backdrop-blur-xl transition-transform duration-300 ease-in-out ${
          full ? 'w-screen' : 'w-[min(100vw,400px)] lg:w-[var(--chat-w)]'
        } ${panelPositionClass} ${isOpen ? 'translate-x-0' : 'translate-x-full'}`}
      >
        {!full && (
          <div
            onPointerDown={startDrag}
            title="Drag to resize"
            className="absolute left-0 top-0 z-10 hidden h-full w-2 -translate-x-1/2 cursor-col-resize hover:bg-[var(--accent)]/40 lg:block"
          />
        )}
        <div className="flex flex-col h-full">
          <div className="flex items-center justify-between gap-2 border-b border-white/10 p-4">
            <h3 className="text-lg font-semibold text-[var(--foreground)]">Ask AI About {ticker}</h3>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setFull((f) => !f)}
                title={full ? 'Exit full screen' : 'Full screen'}
                className="rounded-full p-2 text-[var(--muted-text)] hover:bg-white/10 hover:text-[var(--foreground)]"
              >
                {full ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={onToggle}
                title="Close"
                className="rounded-full p-2 text-[var(--muted-text)] hover:bg-white/10 hover:text-[var(--foreground)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="flex-1 overflow-hidden">
            <Chat messages={messages} setMessages={setMessages} />
          </div>
        </div>
      </div>
    </>
  );
};
