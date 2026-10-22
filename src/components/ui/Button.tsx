'use client';
import React from 'react';

export function Button({
  variant = 'primary', size = 'md', className = '', ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'outline' | 'danger';
  size?: 'sm' | 'md';
}) {
  const v = variant === 'primary' ? 'btn-primary' : variant === 'danger' ? 'btn-danger' : 'btn-outline';
  const s = size === 'sm' ? 'btn-sm' : '';
  return <button className={`${v} ${s} ${className}`} {...rest} />;
}
