/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: {
          bg: '#F8F7F4',
          dot: '#D4D0C8',
        },
        brand: {
          50: '#F0F7F4',
          100: '#D9EDE3',
          200: '#B5DCC9',
          300: '#84C4A6',
          400: '#52A67E',
          500: '#358764',
          600: '#276C50',
          700: '#215741',
          800: '#1D4636',
          900: '#193A2E',
        },
        coral: {
          400: '#F08C6A',
          500: '#E8714D',
          600: '#D4572F',
        },
        slate: {
          750: '#293548',
        },
      },
      fontFamily: {
        sans: ['"DM Sans"', 'system-ui', 'sans-serif'],
        display: ['"Fraunces"', 'serif'],
      },
      boxShadow: {
        card: '0 1px 3px rgba(0,0,0,0.06), 0 1px 2px rgba(0,0,0,0.04)',
        'card-hover': '0 4px 12px rgba(0,0,0,0.08), 0 2px 4px rgba(0,0,0,0.04)',
        panel: '0 0 24px rgba(0,0,0,0.08)',
      },
    },
  },
  plugins: [],
};
