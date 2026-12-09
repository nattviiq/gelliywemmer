import React, { useId } from 'react';
import { Pencil } from 'lucide-react';
import type { BlockStyle } from '../types.ts';

function PrincessCornerOrnament({
  corner,
  laceColor,
}: {
  corner: 'tl' | 'tr' | 'bl' | 'br';
  laceColor: string;
}) {
  const posClass =
    corner === 'tl'
      ? 'top-2 left-2'
      : corner === 'tr'
        ? 'top-2 right-2 scale-x-[-1]'
        : corner === 'bl'
          ? 'bottom-2 left-2 scale-y-[-1]'
          : 'bottom-2 right-2 scale-[-1]';

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={`pointer-events-none absolute z-10 h-5 w-5 opacity-70 ${posClass}`}
    >
      <path
        d="M 3 16 C 3 8, 8 3, 16 3"
        fill="none"
        stroke={laceColor}
        strokeWidth="1.05"
        strokeLinecap="round"
      />
      <circle cx="5.5" cy="5.5" r="1.75" fill="#FFFFFF" stroke={laceColor} strokeWidth="0.9" />
      <circle cx="10" cy="3.8" r="0.95" fill="#FFFFFF" stroke={laceColor} strokeWidth="0.7" />
      <circle cx="3.8" cy="10" r="0.95" fill="#FFFFFF" stroke={laceColor} strokeWidth="0.7" />
    </svg>
  );
}

function PrincessFluffyBow({ laceColor }: { laceColor: string }) {
  const rawId = useId().replace(/:/g, '');
  const puffGradId = `bow-puff-${rawId}`;
  const innerGradId = `bow-inner-${rawId}`;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute -top-[14px] left-1/2 z-20 -translate-x-1/2 select-none"
    >
      <svg
        width="50"
        height="26"
        viewBox="0 0 50 26"
        className="drop-shadow-[0_2px_4px_rgba(222,126,164,0.28)]"
      >
        <defs>
          <radialGradient id={puffGradId} cx="50%" cy="40%" r="65%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="65%" stopColor="#FFF0F6" />
            <stop offset="100%" stopColor={laceColor} stopOpacity="0.65" />
          </radialGradient>
          <linearGradient id={innerGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor="#FFE6F0" />
          </linearGradient>
        </defs>

        {/* Soft flowing ribbon tails */}
        <path
          d="M 22 13 Q 17 20, 12 23.5 L 17.5 20.5 L 19 24.5 Q 22 18.5, 24.5 14 Z"
          fill={`url(#${innerGradId})`}
          stroke={laceColor}
          strokeWidth="0.95"
          strokeLinejoin="round"
        />
        <path
          d="M 28 13 Q 33 20, 38 23.5 L 32.5 20.5 L 31 24.5 Q 28 18.5, 25.5 14 Z"
          fill={`url(#${innerGradId})`}
          stroke={laceColor}
          strokeWidth="0.95"
          strokeLinejoin="round"
        />

        {/* Back fluffy tulle / organza puff layer */}
        <path
          d="M 23 11.5 C 15 2, 4 4, 5.5 12 C 6.5 18.5, 17 17, 23 13 Z"
          fill="#FFFFFF"
          fillOpacity="0.9"
          stroke={laceColor}
          strokeWidth="0.85"
          strokeOpacity="0.7"
        />
        <path
          d="M 27 11.5 C 35 2, 46 4, 44.5 12 C 43.5 18.5, 33 17, 27 13 Z"
          fill="#FFFFFF"
          fillOpacity="0.9"
          stroke={laceColor}
          strokeWidth="0.85"
          strokeOpacity="0.7"
        />

        {/* Front puffy gathered satin bow loops */}
        <path
          d="M 23.5 11.5 C 16 4, 7.5 6.5, 9 12.2 C 10.2 16.8, 18.5 15.5, 23.5 12.5 Z"
          fill={`url(#${puffGradId})`}
          stroke={laceColor}
          strokeWidth="1.05"
          strokeLinejoin="round"
        />
        <path
          d="M 26.5 11.5 C 34 4, 42.5 6.5, 41 12.2 C 39.8 16.8, 31.5 15.5, 26.5 12.5 Z"
          fill={`url(#${puffGradId})`}
          stroke={laceColor}
          strokeWidth="1.05"
          strokeLinejoin="round"
        />

        {/* Delicate gathered fabric creases inside bow loops */}
        <path
          d="M 21.5 11.5 Q 16.5 9.5, 13.5 11.2 M 21.5 12.4 Q 17 13.5, 14 13"
          fill="none"
          stroke={laceColor}
          strokeWidth="0.75"
          strokeOpacity="0.65"
          strokeLinecap="round"
        />
        <path
          d="M 28.5 11.5 Q 33.5 9.5, 36.5 11.2 M 28.5 12.4 Q 33 13.5, 36 13"
          fill="none"
          stroke={laceColor}
          strokeWidth="0.75"
          strokeOpacity="0.65"
          strokeLinecap="round"
        />

        {/* Puffy center ribbon knot + tiny pearl */}
        <rect
          x="21.8"
          y="8.4"
          width="6.4"
          height="6.4"
          rx="3.2"
          fill="#FFFFFF"
          stroke={laceColor}
          strokeWidth="1.05"
        />
        <circle cx="25" cy="11.6" r="1.65" fill={laceColor} fillOpacity="0.65" />
      </svg>
    </div>
  );
}

