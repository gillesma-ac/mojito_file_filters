import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    plugins: [vue()],
    build: {
        outDir: 'build',
        rollupOptions: { output: { assetFileNames: 'css/[name][extname]' } },
        lib: {
            entry: 'src/init.ts',
            name: 'MojitoFileFilters',
            formats: ['iife'],
            fileName: () => 'js/mojito_file_filters-init.js',
            cssFileName: 'mojito_file_filters',
        },
    },
})
