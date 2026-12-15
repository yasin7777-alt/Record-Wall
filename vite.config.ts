import { defineConfig } from 'vite'
import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'

// Packaging only. The app itself runs directly from index.html, without Vite.
const folders = ['audio', 'artwork']
function fileNames() {
  return folders.filter(folder => existsSync(folder)).flatMap(folder => readdirSync(folder, { withFileTypes: true })
    .filter(f => f.isFile() && /^0[1-7]-[a-z0-9-]+\.[a-z0-9]+$/i.test(f.name))
    .map(f => folder + '/' + f.name))
}

export default defineConfig({
  base: '/Record-Wall/',
  plugins: [{
    name: 'record-wall-folders',
    transformIndexHtml(html) {
      return html.replace('const packaged = null;', `const packaged = ${JSON.stringify(fileNames())};`)
    },
    writeBundle(output) {
      const destination = output.dir || 'dist'
      for (const folder of folders) mkdirSync(resolve(destination, folder), { recursive: true })
      for (const file of fileNames()) copyFileSync(file, resolve(destination, file))
    },
  }],
})
