import React from 'react'
import './Panel.css'

interface PanelProps {
  children: React.ReactNode
  className?: string
  variant?: 'default' | 'alt' | 'accent' | 'inset'
  padding?: 'none' | 'sm' | 'md' | 'lg'
  title?: string
  headerRight?: React.ReactNode
}

export default function Panel({
  children,
  className = '',
  variant = 'default',
  padding = 'md',
  title,
  headerRight,
}: PanelProps) {
  return (
    <div className={`panel panel--${variant} panel--p-${padding} ${className}`}>
      {(title || headerRight) && (
        <div className="panel__header">
          {title && <span className="panel__title">{title}</span>}
          {headerRight && <div className="panel__header-right">{headerRight}</div>}
        </div>
      )}
      <div className="panel__body">{children}</div>
    </div>
  )
}
