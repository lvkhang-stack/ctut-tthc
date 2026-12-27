import { authFetch } from './http';

const parseJson = async (response) => {
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(data?.error?.message || data?.message || 'Không thể kết nối đến máy chủ');
    }
    return data;
};

const encodeFileRef = (fileUrl) => {
    const bytes = new TextEncoder().encode(String(fileUrl || ''));
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

export const submissionsApi = {
    async listMine({ page = 1, limit = 10 } = {}) {
        const response = await authFetch(`/convert-file-and-submit?page=${page}&limit=${limit}`);
        return parseJson(response);
    },

    async getById(id) {
        const response = await authFetch(`/convert-file-and-submit/${id}`);
        const result = await parseJson(response);
        return result.data;
    },

    async getFormSteps(formId) {
        const response = await authFetch(`/workflows/forms/${formId}/steps`);
        const result = await parseJson(response);
        return result.data || [];
    },

    async getStemLoanConfig() {
        const response = await authFetch('/settings/stem-loan');
        const result = await parseJson(response);
        return result.data || null;
    },

    async getProgress(id) {
        const response = await authFetch(`/convert-file-and-submit/${id}/progress`);
        const result = await parseJson(response);
        return result.data;
    },

    async checkCooldown(loaiDonId) {
        const response = await authFetch(`/convert-file-and-submit/cooldown/${encodeURIComponent(loaiDonId)}`);
        const result = await parseJson(response);
        return result.data || { allowed: true, reason: null, message: '' };
    },

    async cancel(id, reason) {
        const response = await authFetch(`/convert-file-and-submit/${id}/cancel`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ reason }),
        });
        return parseJson(response);
    },

    async viewFileBlob(fileUrl) {
        const response = await authFetch(
            `/convert-file-and-submit/view-file?ref=${encodeURIComponent(encodeFileRef(fileUrl))}`,
        );
        if (!response.ok) {
            const data = await response.json().catch(() => ({}));
            throw new Error(data?.error?.message || data?.message || 'Không thể mở tệp hồ sơ');
        }
        return response.blob();
    },

    /** Preview PDF — trả { blob, previewId } */
    async previewPdf(formData) {
        const response = await authFetch('/convert-file-and-submit/preview', {
            method: 'POST',
            body: formData,
        });
        if (!response.ok) {
            const errorData = await response.json().catch(() => ({}));
            throw new Error(
                errorData?.message
                || errorData?.error?.message
                || 'Không thể tạo bản xem trước',
            );
        }
        const blob = await response.blob();
        const previewId = response.headers.get('X-Preview-Id') || '';
        if (!blob.size) {
            throw new Error('Server không trả về file PDF hợp lệ.');
        }
        // Một số proxy/CDN không gắn Content-Type; nhận PDF theo magic bytes %PDF
        const typeOk = (blob.type || '').toLowerCase().includes('pdf');
        if (!typeOk) {
            const head = new Uint8Array(await blob.slice(0, 5).arrayBuffer());
            const isPdf = head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46;
            if (!isPdf) {
                throw new Error('Server không trả về file PDF hợp lệ.');
            }
        }
        return {
            blob: typeOk ? blob : new Blob([blob], { type: 'application/pdf' }),
            previewId,
        };
    },

    async generateWithSignature({ formData, fileName, signature, previewId }) {
        if (signature) {
            formData.append('signature', JSON.stringify(signature));
        }
        if (previewId) {
            formData.append('previewId', previewId);
        }
        const response = await authFetch(
            `/convert-file-and-submit/generate?format=pdf&fileName=${encodeURIComponent(fileName)}`,
            { method: 'POST', body: formData },
        );
        return parseJson(response);
    },
};
