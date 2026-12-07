import React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

interface AnimatedShoppingCheckmarkProps {
  checked: boolean;
  justConfirmed?: boolean;
  itemKey?: string;
}

export const AnimatedShoppingCheckmark: React.FC<AnimatedShoppingCheckmarkProps> = ({
  checked,
  justConfirmed = false,
  itemKey,
}) => {
  const shouldReduceMotion = useReducedMotion();

  return (
    <span
      data-testid={itemKey ? `animated-checkmark-${itemKey}` : 'animated-checkmark'}
      data-checked={checked ? 'true' : 'false'}
      data-just-confirmed={justConfirmed ? 'true' : 'false'}
      aria-hidden="true"
      className="relative inline-flex items-center justify-center w-6 h-6 shrink-0 select-none"
    >
      {/* Expanding ripple confirmation ring when item is freshly checked */}
      <AnimatePresence>
        {checked && justConfirmed && !shouldReduceMotion && (
          <motion.span
            key="confirm-ring"
            data-testid={itemKey ? `checkmark-ripple-${itemKey}` : 'checkmark-ripple'}
            initial={{ scale: 0.7, opacity: 0.75 }}
            animate={{ scale: 1.95, opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
            className="absolute inset-0 m-auto w-5 h-5 rounded-full border-2 border-emerald-400 pointer-events-none"
          />
        )}
      </AnimatePresence>

      {checked ? (
        <motion.span
          key="checked-badge"
          initial={shouldReduceMotion ? false : { scale: justConfirmed ? 0.65 : 1, opacity: 0.85 }}
          animate={
            shouldReduceMotion
              ? { scale: 1, opacity: 1 }
              : { scale: justConfirmed ? [0.65, 1.18, 1] : 1, opacity: 1 }
          }
          transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          className="relative z-10 w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-sm shadow-emerald-500/30"
        >
          <svg
            viewBox="0 0 24 24"
            className="w-3.5 h-3.5"
            fill="none"
            stroke="currentColor"
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <motion.path
              d="M5 12.5l4.2 4.2L19 7"
              initial={
                shouldReduceMotion
                  ? false
                  : { pathLength: justConfirmed ? 0 : 1, opacity: justConfirmed ? 0.4 : 1 }
              }
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{ duration: 0.22, delay: justConfirmed ? 0.04 : 0, ease: [0.16, 1, 0.3, 1] }}
            />
          </svg>
        </motion.span>
      ) : (
        <motion.span
          key="unchecked-circle"
          initial={false}
          animate={{ scale: 1 }}
          transition={{ duration: 0.15 }}
          className="w-5 h-5 rounded-full border-2 border-slate-300 dark:border-slate-600 group-hover:border-emerald-400 transition-colors"
        />
      )}
    </span>
  );
};
