const menuToggle = document.querySelector('.menu-toggle');
const navLinks = document.querySelector('.nav-links');
const navOptions = document.querySelector('.nav-options');
const privateSections = [...document.querySelectorAll('#arsip, #ruang-rahasia')];

function closeMenu() {
  if (!menuToggle || !navLinks) return;
  menuToggle.setAttribute('aria-expanded', 'false');
  menuToggle.setAttribute('aria-label', 'Buka menu');
  navLinks.classList.remove('is-open');
  if (navOptions) navOptions.open = false;
}

menuToggle?.addEventListener('click', () => {
  const isExpanded = menuToggle.getAttribute('aria-expanded') === 'true';
  menuToggle.setAttribute('aria-expanded', String(!isExpanded));
  menuToggle.setAttribute('aria-label', isExpanded ? 'Buka menu' : 'Tutup menu');
  navLinks?.classList.toggle('is-open', !isExpanded);
});

navLinks?.querySelectorAll('a').forEach((link) => {
  link.addEventListener('click', () => {
    const sectionId = link.dataset.privateSection;
    privateSections.forEach((section) => {
      section.hidden = section.id !== sectionId;
    });
    closeMenu();
  });
});

document.querySelector('.brand[href="#beranda"]')?.addEventListener('click', () => {
  privateSections.forEach((section) => { section.hidden = true; });
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeMenu();
});

const year = document.querySelector('#year');
if (year) year.textContent = String(new Date().getFullYear());

const revealElements = document.querySelectorAll('.reveal');
if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver((entries, currentObserver) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        currentObserver.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12 });

  revealElements.forEach((element) => observer.observe(element));
} else {
  revealElements.forEach((element) => element.classList.add('is-visible'));
}

const archiveForm = document.querySelector('#archive-unlock-form');
const archivePin = document.querySelector('#archive-pin');
const archiveStatus = document.querySelector('#archive-status');
const archiveContent = document.querySelector('#archive-content');
const archiveLock = document.querySelector('#archive-lock');
const storyForm = document.querySelector('#story-form');
const storyTitle = document.querySelector('#story-title');
const storyBody = document.querySelector('#story-body');
const storyList = document.querySelector('#story-list');
const photoUploadForm = document.querySelector('#photo-upload-form');
const photoInput = document.querySelector('#private-photo-file');
const photoFileInput = document.querySelector('#private-photo-file-browser');
const photoList = document.querySelector('#private-photo-list');
const photoCount = document.querySelector('#archive-photo-count');
const photoEmpty = document.querySelector('#archive-photo-empty');
const photoCaptionInput = document.querySelector('#photo-caption');
const photoPreview = document.querySelector('#photo-preview');
const photoPreviewImage = document.querySelector('#photo-preview-image');
const photoPreviewCaption = document.querySelector('#photo-preview-caption');
const secretRoomAccessForm = document.querySelector('#secret-room-access-form');
const secretRoomPassword = document.querySelector('#secret-room-password');
const secretRoomStatus = document.querySelector('#secret-room-status');
const secretRoomActiveStatus = document.querySelector('#secret-room-active-status');
const secretRoomContent = document.querySelector('#secret-room-content');
const secretRoomLock = document.querySelector('#secret-room-lock');
const secretRoomStoryForm = document.querySelector('#secret-room-story-form');
const secretRoomStoryTitle = document.querySelector('#secret-room-story-title');
const secretRoomStoryBody = document.querySelector('#secret-room-story-body');
const secretRoomStoryList = document.querySelector('#secret-room-story-list');
const secretRoomPhotoList = document.querySelector('#secret-room-photo-list');
const secretRoomPhotoCount = document.querySelector('#secret-room-photo-count');
const secretRoomPhotoEmpty = document.querySelector('#secret-room-photo-empty');
const secretRoomPhotoForm = document.querySelector('#secret-room-photo-form');
const secretRoomPhotoInput = document.querySelector('#secret-room-photo-file');
const secretRoomPhotoFileInput = document.querySelector('#secret-room-photo-file-browser');
const secretRoomPhotoCaption = document.querySelector('#secret-room-photo-caption');
const secretRoomPhotoPreview = document.querySelector('#secret-room-photo-preview');
const secretRoomPhotoPreviewImage = document.querySelector('#secret-room-photo-preview-image');
const secretRoomPhotoPreviewCaption = document.querySelector('#secret-room-photo-preview-caption');
const archiveUploadStatus = document.createElement('p');
archiveUploadStatus.className = 'archive-status';
archiveUploadStatus.setAttribute('role', 'status');
archiveUploadStatus.setAttribute('aria-live', 'polite');
photoUploadForm?.append(archiveUploadStatus);
const supabaseConfig = window.PORTFOLIO_SUPABASE;
let archiveSession = null;
let secretRoomSession = null;
let photoPreviewUrl = null;
let selectedPhotoFile = null;
let archivePhotos = [];
let secretRoomPhotos = [];
let secretRoomStories = [];
const maxArchivePhotos = 20;

