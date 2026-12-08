import { useState } from 'react';
import Chat from '@/components/stockDriving/Chat';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

// The Stock Investing page (route /stock-driving): RAS, the chat, full page.
// Stock Performance and Factor Correlation open from the chat's Tools.
export const StockDriving: React.FC = () => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  return (
    <div className="flex h-[calc(100vh-4rem)] flex-col bg-[var(--background)] text-[var(--foreground)]">
      <div className="min-h-0 flex-1">
        <Chat messages={messages} setMessages={setMessages} />
      </div>
    </div>
  );
};

export default StockDriving;
