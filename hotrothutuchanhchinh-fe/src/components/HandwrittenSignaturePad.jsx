import React, { useEffect, useRef, useState } from 'react';

export default function HandwrittenSignaturePad({ width = 440, height = 160, value = null, onChange }) {
    const canvasRef = useRef(null);
    const drawingRef = useRef(false);
    const hasInkRef = useRef(false);
    const [hasInk, setHasInk] = useState(false);

    const getPoint = (event) => {
        const canvas = canvasRef.current;
        if (!canvas) return { x: 0, y: 0 };
        const rect = canvas.getBoundingClientRect();
        const scaleX = canvas.width / rect.width;
        const scaleY = canvas.height / rect.height;
        return {
            x: (event.clientX - rect.left) * scaleX,
            y: (event.clientY - rect.top) * scaleY,
        };
    };

    const emitChange = () => {
        const canvas = canvasRef.current;
        if (!canvas || !hasInkRef.current) {
            onChange?.(null);
            return;
        }
        onChange?.(canvas.toDataURL('image/png'));
    };

    const clear = () => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        hasInkRef.current = false;
        setHasInk(false);
        onChange?.(null);
    };

    useEffect(() => {
        let cancelled = false;
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const targetW = Math.round(width * dpr);
        const targetH = Math.round(height * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
        }
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.lineWidth = 2.4 * dpr;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = '#111827';
        ctx.fillStyle = '#111827';

        if (!value) {
            hasInkRef.current = false;
            setHasInk(false);
            return undefined;
        }

        const image = new Image();
        image.onload = () => {
            if (cancelled) return;
            ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
            hasInkRef.current = true;
            setHasInk(true);
        };
        image.src = value;

        return () => {
            cancelled = true;
        };
    }, [value, width, height]);

    const handlePointerDown = (event) => {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (!canvas || !ctx) return;
        canvas.setPointerCapture(event.pointerId);
        drawingRef.current = true;
        const point = getPoint(event);
        ctx.beginPath();
        ctx.arc(point.x, point.y, Math.max(1.2, ctx.lineWidth / 2), 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(point.x, point.y);
        if (!hasInkRef.current) {
            hasInkRef.current = true;
            setHasInk(true);
        }
    };

    const handlePointerMove = (event) => {
        if (!drawingRef.current) return;
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (!canvas || !ctx) return;
        const point = getPoint(event);
        ctx.lineTo(point.x, point.y);
        ctx.stroke();
        if (!hasInkRef.current) {
            hasInkRef.current = true;
            setHasInk(true);
        }
    };

    const handlePointerUp = () => {
        if (!drawingRef.current) return;
        drawingRef.current = false;
        emitChange();
    };

    return (
        <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
                <span style={{ fontSize: '0.85rem', color: '#666' }}>Vẽ chữ ký bằng chuột hoặc ngón tay</span>
                <button type="button" className="btn btn-secondary" onClick={clear} disabled={!hasInk} style={{ padding: '7px 12px', minHeight: 36, fontSize: '0.82rem' }}>
                    Xóa chữ ký
                </button>
            </div>
            <canvas
                ref={canvasRef}
                width={width}
                height={height}
                style={{
                    width: '100%',
                    maxWidth: '100%',
                    aspectRatio: `${width} / ${height}`,
                    border: '1px solid #cbd5e1',
                    borderRadius: 6,
                    background: '#fff',
                    touchAction: 'none',
                    cursor: 'crosshair',
                }}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerLeave={handlePointerUp}
                onPointerCancel={handlePointerUp}
            />
        </div>
    );
}
