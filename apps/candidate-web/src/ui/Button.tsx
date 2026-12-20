// One button vocabulary for the student pages and the admin page. Red is the teacher's pen: `primary` is the one main
// action of a screen; `danger` is outlined red with an icon and label, so it never reads as the primary action.
const base = 'inline-flex items-center justify-center gap-2 font-semibold border rounded-md cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed'

export const BUTTON_SIZES = {
  exam: 'px-5 min-h-[44px] text-sm',
  default: 'px-4 min-h-[40px] text-sm',
  compact: 'px-3 min-h-[32px] text-[13px]',
} as const

export const BUTTON_VARIANTS = {
  primary: 'bg-pen-red text-paper-sheet border-pen-red hover:bg-pen-red-hover',
  ink: 'bg-ink text-paper-sheet border-ink hover:bg-ink-secondary',
  secondary: 'bg-paper-sheet text-ink border-control hover:border-ink',
  quiet: 'bg-transparent text-ink-secondary border-transparent hover:bg-paper-recessed hover:text-ink',
  danger: 'bg-paper-sheet text-pen-red border-pen-red hover:bg-pen-red-wash',
} as const

export type ButtonVariant = keyof typeof BUTTON_VARIANTS
export type ButtonSize = keyof typeof BUTTON_SIZES

/** The class string of a button. Pure. */
export const buttonClasses = (variant: ButtonVariant = 'secondary', size: ButtonSize = 'exam') => `${base} ${BUTTON_SIZES[size]} ${BUTTON_VARIANTS[variant]}`

/** Student-page buttons (44 px targets), kept under their old names. */
export const buttonClass = {
  primary: buttonClasses('primary'),
  ink: buttonClasses('ink'),
  secondary: buttonClasses('secondary').replace('px-5', 'px-4'),
  quiet: buttonClasses('quiet'),
  danger: buttonClasses('danger'),
}
