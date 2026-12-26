/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        app: 'rgb(var(--bg-app) / <alpha-value>)',
        sidebar: 'rgb(var(--bg-sidebar) / <alpha-value>)',
        card: 'rgb(var(--bg-card) / <alpha-value>)',
        subtle: 'rgb(var(--bg-subtle) / <alpha-value>)',
        hover: 'rgb(var(--bg-hover) / <alpha-value>)',
        code: 'rgb(var(--bg-code) / <alpha-value>)',
        line: 'rgb(var(--border-default) / <alpha-value>)',
        'line-strong': 'rgb(var(--border-strong) / <alpha-value>)',
        fg: 'rgb(var(--text-primary) / <alpha-value>)',
        'fg-muted': 'rgb(var(--text-secondary) / <alpha-value>)',
        'fg-subtle': 'rgb(var(--text-tertiary) / <alpha-value>)',
        accent: 'rgb(var(--accent-primary) / <alpha-value>)',
        'accent-hover': 'rgb(var(--accent-primary-hover) / <alpha-value>)',
        'accent-soft': 'rgb(var(--accent-primary-soft) / <alpha-value>)',
        secondary: 'rgb(var(--accent-secondary) / <alpha-value>)',
        'secondary-soft': 'rgb(var(--accent-secondary-soft) / <alpha-value>)',
        success: 'rgb(var(--color-success) / <alpha-value>)',
        warning: 'rgb(var(--color-warning) / <alpha-value>)',
        danger: 'rgb(var(--color-danger) / <alpha-value>)',
        info: 'rgb(var(--color-info) / <alpha-value>)',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['"Space Grotesk"', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        card: 'var(--shadow-card)',
        popover: 'var(--shadow-popover)',
      },
      borderRadius: {
        md: '8px',
        lg: '10px',
        xl: '12px',
      },
    },
  },
  plugins: [],
};
