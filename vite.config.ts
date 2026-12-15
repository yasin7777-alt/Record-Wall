import { defineConfig } from 'vite'
import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs'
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
