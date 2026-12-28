// ==================== 놀이터 > 공대앨범 (Polaroid Gallery & Lightbox) ====================
(function () {
  const navAlbum = document.getElementById('nav-album');
  const albumStatus = document.getElementById('album-status');
  const albumGrid = document.getElementById('album-grid');
  const albumRefreshBtn = document.getElementById('album-refresh-btn');
  const albumUploadInput = document.getElementById('album-upload-input');
  const albumUploadBtn = document.getElementById('album-upload-btn');

  let photos = [];
  let activeIndex = -1;
  let modalEl = null;

  function aEl(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }

  function fmtDate(iso) {
    if (!iso) return '';
    const d = new Date(String(iso).includes('T') ? iso : `${iso}Z`);
    if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
    const kst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
    const y = kst.getUTCFullYear();
    const m = String(kst.getUTCMonth() + 1).padStart(2, '0');
    const day = String(kst.getUTCDate()).padStart(2, '0');
    return `${y}.${m}.${day}`;
  }

  // 사진 id 기반 의사난수 -> 열 때마다 자연스러운 손글씨 기울기·위치
  function randomHandStyle() {
    const rot = (Math.random() * 8 - 4).toFixed(2); // -4deg ~ +4deg
    const tx = (Math.random() * 34 - 17).toFixed(1); // -17px ~ +17px
    const ty = (Math.random() * 8 - 4).toFixed(1); // -4px ~ +4px
    const frameRot = (Math.random() * 3 - 1.5).toFixed(2); // -1.5deg ~ +1.5deg
    return {
      frameRot: `${frameRot}deg`,
      handTransform: `translate(${tx}px, ${ty}px) rotate(${rot}deg)`,
    };
  }

  function ensureModal() {
    if (modalEl) return modalEl;

    const backdrop = aEl('div', 'polaroid-backdrop');
    backdrop.id = 'polaroid-modal';
    backdrop.hidden = true;

    const closeBtn = aEl('button', 'polaroid-close', '×');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', '닫기');

    const prevBtn = aEl('button', 'polaroid-arrow left', '‹');
    prevBtn.type = 'button';
    prevBtn.setAttribute('aria-label', '이전 사진');

    const nextBtn = aEl('button', 'polaroid-arrow right', '›');
    nextBtn.type = 'button';
    nextBtn.setAttribute('aria-label', '다음 사진');

    const card = aEl('div', 'polaroid-card');

    const imgBox = aEl('div', 'polaroid-photo-wrap');
    const img = document.createElement('img');
    img.className = 'polaroid-photo';
    img.alt = '공대앨범 사진';
    imgBox.appendChild(img);

    const chin = aEl('div', 'polaroid-chin');
    const handWrap = aEl('div', 'polaroid-handwriting');
    const handText = aEl('div', 'polaroid-hand-main');
    const handDate = aEl('div', 'polaroid-hand-sub');
    handWrap.append(handText, handDate);

    const dlBtn = aEl('a', 'polaroid-download-btn', '⬇ 다운로드');
    dlBtn.setAttribute('download', '');

    chin.append(handWrap, dlBtn);
    card.append(imgBox, chin);
    backdrop.append(closeBtn, prevBtn, card, nextBtn);
    document.body.appendChild(backdrop);

    function close() {
      backdrop.hidden = true;
      activeIndex = -1;
      document.body.style.overflow = '';
    }

    function showAt(idx) {
      if (!photos.length) return;
      activeIndex = (idx + photos.length) % photos.length;
      const p = photos[activeIndex];
      const st = randomHandStyle();

      card.style.transform = `rotate(${st.frameRot})`;
      img.src = p.url;
      img.alt = p.caption || `${p.uploader_name}의 사진`;

      handWrap.style.transform = st.handTransform;
      handText.textContent = p.caption ? `${p.uploader_name} - ${p.caption}` : `${p.uploader_name}`;
      handDate.textContent = fmtDate(p.created_at);

      dlBtn.href = p.download_url || `${p.url}?download=1`;
      dlBtn.download = p.filename || `laorskt-${p.id}.png`;

      const showNav = photos.length > 1;
      prevBtn.hidden = !showNav;
      nextBtn.hidden = !showNav;
    }

    closeBtn.addEventListener('click', close);
    prevBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      showAt(activeIndex - 1);
    });
    nextBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      showAt(activeIndex + 1);
    });
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) close();
    });
    document.addEventListener('keydown', (e) => {
      if (backdrop.hidden) return;
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowLeft' && photos.length > 1) showAt(activeIndex - 1);
      else if (e.key === 'ArrowRight' && photos.length > 1) showAt(activeIndex + 1);
    });

    modalEl = {
      open(idx) {
        showAt(idx);
        backdrop.hidden = false;
        document.body.style.overflow = 'hidden';
      },
    };
    return modalEl;
  }

  function renderGrid() {
    if (!albumGrid) return;
    albumGrid.innerHTML = '';
    if (!photos.length) {
      albumGrid.appendChild(
        aEl('div', 'empty-state', '아직 올라온 사진이 없습니다. 디스코드에서 /p-upload 로 스크린샷을 올려보세요!')
      );
      return;
    }

    photos.forEach((p, idx) => {
      const card = aEl('button', 'album-thumb-card');
      card.type = 'button';
      card.addEventListener('click', () => ensureModal().open(idx));

      const imgWrap = aEl('div', 'album-thumb-img-wrap');
      const img = document.createElement('img');
      img.src = p.url;
      img.alt = p.caption || p.uploader_name;
      img.loading = 'lazy';
      imgWrap.appendChild(img);

      const meta = aEl('div', 'album-thumb-badges');
      meta.appendChild(aEl('span', 'badge gold', p.uploader_name || '익명'));
      meta.appendChild(aEl('span', 'badge', fmtDate(p.created_at)));

      card.append(imgWrap, meta);
      albumGrid.appendChild(card);
    });
  }

  async function loadAlbum() {
    if (!albumGrid) return;
    if (albumStatus) albumStatus.textContent = '공대앨범 불러오는 중...';
    try {
      const res = await fetch('/api/album', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) {
        if (albumStatus) albumStatus.textContent = data.error || '불러오기 실패';
        return;
      }
      photos = Array.isArray(data.photos) ? data.photos : [];
      if (albumStatus) {
        albumStatus.textContent = data.hasR2
          ? `총 ${photos.length}장의 사진 · 디스코드 /p-upload 또는 웹에서 바로 업로드 가능`
          : '⚠️ Cloudflare R2 버킷(ALBUM_BUCKET) 연결이 필요합니다. 연결 즉시 업로드·조회가 동작합니다.';
      }
      renderGrid();
    } catch (err) {
      if (albumStatus) albumStatus.textContent = `오류: ${err.message}`;
    }
  }

  if (albumRefreshBtn) albumRefreshBtn.addEventListener('click', loadAlbum);

  if (albumUploadBtn && albumUploadInput) {
    albumUploadBtn.addEventListener('click', () => albumUploadInput.click());
    albumUploadInput.addEventListener('change', async () => {
      const file = albumUploadInput.files?.[0];
      if (!file) return;
      const caption = prompt('사진 한 줄 메모 (선택):', '') || '';
      const fd = new FormData();
      fd.append('image', file);
      fd.append('caption', caption.trim());
      albumUploadBtn.disabled = true;
      const orig = albumUploadBtn.textContent;
      albumUploadBtn.textContent = '업로드 중...';
      try {
        const res = await fetch('/api/album', { method: 'POST', credentials: 'same-origin', body: fd });
        const data = await res.json();
        if (!res.ok) {
          alert(data.error || '업로드 실패');
          return;
        }
        await loadAlbum();
      } catch (err) {
        alert(`업로드 오류: ${err.message}`);
      } finally {
        albumUploadBtn.disabled = false;
        albumUploadBtn.textContent = orig;
        albumUploadInput.value = '';
      }
    });
  }

  window.loadAlbumView = loadAlbum;
  if (navAlbum) navAlbum.addEventListener('click', loadAlbum);
})();
