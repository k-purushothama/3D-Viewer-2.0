import type { SVGProps } from 'react';

/**
 * 3D Surgical mark — stippled-orange "3DS" monogram.
 * Pure inline SVG so it inherits CSS color via currentColor on the dotted layer
 * and uses the brand --accent token directly for the orange fill.
 */
export function ThreeDSurgicalLogo({
  size = 24,
  ...rest
}: SVGProps<SVGSVGElement> & { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="3D Surgical"
      {...rest}
    >
      <defs>
        <radialGradient id="tdsGlow" cx="50%" cy="50%" r="55%">
          <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.95" />
          <stop offset="60%" stopColor="var(--accent)" stopOpacity="0.7" />
          <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.4" />
        </radialGradient>
      </defs>

      {/* Outer rounded square base */}
      <rect
        x="1.5"
        y="1.5"
        width="29"
        height="29"
        rx="7"
        fill="url(#tdsGlow)"
      />

      {/* Stipple pattern — concentric dot rings */}
      <g fill="var(--accent-fg)" opacity="0.92">
        {/* center cluster */}
        <circle cx="16" cy="16" r="1.4" />
        <circle cx="11.5" cy="16" r="1" />
        <circle cx="20.5" cy="16" r="1" />
        <circle cx="16" cy="11.5" r="1" />
        <circle cx="16" cy="20.5" r="1" />

        {/* mid ring */}
        <circle cx="8" cy="12" r="0.85" />
        <circle cx="8" cy="20" r="0.85" />
        <circle cx="24" cy="12" r="0.85" />
        <circle cx="24" cy="20" r="0.85" />
        <circle cx="12" cy="8" r="0.85" />
        <circle cx="20" cy="8" r="0.85" />
        <circle cx="12" cy="24" r="0.85" />
        <circle cx="20" cy="24" r="0.85" />

        {/* corners — softer */}
        <circle cx="7" cy="7" r="0.6" opacity="0.6" />
        <circle cx="25" cy="7" r="0.6" opacity="0.6" />
        <circle cx="7" cy="25" r="0.6" opacity="0.6" />
        <circle cx="25" cy="25" r="0.6" opacity="0.6" />
      </g>
    </svg>
  );
}
