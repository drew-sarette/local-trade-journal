/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// `base: './'` makes the built site work from any sub-path,
// e.g. https://<user>.github.io/offline-trade-journal/ on GitHub Pages.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    rolldownOptions: {
      output: {
        // Libraries (React, the router, Dexie, …) in a file of their own: they rarely change,
        // so after an app update the browser keeps its cached copy and downloads only the app code.
        codeSplitting: { groups: [{ name: 'vendor', test: /node_modules/ }] },
      },
    },
  },
  test: {
    environment: 'node',
  },
});
