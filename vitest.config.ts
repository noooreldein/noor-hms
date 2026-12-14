import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // fails the run when no database is reachable, so a green suite always
    // means the database rules were exercised (see the file for the opt-out)
    setupFiles: ['src/lib/__tests__/db-gate.ts'],
  },
  // the app uses React's automatic JSX runtime; a screen test that renders a component
  // in node needs the same transform, or every .tsx compiles to React.createElement
  esbuild: { jsx: 'automatic' },
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
});
