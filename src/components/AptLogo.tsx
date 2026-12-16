import React from 'react';

interface AptLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showWordmark?: boolean;
  subtitle?: string;
  inverted?: boolean;
  className?: string;
}

const SIZE_MAP = {
  sm: { box: 'w-8 h-8', svg: 32, title: 'text-sm', sub: 'text-[11px]' },
  md: { box: 'w-10 h-10', svg: 40, title: 'text-base', sub: 'text-xs' },
  lg: { box: 'w-14 h-14', svg: 56, title: 'text-xl', sub: 'text-xs' },
  xl: { box: 'w-16 h-16', svg: 64, title: 'text-2xl', sub: 'text-sm' },
};

/**
 * Bespoke APT (Arsh Prime Trading) Copper Ingot & Precision Monogram Emblem.
 * Pure inline geometric SVG with burnished copper metallic gradients.
 */
export const AptLogo: React.FC<AptLogoProps> = ({
  size = 'md',
  showWordmark = false,
  subtitle,
  inverted = false,
  className = '',
}) => {
  const dims = SIZE_MAP[size];
  const uid = React.useId().replace(/:/g, '');

  return (
    <div className={`inline-flex items-center gap-3 min-w-0 ${className}`}>
      <div className={`${dims.box} shrink-0 relative`}>
        <svg
          width={dims.svg}
          height={dims.svg}
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          role="img"
          aria-label="APT Arsh Prime Trading Logo"
          className="w-full h-full block"
        >
          <defs>
            <linearGradient id={`apt-bg-${uid}`} x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#1C1917" />
              <stop offset="55%" stopColor="#292524" />
              <stop offset="100%" stopColor="#0C0A09" />
            </linearGradient>
            <linearGradient id={`apt-copper-${uid}`} x1="12" y1="10" x2="52" y2="54" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#F59E0B" />
              <stop offset="45%" stopColor="#C2410C" />
              <stop offset="100%" stopColor="#7C2D12" />
            </linearGradient>
            <linearGradient id={`apt-sheen-${uid}`} x1="16" y1="12" x2="48" y2="38" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FDE68A" />
              <stop offset="55%" stopColor="#EA580C" />
              <stop offset="100%" stopColor="#9A3412" />
            </linearGradient>
          </defs>

          {/* Outer precision chassis */}
          <rect
            x="2"
            y="2"
            width="60"
            height="60"
            rx="15"
            fill={`url(#apt-bg-${uid})`}
            stroke={`url(#apt-copper-${uid})`}
            strokeWidth="2"
          />

          {/* Subtle inner octagonal trade frame */}
          <path
            d="M22 9H42L55 22V42L42 55H22L9 42V22L22 9Z"
            stroke="#EA580C"
            strokeOpacity="0.26"
            strokeWidth="1.2"
          />

          {/* Faceted Copper Ingot / A-Apex Monogram */}
          <path
            d="M32 13L48 45H40.5L32 27.2L23.5 45H16L32 13Z"
            fill={`url(#apt-sheen-${uid})`}
          />

          {/* Refined copper cross-bar / ingot core */}
          <path
            d="M24.2 38.5H39.8L42.2 44.5H21.8L24.2 38.5Z"
            fill="#FDE68A"
            fillOpacity="0.92"
          />

          {/* Precision copper pinnacle diamond */}
          <path
            d="M32 21.5L35.4 27L32 32.5L28.6 27L32 21.5Z"
            fill="#1C1917"
          />
          <path
            d="M32 23.6L34.1 27L32 30.4L29.9 27L32 23.6Z"
            fill="#F59E0B"
          />

          {/* Bottom trade horizon accent */}
          <rect x="20" y="49.5" width="24" height="2.2" rx="1.1" fill={`url(#apt-copper-${uid})`} />
        </svg>
      </div>

      {showWordmark && (
        <div className="min-w-0 leading-tight">
          <div className="flex items-baseline gap-1.5 min-w-0">
            <span
              className={`font-display font-extrabold tracking-tight truncate ${dims.title} ${
                inverted ? 'text-white' : 'text-stone-900'
              }`}
            >
              APT
            </span>
            <span
              className={`font-display font-semibold truncate text-xs ${
                inverted ? 'text-amber-300/90' : 'text-[#9A3412]'
              }`}
            >
              Arsh Prime
            </span>
          </div>
          {subtitle && (
            <p
              className={`truncate mt-0.5 ${dims.sub} ${
                inverted ? 'text-stone-400' : 'text-stone-500'
              }`}
            >
              {subtitle}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
