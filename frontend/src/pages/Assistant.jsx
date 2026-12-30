import { useState, useRef, useEffect } from 'react';
import api from '../utils/api';
import BottomNav from '../components/BottomNav';
import toast from 'react-hot-toast';

const SUGGESTIONS = [
  'Which products are low on stock?',
  'Summarize my recent bills and revenue',
  'List all products with their prices',
];

export default function Assistant() {
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      text: 'Hi! I am your SmartShop AI Assistant powered by LangChain + Gemini RAG. Ask me anything about your inventory, prices, stock, or recent bills.',
      sources: [],
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const sendMessage = async (text) => {
    const q = (text ?? input).trim();
    if (!q || loading) return;
    setInput('');
    setMessages((prev) => [...prev, { role: 'user', text: q }]);
    setLoading(true);
    try {
      const { data } = await api.post('/ai/chat', { message: q });
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: data.reply, sources: data.sources || [] },
      ]);
    } catch (err) {
      const msg = err.response?.data?.error || 'Failed to reach AI Assistant';
      toast.error(msg);
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: `Error: ${msg}`, sources: [] },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column', paddingBottom: 76 }}>
      <div style={{ background: '#13131a', borderBottom: '1px solid #2a2a3a', padding: '18px 20px' }}>
        <div style={{ fontSize: 12, color: '#f97316', fontWeight: 600, marginBottom: 2 }}>
          LangChain + Gemini RAG
        </div>
        <div style={{ fontFamily: 'Syne', fontSize: 20, fontWeight: 700 }}>SmartShop AI Assistant</div>
      </div>

      <div style={{ flex: 1, padding: '16px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              onClick={() => sendMessage(s)}
              disabled={loading}
              style={{
                background: '#1a1a24',
                border: '1px solid #2a2a3a',
                color: '#cbd5e1',
                borderRadius: 999,
                padding: '6px 12px',
                fontSize: 12,
                cursor: 'pointer',
              }}
            >
              {s}
            </button>
          ))}
        </div>

        {messages.map((m, i) => (
          <div
            key={i}
            style={{
              alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
              maxWidth: '88%',
              background: m.role === 'user' ? '#f97316' : '#13131a',
              color: m.role === 'user' ? '#0a0a0f' : '#f1f5f9',
              border: m.role === 'user' ? 'none' : '1px solid #2a2a3a',
              borderRadius: 14,
              padding: '10px 14px',
              fontSize: 14,
              lineHeight: 1.5,
              whiteSpace: 'pre-wrap',
            }}
          >
            <div>{m.text}</div>
            {m.sources?.length > 0 && (
              <div style={{ marginTop: 8, paddingTop: 6, borderTop: '1px solid #2a2a3a', fontSize: 11, color: '#94a3b8' }}>
                RAG sources: {m.sources.map((s) => s.title).join(' • ')}
              </div>
            )}
          </div>
        ))}

        {loading && (
          <div style={{ alignSelf: 'flex-start', color: '#94a3b8', fontSize: 13, padding: '6px 12px' }}>
            Retrieving shop data & thinking...
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage();
        }}
        style={{
          display: 'flex',
          gap: 8,
          padding: '10px 16px',
          background: '#13131a',
          borderTop: '1px solid #2a2a3a',
        }}
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about stock, prices, or bills..."
          style={{
            flex: 1,
            background: '#0a0a0f',
            border: '1px solid #2a2a3a',
            borderRadius: 10,
            padding: '10px 12px',
            color: '#f1f5f9',
            fontSize: 14,
            outline: 'none',
          }}
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          style={{
            background: '#f97316',
            color: '#0a0a0f',
            fontWeight: 700,
            border: 'none',
            borderRadius: 10,
            padding: '0 16px',
            cursor: 'pointer',
            opacity: loading || !input.trim() ? 0.5 : 1,
          }}
        >
          Send
        </button>
      </form>

      <BottomNav />
    </div>
  );
}