interface LaceBlockProps {
  styleConfig: BlockStyle;
  variant?: 'lace' | 'dashed';
  isAdmin?: boolean;
  onEditStyle?: () => void;
  editLabel?: string;
  className?: string;
  innerClassName?: string;
  children: React.ReactNode;
}

export function LaceBlock({
  styleConfig,
  variant = 'lace',
  isAdmin = false,
  onEditStyle,
  editLabel = 'แก้ไขสีและขอบบล็อค',
  className = '',
  innerClassName = '',
  children,
}: LaceBlockProps) {
  const isDashed = variant === 'dashed';

  return (
    <div className={`relative ${!isDashed ? 'mt-1.5' : ''} ${className}`}>
      {!isDashed && <PrincessFluffyBow laceColor={styleConfig.laceColor} />}

      <div
        className={`relative transition-[background-color,border-radius,color] duration-200 ${
          isDashed
            ? 'border-2 border-dashed shadow-[0_6px_22px_-12px_rgba(218,120,158,0.22)]'
            : 'border-[1.5px] shadow-[0_14px_38px_-12px_rgba(226,134,172,0.34),0_2px_10px_rgba(255,255,255,0.9)]'
        } ${innerClassName}`}
        style={{
          backgroundColor: styleConfig.bgColor,
          color: styleConfig.textColor,
          borderColor: styleConfig.laceColor,
          borderRadius: `${styleConfig.borderRadius}px`,
        }}
      >
        {!isDashed && (
          <>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-[5px] border border-dashed opacity-35"
              style={{
                borderColor: styleConfig.laceColor,
                borderRadius: `${Math.max(4, styleConfig.borderRadius - 5)}px`,
              }}
            />
            <PrincessCornerOrnament corner="tl" laceColor={styleConfig.laceColor} />
            <PrincessCornerOrnament corner="tr" laceColor={styleConfig.laceColor} />
            <PrincessCornerOrnament corner="bl" laceColor={styleConfig.laceColor} />
            <PrincessCornerOrnament corner="br" laceColor={styleConfig.laceColor} />
          </>
        )}

        {isAdmin && onEditStyle && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onEditStyle();
            }}
            title={editLabel}
            aria-label={editLabel}
            className="absolute top-2.5 right-2.5 z-30 flex h-8 w-8 items-center justify-center rounded-full border border-pink-200 bg-white/95 text-[#8A4A63] shadow-sm transition-transform hover:scale-105 hover:bg-pink-50 active:scale-95"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
        )}
        <div className="relative z-[1]">{children}</div>
      </div>
    </div>
  );
}
