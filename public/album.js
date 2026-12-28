// ==================== 놀이터 > 공대앨범 (Polaroid Gallery & Lightbox) ====================
(function () {
  const navAlbum = document.getElementById('nav-album');
  const albumStatus = document.getElementById('album-status');
  const albumGrid = document.getElementById('album-grid');
  const albumUploadInput = document.getElementById('album-upload-input');
  let isUploading = false;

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

  // 업로더와 날짜를 각각 독립적으로 랜덤 기울기·위치로 배치 (폴라로이드 프레임은 똑바로)
  function randomHandPose(rangeX = 80, rangeY = 10, maxDeg = 8) {
    const rot = (Math.random() * maxDeg * 2 - maxDeg).toFixed(2);
    const tx = (Math.random() * rangeX * 2 - rangeX).toFixed(1);
    const ty = (Math.random() * rangeY * 2 - rangeY).toFixed(1);
    return `translate(${tx}px, ${ty}px) rotate(${rot}deg)`;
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

    const stack = aEl('div', 'polaroid-stack');
    const backCard2 = aEl('div', 'polaroid-back-layer layer-2');
    const backCard1 = aEl('div', 'polaroid-back-layer layer-1');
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
    stack.append(backCard2, backCard1, card);
    backdrop.append(closeBtn, prevBtn, stack, nextBtn);
    document.body.appendChild(backdrop);

    let isAnimating = false;
    const prefersReduced = () =>
      Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    function syncStackLayers() {
      backCard1.hidden = photos.length < 2;
      backCard2.hidden = photos.length < 3;
    }

    function applyPhoto(idx) {
      activeIndex = (idx + photos.length) % photos.length;
      const p = photos[activeIndex];

      card.style.transform = 'none';
      img.src = p.url;
      img.alt = p.caption || `${p.uploader_name}의 사진`;

      handWrap.style.transform = 'none';
      handText.style.transform = randomHandPose(95, 10, 7);
      handDate.style.transform = randomHandPose(110, 12, 8);
      handText.textContent = p.caption ? `${p.uploader_name} - ${p.caption}` : `${p.uploader_name}`;
      handDate.textContent = fmtDate(p.created_at);

      dlBtn.href = p.download_url || `${p.url}?download=1`;
      dlBtn.download = p.filename || `laorskt-${p.id}.png`;

      const showNav = photos.length > 1;
      prevBtn.hidden = !showNav;
      nextBtn.hidden = !showNav;
      syncStackLayers();
    }

    function clearAnimClasses() {
      card.classList.remove('anim-fly-out', 'anim-rise-in', 'anim-wind-in');
      // 리플로우 트리거
      void card.offsetWidth;
    }

    function showAt(idx, dir = 0) {
      if (!photos.length || isAnimating) return;
      if (dir === 0 || prefersReduced() || photos.length <= 1) {
        clearAnimClasses();
        applyPhoto(idx);
        return;
      }

      isAnimating = true;
      if (dir > 0) {
        // 다음 사진: 현재 카드가 오른쪽 위로 날아가고, 다음 카드가 뒤에서 올라옴
        clearAnimClasses();
        card.classList.add('anim-fly-out');
        setTimeout(() => {
          applyPhoto(idx);
          clearAnimClasses();
          card.classList.add('anim-rise-in');
          setTimeout(() => {
            clearAnimClasses();
            isAnimating = false;
          }, 300);
        }, 280);
      } else {
        // 이전 사진: 바람에 실려 왼쪽 위에서 내려앉듯 겹쳐짐
        applyPhoto(idx);
        clearAnimClasses();
        card.classList.add('anim-wind-in');
        setTimeout(() => {
          clearAnimClasses();
          isAnimating = false;
        }, 460);
      }
    }

    function close() {
      backdrop.hidden = true;
      activeIndex = -1;
      isAnimating = false;
      clearAnimClasses();
      document.body.style.overflow = '';
    }

    closeBtn.addEventListener('click', close);
    prevBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      showAt(activeIndex - 1, -1);
    });
    nextBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      showAt(activeIndex + 1, 1);
    });
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) close();
    });
    document.addEventListener('keydown', (e) => {
      if (backdrop.hidden) return;
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowLeft' && photos.length > 1) showAt(activeIndex - 1, -1);
      else if (e.key === 'ArrowRight' && photos.length > 1) showAt(activeIndex + 1, 1);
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

    // 첫 번째 카드: 썸네일 형태의 + 업로드 카드
    const addCard = aEl('button', 'album-add-card');
    addCard.type = 'button';
    addCard.disabled = isUploading;
    addCard.title = '사진 올리기';
    addCard.appendChild(aEl('span', 'album-add-plus', isUploading ? '…' : '+'));
    addCard.appendChild(aEl('span', 'album-add-label', isUploading ? '업로드 중...' : '사진 추가'));
    addCard.addEventListener('click', () => {
      if (!isUploading && albumUploadInput) albumUploadInput.click();
    });
    albumGrid.appendChild(addCard);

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
        renderGrid();
        return;
      }
      photos = Array.isArray(data.photos) ? data.photos : [];
      if (albumStatus) {
        albumStatus.textContent = data.hasR2
          ? `총 ${photos.length}장의 사진 · 디스코드 /p-upload 또는 아래 + 카드로 업로드 가능`
          : '⚠️ Cloudflare R2 버킷(ALBUM_BUCKET) 연결이 필요합니다. 연결 즉시 업로드·조회가 동작합니다.';
      }
      renderGrid();
    } catch (err) {
      if (albumStatus) albumStatus.textContent = `오류: ${err.message}`;
      renderGrid();
    }
  }

  if (albumUploadInput) {
    albumUploadInput.addEventListener('change', async () => {
      const file = albumUploadInput.files?.[0];
      if (!file) return;
      const caption = prompt('사진 한 줄 메모 (선택):', '') || '';
      const fd = new FormData();
      fd.append('image', file);
      fd.append('caption', caption.trim());
      isUploading = true;
      renderGrid();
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
        isUploading = false;
        albumUploadInput.value = '';
        renderGrid();
      }
    });
  }

  window.loadAlbumView = loadAlbum;
  if (navAlbum) navAlbum.addEventListener('click', loadAlbum);
})();
