export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['Fraunces', 'Georgia', 'serif'],
      },
      colors: {
        cream: '#FAF7F2',
        surface: '#FFFFFF',
        ink: '#17201C',
        muted: '#5D6661',
        maple: {
          50: '#FDF3EF',
          100: '#FBE3DA',
          500: '#C44D27',
          600: '#A93E1C',
          700: '#8A3014',
        },
        pine: {
          50: '#EEF6F2',
          100: '#D4EAE0',
          600: '#1D6347',
          700: '#154D37',
        },
      },
    },
  },
  plugins: [],
};
