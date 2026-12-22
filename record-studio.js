(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const form = $('recordForm'), title = $('trackTitle'), artist = $('trackArtist');
  const sample = $('sample'), seek = $('position'), canvas = $('artwork');
  const edit = new URLSearchParams(location.search).get('edit');
  const draft = {id:null, number:0, color:'#21786c', audio:null, cover:null};
  const pending = {audio:false, cover:false};
  const attempts = {audio:0, cover:0};
  let audioURL, coverURL, automaticTitle = '', automaticArtist = '';
  let saving = false;
  const size = file => (file.size / 1048576).toLocaleString('ru', {maximumFractionDigits:2}) + ' МБ';
  const clock = secs => `${Math.floor(secs / 60)}:${String(Math.floor(secs % 60)).padStart(2,'0')}`;
  const code = () => 'RW / ' + String(draft.number).padStart(3, '0');

  // The house sleeve is drawn locally. A visitor's own artwork always takes priority.
  function printSleeve() {
    const ctx = canvas.getContext('2d');
    const tone = draft.color;
    const paper = '#f6efda', ink = '#1c201f';
    ctx.fillStyle = paper; ctx.fillRect(0,0,1000,1000);
    ctx.fillStyle = ink;
    function typeset(text, weight, px, x, y, width) {
      ctx.font = `${weight} ${px}px Manrope, sans-serif`;
      const scale = Math.min(1, width/Math.max(1,ctx.measureText(text).width));
      ctx.font = `${weight} ${Math.floor(px*scale)}px Manrope, sans-serif`;
      ctx.fillText(text,x,y,width);
    }
    const name = title.value.trim() || 'Record Wall';
    const by = artist.value.trim() || 'Личная коллекция';
    typeset(name, 800, 113, 66, 151, 785);
    typeset(by, 600, 44, 72, 226, 825);
    ctx.strokeStyle = ink; ctx.lineWidth = 4;
    for (const x of [876,905]) {
      ctx.beginPath(); ctx.arc(x,94,31,0,Math.PI*2); ctx.stroke();
    }
    ctx.fillStyle = '#f1653d';
    ctx.beginPath(); ctx.arc(680,506,188,0,Math.PI*2); ctx.fill();
    function wave(offset) {
      ctx.beginPath(); ctx.moveTo(0,466 + offset);
      ctx.bezierCurveTo(270,230 + offset*1.23,344,805 + offset*.36,665,657 + offset*.63);
      ctx.bezierCurveTo(849,577 + offset*.75,874,366 + offset*1.1,1000,345 + offset*1.06);
    }
    wave(0); ctx.lineTo(1000,1000); ctx.lineTo(0,1000); ctx.fillStyle = tone; ctx.fill();
    ctx.strokeStyle = paper; ctx.lineWidth = 4.5;
    for (let i=1;i<=23;i++) { wave(i*20); ctx.stroke(); }
    ctx.fillStyle = paper; ctx.fillRect(0,918,1000,82);
    ctx.fillStyle = ink; ctx.font = 'bold 29px monospace';
    ctx.fillText(code(),72,970); ctx.fillText('STEREO',820,970);
  }

  function updateProof() {
    const name = title.value.trim(), by = artist.value.trim();
    $('nowTitle').textContent = name || 'Предпрослушивание';
    $('nowArtist').textContent = by;
    $('edgeTitle').textContent = [name || 'Record Wall', by, code()].filter(Boolean).join('   /   ');
    if (!draft.cover) printSleeve();
  }
  function automaticCover() {
    printSleeve();
    // Only the fixed-size house design is encoded here. Async canvas encoding can
    // wait several seconds for idle frames; original user files are never recoded.
    const encoded = canvas.toDataURL('image/png').split(',')[1];
    if (!encoded) throw new Error('Не удалось подготовить обложку.');
    const bytes = Uint8Array.fromBase64 ? Uint8Array.fromBase64(encoded)
      : Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
    return new File([bytes], code().replace(' / ', '-') + '.png', {type:'image/png'});
  }
  function error(field, message = '') {
    $(field + 'Error').textContent = message;
    const input = field === 'title' ? title : $(field+'File');
    if (input) input.setAttribute('aria-invalid', String(Boolean(message)));
  }
  function busy() {
    const checking = pending.audio || pending.cover;
    form.setAttribute('aria-busy', String(checking || saving));
    $('saveRecord').disabled = checking || saving;
    $('saveText').textContent = saving ? 'Сохраняем…' : checking ? 'Проверяем файл…' :
      draft.id ? 'Сохранить изменения' : 'Добавить на полку';
  }

  function checkSize(file) {
    if (file.size > RecordLibrary.maxBytes) throw new Error('Файл больше 25 МБ. Выберите файл меньшего размера.');
    if (!file.size) throw new Error('Файл пуст. Выберите другой.');
  }
  // Check the actual container signature, not just the filename. MP3 uses Layer III frames;
  // M4A uses an ISO-BMFF ftyp box. The browser then validates that it can read the audio stream.
  async function hasMp3Frame(file) {
    const header = new Uint8Array(await file.slice(0,12).arrayBuffer());
    const signature = String.fromCharCode(...header);
    if (/^(RIFF|OggS|fLaC)/.test(signature)) return false;
    if (signature.slice(4,8) === 'ftyp') return false;
    let start = 0;
    if (signature.startsWith('ID3')) {
      const length = header.slice(6,10).reduce((total,b) => total * 128 + (b & 127), 0);
      start = 10 + length;
    }
    const bytes = new Uint8Array(await file.slice(start,start+8192).arrayBuffer());
    for (let i=0; i+3<bytes.length; i++) {
      if (bytes[i] !== 0xff || (bytes[i+1] & 0xe6) !== 0xe2) continue;
      if ((bytes[i+1] & 0x18) === 8 || (bytes[i+2] & 0xf0) === 0xf0 || (bytes[i+2] & 12) === 12) continue;
      return true;
    }
    return false;
  }
  function durationOf(url) {
    return new Promise((resolve,reject) => {
      const probe = new Audio();
      const timer = setTimeout(finish, 12000);
      function finish() {
        clearTimeout(timer);
        const seconds = probe.duration;
        probe.onloadedmetadata = probe.onerror = null;
        probe.removeAttribute('src'); probe.load();
        if (Number.isFinite(seconds) && seconds>0) resolve(seconds);
        else reject(new Error('Не удалось прочитать MP3. Выберите другой файл.'));
      }
      probe.preload = 'metadata'; probe.onerror = probe.onloadedmetadata = finish; probe.src = url;
    });
  }
  async function validateAudio(file, url) {
    const ext = file.name.toLowerCase().match(/\.(mp3|m4a|mp4a)$/)?.[1];
    if (!ext) throw new Error('Поддерживаются только MP3 и M4A.');
    if (ext === 'mp3' && !(await hasMp3Frame(file))) {
      throw new Error('Файл с расширением MP3 не похож на MP3. Выберите корректный файл.');
    }
    if (ext === 'm4a') {
      const header = new Uint8Array(await file.slice(0,12).arrayBuffer());
      if (String.fromCharCode(...header.slice(4,8)) !== 'ftyp') {
        throw new Error('Файл M4A имеет неверный формат. Выберите корректный файл.');
      }
    }
    return durationOf(url);
  }
  async function validateCover(file, url) {
    const bytes = new Uint8Array(await file.slice(0,12).arrayBuffer());
    const magic = String.fromCharCode(...bytes);
    if (!/\.(jpe?g|png|webp)$/i.test(file.name) ||
        !(magic.startsWith('\xff\xd8\xff') || magic.startsWith('\x89PNG\r\n\x1a\n') ||
          (magic.startsWith('RIFF') && magic.endsWith('WEBP')))) {
      throw new Error('Выберите изображение JPG, PNG или WebP.');
    }
    const image = new Image(); image.src = url;
    try { await image.decode(); } catch { throw new Error('Не удалось открыть изображение. Выберите другое.'); }
  }

  function resetAudio() {
    sample.pause(); sample.removeAttribute('src'); sample.load();
    if (audioURL) URL.revokeObjectURL(audioURL);
    audioURL = null; draft.audio = null;
    $('audioDrop').classList.remove('ready');
    $('audioName').textContent = 'Выбрать MP3 или M4A';
    $('audioInfo').textContent = 'Или перетащите файл сюда · до 25 МБ';
    $('listen').disabled = seek.disabled = true;
    seek.value = 0; seek.style.setProperty('--percent','0%'); $('time').textContent = '0:00';
    document.body.dataset.playing = 'false';
  }
  function applyAudio(file, url, seconds) {
    audioURL = url; draft.audio = file;
    if (!draft.id) {
      const parts = file.name.replace(/\.(mp3|m4a|mp4a)$/i, '').split(/\s+[-–—]\s+/);
      const by = parts.length > 1 ? parts.shift().trim() : '';
      const name = parts.join(' - ').trim();
      if (!title.value.trim() || title.value === automaticTitle) title.value = automaticTitle = name.slice(0,title.maxLength);
      if (!artist.value.trim() || artist.value === automaticArtist) artist.value = automaticArtist = by.slice(0,artist.maxLength);
    }
    if (title.value.trim()) error('title');
    $('audioDrop').classList.add('ready');
    $('audioName').textContent = file.name;
    $('audioInfo').textContent = `${/\.(m4a|mp4a)$/i.test(file.name) ? 'M4A' : 'MP3'} · ${size(file)} · ${clock(seconds)} · Заменить`;
    sample.src = url; seek.max = seconds;
    $('listen').disabled = seek.disabled = false; $('time').textContent = clock(seconds);
  }
  function applyCover(file = null, url = null) {
    if (coverURL) URL.revokeObjectURL(coverURL);
    coverURL = url; draft.cover = file;
    for (const image of [$('thumbnail'), $('artworkImage'), $('discArt')]) {
      if (file) image.src = url;
      else image.removeAttribute('src');
      image.hidden = !file;
    }
    canvas.hidden = Boolean(file);
    $('clearArt').hidden = !file;
    $('coverName').textContent = file ? file.name : 'Своя обложка';
    $('coverInfo').textContent = file ? `${size(file)} · Изображение` : 'JPG, PNG, WebP · до 25 МБ';
    $('chooseArt').textContent = file ? 'Заменить' : 'Выбрать';
  }
  async function choose(kind, files) {
    if (saving || !files.length) return;
    const file = files[0], current = ++attempts[kind];
    error(kind); error('form');
    pending[kind] = true; busy();
    if (kind === 'audio') resetAudio();
    let url;
    try {
      if (files.length !== 1) throw new Error('Выберите один файл.');
      checkSize(file);
      url = URL.createObjectURL(file);
      if (kind === 'audio') {
        const seconds = await validateAudio(file, url);
        if (current !== attempts[kind]) return;
        applyAudio(file, url, seconds);
      } else {
        await validateCover(file, url);
        if (current !== attempts[kind]) return;
        applyCover(file, url);
      }
      url = null; // The player or cover now owns this object URL.
    } catch (failure) {
      if (current !== attempts[kind]) return;
      error(kind, failure.message);
      if (kind === 'cover') $('clearArt').hidden = false;
    } finally {
      if (url) URL.revokeObjectURL(url);
      if (current === attempts[kind]) { pending[kind] = false; busy(); updateProof(); }
    }
  }
  function dropTarget(target, kind) {
    target.addEventListener('dragover', event => { event.preventDefault(); target.classList.add('over'); });
    target.addEventListener('dragleave', () => target.classList.remove('over'));
    target.addEventListener('drop', event => {
      event.preventDefault(); target.classList.remove('over');
      if (!$('fields').disabled) choose(kind, event.dataTransfer.files);
    });
  }
  for (const kind of ['audio','cover']) {
    const input = $(kind+'File');
    input.addEventListener('change', () => {
      const files = Array.from(input.files); input.value = '';
      choose(kind, files);
    });
    dropTarget($(kind+'Drop'), kind);
  }
  for (const event of ['dragover','drop']) window.addEventListener(event, e => e.preventDefault());
  dropTarget($('artPicker'), 'cover');
  $('artPicker').addEventListener('click', () => $('coverFile').click());
  $('clearArt').addEventListener('click', () => {
    attempts.cover++; pending.cover = false; error('cover'); applyCover(); busy(); updateProof();
  });
  title.addEventListener('input', () => { error('title'); updateProof(); });
  artist.addEventListener('input', updateProof);

  function playing(active) {
    document.body.dataset.playing = String(active);
    $('listen').setAttribute('aria-label', active ? 'Пауза' : 'Прослушать');
  }
  $('listen').addEventListener('click', async () => {
    if (!sample.paused) { sample.pause(); return; }
    try { await sample.play(); } catch (reason) {
      if (reason.name !== 'AbortError') error('form', 'Браузер не смог воспроизвести файл.');
    }
  });
  sample.addEventListener('playing', () => playing(true));
  for (const event of ['pause','ended','waiting']) sample.addEventListener(event, () => playing(false));
  sample.addEventListener('timeupdate', () => {
    if (!draft.audio || !Number.isFinite(sample.duration)) return;
    seek.value = sample.currentTime;
    seek.style.setProperty('--percent', 100 * sample.currentTime / sample.duration + '%');
    $('time').textContent = clock(sample.currentTime || sample.duration);
  });
  seek.addEventListener('input', () => { if (sample.readyState >= 1) sample.currentTime = Number(seek.value); });

  function lock(active) {
    saving = active;
    $('fields').disabled = $('artPicker').disabled = $('removeRecord').disabled = active;
    if (active) sample.pause();
    busy();
  }
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (saving || pending.audio || pending.cover || $('fields').disabled) return;
    if (!draft.audio) {
      if (!$('audioError').textContent) error('audio','Выберите MP3 или M4A до 25 МБ.');
      $('audioFile').focus(); return;
    }
    if (!title.value.trim()) { error('title','Укажите название песни.'); title.focus(); return; }
    if ($('coverError').textContent) { $('coverFile').focus(); return; }
    lock(true); error('form');
    try {
      const id = await RecordLibrary.save({
        id:draft.id, title:title.value.trim(), artist:artist.value.trim(), audio:draft.audio,
        cover:draft.cover || automaticCover(), automatic:!draft.cover
      });
      location.replace(`./index.html#${draft.id ? 'updated' : 'added'}-${id}`);
    } catch (failure) {
      error('form', failure.name === 'QuotaExceededError'
        ? 'В браузере не хватает места. Уберите ненужные пластинки и повторите попытку.'
        : 'Не удалось сохранить пластинку. Проверьте, разрешено ли сайту хранить данные, и повторите попытку.');
      lock(false);
    }
  });

  const confirmRemove = $('confirmRemove');
  $('removeRecord').addEventListener('click', () => {
    confirmRemove.returnValue = 'cancel';
    $('removeExplanation').textContent = `«${title.value.trim()}» и её обложка будут удалены из этого браузера. Исходные файлы останутся на устройстве.`;
    confirmRemove.showModal();
  });
  confirmRemove.addEventListener('close', async () => {
    if (confirmRemove.returnValue !== 'remove' || !draft.id || saving) return;
    lock(true);
    try { await RecordLibrary.remove(draft.id); location.replace('./index.html'); }
    catch { error('form','Не удалось удалить запись. Повторите попытку.'); lock(false); }
  });
  async function init() {
    let record;
    try {
      if (edit !== null) {
        const records = await RecordLibrary.list();
        const index = records.findIndex(item => item.id === Number(edit));
        if (index < 0) { error('form','В этом браузере такой пластинки нет. Вернитесь в комнату.'); return; }
        record = records[index];
        draft.id = record.id; draft.color = record.color;
        draft.number = RecordLibrary.originalColors.length + index + 1;
        title.value = record.title; artist.value = record.artist;
        $('heading').textContent = 'Моя пластинка'; document.title = 'Моя пластинка · Record Wall';
        $('removeRecord').hidden = false;
      } else Object.assign(draft, await RecordLibrary.preview());
    } catch {
      error('form', 'Личная коллекция недоступна. Откройте сайт в обычном окне браузера и разрешите хранение данных.');
      return;
    }
    document.documentElement.style.setProperty('--stock', draft.color);
    const [r,g,b] = draft.color.slice(1).match(/../g).map(hex => parseInt(hex,16));
    document.documentElement.style.setProperty('--edge-ink', .299*r+.587*g+.114*b>150 ? '#161616' : '#fff');
    $('catalogue').textContent = code(); updateProof();
    document.fonts.ready.then(updateProof);
    if (record) {
      if (!record.automatic) applyCover(record.cover, URL.createObjectURL(record.cover));
      await choose('audio', [record.audio]);
    }
    lock(false);
  }
  window.addEventListener('pagehide', event => {
    sample.pause();
    if (!event.persisted) {
      if (audioURL) URL.revokeObjectURL(audioURL);
      if (coverURL) URL.revokeObjectURL(coverURL);
    }
  });
  init();
})();
