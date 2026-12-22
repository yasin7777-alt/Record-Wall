// Shared by the room and the pressing page. Store files, never temporary blob URLs.
const RecordLibrary = (() => {
  'use strict';
  const originalColors = Object.freeze([
    '#b88b45', '#263b61', '#78818b', '#8b3038', '#303b67', '#d6b8a1', '#bd7545'
  ]);
  const palette = [
    '#21786c', '#8561b5', '#edb543', '#4366ba', '#c95172', '#879836',
    '#67b8cc', '#aa602c', '#d9a8d1', '#383534', '#bfdfaf', '#e06447'
  ];
  const maxBytes = 25 * 1024 * 1024;

  function nextColor(colors) {
    const used = new Set([...originalColors, ...colors]);
    for (const color of palette) if (!used.has(color)) return color;
    // An odd stride visits every RGB value before repeating. Skip occupied swatches.
    for (let n = 1; n <= 0x1000000; n++) {
      const rgb = (n * 0x9e3779) & 0xffffff;
      const color = '#' + rgb.toString(16).padStart(6, '0');
      if (!used.has(color)) return color;
    }
    throw new Error('Нет свободных цветов.');
  }

  function openLibrary() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('record-wall-library', 1);
      request.onupgradeneeded = () => {
        const store = request.result.createObjectStore('records', {keyPath:'id', autoIncrement:true});
        store.createIndex('color', 'color', {unique:true});
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function transaction(mode, operation) {
    const db = await openLibrary();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction('records', mode);
        let result;
        tx.oncomplete = () => resolve(result);
        tx.onabort = () => reject(tx.error || new Error('Запись не завершена.'));
        operation(tx.objectStore('records'), value => { result = value; });
      });
    } finally {
      db.close();
    }
  }

  function read(request, done) {
    request.onsuccess = () => done(request.result);
  }
  // getAllKeys on an IDBIndex would return record IDs. A key cursor exposes the
  // indexed colors without reading the audio or artwork into the form.
  function readColors(store, done) {
    const colors = [];
    read(store.index('color').openKeyCursor(), cursor => {
      if (!cursor) { done(colors); return; }
      colors.push(cursor.key);
      cursor.continue();
    });
  }
  const list = () => transaction('readonly', (store, done) => read(store.getAll(), done));
  const remove = id => transaction('readwrite', (store, done) => read(store.delete(id), done));
  async function preview() {
    const colors = await transaction('readonly', readColors);
    return {number:originalColors.length + colors.length + 1, color:nextColor(colors)};
  }

  function save({id, title, artist, audio, cover, automatic}) {
    if (!title.trim() || !/\.(mp3|m4a|mp4a)$/i.test(audio.name) || !audio.size || !cover.size ||
        audio.size > maxBytes || cover.size > maxBytes) throw new Error('Проверьте название и файлы.');
    const fields = {title, artist, audio, cover, automatic};
    return transaction('readwrite', (store, done) => {
      if (id) {
        read(store.get(id), current => {
          if (!current) { store.transaction.abort(); return; }
          read(store.put({...current, ...fields}), done);
        });
        return;
      }
      // Another tab may have saved a record since we showed the preview.
      readColors(store, colors => {
        const color = nextColor(colors);
        read(store.add({...fields, color}), done);
      });
    });
  }

  return Object.freeze({originalColors, maxBytes, list, preview, save, remove});
})();