function setArchiveStatus(message, state = 'info') {
  if (archiveStatus) {
    archiveStatus.textContent = message;
    archiveStatus.dataset.state = state;
  }
  archiveUploadStatus.textContent = message;
  archiveUploadStatus.dataset.state = state;
}

function setSecretRoomStatus(message, state = 'info') {
  for (const target of [secretRoomStatus, secretRoomActiveStatus]) {
    if (!target) continue;
    target.textContent = message;
    target.dataset.state = state;
  }
}

function getArchiveConfig() {
  const url = supabaseConfig?.url;
  const anonKey = supabaseConfig?.anonKey;
  if (!url?.startsWith('https://') || url.includes('YOUR_PROJECT') || !anonKey || anonKey.includes('YOUR_SUPABASE')) {
    throw new Error('Arsip belum dikonfigurasi. Pemilik situs perlu menyiapkan project Supabase.');
  }
  return { url: url.replace(/\/$/, ''), anonKey };
}

async function callArchive(action, data = {}, session = archiveSession) {
  const { url, anonKey } = getArchiveConfig();
  const imageUpload = ['upload', 'secret_room_photo_upload'].includes(action) && data.image instanceof Blob;
  const uploadAction = action === 'upload' ? 'upload' : 'secret_room_photo_upload';
  const uploadUrl = imageUpload
    ? `${url}/functions/v1/archive?action=${uploadAction}&caption=${encodeURIComponent(data.caption || '')}`
    : `${url}/functions/v1/archive`;
  let result;
  try {
    result = await fetch(uploadUrl, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${session || anonKey}`,
        'Content-Type': imageUpload ? 'image/jpeg' : 'application/json',
      },
      body: imageUpload ? data.image : JSON.stringify({ action, ...data }),
    });
  } catch {
    throw new Error('Tidak dapat menghubungi arsip. Periksa koneksi internet dan pastikan Edge Function archive sudah di-deploy.');
  }

  let response;
  try {
    response = await result.json();
  } catch {
    throw new Error(`Layanan arsip mengirim respons yang tidak dapat dibaca (HTTP ${result.status}).`);
  }
  if (!result.ok) throw new Error(response.error || `Permintaan arsip gagal (HTTP ${result.status}).`);
  return response;
}

function renderStories(stories, target = storyList, deleteAction = 'delete', refresh = refreshArchive, setStatus = setArchiveStatus, session = archiveSession) {
  if (!target) return;
  target.replaceChildren();
  if (!stories.length) {
    const empty = document.createElement('p');
    empty.className = 'story-empty';
    empty.textContent = 'Belum ada cerita. Tambahkan kenangan pertama di atas.';
    target.append(empty);
    return;
  }

  stories.forEach((story) => {
    const article = document.createElement('article');
    article.className = 'story-entry';
    const title = document.createElement('h5');
    title.textContent = story.title;
    const time = document.createElement('time');
    time.dateTime = story.created_at;
    time.textContent = new Date(story.created_at).toLocaleString('id-ID', { dateStyle: 'medium' });
    const body = document.createElement('p');
    body.textContent = story.body;
    const remove = document.createElement('button');
    remove.className = 'story-delete';
    remove.type = 'button';
    remove.textContent = 'Hapus cerita';
    remove.addEventListener('click', async () => {
      if (!window.confirm(`Hapus cerita “${story.title}”?`)) return;
      try {
        await callArchive(deleteAction, { id: story.id }, session);
        await refresh();
        setStatus('Cerita dihapus.', 'success');
      } catch (error) {
        setStatus(error.message, 'error');
      }
    });
    article.append(title, time, body, remove);
    target.append(article);
  });
}

const archivePhotoUi = {
  list: photoList, count: photoCount, empty: photoEmpty, form: photoUploadForm,
  deleteAction: 'delete_photo', refresh: refreshArchive, status: setArchiveStatus,
  getSession: () => archiveSession, getPhotos: () => archivePhotos, setPhotos: (photos) => { archivePhotos = photos; },
};
const secretRoomPhotoUi = {
  list: secretRoomPhotoList, count: secretRoomPhotoCount, empty: secretRoomPhotoEmpty, form: secretRoomPhotoForm,
  deleteAction: 'secret_room_photo_delete', refresh: refreshSecretRoom, status: setSecretRoomStatus,
  getSession: () => secretRoomSession, getPhotos: () => secretRoomPhotos, setPhotos: (photos) => { secretRoomPhotos = photos; },
};

function renderPhotos(photos, ui = archivePhotoUi) {
  if (!ui.list || !ui.empty || !ui.count || !ui.form) return;
  ui.setPhotos(photos);
  ui.list.replaceChildren();
  ui.count.textContent = `${photos.length}/${maxArchivePhotos}`;
  ui.empty.hidden = photos.length > 0;
  photos.forEach((photo) => {
    const figure = document.createElement('figure');
    figure.className = 'private-photo';
    const image = document.createElement('img');
    image.src = photo.photoUrl;
    image.alt = photo.caption || 'Foto kenangan pribadi';
    image.loading = 'lazy';
    const caption = document.createElement('figcaption');
    caption.textContent = photo.caption || 'Tanpa caption';
    const remove = document.createElement('button');
    remove.className = 'photo-delete';
    remove.type = 'button';
    remove.textContent = 'Hapus foto';
    remove.addEventListener('click', async () => {
      if (!window.confirm('Hapus foto ini dari arsip?')) return;
      remove.disabled = true;
      try {
        await callArchive(ui.deleteAction, { id: photo.id }, ui.getSession());
        await ui.refresh();
        ui.status('Foto dihapus.', 'success');
      } catch (error) {
        ui.status(error.message, 'error');
        remove.disabled = false;
      }
    });
    figure.append(image, caption, remove);
    ui.list.append(figure);
  });

  const isFull = photos.length >= maxArchivePhotos;
  ui.form.dataset.full = String(isFull);
  ui.form.querySelectorAll('input[type="file"], input[name="caption"], button[type="submit"]').forEach((control) => {
    control.disabled = isFull;
  });
}

async function refreshArchive() {
  const result = await callArchive('list');
  renderStories(result.stories);
  renderPhotos(result.photos);
}

async function refreshSecretRoom() {
  const result = await callArchive('secret_room_list', {}, secretRoomSession);
  secretRoomStories = result.stories;
  renderStories(result.stories, secretRoomStoryList, 'secret_room_story_delete', refreshSecretRoom, setSecretRoomStatus, secretRoomSession);
  renderPhotos(result.photos, secretRoomPhotoUi);
}

function clearPhotoPreview() {
  if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
  photoPreviewUrl = null;
  if (photoPreviewImage) photoPreviewImage.removeAttribute('src');
  if (photoPreview) photoPreview.hidden = true;
  if (photoPreviewCaption) photoPreviewCaption.textContent = '';
}

function lockArchive(message = 'Arsip terkunci.') {
  archiveSession = null;
  if (archiveContent) archiveContent.hidden = true;
  photoList?.replaceChildren();
  if (archiveForm) archiveForm.hidden = false;
  if (archivePin) {
    archivePin.value = '';
    archivePin.focus({ preventScroll: true });
  }
  setArchiveStatus(message);
}

async function decodePhoto(file) {
  if ('createImageBitmap' in window) {
    try {
      const bitmap = await createImageBitmap(file);
      return { image: bitmap, release: () => bitmap.close() };
    } catch {
      // Fall back to the browser image decoder for formats it supports.
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await new Promise((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('Format foto ini tidak dapat dibuka di browser. Coba pilih JPG, PNG, atau WebP.'));
      element.src = objectUrl;
    });
    return { image, release: () => URL.revokeObjectURL(objectUrl) };
  } catch (error) {
    URL.revokeObjectURL(objectUrl);
    throw error;
  }
}

function canvasToJpeg(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Browser gagal menyiapkan foto. Coba file JPG atau PNG lain.'));
    }, 'image/jpeg', quality);
  });
}

function isImageFile(file) {
  return file.type.startsWith('image/') || /\.(avif|bmp|gif|heic|heif|jpe?g|png|tiff?|webp)$/i.test(file.name);
}

async function preparePhoto(file) {
  const maxInputSize = 20 * 1024 * 1024;
  const maxOutputSize = 3.5 * 1024 * 1024;
  if (!isImageFile(file)) throw new Error('Pilih file gambar dari perangkat.');
  if (file.size > maxInputSize) throw new Error('Ukuran foto asli maksimal 20 MB.');

  const decoded = await decodePhoto(file);
  try {
    const { image } = decoded;
    const originalWidth = image.width || image.naturalWidth;
    const originalHeight = image.height || image.naturalHeight;
    if (!originalWidth || !originalHeight) throw new Error('Ukuran foto tidak dapat dibaca.');

    let scale = Math.min(1, 1920 / originalWidth, 1920 / originalHeight);
    const canvas = document.createElement('canvas');
    let blob;
    for (let attempt = 0; attempt < 8; attempt++) {
      canvas.width = Math.max(1, Math.round(originalWidth * scale));
      canvas.height = Math.max(1, Math.round(originalHeight * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Browser tidak dapat memproses foto.');
      context.drawImage(image, 0, 0, canvas.width, canvas.height);

      for (let quality = 0.86; quality >= 0.58; quality -= 0.08) {
        blob = await canvasToJpeg(canvas, quality);
        if (blob.size <= maxOutputSize) return blob;
      }
      scale *= 0.82;
    }
    if (blob?.size <= maxOutputSize) return blob;
    throw new Error('Foto masih terlalu besar setelah diperkecil. Pilih foto yang lebih kecil.');
  } finally {
    decoded.release();
  }
}

if (archiveForm && archivePin && archiveStatus && archiveContent && archiveLock && storyForm && storyTitle && storyBody && storyList && photoUploadForm && photoInput && photoFileInput && photoList && photoCount && photoEmpty && photoCaptionInput && photoPreview && photoPreviewImage && photoPreviewCaption) {
  archiveForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    setArchiveStatus('Memeriksa PIN…');
    const submit = archiveForm.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      const result = await callArchive('unlock', { pin: archivePin.value }, null);
      archiveSession = result.session;
      archiveForm.hidden = true;
      archiveContent.hidden = false;
      await refreshArchive();
      setArchiveStatus('Arsip terbuka.', 'success');
    } catch (error) {
      archiveSession = null;
      archiveContent.hidden = true;
      archiveForm.hidden = false;
      archivePin.value = '';
      setArchiveStatus(error.message, 'error');
    } finally {
      submit.disabled = false;
    }
  });

  archiveLock.addEventListener('click', () => lockArchive());

  storyForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const submit = storyForm.querySelector('button[type="submit"]');
    submit.disabled = true;
    setArchiveStatus('Menyimpan cerita…');
    try {
      await callArchive('create', { title: storyTitle.value, body: storyBody.value });
      storyForm.reset();
      await refreshArchive();
      setArchiveStatus('Cerita berhasil disimpan.', 'success');
    } catch (error) {
      setArchiveStatus(error.message, 'error');
    } finally {
      submit.disabled = false;
    }
  });

  const handlePhotoSelection = (event) => {
    clearPhotoPreview();
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) {
      setArchiveStatus('Belum ada foto yang dipilih.', 'info');
      return;
    }
    if (!isImageFile(file)) {
      selectedPhotoFile = null;
      setArchiveStatus('File yang dipilih bukan gambar.', 'error');
      photoInput.value = '';
      photoFileInput.value = '';
      return;
    }
    selectedPhotoFile = file;
    if (input === photoInput) photoFileInput.value = '';
    else photoInput.value = '';
    photoPreviewUrl = URL.createObjectURL(file);
    photoPreviewImage.src = photoPreviewUrl;
    photoPreviewCaption.textContent = `${file.name} · ${(file.size / (1024 * 1024)).toFixed(1)} MB sebelum dikompres${photoCaptionInput.value.trim() ? ` · ${photoCaptionInput.value.trim()}` : ''}`;
    photoPreview.hidden = false;
    setArchiveStatus('Foto siap. Foto akan diperkecil dan diubah ke JPG sebelum diunggah.');
  };
  photoInput.addEventListener('change', handlePhotoSelection);
  photoFileInput.addEventListener('change', handlePhotoSelection);
  photoCaptionInput.addEventListener('input', () => {
    if (!selectedPhotoFile) return;
    const caption = photoCaptionInput.value.trim();
    photoPreviewCaption.textContent = `${selectedPhotoFile.name} · ${(selectedPhotoFile.size / (1024 * 1024)).toFixed(1)} MB sebelum dikompres${caption ? ` · ${caption}` : ''}`;
  });

  photoUploadForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const file = selectedPhotoFile;
    if (!file) {
      setArchiveStatus('Pilih foto dari perangkat terlebih dahulu.', 'error');
      return;
    }

    const submit = photoUploadForm.querySelector('button[type="submit"]');
    submit.disabled = true;
    setArchiveStatus('Menyiapkan foto untuk diunggah…');
    try {
      const compressedPhoto = await preparePhoto(file);
      setArchiveStatus(`Mengunggah foto privat (${(compressedPhoto.size / (1024 * 1024)).toFixed(1)} MB)…`);
      const uploadResult = await callArchive('upload', { image: compressedPhoto, caption: photoCaptionInput.value.trim() });
      photoUploadForm.reset();
      selectedPhotoFile = null;
      clearPhotoPreview();
      if (uploadResult.photo) {
        const existing = archivePhotos.filter((photo) => photo.id !== uploadResult.photo.id);
        renderPhotos([uploadResult.photo, ...existing]);
        setArchiveStatus('Foto berhasil disimpan secara privat.', 'success');
      } else {
        await refreshArchive();
        setArchiveStatus('Foto berhasil disimpan secara privat.', 'success');
      }
    } catch (error) {
      setArchiveStatus(error.message || 'Unggah foto gagal.', 'error');
    } finally {
      submit.disabled = false;
    }
  });
}

if (secretRoomAccessForm && secretRoomPassword && secretRoomStatus && secretRoomContent && secretRoomLock
  && secretRoomStoryForm && secretRoomStoryTitle && secretRoomStoryBody && secretRoomStoryList
  && secretRoomPhotoList && secretRoomPhotoCount && secretRoomPhotoEmpty && secretRoomPhotoForm
  && secretRoomPhotoInput && secretRoomPhotoFileInput && secretRoomPhotoCaption
  && secretRoomPhotoPreview && secretRoomPhotoPreviewImage && secretRoomPhotoPreviewCaption) {
  secretRoomAccessForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const mode = event.submitter?.value === 'create' ? 'create' : 'unlock';
    const password = secretRoomPassword.value.trim();
    const buttons = secretRoomAccessForm.querySelectorAll('button[type="submit"]');
    buttons.forEach((button) => { button.disabled = true; });
    setSecretRoomStatus(mode === 'create' ? 'Membuat ruang rahasia…' : 'Mencari ruang…');

    try {
      const result = await callArchive(`secret_room_${mode}`, { password }, null);
      secretRoomSession = result.session;
      await refreshSecretRoom();
      secretRoomAccessForm.hidden = true;
      secretRoomContent.hidden = false;
      secretRoomPassword.value = '';
      setSecretRoomStatus(
        mode === 'create'
          ? 'Ruang berhasil dibuat. Simpan dan bagikan sandi ini; sandi tidak dapat dipulihkan.'
          : 'Ruang rahasia terbuka.',
        'success',
      );
    } catch (error) {
      secretRoomSession = null;
      secretRoomContent.hidden = true;
      secretRoomAccessForm.hidden = false;
      setSecretRoomStatus(error.message || 'Ruang rahasia gagal dibuka.', 'error');
    } finally {
      buttons.forEach((button) => { button.disabled = false; });
    }
  });

  secretRoomLock.addEventListener('click', () => {
    secretRoomSession = null;
    secretRoomPhotos = [];
    secretRoomStories = [];
    secretRoomStoryList.replaceChildren();
    secretRoomPhotoList.replaceChildren();
    secretRoomPhotoForm.reset();
    selectedRoomPhoto = null;
    clearRoomPhotoPreview();
    secretRoomContent.hidden = true;
    secretRoomAccessForm.hidden = false;
    secretRoomPassword.value = '';
    setSecretRoomStatus('Ruang terkunci. Masukkan sandi untuk membukanya.');
  });

  secretRoomStoryForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const submit = secretRoomStoryForm.querySelector('button[type="submit"]');
    submit.disabled = true;
    setSecretRoomStatus('Menyimpan cerita…');
    try {
      const result = await callArchive(
        'secret_room_story_create',
        { title: secretRoomStoryTitle.value, body: secretRoomStoryBody.value },
        secretRoomSession,
      );
      secretRoomStoryForm.reset();
      secretRoomStories = [result.story, ...secretRoomStories];
      renderStories(secretRoomStories, secretRoomStoryList, 'secret_room_story_delete', refreshSecretRoom, setSecretRoomStatus, secretRoomSession);
      setSecretRoomStatus('Cerita berhasil disimpan.', 'success');
    } catch (error) {
      setSecretRoomStatus(error.message, 'error');
    } finally {
      submit.disabled = false;
    }
  });

  let selectedRoomPhoto = null;
  let roomPhotoPreviewUrl = null;
  const clearRoomPhotoPreview = () => {
    if (roomPhotoPreviewUrl) URL.revokeObjectURL(roomPhotoPreviewUrl);
    roomPhotoPreviewUrl = null;
    secretRoomPhotoPreviewImage.removeAttribute('src');
    secretRoomPhotoPreview.hidden = true;
    secretRoomPhotoPreviewCaption.textContent = '';
  };
  const handleRoomPhotoSelection = (event) => {
    clearRoomPhotoPreview();
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) {
      setSecretRoomStatus('Belum ada foto yang dipilih.');
      return;
    }
    if (!isImageFile(file)) {
      selectedRoomPhoto = null;
      secretRoomPhotoInput.value = '';
      secretRoomPhotoFileInput.value = '';
      setSecretRoomStatus('File yang dipilih bukan gambar.', 'error');
      return;
    }
    selectedRoomPhoto = file;
    if (input === secretRoomPhotoInput) secretRoomPhotoFileInput.value = '';
    else secretRoomPhotoInput.value = '';
    roomPhotoPreviewUrl = URL.createObjectURL(file);
    secretRoomPhotoPreviewImage.src = roomPhotoPreviewUrl;
    secretRoomPhotoPreviewCaption.textContent = `${file.name} · ${(file.size / (1024 * 1024)).toFixed(1)} MB sebelum dikompres`;
    secretRoomPhotoPreview.hidden = false;
    setSecretRoomStatus('Foto siap. Foto akan diperkecil sebelum diunggah.');
  };
  secretRoomPhotoInput.addEventListener('change', handleRoomPhotoSelection);
  secretRoomPhotoFileInput.addEventListener('change', handleRoomPhotoSelection);
  secretRoomPhotoCaption.addEventListener('input', () => {
    if (!selectedRoomPhoto) return;
    const caption = secretRoomPhotoCaption.value.trim();
    secretRoomPhotoPreviewCaption.textContent = `${selectedRoomPhoto.name} · ${(selectedRoomPhoto.size / (1024 * 1024)).toFixed(1)} MB sebelum dikompres${caption ? ` · ${caption}` : ''}`;
  });

  secretRoomPhotoForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!selectedRoomPhoto) {
      setSecretRoomStatus('Pilih foto dari perangkat terlebih dahulu.', 'error');
      return;
    }
    const submit = secretRoomPhotoForm.querySelector('button[type="submit"]');
    submit.disabled = true;
    setSecretRoomStatus('Menyiapkan foto untuk diunggah…');
    try {
      const compressedPhoto = await preparePhoto(selectedRoomPhoto);
      setSecretRoomStatus(`Mengunggah foto (${(compressedPhoto.size / (1024 * 1024)).toFixed(1)} MB)…`);
      const result = await callArchive(
        'secret_room_photo_upload',
        { image: compressedPhoto, caption: secretRoomPhotoCaption.value.trim() },
        secretRoomSession,
      );
      secretRoomPhotoForm.reset();
      selectedRoomPhoto = null;
      clearRoomPhotoPreview();
      if (result.photo) {
        renderPhotos([result.photo, ...secretRoomPhotos.filter((photo) => photo.id !== result.photo.id)], secretRoomPhotoUi);
      } else {
        await refreshSecretRoom();
      }
      setSecretRoomStatus('Foto berhasil disimpan di ruang ini.', 'success');
    } catch (error) {
      setSecretRoomStatus(error.message || 'Unggah foto gagal.', 'error');
    } finally {
      submit.disabled = false;
    }
  });
}
