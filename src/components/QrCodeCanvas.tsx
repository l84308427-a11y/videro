import { useEffect, useRef } from "react";
import QRCode from "qrcode";

interface QrCodeCanvasProps {
  value: string;
  size?: number;
}

export function QrCodeCanvas({ value, size = 196 }: QrCodeCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!canvasRef.current || !value) return;
    QRCode.toCanvas(
      canvasRef.current,
      value,
      {
        width: size,
        margin: 2,
        errorCorrectionLevel: "M",
        color: {
          dark: "#0B0D12",
          light: "#FFFFFF",
        },
      },
      () => {},
    );
  }, [value, size]);

  return (
    <div className="inline-flex items-center justify-center rounded-xl bg-white p-2 shadow-sm">
      <canvas ref={canvasRef} width={size} height={size} className="block rounded-lg" />
    </div>
  );
}
