import { build } from 'vite';

// The installer supplies the selected SDK configuration in a fresh process.
// Local Vite overrides must never send the app to a different database.
await build({ envDir: false, build: { outDir: process.argv[2], emptyOutDir: false } });
