import type { Config } from 'tailwindcss';

/**
 * Tailwind reads the Madar token block (src/app/globals.css). No colour, radius
 * or type size is written here as a literal: a product's accent, its four radii
 * and its seven type steps are changed in that one block.
 *
 * `brand` is kept as a name because ~70 call sites use it; it now resolves to the
 * accent, so the whole product takes the new accent without touching a screen.
 */
export default {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        // No system-ui in the stack: the family is bundled (src/app/fonts.css).
        sans: ['"IBM Plex Sans Arabic"', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
      colors: {
        canvas: 'rgb(var(--bg) / <alpha-value>)',
        surface: 'rgb(var(--card) / <alpha-value>)',
        ink: 'rgb(var(--ink) / <alpha-value>)',
        soft: 'rgb(var(--soft) / <alpha-value>)',
        line: 'rgb(var(--line) / <alpha-value>)',
        'line-strong': 'rgb(var(--line-strong) / 0.14)',
        primary: {
          DEFAULT: 'rgb(var(--primary) / <alpha-value>)',
          ink: 'rgb(var(--primary-ink) / <alpha-value>)',
          soft: 'rgb(var(--primary-soft) / <alpha-value>)',
          text: 'rgb(var(--primary-text) / <alpha-value>)',
          // shade names kept so a screen can pick a weight of the accent; every
          // one resolves to the token block, none is a literal
          50: 'rgb(var(--accent-50) / <alpha-value>)',
          100: 'rgb(var(--accent-100) / <alpha-value>)',
          200: 'rgb(var(--accent-200) / <alpha-value>)',
          300: 'rgb(var(--accent-300) / <alpha-value>)',
          500: 'rgb(var(--accent-500) / <alpha-value>)',
          600: 'rgb(var(--accent-600) / <alpha-value>)',
          700: 'rgb(var(--accent-700) / <alpha-value>)',
          900: 'rgb(var(--accent-900) / <alpha-value>)',
        },
        ok: { DEFAULT: 'rgb(var(--ok) / <alpha-value>)', fill: 'rgb(var(--ok-fill) / <alpha-value>)', ink: 'rgb(var(--ok-ink) / <alpha-value>)' },
        warn: { DEFAULT: 'rgb(var(--warn) / <alpha-value>)', fill: 'rgb(var(--warn-fill) / <alpha-value>)', ink: 'rgb(var(--warn-ink) / <alpha-value>)' },
        bad: { DEFAULT: 'rgb(var(--bad) / <alpha-value>)', fill: 'rgb(var(--bad-fill) / <alpha-value>)', ink: 'rgb(var(--bad-ink) / <alpha-value>)' },
        inverse: {
          DEFAULT: 'rgb(var(--surface-inverse) / <alpha-value>)',
          ink: 'rgb(var(--ink-inverse) / <alpha-value>)',
          muted: 'rgb(var(--ink-inverse-muted) / <alpha-value>)',
          faint: 'rgb(var(--ink-inverse-faint) / <alpha-value>)',
        },
        // the accent, under its old name
        brand: {
          50: 'rgb(var(--accent-50) / <alpha-value>)',
          100: 'rgb(var(--accent-100) / <alpha-value>)',
          500: 'rgb(var(--accent-500) / <alpha-value>)',
          600: 'rgb(var(--accent-600) / <alpha-value>)',
          700: 'rgb(var(--accent-700) / <alpha-value>)',
          900: 'rgb(var(--accent-900) / <alpha-value>)',
        },
      },
      borderRadius: {
        // four steps, one meaning each — the old names resolve to them
        DEFAULT: 'var(--r-1)',
        lg: 'var(--r-2)',
        xl: 'var(--r-2)',
        '2xl': 'var(--r-3)',
        '3xl': 'var(--r-3)',
        full: 'var(--r-pill)',
      },
      fontSize: {
        // seven steps, 13px floor
        xs: ['var(--t-xs)', { lineHeight: '1.45' }],
        sm: ['var(--t-sm)', { lineHeight: '1.55' }],
        base: ['var(--t-md)', { lineHeight: 'var(--lh-body)' }],
        lg: ['var(--t-lg)', { lineHeight: '1.5' }],
        xl: ['var(--t-xl)', { lineHeight: '1.4' }],
        '2xl': ['var(--t-2xl)', { lineHeight: '1.25' }],
        '3xl': ['var(--t-3xl)', { lineHeight: '1.15' }],
      },
      transitionDuration: { 1: 'var(--dur-1)', 2: 'var(--dur-2)', DEFAULT: 'var(--dur-1)' },
      transitionTimingFunction: { DEFAULT: 'var(--ease)', ease: 'var(--ease)' },
      boxShadow: { float: 'var(--shadow-float)', pin: 'var(--shadow-pin)' },
    },
  },
  plugins: [],
} satisfies Config;
