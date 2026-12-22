import { useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';

export default function SignaturePad({ value = '', onChange, disabled = false }) {
  const canvasRef = useRef(null);
  const drawingRef = useRef(false);
  const [hasInk, setHasInk] = useState(Boolean(value));

  useEffect(() => {
    setHasInk(Boolean(value));
  }, [value]);

  const getPoint = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: ((clientX - rect.left) / rect.width) * canvas.width,
      y: ((clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const startDraw = (e) => {
    if (disabled) return;
    e.preventDefault();
    const pt = getPoint(e);
    const ctx = canvasRef.current?.getContext('2d');
    if (!pt || !ctx) return;
    drawingRef.current = true;
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
  };

  const moveDraw = (e) => {
    if (!drawingRef.current || disabled) return;
    e.preventDefault();
    const pt = getPoint(e);
    const ctx = canvasRef.current?.getContext('2d');
    if (!pt || !ctx) return;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#1b1a33';
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    setHasInk(true);
  };

  const endDraw = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const canvas = canvasRef.current;
    if (canvas && onChange) {
      onChange(canvas.toDataURL('image/png'));
    }
  };

  const clear = () => {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    setHasInk(false);
    if (onChange) onChange('');
  };

  if (disabled && value) {
    return (
      <img
        src={value}
        alt="Signature"
        style={{
          width: '100%',
          maxWidth: 260,
          height: 90,
          objectFit: 'contain',
          borderRadius: 12,
          background: '#fff',
          border: '1px solid #e2e8f0',
        }}
      />
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div
        style={{
          position: 'relative',
          borderRadius: 12,
          background: '#fff',
          border: '1.5px dashed var(--w-tab-border)',
          overflow: 'hidden',
          touchAction: 'none',
        }}
      >
        <canvas
          ref={canvasRef}
          width={420}
          height={130}
          style={{ width: '100%', height: 110, display: 'block', cursor: disabled ? 'default' : 'crosshair' }}
          onMouseDown={startDraw}
          onMouseMove={moveDraw}
          onMouseUp={endDraw}
          onMouseLeave={endDraw}
          onTouchStart={startDraw}
          onTouchMove={moveDraw}
          onTouchEnd={endDraw}
        />
        {!hasInk && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              pointerEvents: 'none',
              fontSize: 13,
              fontWeight: 700,
              color: 'rgba(76, 67, 214, 0.42)',
            }}
          >
            Sign here
          </div>
        )}
      </div>
      {hasInk && !disabled && (
        <button
          type="button"
          className="w-btn w-btn-subtle w-btn-sm"
          style={{ alignSelf: 'flex-start', minHeight: 32, padding: '4px 10px', fontSize: 12 }}
          onClick={clear}
        >
          <RotateCcw size={12} />
          <span>Clear</span>
        </button>
      )}
    </div>
  );
}
