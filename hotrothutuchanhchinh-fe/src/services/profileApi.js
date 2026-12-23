import { authFetch } from './http';

const parseJson = async (response) => {
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(data?.error?.message || data?.message || 'Không thể kết nối đến máy chủ');
    }
    return data?.data || data;
};

export const profileApi = {
    async getMyProfile() {
        const response = await authFetch('/users/me/student-profile');
        return parseJson(response);
    },

    async updateMyProfile(payload) {
        const response = await authFetch('/users/me/student-profile', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });
        return parseJson(response);
    },

    async uploadAvatar(file) {
        const body = new FormData();
        body.append('avatar', file);
        const response = await authFetch('/users/me/avatar', {
            method: 'POST',
            body,
        });
        return parseJson(response);
    },

    async deleteAvatar() {
        const response = await authFetch('/users/me/avatar', {
            method: 'DELETE',
        });
        return parseJson(response);
    },
};
