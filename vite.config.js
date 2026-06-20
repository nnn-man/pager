import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset paths make the build work under both
  // https://username.github.io/repo/ and custom domains.
  base: './',
  build: {
    target: 'es2022',
    sourcemap: true
  },
  server: {
    host: '0.0.0.0'
  }
});
