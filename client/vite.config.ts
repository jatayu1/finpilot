import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5176,        // FinPilot frontend — my other project uses 5173/5174
    strictPort: true,  // fail loudly if 5176 is taken, instead of silently picking another port
  },
})
