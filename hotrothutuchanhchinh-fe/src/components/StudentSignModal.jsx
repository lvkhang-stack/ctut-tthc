import { useEffect, useState } from 'react';
import HandwrittenSignaturePad from './HandwrittenSignaturePad';
import { accountApi } from '../services/accountApi';
import './StudentSignModal.css';

const STUDENT_SMARTCA_ENABLED = import.meta.env.VITE_ENABLE_STUDENT_SMARTCA !== 'false';

export default function StudentSignModal({
    open,
    formName = '',
    previewBlob,
    savedSignatureUrl = '',
    requiresStudentSignature = true,
    requiresParentSignature = false,
    loading = false,
    showAlert,
    studentName = '',
    defaultParentName = '',
    /** 'preview' = ký để tạo PDF xem trước; 'submit' = ký & nộp (legacy) */
    purpose = 'submit',
    onCancel,
    onConfirm,
}) {
    const [handSource, setHandSource] = useState(savedSignatureUrl ? 'saved' : 'draw');
    const [handDrawnDataUrl, setHandDrawnDataUrl] = useState(null);
    const [localSignatureUrl, setLocalSignatureUrl] = useState('');
    const [localSignatureFile, setLocalSignatureFile] = useState(null);
    const [uploadingSignature, setUploadingSignature] = useState(false);
    const [error, setError] = useState('');
    const [minimized, setMinimized] = useState(false);
    const [step, setStep] = useState(requiresStudentSignature ? 'student' : 'parent');
    const [studentSignature, setStudentSignature] = useState(null);
    const [studentSignaturePreview, setStudentSignaturePreview] = useState('');
    const [parentMode, setParentMode] = useState('draw');
    const [parentDrawnDataUrl, setParentDrawnDataUrl] = useState(null);
    const [parentSignatureFile, setParentSignatureFile] = useState(null);
    const [parentPreviewUrl, setParentPreviewUrl] = useState('');
    const [parentFullName, setParentFullName] = useState(defaultParentName || '');

    const signatureUrl = localSignatureUrl || savedSignatureUrl || '';
    useEffect(() => {
        if (!open) {
            setMinimized(false);
            return;
        }
        setHandSource(savedSignatureUrl ? 'saved' : 'draw');
        setHandDrawnDataUrl(null);
        setLocalSignatureUrl('');
        setLocalSignatureFile(null);
        setError('');
        setStep(requiresStudentSignature ? 'student' : 'parent');
        setStudentSignature(null);
        setStudentSignaturePreview('');
        setParentMode('draw');
        setParentDrawnDataUrl(null);
        setParentSignatureFile(null);
        setParentPreviewUrl('');
        setParentFullName(defaultParentName || '');
    }, [open, savedSignatureUrl, defaultParentName, requiresStudentSignature]);

    const handleUploadSignature = async (file) => {
        if (!file.type.startsWith('image/')) {
            showAlert?.('Lỗi', 'Vui lòng chọn file ảnh (PNG/JPG)', 'error');
            return;
        }
        if (file.size > 3 * 1024 * 1024) {
            showAlert?.('Lỗi', 'Ảnh chữ ký tối đa 3MB', 'error');
            return;
        }
        try {
            setUploadingSignature(true);
            const updatedUser = await accountApi.uploadSignatureImage(file);
            setLocalSignatureUrl(updatedUser.signatureImageUrl || '');
            setLocalSignatureFile(file);
            setHandSource('saved');
            setError('');
            showAlert?.('Thành công', 'Đã tải ảnh chữ ký — có thể dùng để ký tay', 'success');
        } catch (err) {
            showAlert?.('Lỗi', err.message || 'Không thể tải ảnh chữ ký', 'error');
        } finally {
            setUploadingSignature(false);
        }
    };

    const dataUrlToFile = (dataUrl, fileName) => {
        const [metadata, encodedData] = dataUrl.split(',');
        const mimeType = metadata.match(/:(.*?);/)?.[1] || 'image/png';
        const binary = atob(encodedData);
        const bytes = new Uint8Array(binary.length);
        for (let index = 0; index < binary.length; index += 1) {
            bytes[index] = binary.charCodeAt(index);
        }
        return new File([bytes], fileName, { type: mimeType });
    };

    const getStudentSignatureFile = async () => {
        const signatureImageUrl = handSource === 'saved' && signatureUrl
            ? signatureUrl
            : handDrawnDataUrl;
        if (!signatureImageUrl) {
            setError('Vui lòng vẽ chữ ký hoặc chọn ảnh chữ ký đã lưu');
            return null;
        }

        if (signatureImageUrl.startsWith('data:')) {
            return dataUrlToFile(signatureImageUrl, 'chu-ky-sinh-vien.png');
        }
        if (localSignatureFile) return localSignatureFile;

        try {
            const response = await fetch(signatureImageUrl);
            if (!response.ok) throw new Error('Không thể tải ảnh chữ ký đã lưu');
            const blob = await response.blob();
            const extension = blob.type.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
            return new File([blob], `chu-ky-sinh-vien.${extension}`, { type: blob.type });
        } catch {
            setError('Không thể sử dụng ảnh chữ ký đã lưu. Vui lòng tải ảnh lên lại.');
            return null;
        }
    };

    const handleStudentContinue = async () => {
        const nextStudentSignatureFile = await getStudentSignatureFile();
        if (!nextStudentSignatureFile) return;
        setError('');
        if (requiresParentSignature) {
            setStudentSignature(nextStudentSignatureFile);
            setStudentSignaturePreview(
                handSource === 'saved' ? signatureUrl : handDrawnDataUrl || '',
            );
            setStep('parent');
            return;
        }
        onConfirm?.(nextStudentSignatureFile, null, {
            studentName: String(studentName || '').trim(),
            parentName: '',
        });
    };

    const handleParentUpload = (file) => {
        if (!file.type.startsWith('image/')) {
            setError('Vui lòng chọn file ảnh chữ ký phụ huynh (PNG/JPG)');
            return;
        }
        if (file.size > 2 * 1024 * 1024) {
            setError('Ảnh chữ ký phụ huynh tối đa 2MB');
            return;
        }
        const reader = new FileReader();
        reader.onload = (event) => setParentPreviewUrl(event.target?.result || '');
        reader.readAsDataURL(file);
        setParentSignatureFile(file);
        setError('');
    };

    const handleConfirm = () => {
        const parentFile = parentMode === 'upload'
            ? parentSignatureFile
            : parentDrawnDataUrl
              ? dataUrlToFile(parentDrawnDataUrl, 'chu-ky-phu-huynh.png')
              : null;
        if (!parentFile) {
            setError('Vui lòng thêm chữ ký phụ huynh trước khi nộp hồ sơ');
            return;
        }
        const trimmedParentName = String(parentFullName || '').trim();
        if (!trimmedParentName) {
            setError('Vui lòng nhập họ tên phụ huynh để hiển thị dưới chữ ký');
            return;
        }
        setError('');
        onConfirm?.(studentSignature, parentFile, {
            studentName: String(studentName || '').trim(),
            parentName: trimmedParentName,
        });
    };

    if (!open) return null;

    // ── Minimized floating tab ──────────────────────────────────────────────
    if (minimized) {
        return (
            <div
                className="student-sign-minimized-tab"
                onClick={() => setMinimized(false)}
                title="Nhấn để mở lại hộp ký tay"
            >
                <i className="fa-solid fa-pen-nib" />
                <span>Tiếp tục ký tay &amp; nộp hồ sơ</span>
                <i className="fa-solid fa-chevron-up" style={{ marginLeft: 4, fontSize: '0.75rem' }} />
            </div>
        );
    }

    // ── Full modal ──────────────────────────────────────────────────────────
    return (
        <div
            className="custom-modal-overlay show student-sign-overlay"
            onClick={() => {
                if (!loading) onCancel?.();
            }}
        >
            <div className="custom-modal-card student-sign-modal" onClick={(e) => e.stopPropagation()}>
                <div className="student-sign-header">
                    <div className="student-sign-header-row">
                        <div>
                            <h3>{step === 'parent' ? 'Phụ huynh ký xác nhận' : 'Sinh viên ký hồ sơ'}</h3>
                            {formName && <p className="student-sign-subtitle">{formName}</p>}
                        </div>
                        {purpose !== 'preview' && (
                            <button
                                type="button"
                                className="student-sign-minimize-btn"
                                onClick={() => setMinimized(true)}
                                title="Thu nhỏ để xem bản xem trước"
                            >
                                <i className="fa-solid fa-eye" />
                                <span>Xem bản xem trước</span>
                            </button>
                        )}
                    </div>
                </div>

                <div className="student-sign-body">
                    {requiresStudentSignature && requiresParentSignature && (
                        <div className="student-sign-steps" aria-label="Tiến trình ký hồ sơ">
                            <div className={`student-sign-step ${step === 'student' ? 'active' : 'complete'}`}>
                                <span>1</span> Sinh viên ký
                            </div>
                            <div className={`student-sign-step ${step === 'parent' ? 'active' : ''}`}>
                                <span>2</span> Phụ huynh ký
                            </div>
                        </div>
                    )}
                    {step === 'student' ? (
                        <>
                    <div className="student-sign-alert">
                        <i className="fa-solid fa-circle-info" />
                        <div>
                            <strong>{purpose === 'preview' ? 'Xác nhận chữ ký tay trên bản xem trước' : 'Xác nhận nộp hồ sơ với chữ ký tay'}</strong>
                            <p>
                                Vẽ chữ ký hoặc dùng ảnh đã lưu để chèn vào mục Người học trên tài liệu.
                            </p>
                        </div>
                    </div>

                    <div className="student-sign-field">
                        <span className="student-sign-label">Nguồn chữ ký tay</span>
                        <div className="student-sign-radio-group">
                            <label className="student-sign-radio">
                                <input
                                    type="radio"
                                    name="handSource"
                                    value="draw"
                                    checked={handSource === 'draw'}
                                    onChange={() => setHandSource('draw')}
                                />
                                <i className="fa-solid fa-pen-to-square" style={{ color: '#1677ff' }} />
                                Vẽ chữ ký ngay
                            </label>
                            <label className="student-sign-radio">
                                <input
                                    type="radio"
                                    name="handSource"
                                    value="saved"
                                    checked={handSource === 'saved'}
                                    onChange={() => setHandSource('saved')}
                                />
                                Dùng ảnh chữ ký đã lưu
                            </label>
                        </div>
                    </div>

                    {handSource === 'draw' ? (
                        <div className="student-sign-field">
                            <span className="student-sign-label">Khung ký tay</span>
                            <HandwrittenSignaturePad
                                value={handDrawnDataUrl}
                                onChange={setHandDrawnDataUrl}
                            />
                        </div>
                    ) : (
                        <div className="student-sign-field">
                            <div className="student-sign-upload-box">
                                {signatureUrl ? (
                                    <img src={signatureUrl} alt="Ảnh chữ ký đã lưu" />
                                ) : (
                                    <p className="student-sign-upload-hint">
                                        Chưa có ảnh chữ ký. Tải ảnh lên ngay tại đây để dùng ký tay.
                                    </p>
                                )}
                                <label
                                    className={`btn ${signatureUrl ? 'btn-secondary' : 'btn-primary'}`}
                                    style={{ cursor: 'pointer', alignSelf: 'flex-start', margin: 0 }}
                                >
                                    <input
                                        type="file"
                                        accept="image/png,image/jpeg,image/jpg,image/webp"
                                        style={{ display: 'none' }}
                                        disabled={uploadingSignature}
                                        onChange={(e) => {
                                            const file = e.target.files?.[0];
                                            if (file) void handleUploadSignature(file);
                                            e.target.value = '';
                                        }}
                                    />
                                    <i className="fa-solid fa-upload" style={{ marginRight: 6 }} />
                                    {uploadingSignature
                                        ? 'Đang tải...'
                                        : signatureUrl
                                          ? 'Đổi ảnh chữ ký'
                                          : 'Tải ảnh chữ ký'}
                                </label>
                            </div>
                        </div>
                    )}

                        </>
                    ) : (
                        <>
                            <div className="student-sign-alert">
                                <i className="fa-solid fa-circle-info" />
                                <div>
                                    <strong>Sinh viên đã hoàn tất bước ký</strong>
                                    <p>Phụ huynh vui lòng ký trực tiếp hoặc tải ảnh chữ ký để chèn vào mục chữ ký phụ huynh trên biểu mẫu.</p>
                                </div>
                            </div>

                            {studentSignature && (
                                <div className="student-sign-completed-signature">
                                    <div>
                                        <i className="fa-solid fa-circle-check" />
                                        <span>Chữ ký sinh viên đã được lưu</span>
                                    </div>
                                    <img
                                        src={studentSignaturePreview}
                                        alt="Chữ ký sinh viên đã lưu"
                                    />
                                </div>
                            )}

                            <div className="student-sign-field">
                                <span className="student-sign-label">Họ tên phụ huynh (hiển thị dưới chữ ký)</span>
                                <input
                                    type="text"
                                    className="student-sign-input"
                                    value={parentFullName}
                                    onChange={(event) => setParentFullName(event.target.value)}
                                    placeholder="Nhập họ và tên phụ huynh"
                                    maxLength={100}
                                />
                            </div>

                            <div className="student-sign-field">
                                <span className="student-sign-label">Nguồn chữ ký phụ huynh</span>
                                <div className="student-sign-radio-group">
                                    <label className="student-sign-radio">
                                        <input
                                            type="radio"
                                            name="parentSignatureMode"
                                            value="draw"
                                            checked={parentMode === 'draw'}
                                            onChange={() => { setParentMode('draw'); setError(''); }}
                                        />
                                        <i className="fa-solid fa-pen-to-square" style={{ color: '#1677ff' }} />
                                        Ký trực tiếp
                                    </label>
                                    <label className="student-sign-radio">
                                        <input
                                            type="radio"
                                            name="parentSignatureMode"
                                            value="upload"
                                            checked={parentMode === 'upload'}
                                            onChange={() => { setParentMode('upload'); setError(''); }}
                                        />
                                        <i className="fa-solid fa-image" style={{ color: '#1677ff' }} />
                                        Tải ảnh chữ ký
                                    </label>
                                </div>
                            </div>

                            {parentMode === 'draw' ? (
                                <div className="student-sign-field">
                                    <span className="student-sign-label">Khung ký của phụ huynh</span>
                                    <HandwrittenSignaturePad
                                        value={parentDrawnDataUrl}
                                        onChange={setParentDrawnDataUrl}
                                    />
                                </div>
                            ) : (
                                <div className="student-sign-field">
                                    <div className="student-sign-upload-box">
                                        {parentPreviewUrl ? (
                                            <img src={parentPreviewUrl} alt="Chữ ký phụ huynh" />
                                        ) : (
                                            <p className="student-sign-upload-hint">Chọn ảnh chữ ký phụ huynh (PNG/JPG, tối đa 2MB).</p>
                                        )}
                                        <label className="btn btn-secondary" style={{ cursor: 'pointer', alignSelf: 'flex-start', margin: 0 }}>
                                            <input
                                                type="file"
                                                accept="image/png,image/jpeg,image/jpg,image/webp"
                                                style={{ display: 'none' }}
                                                onChange={(event) => {
                                                    const file = event.target.files?.[0];
                                                    if (file) handleParentUpload(file);
                                                    event.target.value = '';
                                                }}
                                            />
                                            <i className="fa-solid fa-upload" style={{ marginRight: 6 }} />
                                            {parentPreviewUrl ? 'Đổi ảnh chữ ký' : 'Chọn ảnh chữ ký'}
                                        </label>
                                    </div>
                                </div>
                            )}
                        </>
                    )}

                    {error && <p className="student-sign-error">{error}</p>}
                </div>

                <div className="student-sign-footer">
                    <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={
                            step === 'parent' && requiresStudentSignature
                                ? () => { setStep('student'); setError(''); }
                                : onCancel
                        }
                        disabled={loading}
                    >
                        {step === 'parent' && requiresStudentSignature ? 'Quay lại' : 'Hủy'}
                    </button>
                    <button
                        type="button"
                        className="btn btn-success detail-submit-button"
                        onClick={step === 'student' ? handleStudentContinue : handleConfirm}
                        disabled={loading || (purpose === 'submit' && !previewBlob)}
                    >
                        {loading
                            ? purpose === 'preview'
                                ? 'Đang tạo PDF...'
                                : 'Đang nộp...'
                            : step === 'student' && requiresParentSignature
                              ? 'Tiếp tục: Phụ huynh ký'
                              : purpose === 'preview'
                                ? 'Ký & xem trước PDF'
                                : 'Ký & nộp hồ sơ'}
                    </button>
                </div>
            </div>
        </div>
    );
}
