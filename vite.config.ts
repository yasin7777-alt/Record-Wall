import { defineConfig } from 'vite'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

// Package every audio track and artwork file into the static site.
const folders = ['audio', 'artwork']
function fileNames() {
  return folders.filter(folder => existsSync(folder)).flatMap(folder =>
    readdirSync(folder, { withFileTypes: true })
      .filter(file => file.isFile() && !file.name.startsWith('.'))
      .map(file => folder + '/' + file.name)
  )
}

export default defineConfig(({ command }) => ({
  base: command === 'build' ? './' : '/Record-Wall/',
  build: {
    rollupOptions: { input: ['index.html', 'add.html'] },
    assetsInlineLimit: 32 * 1024, // Include the two local font subsets for offline use.
  },
  plugins: [{
    name: 'record-wall-folders',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        // Keep the downloadable room self-contained and both pages on the same schema.
        return html
          .replace('<link rel="stylesheet" href="./record-studio.css">',
            () => `<style>${readFileSync('record-studio.css', 'utf8')}</style>`)
          .replace(/<script src="\.\/(record-(?:library|studio)\.js)"><\/script>/g,
            (_, filename) => `<script>${readFileSync(filename, 'utf8')}</script>`)
          .replace('const packaged = null;', () => `const packaged = ${JSON.stringify(fileNames())};`)
      },
    },
    writeBundle(output) {
      const destination = output.dir || 'dist'
      for (const folder of folders) mkdirSync(resolve(destination, folder), { recursive: true })
      for (const file of fileNames()) copyFileSync(file, resolve(destination, file))
    },
  }],
}))
