/** @type {import('tailwindcss').Config} */
export default {
  // No dark theme yet: dark: classes apply only under a .dark class, never from the OS setting.
  darkMode: 'class',
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  // No dark theme yet: dark: classes must never follow the OS setting.
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        brand: {
          primary: '#2563EB',
          // Hover and pressed shade of primary; pages name it four ways.
          primaryDark: '#1D4ED8',
          primaryHover: '#1D4ED8',
          dark: '#1D4ED8',
          secondary: '#1D4ED8',
          'primary-hover': '#1D4ED8',
          light: '#60A5FA',
          veryLight: '#EFF6FF',
          bg: '#F8FBFF',
          sky: '#E0F2FE',
          cyan: '#06B6D4',
          border: '#DBEAFE',
          text: '#0F172A',
          muted: '#475569',
          success: '#16A34A',
          warning: '#D97706',
          error: '#DC2626',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        display: ['"Plus Jakarta Sans"', 'Inter', 'sans-serif'],
      },
      borderWidth: {
        '3': '3px',
      },
      keyframes: {
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
      },
      animation: {
        'fade-in': 'fade-in 200ms ease-out',
        fadeIn: 'fade-in 200ms ease-out',
      },
      borderRadius: {
        'xs': '2px',
        'card': '16px',
        'button': '12px',
      },
      boxShadow: {
        // Tailwind 3 has no shadow-xs; 180+ cards use it for a hairline lift.
        'xs': '0 1px 2px 0 rgba(15, 23, 42, 0.04)',
        '2xs': '0 1px 1px 0 rgba(15, 23, 42, 0.03)',
        'card': '0 1px 3px 0 rgba(59, 130, 246, 0.05), 0 1px 2px -1px rgba(59, 130, 246, 0.05)',
        'card-hover': '0 10px 25px -5px rgba(59, 130, 246, 0.12), 0 8px 10px -6px rgba(59, 130, 246, 0.08)',
        'modal': '0 20px 30px -10px rgba(15, 23, 42, 0.15), 0 10px 10px -5px rgba(15, 23, 42, 0.04)',
      },
    },
  },
  plugins: [
    // Tailwind 4 name used in a few places: hide the outline but keep it for forced-colors mode.
    ({ addUtilities }) => addUtilities({ '.outline-hidden': { outline: '2px solid transparent', 'outline-offset': '2px' } }),
  ],
};
