import React from 'react'

// Small stroke icons for the admin page, drawn like the student app's icons (16-unit grid, currentColor).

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
export const IconRefresh = (props: IconProps) => (
  <Icon {...props}><path d="M13.2 7.2A5.2 5.2 0 0 0 3.6 4.6M2.8 8.8a5.2 5.2 0 0 0 9.6 2.6" /><path d="M3.3 2.2v2.6h2.6M12.7 13.8v-2.6h-2.6" /></Icon>
)
export const IconSignOut = (props: IconProps) => (
  <Icon {...props}><path d="M9.5 2.8H3.3v10.4h6.2" /><path d="M7 8h6.7M11.2 5.5 13.7 8l-2.5 2.5" /></Icon>
)
