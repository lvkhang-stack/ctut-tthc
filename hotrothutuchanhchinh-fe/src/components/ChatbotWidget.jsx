import React, { useCallback, useEffect, useRef, useState } from 'react';
import { chatbotApi } from '../services/chatbotApi';
import { tokenStorage } from '../services/tokenStorage';
import './ChatbotWidget.css';

const FAB_SIZE = 56;
const STORAGE_KEY = 'student-chatbot-fab-pos';
const DRAG_THRESHOLD = 6;

const defaultFabPos = () => ({
    left: Math.max(12, window.innerWidth - FAB_SIZE - 22),
    top: Math.max(12, window.innerHeight - FAB_SIZE - 88),
});

const clampPos = (left, top) => {
    const maxLeft = Math.max(8, window.innerWidth - FAB_SIZE - 8);
    const maxTop = Math.max(8, window.innerHeight - FAB_SIZE - 8);
    return {
        left: Math.min(maxLeft, Math.max(8, left)),
        top: Math.min(maxTop, Math.max(8, top)),
    };
};

const loadFabPos = () => {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return defaultFabPos();
        const parsed = JSON.parse(raw);
        if (typeof parsed?.left !== 'number' || typeof parsed?.top !== 'number') {
            return defaultFabPos();
        }
        return clampPos(parsed.left, parsed.top);
    } catch {
        return defaultFabPos();
    }
};

const panelStyleFromFab = (pos) => {
    const panelW = Math.min(400, window.innerWidth - 24);
    const panelH = Math.min(560, window.innerHeight - 24);
    let left = pos.left + FAB_SIZE - panelW;
    let top = pos.top - panelH - 12;
    if (left < 8) left = 8;
    if (left + panelW > window.innerWidth - 8) left = window.innerWidth - panelW - 8;
    if (top < 8) top = Math.min(pos.top + FAB_SIZE + 12, window.innerHeight - panelH - 8);
    if (top < 8) top = 8;
    return { left, top, right: 'auto', bottom: 'auto', width: panelW };
};

const renderBoldSegments = (line) => {
    if (!line) return '\u00A0';
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return parts.map((part, i) => {
        if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
            return <strong key={i}>{part.slice(2, -2)}</strong>;
        }
        return part;
    });
};

const renderAnswerText = (text = '') =>
    String(text)
        .split('\n')
        .map((line, idx) => (
            <p key={`${idx}-${line.slice(0, 12)}`} className="chatbot-line">
                {renderBoldSegments(line)}
            </p>
        ));

