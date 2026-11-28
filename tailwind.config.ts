import type { Config } from 'tailwindcss';
import animate from 'tailwindcss-animate';

// All colours resolve to CSS variables in src/design/tokens.css.
// They are PROVISIONAL (see BRAND_REVIEW_NEEDED.md), not extracted from Figma.
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    screens: { xs: '400px', sm: '640px', md: '768px', lg: '1024px', xl: '1280px', '2xl': '1440px' },
    extend: {
      colors: {
        background: 'var(--background)',
        foreground: 'var(--foreground)',
        muted: { DEFAULT: 'var(--surface)', foreground: 'var(--muted-foreground)' },
        surface: 'var(--surface)',
        border: 'var(--border)',
        ring: 'var(--ring)',
        primary: { DEFAULT: 'var(--primary)', foreground: 'var(--primary-foreground)', soft: 'var(--primary-soft)', hover: 'var(--primary-hover)' },
        success: { DEFAULT: 'var(--success)', soft: 'var(--success-soft)' },
        warning: { DEFAULT: 'var(--warning)', soft: 'var(--warning-soft)' },
        destructive: { DEFAULT: 'var(--destructive)', soft: 'var(--destructive-soft)', foreground: '#FFFFFF' },
      },
      fontFamily: {
        sans: ['"Inter Variable"', 'Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      fontSize: {
        label: ['0.8125rem', { lineHeight: '1.25rem' }],
        body: ['0.9375rem', { lineHeight: '1.5rem' }],
      },
      borderRadius: { card: '16px', btn: '12px' },
      boxShadow: {
        card: '0 1px 2px rgba(23,33,43,0.04), 0 1px 1px rgba(23,33,43,0.02)',
        raised: '0 8px 24px rgba(23,33,43,0.08)',
      },
      keyframes: {
        'fade-up': { from: { opacity: '0', transform: 'translateY(4px)' }, to: { opacity: '1', transform: 'none' } },
      },
      animation: { 'fade-up': 'fade-up 180ms ease-out' },
    },
  },
  plugins: [animate],
} satisfies Config;
