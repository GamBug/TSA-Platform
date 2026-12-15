import React from 'react'

// Small stroke icons for the admin workbench, matched to the 16-unit grid and 1.4 stroke width.

type IconProps = { size?: number; className?: string }

function Icon({ size = 15, className = '', children }: IconProps & { children: React.ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"
      strokeLinejoin="round" className={className} aria-hidden="true">{children}</svg>
  )
}

export const IconShield = (props: IconProps) => (
  <Icon {...props}><path d="M8 1.8 13.2 3.7V7.6C13.2 10.8 11 13.2 8 14.3 5 13.2 2.8 10.8 2.8 7.6V3.7Z" /><path d="M5.8 8.1 7.4 9.7 10.4 6.5" /></Icon>
)
export const IconList = (props: IconProps) => (
  <Icon {...props}><path d="M5.8 4h7.4M5.8 8h7.4M5.8 12h7.4" /><circle cx="2.9" cy="4" r=".6" fill="currentColor" /><circle cx="2.9" cy="8" r=".6" fill="currentColor" /><circle cx="2.9" cy="12" r=".6" fill="currentColor" /></Icon>
)
export const IconChart = (props: IconProps) => (
  <Icon {...props}><path d="M2.5 13.5h11" /><path d="M4.5 11V8M8 11V4.5M11.5 11V6.5" strokeWidth="2" /></Icon>
)
export const IconSpark = (props: IconProps) => (
  <Icon {...props}><path d="M7 1.8 8.3 5.7 12.2 7 8.3 8.3 7 12.2 5.7 8.3 1.8 7 5.7 5.7Z" /><path d="M12.6 10.6v3.2M11 12.2h3.2" /></Icon>
)
export const IconGlobe = (props: IconProps) => (
  <Icon {...props}><circle cx="8" cy="8" r="6.2" /><path d="M1.8 8h12.4M8 1.8c1.7 1.8 2.5 3.9 2.5 6.2S9.7 12.4 8 14.2C6.3 12.4 5.5 10.3 5.5 8S6.3 3.6 8 1.8Z" /></Icon>
)
export const IconClock = (props: IconProps) => (
  <Icon {...props}><circle cx="8" cy="8" r="6.2" /><path d="M8 4.8V8l2.2 1.4" /></Icon>
)
export const IconRefresh = (props: IconProps) => (
  <Icon {...props}><path d="M13.2 7.2A5.2 5.2 0 0 0 3.6 4.6M2.8 8.8a5.2 5.2 0 0 0 9.6 2.6" /><path d="M3.3 2.2v2.6h2.6M12.7 13.8v-2.6h-2.6" /></Icon>
)
export const IconSignOut = (props: IconProps) => (
  <Icon {...props}><path d="M9.5 2.8H3.3v10.4h6.2" /><path d="M7 8h6.7M11.2 5.5 13.7 8l-2.5 2.5" /></Icon>
)
export const IconSearch = (props: IconProps) => (
  <Icon {...props}><circle cx="7" cy="7" r="4.3" /><path d="m10.4 10.4 3.2 3.2" /></Icon>
)
export const IconChevronLeft = (props: IconProps) => (
  <Icon {...props}><path d="M9.8 3.5 5.3 8l4.5 4.5" /></Icon>
)
export const IconChevronRight = (props: IconProps) => (
  <Icon {...props}><path d="M6.2 3.5 10.7 8l-4.5 4.5" /></Icon>
)
export const IconChevronDown = (props: IconProps) => (
  <Icon {...props}><path d="M3.8 6 8 10.2 12.2 6" /></Icon>
)
export const IconChevronUp = (props: IconProps) => (
  <Icon {...props}><path d="M3.8 10 8 5.8 12.2 10" /></Icon>
)
export const IconPlus = (props: IconProps) => (
  <Icon {...props}><path d="M8 3.2v9.6M3.2 8h9.6" /></Icon>
)
export const IconX = (props: IconProps) => (
  <Icon {...props}><path d="m4 4 8 8M12 4l-8 8" /></Icon>
)
export const IconTrash = (props: IconProps) => (
  <Icon {...props}><path d="M3 4.5h10M6.2 4.5V3h3.6v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5" /></Icon>
)
export const IconPaperclip = (props: IconProps) => (
  <Icon {...props}><path d="m11.5 6.8-4.8 4.8a2.3 2.3 0 0 1-3.3-3.3l5.5-5.5a1.5 1.5 0 0 1 2.2 2.2L5.6 10.5a.7.7 0 0 1-1-1l4.7-4.7" /></Icon>
)
export const IconSend = (props: IconProps) => (
  <Icon {...props}><path d="m13.5 2.5-11 4.8 4.6 1.6 1.6 4.6 4.8-11Z" /><path d="m7.1 8.9 6.4-6.4" /></Icon>
)
export const IconUsers = (props: IconProps) => (
  <Icon {...props}><circle cx="6" cy="5.2" r="2.2" /><path d="M2 13.2c.4-2.2 2-3.4 4-3.4s3.6 1.2 4 3.4" /><circle cx="11.5" cy="5.8" r="1.6" /><path d="M11 9.8c1.5.2 2.7 1.2 3 3" /></Icon>
)
export const IconMessage = (props: IconProps) => (
  <Icon {...props}><path d="M2.5 3.5h11v7.5h-6l-3.2 2.5V11H2.5Z" /></Icon>
)
export const IconSidebar = (props: IconProps) => (
  <Icon {...props}><rect x="2" y="2.8" width="12" height="10.4" rx="2" /><path d="M6 2.8v10.4" /></Icon>
)
export const IconSliders = (props: IconProps) => (
  <Icon {...props}><path d="M2.5 4.5h6.5M12 4.5h1.5M2.5 11.5H4M7 11.5h6.5" /><circle cx="10.5" cy="4.5" r="1.5" /><circle cx="5.5" cy="11.5" r="1.5" /></Icon>
)
export const IconArrowUp = (props: IconProps) => (
  <Icon {...props}><path d="M8 13V3M3.8 7.2 8 3l4.2 4.2" /></Icon>
)
export const IconCalendar = (props: IconProps) => (
  <Icon {...props}><rect x="2.2" y="3.2" width="11.6" height="10.6" rx="1.5" /><path d="M2.2 6.6h11.6M5.2 1.8v2.4M10.8 1.8v2.4" /></Icon>
)
export const IconDownload = (props: IconProps) => (
  <Icon {...props}><path d="M8 2.5v7.8M5 7.5 8 10.5l3-3M2.8 13.2h10.4" /></Icon>
)
