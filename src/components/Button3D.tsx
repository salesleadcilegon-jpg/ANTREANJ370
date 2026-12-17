import { motion } from 'framer-motion';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Loader2 } from 'lucide-react';

export type Button3DVariant = 'emerald' | 'navy' | 'amber' | 'crimson' | 'ghost';

interface Button3DProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onAnimationStart' | 'onDrag' | 'onDragStart' | 'onDragEnd'> {
  variant?: Button3DVariant;
  loading?: boolean;
  icon?: ReactNode;
  children: ReactNode;
  size?: 'sm' | 'md' | 'lg';
}

const VARIANT_CLASSES: Record<Button3DVariant, string> = {
  // Primary Action: Vibrant Vermilion #FF3B1A
  emerald:
    'bg-gradient-to-b from-[#FF5436] to-[#FF3B1A] text-white font-bold border border-[#EADBBF]/30 shadow-[0_6px_0_0_#9B1F0B,0_14px_26px_-6px_rgba(255,59,26,0.45)] hover:from-[#FF684D] hover:to-[#FF4929] active:shadow-[0_1px_0_0_#9B1F0B]',
  // Secondary Deep Pine Surface #233A2B with #EADBBF Cream Text
  navy:
    'bg-gradient-to-b from-[#2E4B38] to-[#233A2B] text-[#EADBBF] font-semibold border border-[#EADBBF]/20 shadow-[0_5px_0_0_#101C14,0_10px_20px_-6px_rgba(0,0,0,0.55)] hover:from-[#375943] hover:to-[#294433] active:shadow-[0_1px_0_0_#101C14]',
  // Warm Cream #EADBBF button with dark pine text
  amber:
    'bg-gradient-to-b from-[#F5E8CE] to-[#EADBBF] text-[#16261B] font-bold border border-white/40 shadow-[0_5px_0_0_#9F8F72,0_10px_20px_-6px_rgba(234,219,191,0.28)] hover:from-[#FAF0DB] hover:to-[#EFE1C6] active:shadow-[0_1px_0_0_#9F8F72]',
  // Alert / Closing
  crimson:
    'bg-gradient-to-b from-[#FF4C2E] to-[#C8230B] text-white font-bold border border-[#EADBBF]/25 shadow-[0_5px_0_0_#6B1105,0_10px_20px_-6px_rgba(255,59,26,0.38)] hover:from-[#FF6247] hover:to-[#D9290E] active:shadow-[0_1px_0_0_#6B1105]',
  // Glass Ghost
  ghost:
    'bg-[#233A2B]/80 text-[#EADBBF] font-medium border border-[#EADBBF]/18 shadow-[0_3px_0_0_#0E1912] hover:bg-[#2C4836] hover:border-[#FF3B1A]/50 active:shadow-[0_1px_0_0_#0E1912]',
};

const SIZE_CLASSES = {
  sm: 'px-3.5 py-2 text-xs min-h-[36px]',
  md: 'px-5 py-2.5 text-sm min-h-[42px]',
  lg: 'px-7 py-3.5 text-base min-h-[50px]',
};

export function Button3D({
  variant = 'emerald',
  loading = false,
  disabled = false,
  icon,
  children,
  size = 'md',
  className = '',
  type = 'button',
  ...rest
}: Button3DProps) {
  const isDisabled = disabled || loading;

  return (
    <motion.button
      type={type}
      disabled={isDisabled}
      whileHover={isDisabled ? undefined : { y: -2, transition: { duration: 0.14 } }}
      whileTap={isDisabled ? undefined : { y: 3, scale: 0.985, transition: { duration: 0.08 } }}
      className={`group relative inline-flex items-center justify-center gap-2 rounded-xl whitespace-nowrap shrink-0 overflow-hidden transition-colors cursor-pointer select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF3B1A] disabled:opacity-45 disabled:cursor-not-allowed ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...rest}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/45 to-transparent"
      />
      {loading ? (
        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
      ) : icon ? (
        <span className="shrink-0">{icon}</span>
      ) : null}
      <span>{children}</span>
    </motion.button>
  );
}
