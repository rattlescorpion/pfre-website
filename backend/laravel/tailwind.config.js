/** @type {import('tailwindcss').Config} */
export default {
    content: [
        './resources/**/*.blade.php',
        './resources/**/*.js',
        './resources/**/*.vue',
    ],
    darkMode: 'class',   // to work with the Alpine dark mode toggle
    theme: {
        extend: {
            fontFamily: {
                sans: ['Montserrat', 'Inter', 'system-ui', 'sans-serif'],
            },
            colors: {
                primary: {
                    50: '#eef4ff',
                    100: '#dce8ff',
                    200: '#b8d0ff',
                    300: '#8bb1ff',
                    400: '#4d82ea',
                    500: '#1155cc',
                    600: '#0d47a1',
                    700: '#0b3b88',
                    800: '#082f6b',
                    900: '#061f45',
                },
                accent: {
                    50: '#fff7ed',
                    100: '#ffedd5',
                    200: '#fed7aa',
                    300: '#fdba74',
                    400: '#fb923c',
                    500: '#f97316',
                    600: '#ea580c',
                    700: '#c2410c',
                    800: '#9a3412',
                    900: '#7c2d12',
                },
            },
        },
    },
    plugins: [],
};