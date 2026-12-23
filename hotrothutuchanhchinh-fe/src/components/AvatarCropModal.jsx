import React, { useCallback, useEffect, useState } from 'react';
import Cropper from 'react-easy-crop';
import { getCroppedImageBlob } from '../utils/avatarCrop';
import './AvatarCropModal.css';

const MIN_ZOOM = 1;
const MAX_ZOOM = 3;
const MIN_ROTATION = 0;
const MAX_ROTATION = 360;

export default function AvatarCropModal({ open, imageSrc, onClose, onConfirm, saving = false }) {
    const [crop, setCrop] = useState({ x: 0, y: 0 });
    const [zoom, setZoom] = useState(1);
    const [rotation, setRotation] = useState(0);
    const [croppedAreaPixels, setCroppedAreaPixels] = useState(null);

    useEffect(() => {
        if (!open) return undefined;
        const handleKeyDown = (e) => {
            if (e.key === 'Escape' && !saving) onClose();
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [open, onClose, saving]);

    useEffect(() => {
        if (open) {
            setCrop({ x: 0, y: 0 });
            setZoom(1);
            setRotation(0);
            setCroppedAreaPixels(null);
        }
    }, [open, imageSrc]);

    const onCropComplete = useCallback((_croppedArea, croppedPixels) => {
        setCroppedAreaPixels(croppedPixels);
    }, []);

    const handleConfirm = async () => {
        if (!imageSrc || !croppedAreaPixels) return;
        const blob = await getCroppedImageBlob(imageSrc, croppedAreaPixels, rotation);
        if (!blob) return;
        const file = new File([blob], 'avatar.jpg', { type: 'image/jpeg' });
        onConfirm(file);
    };

    if (!open || !imageSrc) return null;

    return (
        <div className="avatar-crop-overlay" onClick={saving ? undefined : onClose}>
            <div className="avatar-crop-card" onClick={(e) => e.stopPropagation()}>
                <div className="avatar-crop-header">
                    <h3>Cắt ảnh đại diện</h3>
                    <p>Kéo ảnh để căn chỉnh, dùng thanh trượt để phóng to/thu nhỏ và xoay.</p>
                </div>

                <div className="avatar-crop-stage">
                    <Cropper
                        image={imageSrc}
                        crop={crop}
                        zoom={zoom}
                        rotation={rotation}
                        aspect={1}
                        cropShape="round"
                        showGrid
                        onCropChange={setCrop}
                        onZoomChange={setZoom}
                        onRotationChange={setRotation}
                        onCropComplete={onCropComplete}
                    />
                </div>

                <div className="avatar-crop-controls">
                    <label className="avatar-crop-control">
                        <span>
                            <i className="fa-solid fa-magnifying-glass-minus" /> Phóng to / Thu nhỏ
                        </span>
                        <input
                            type="range"
                            min={MIN_ZOOM}
                            max={MAX_ZOOM}
                            step={0.05}
                            value={zoom}
                            onChange={(e) => setZoom(Number(e.target.value))}
                            disabled={saving}
                        />
                    </label>
                    <label className="avatar-crop-control">
                        <span>
                            <i className="fa-solid fa-rotate-right" /> Xoay ảnh
                        </span>
                        <input
                            type="range"
                            min={MIN_ROTATION}
                            max={MAX_ROTATION}
                            step={1}
                            value={rotation}
                            onChange={(e) => setRotation(Number(e.target.value))}
                            disabled={saving}
                        />
                    </label>
                </div>

                <div className="avatar-crop-actions">
                    <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
                        Hủy
                    </button>
                    <button type="button" className="btn btn-primary" onClick={handleConfirm} disabled={saving}>
                        {saving ? 'Đang lưu...' : 'Lưu ảnh'}
                    </button>
                </div>
            </div>
        </div>
    );
}
