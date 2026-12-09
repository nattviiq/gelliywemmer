import React, { useId } from 'react';
import { Pencil } from 'lucide-react';
import type { BlockStyle } from '../types.ts';

interface LaceTrimProps {
  position: 'top' | 'bottom';
  laceColor: string;
  bgColor: string;
  insetX?: number;
}

export function LaceTrim({ position, laceColor, bgColor, insetX = 12 }: LaceTrimProps) {
  const patternId = useId().replace(/:/g, '');
  const isTop = position === 'top';

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none overflow-hidden select-none"
      style={{
        height: 14,
        marginLeft: insetX,
        marginRight: insetX,
      }}
    >
      <svg
        width="100%"
        height="14"
        preserveAspectRatio="none"
        className="block w-full h-[14px]"
      >
        <defs>
          <pattern
            id={`lace-${patternId}`}
            width="24"
            height="14"
            patternUnits="userSpaceOnUse"
          >
            {isTop ? (
              <g>
                <path
                  d="M 0 14 Q 6 1, 12 14 Q 18 1, 24 14 Z"
                  fill={bgColor}
                  stroke={laceColor}
                  strokeWidth="1.6"
                />
                <circle cx="6" cy="9.5" r="1.6" fill={laceColor} opacity="0.7" />
                <circle cx="18" cy="9.5" r="1.6" fill={laceColor} opacity="0.7" />
                <circle cx="12" cy="12" r="1" fill={laceColor} opacity="0.85" />
              </g>
            ) : (
              <g>
                <path
                  d="M 0 0 Q 6 13, 12 0 Q 18 13, 24 0 Z"
                  fill={bgColor}
                  stroke={laceColor}
                  strokeWidth="1.6"
                />
                <circle cx="6" cy="4.5" r="1.6" fill={laceColor} opacity="0.7" />
                <circle cx="18" cy="4.5" r="1.6" fill={laceColor} opacity="0.7" />
                <circle cx="12" cy="2" r="1" fill={laceColor} opacity="0.85" />
              </g>
            )}
          </pattern>
        </defs>
        <rect x="0" y="0" width="100%" height="14" fill={`url(#lace-${patternId})`} />
      </svg>
    </div>
  );
}

interface LaceBlockProps {
  styleConfig: BlockStyle;
  isAdmin?: boolean;
  onEditStyle?: () => void;
  editLabel?: string;
  className?: string;
  innerClassName?: string;
  children: React.ReactNode;
}

export function LaceBlock({
  styleConfig,
  isAdmin = false,
  onEditStyle,
  editLabel = 'แก้ไขสีและขอบบล็อค',
  className = '',
  innerClassName = '',
  children,
}: LaceBlockProps) {
  const insetX = Math.min(24, Math.max(10, Math.round(styleConfig.borderRadius * 0.55)));

  return (
    <div className={`relative ${className}`}>
      <LaceTrim
        position="top"
        laceColor={styleConfig.laceColor}
        bgColor={styleConfig.bgColor}
        insetX={insetX}
      />

      <div
        className={`relative border shadow-[0_6px_24px_-12px_rgba(218,120,158,0.28)] transition-[background-color,border-radius,color] duration-200 ${innerClassName}`}
        style={{
          backgroundColor: styleConfig.bgColor,
          color: styleConfig.textColor,
          borderColor: styleConfig.laceColor,
          borderRadius: `${styleConfig.borderRadius}px`,
        }}
      >
        {isAdmin && onEditStyle && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onEditStyle();
            }}
            title={editLabel}
            aria-label={editLabel}
            className="absolute top-2 right-2 z-20 flex h-8 w-8 items-center justify-center rounded-full border border-pink-200 bg-white/95 text-[#8A4A63] shadow-sm transition-transform hover:scale-105 hover:bg-pink-50 active:scale-95"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
        )}
        {children}
      </div>

      <LaceTrim
        position="bottom"
        laceColor={styleConfig.laceColor}
        bgColor={styleConfig.bgColor}
        insetX={insetX}
      />
    </div>
  );
}
