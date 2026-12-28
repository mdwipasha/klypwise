/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        kw: {
          bg: 'var(--kw-bg)',
          sidebar: 'var(--kw-sidebar)',
          surface: 'var(--kw-surface)',
          raised: 'var(--kw-raised)',
          'border-subtle': 'var(--kw-border-subtle)',
          border: 'var(--kw-border)',
          text: 'var(--kw-text)',
          'text-muted': 'var(--kw-text-muted)',
          accent: 'var(--kw-accent)',
          'accent-hover': 'var(--kw-accent-hover)',
          'accent-weak': 'var(--kw-accent-weak)',
          'on-accent': 'var(--kw-on-accent)',
          danger: 'var(--kw-danger)',
          'danger-weak': 'var(--kw-danger-weak)',
          warning: 'var(--kw-warning)',
          'warning-weak': 'var(--kw-warning-weak)',
          info: 'var(--kw-info)',
          'info-weak': 'var(--kw-info-weak)',
          backdrop: 'var(--kw-backdrop)',
        },
      },
      fontFamily: {
        sans: ['var(--kw-font-sans)'],
        mono: ['var(--kw-font-mono)'],
      },
      borderRadius: {
        'kw-sm': 'var(--kw-radius-sm)',
        'kw-md': 'var(--kw-radius-md)',
        'kw-lg': 'var(--kw-radius-lg)',
        'kw-full': 'var(--kw-radius-full)',
      },
      boxShadow: {
        'kw-floating': 'var(--kw-shadow-floating)',
      },
      spacing: {
        'kw-sidebar': 'var(--kw-sidebar-width)',
        'kw-sidebar-collapsed': 'var(--kw-sidebar-collapsed-width)',
        'kw-header': 'var(--kw-header-height)',
      },
      transitionDuration: {
        'kw-fast': 'var(--kw-duration-fast)',
        'kw-panel': 'var(--kw-duration-panel)',
      },
      transitionTimingFunction: {
        kw: 'var(--kw-ease)',
      },
    },
  },
  plugins: [],
};
