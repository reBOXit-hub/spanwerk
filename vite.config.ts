import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relativer Pfad: So läuft der fertige Build auf GitHub Pages
  // unter jedem Repo-Namen (z. B. https://name.github.io/spanwerk/).
  base: './',
  build: {
    // Phaser ist groß; die Warnung ab 500 kB wäre hier nur Lärm.
    chunkSizeWarningLimit: 2000,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