export default function ChatbotWidget({
    setCurrentPage,
    setSelectedRecordId,
    setSelectedSubmissionId,
    isLoggedIn,
}) {
    const [open, setOpen] = useState(false);
    const [input, setInput] = useState('');
    const [sending, setSending] = useState(false);
    const [chips, setChips] = useState([]);
    const [fabPos, setFabPos] = useState(() =>
        typeof window !== 'undefined' ? loadFabPos() : { left: 22, top: 22 },
    );
    const [dragging, setDragging] = useState(false);
    const [messages, setMessages] = useState([
        {
            role: 'bot',
            text:
                'Xin chào! Em hỗ trợ thắc mắc các thủ tục, cố vấn/trưởng khoa, nộp/rút đơn và trạng thái hồ sơ.',
        },
    ]);
    const listRef = useRef(null);
    const dragRef = useRef(null);

    useEffect(() => {
        chatbotApi
            .suggestions()
            .then((list) => setChips(Array.isArray(list) ? list : []))
            .catch(() => {
                setChips([
                    'Em muốn tạm nghỉ học thì làm đơn nào?',
                    'Đơn của tôi đang ở đâu?',
                    'Làm sao để rút đơn?',
                ]);
            });
    }, []);

    useEffect(() => {
        if (!listRef.current) return;
        listRef.current.scrollTop = listRef.current.scrollHeight;
    }, [messages, open]);

    useEffect(() => {
        const onResize = () => setFabPos((prev) => clampPos(prev.left, prev.top));
        window.addEventListener('resize', onResize);
        return () => window.removeEventListener('resize', onResize);
    }, []);

    const persistPos = useCallback((pos) => {
        const next = clampPos(pos.left, pos.top);
        setFabPos(next);
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        } catch {
            // ignore
        }
    }, []);

    const onFabPointerDown = (e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        dragRef.current = {
            pointerId: e.pointerId,
            startX: e.clientX,
            startY: e.clientY,
            originLeft: fabPos.left,
            originTop: fabPos.top,
            moved: false,
        };
        setDragging(true);
    };

    const onFabPointerMove = (e) => {
        const drag = dragRef.current;
        if (!drag || drag.pointerId !== e.pointerId) return;
        const dx = e.clientX - drag.startX;
        const dy = e.clientY - drag.startY;
        if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
        drag.moved = true;
        setFabPos(clampPos(drag.originLeft + dx, drag.originTop + dy));
    };

    const endFabPointer = (e) => {
        const drag = dragRef.current;
        if (!drag || drag.pointerId !== e.pointerId) return;
        try {
            e.currentTarget.releasePointerCapture(e.pointerId);
        } catch {
            // ignore
        }
        const wasDrag = drag.moved;
        const dx = e.clientX - drag.startX;
        const dy = e.clientY - drag.startY;
        dragRef.current = null;
        setDragging(false);
        if (wasDrag) {
            persistPos(clampPos(drag.originLeft + dx, drag.originTop + dy));
            return;
        }
        setOpen(true);
    };

    const handleAction = (action) => {
        if (!action?.type || action.type !== 'navigate') return;
        const page = action.page;
        const formId = action.recordId || action.loaiDonId;
        if ((page === 'detail' || page === 'form') && formId) {
            setSelectedRecordId?.(formId);
            if (!tokenStorage.getAccessToken() && !isLoggedIn) {
                setCurrentPage?.('login');
                setOpen(false);
                return;
            }
            setCurrentPage?.('detail');
            setOpen(false);
            return;
        }
        if (page === 'submission' && action.submissionId) {
            if (!isLoggedIn && !tokenStorage.getAccessToken()) {
                setCurrentPage?.('login');
                setOpen(false);
                return;
            }
            setSelectedSubmissionId?.(action.submissionId);
            setCurrentPage?.('submission');
            setOpen(false);
            return;
        }
        if (page === 'search' || page === 'submission') {
            if (!isLoggedIn && !tokenStorage.getAccessToken()) {
                setCurrentPage?.('login');
                setOpen(false);
                return;
            }
        }
        setCurrentPage?.(page || 'home');
        setOpen(false);
    };

    const sendMessage = async (raw) => {
        const text = String(raw || '').trim();
        if (!text || sending) return;

        setMessages((prev) => [...prev, { role: 'user', text }]);
        setInput('');
        setSending(true);

        try {
            const data = await chatbotApi.ask(text);
            setMessages((prev) => [
                ...prev,
                {
                    role: 'bot',
                    text: data?.answer || 'Không có nội dung trả lời.',
                    actions: data?.actions || [],
                    suggestions: data?.suggestions || [],
                    intent: data?.intent,
                },
            ]);
        } catch (err) {
            setMessages((prev) => [
                ...prev,
                {
                    role: 'bot',
                    text: err.message || 'Không kết nối được trợ lý. Vui lòng thử lại.',
                },
            ]);
        } finally {
            setSending(false);
        }
    };

    if (!open) {
        return (
            <button
                type="button"
                className={`chatbot-fab${dragging ? ' is-dragging' : ''}`}
                onPointerDown={onFabPointerDown}
                onPointerMove={onFabPointerMove}
                onPointerUp={endFabPointer}
                onPointerCancel={endFabPointer}
                style={{ left: fabPos.left, top: fabPos.top, right: 'auto', bottom: 'auto' }}
                aria-label="Mở trợ lý dịch vụ công"
                title="Kéo để di chuyển · Nhấn để mở trợ lý"
            >
                <i className="fa-solid fa-comments"></i>
            </button>
        );
    }

    return (
        <div
            className="chatbot-panel"
            role="dialog"
            aria-label="Trợ lý dịch vụ công"
            style={panelStyleFromFab(fabPos)}
        >
            <div className="chatbot-header">
                <div>
                    <strong>Trợ lý dịch vụ công</strong>
                    <div className="chatbot-subtitle">Hỗ trợ chọn đơn, nộp / rút đơn, theo dõi hồ sơ</div>
                </div>
                <button type="button" className="chatbot-close" onClick={() => setOpen(false)} aria-label="Đóng">
                    <i className="fa-solid fa-xmark"></i>
                </button>
            </div>

            <div className="chatbot-messages" ref={listRef}>
                {messages.map((msg, idx) => (
                    <div key={`${msg.role}-${idx}`} className={`chatbot-msg ${msg.role}`}>
                        <div className="chatbot-bubble">
                            {renderAnswerText(msg.text)}
                            {Array.isArray(msg.actions) && msg.actions.length > 0 && (
                                <div className="chatbot-actions">
                                    {msg.actions.map((action, aIdx) => (
                                        <button
                                            key={`${action.label}-${aIdx}`}
                                            type="button"
                                            className="chatbot-action-btn"
                                            onClick={() => handleAction(action)}
                                        >
                                            {action.label || 'Mở trang'}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                ))}
                {sending && (
                    <div className="chatbot-msg bot">
                        <div className="chatbot-bubble chatbot-typing">Đang soạn trả lời…</div>
                    </div>
                )}
            </div>

            {chips.length > 0 && (
                <div className="chatbot-chips">
                    {chips.map((chip) => (
                        <button key={chip} type="button" className="chatbot-chip" onClick={() => sendMessage(chip)}>
                            {chip}
                        </button>
                    ))}
                </div>
            )}

            <form
                className="chatbot-input-row"
                onSubmit={(e) => {
                    e.preventDefault();
                    void sendMessage(input);
                }}
            >
                <input
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Ví dụ: em muốn bảo lưu thì làm đơn nào?"
                    maxLength={1000}
                    disabled={sending}
                />
                <button type="submit" disabled={sending || !input.trim()} aria-label="Gửi">
                    <i className="fa-solid fa-paper-plane"></i>
                </button>
            </form>
        </div>
    );
}
