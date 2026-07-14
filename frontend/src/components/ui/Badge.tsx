import React from 'react'
import './Badge.css'

type BadgeVariant = 'draft' | 'pending' | 'approved' | 'active' | 'rejected' | 'trace' | 'neutral'

interface BadgeProps {
  variant?: BadgeVariant
  children: React.ReactNode
  dot?: boolean
  size?: 'sm' | 'md'
}

export default function Badge({ variant = 'neutral', children, dot = false, size = 'md' }: BadgeProps) {
  return (
    <span className={`badge badge--${variant} badge--${size}`}>
      {dot && <span className="badge__dot" />}
      {children}
    </span>
  )
}
