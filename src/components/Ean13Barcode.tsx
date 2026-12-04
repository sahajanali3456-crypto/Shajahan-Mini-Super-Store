import React from 'react';
import { encodeEan13Modules } from '../utils/ean13';

interface Ean13BarcodeProps {
  code: string;
  height?: number;
  moduleWidth?: number;
  showText?: boolean;
  className?: string;
}

export const Ean13Barcode: React.FC<Ean13BarcodeProps> = ({
  code,
  height = 54,
  moduleWidth = 2,
  showText = true,
  className = '',
}) => {
  const encoded = encodeEan13Modules(code);

  if (!encoded || !encoded.valid) {
    return (
      <div className={`rounded-lg border border-dashed border-slate-300 dark:border-slate-700 px-3 py-2 text-center text-xs text-slate-500 dark:text-slate-400 ${className}`}>
        Invalid EAN-13 ({code || 'empty'}). Tap "Gen" for a valid 13-digit Indian barcode.
      </div>
    );
  }

  const quietLeft = 11;
  const quietRight = 7;
  const totalModules = quietLeft + 95 + quietRight; // 113 modules
  const svgWidth = totalModules * moduleWidth;
  const textAreaHeight = showText ? 18 : 4;
  const topPad = 4;
  const guardExtra = 6;
  const svgHeight = topPad + height + textAreaHeight;

  const isGuardIndex = (i: number) =>
    (i >= 0 && i <= 2) || (i >= 45 && i <= 49) || (i >= 92 && i <= 94);

  const rects: React.ReactNode[] = [];
  for (let i = 0; i < encoded.modules.length; i++) {
    if (encoded.modules[i] === '1') {
      const barHeight = isGuardIndex(i) ? height + guardExtra : height;
      rects.push(
        <rect
          key={i}
          x={(quietLeft + i) * moduleWidth}
          y={topPad}
          width={moduleWidth}
          height={barHeight}
          fill="#000000"
        />
      );
    }
  }

  const digits = encoded.code;
  const firstDigit = digits[0];
  const leftGroup = digits.slice(1, 7);
  const rightGroup = digits.slice(7, 13);

  return (
    <div className={`inline-flex flex-col items-center bg-white rounded-lg p-1.5 ${className}`}>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        width={svgWidth}
        height={svgHeight}
        role="img"
        aria-label={`EAN-13 barcode ${digits}`}
        className="max-w-full h-auto block"
      >
        <rect x="0" y="0" width={svgWidth} height={svgHeight} fill="#ffffff" />
        {rects}
        {showText && (
          <g
            fill="#000000"
            fontFamily="JetBrains Mono, ui-monospace, monospace"
            fontSize={Math.max(10, moduleWidth * 5.6)}
            fontWeight="700"
          >
            <text
              x={quietLeft * moduleWidth - moduleWidth * 5}
              y={topPad + height + 13}
              textAnchor="middle"
            >
              {firstDigit}
            </text>
            {leftGroup.split('').map((ch, idx) => (
              <text
                key={`l-${idx}`}
                x={(quietLeft + 3 + idx * 7 + 3.5) * moduleWidth}
                y={topPad + height + 13}
                textAnchor="middle"
              >
                {ch}
              </text>
            ))}
            {rightGroup.split('').map((ch, idx) => (
              <text
                key={`r-${idx}`}
                x={(quietLeft + 50 + idx * 7 + 3.5) * moduleWidth}
                y={topPad + height + 13}
                textAnchor="middle"
              >
                {ch}
              </text>
            ))}
          </g>
        )}
      </svg>
    </div>
  );
};
