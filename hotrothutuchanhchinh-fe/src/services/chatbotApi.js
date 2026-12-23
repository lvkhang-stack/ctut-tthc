import { API_BASE_URL, authFetch } from './http';

export const chatbotApi = {
    async suggestions() {
        const response = await fetch(`${API_BASE_URL}/chatbot/suggestions`);
        const json = await response.json().catch(() => ({}));
        if (!response.ok) {
            throw new Error(json?.error?.message || json?.message || 'Không tải được gợi ý');
        }
        return json.data || [];
    },

    async ask(message) {
        const response = await authFetch('/chatbot/ask', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message }),
        });
        const json = await response.json().catch(() => ({}));
        if (!response.ok) {
            throw new Error(json?.error?.message || json?.message || 'Không gửi được câu hỏi');
        }
        return json.data;
    },
};
