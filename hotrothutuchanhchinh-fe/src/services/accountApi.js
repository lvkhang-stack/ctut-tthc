import { authFetch } from './http';

const parseJson = async (response) => {
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(data?.error?.message || data?.message || 'Không thể kết nối đến máy chủ');
    }
    return data?.data || data;
};

export const accountApi = {
    async uploadSignatureImage(file) {
        const body = new FormData();
        body.append('signature', file);
        const response = await authFetch('/users/me/signature-image', {
            method: 'POST',
            body,
        });
        return parseJson(response);
    },

    async linkGoogle(idToken) {
        const response = await authFetch('/users/me/google/link', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ idToken }),
        });
        return parseJson(response);
    },

    async unlinkGoogle() {
        const response = await authFetch('/users/me/google/link', {
            method: 'DELETE',
        });
        return parseJson(response);
    },

    async verifySmartCa(smartCaUserId) {
        const response = await authFetch('/users/me/smartca/verify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ smartCaUserId }),
        });
        return parseJson(response);
    },

    async unlinkSmartCa() {
        const response = await authFetch('/users/me/smartca', {
            method: 'DELETE',
        });
        return parseJson(response);
    },

    async getSignatureProviders() {
        const response = await authFetch('/signatures/providers');
        return parseJson(response);
    },
};
