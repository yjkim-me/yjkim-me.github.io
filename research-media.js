// Set data-media-src on a .study-media element to enable its preview.
document.querySelectorAll('.study-media[data-media-src]').forEach((slot) => {
  const source = slot.dataset.mediaSrc.trim();
  if (!source) return;

  const isVideo = /\.(mp4|webm)(?:[?#]|$)/i.test(source);
  const media = document.createElement(isVideo ? 'video' : 'img');
  const placeholder = slot.querySelector('.study-media-placeholder');
  const description = slot.dataset.mediaAlt || 'Research preview';
  media.hidden = true;

  if (isVideo) {
    media.controls = true;
    media.playsInline = true;
    media.preload = 'metadata';
    media.setAttribute('aria-label', description);
  } else {
    media.alt = description;
  }

  media.addEventListener(isVideo ? 'loadedmetadata' : 'load', () => {
    media.hidden = false;
    if (placeholder) placeholder.hidden = true;
  }, { once: true });
  media.addEventListener('error', () => {
    media.remove();
    if (placeholder) {
      placeholder.hidden = false;
      placeholder.textContent = 'Research preview unavailable';
    }
  }, { once: true });

  media.src = source;
  slot.append(media);
});
