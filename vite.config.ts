import { defineConfig } from 'vite';
// base relativa: la app funciona tanto en la raiz como en una subcarpeta (GitHub Pages: usuario.github.io/repo/)
export default defineConfig({ base: './' });
