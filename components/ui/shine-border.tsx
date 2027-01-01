import type { CSSProperties, HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export interface ShineBorderProps extends HTMLAttributes<HTMLDivElement> {
  /** Width of the luminous border stroke in px. */
  borderWidth?: number;
  /** Duration of one shine sweep cycle in seconds. */
  duration?: number;
  /** Color stop or list of color stops used for the radial sweep. */
  shineColor?: string | string[];
}

/**
 * Pure CSS mask ShineBorder adapted from Magic UI (ADR-19):
 * zero motion/react overhead, respects prefers-reduced-motion.
 */
export function ShineBorder({
  borderWidth = 1,
  duration = 14,
  shineColor,
  className,
  style,
  ...props
}: ShineBorderProps) {
  const colorList = Array.isArray(shineColor)
    ? shineColor.join(',')
    : (shineColor ??
      'var(--acc), color-mix(in srgb, var(--acc) 30%, transparent), color-mix(in srgb, var(--txt) 18%, transparent), var(--acc)');

  return (
    <div
      aria-hidden="true"
      style={
        {
          '--border-width': `${borderWidth}px`,
          '--duration': `${duration}s`,
          backgroundImage: `radial-gradient(transparent, transparent, ${colorList}, transparent, transparent)`,
          backgroundSize: '300% 300%',
          mask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
          WebkitMask:
            'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
          WebkitMaskComposite: 'xor',
          maskComposite: 'exclude',
          padding: 'var(--border-width)',
          ...style,
        } as CSSProperties
      }
      className={cn(
        'pointer-events-none absolute inset-0 size-full rounded-[inherit] will-change-[background-position] motion-safe:animate-shine',
        className,
      )}
      {...props}
    />
  );
}