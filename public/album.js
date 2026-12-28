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
    const backImgBox1 = aEl('div', 'polaroid-photo-wrap');
    const backImg1 = document.createElement('img');
    backImg1.className = 'polaroid-photo';
    backImg1.alt = '';
    backImgBox1.appendChild(backImg1);
    backCard1.appendChild(backImgBox1);

    const backImgBox2 = aEl('div', 'polaroid-photo-wrap');
    const backImg2 = document.createElement('img');
    backImg2.className = 'polaroid-photo';
    backImg2.alt = '';
    backImgBox2.appendChild(backImg2);
    backCard2.appendChild(backImgBox2);

    const card = aEl('div', 'polaroid-card');

    const imgBox = aEl('div', 'polaroid-photo-wrap');
    const img = document.createElement('img');
    img.className = 'polaroid-photo';
    img.alt = '공대앨범 사진';
    imgBox.appendChild(img);

    const chin = aEl('div', 'polaroid-chin');
    const handWrap = aEl('div', 'polaroid-handwriting');
    const handUploader = aEl('div', 'polaroid-hand-uploader');
    const handCaption = aEl('div', 'polaroid-hand-caption');
    const handDate = aEl('div', 'polaroid-hand-sub');
    handWrap.append(handUploader, handCaption, handDate);

    const delBtn = aEl('button', 'polaroid-delete-btn', '🗑 삭제');
    delBtn.type = 'button';
    delBtn.hidden = true;

    const dlBtn = aEl('a', 'polaroid-download-btn', '⬇ 다운로드');
    dlBtn.setAttribute('download', '');

    chin.append(delBtn, handWrap, dlBtn);
    card.append(imgBox, chin);
    stack.append(backCard2, backCard1, card);
    backdrop.append(closeBtn, prevBtn, stack, nextBtn);
    document.body.appendChild(backdrop);

    let isAnimating = false;
    const prefersReduced = () =>
      Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    function syncStackLayers() {
      const len = photos.length;
      backCard1.hidden = len < 2;
      backCard2.hidden = len < 3;
      if (len >= 2) {
        const next1 = photos[(activeIndex + 1) % len];
        if (next1?.url) backImg1.src = next1.url;
      }
      if (len >= 3) {
        const next2 = photos[(activeIndex + 2) % len];
        if (next2?.url) backImg2.src = next2.url;
      }
      // 이전 사진도 미리 캐싱해 끊김 방지
      if (len >= 2) {
        const prev1 = photos[(activeIndex - 1 + len) % len];
        if (prev1?.url) {
          const preload = new Image();
          preload.src = prev1.url;
        }
      }
    }

    function applyPhoto(idx, skipSync = false) {
      activeIndex = (idx + photos.length) % photos.length;
      const p = photos[activeIndex];

      card.style.transform = 'none';
      img.src = p.url;
      img.alt = p.caption || `${p.uploader_name}의 사진`;

      handWrap.style.transform = 'none';
      handUploader.textContent = p.uploader_name || '익명';
      handUploader.style.transform = randomHandPose(120, 8, 7);

      if (p.caption) {
        handCaption.hidden = false;
        handCaption.textContent = p.caption;
        handCaption.style.transform = randomHandPose(95, 8, 6);
      } else {
        handCaption.hidden = true;
        handCaption.textContent = '';
      }

      handDate.textContent = fmtDate(p.created_at);
      handDate.style.transform = randomHandPose(135, 10, 8);

      dlBtn.href = p.download_url || `${p.url}?download=1`;
      dlBtn.download = p.filename || `laorskt-${p.id}.png`;
      delBtn.hidden = !p.can_delete;

      const showNav = photos.length > 1;
      prevBtn.hidden = !showNav;
      nextBtn.hidden = !showNav;
      if (!skipSync) syncStackLayers();
    }

    function clearAnimClasses() {
      card.classList.remove('anim-fly-out', 'anim-rise-in', 'anim-wind-in');
      backCard1.classList.remove('anim-promote-to-front', 'anim-settle-back-1');
      backCard2.classList.remove('anim-promote-to-1');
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
        // 다음 사진: 앞장이 날아가는 동시에 layer-1 -> 앞장, layer-2 -> layer-1 위치로 자연스럽게 전진
        clearAnimClasses();
        card.classList.add('anim-fly-out');
        backCard1.classList.add('anim-promote-to-front');
        backCard2.classList.add('anim-promote-to-1');
        setTimeout(() => {
          applyPhoto(idx);
          clearAnimClasses();
          isAnimating = false;
        }, 360);
      } else {
        // 이전 사진: 현재 사진을 layer-1로 부드럽게 밀어내며, 이전 사진이 바람에 실려 위에서 내려앉음
        const prevUrl = photos[activeIndex]?.url;
        if (prevUrl && photos.length >= 2) {
          backImg1.src = prevUrl;
        }
        applyPhoto(idx, true);
        clearAnimClasses();
        card.classList.add('anim-wind-in');
        backCard1.classList.add('anim-settle-back-1');
        setTimeout(() => {
          clearAnimClasses();
          syncStackLayers();
          isAnimating = false;
        }, 790);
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
    delBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const target = photos[activeIndex];
      if (!target || !target.can_delete) return;
      if (!confirm('이 사진을 삭제할까요? (R2에서도 영구 삭제됩니다)')) return;
      delBtn.disabled = true;
      try {
        const res = await fetch(`/api/album?id=${encodeURIComponent(target.id)}`, {
          method: 'DELETE',
          credentials: 'same-origin',
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          alert(data.error || '삭제 실패');
          return;
        }
        await loadAlbum();
        if (!photos.length) {
          close();
        } else {
          const nextIdx = Math.min(activeIndex, photos.length - 1);
          applyPhoto(nextIdx);
        }
      } catch (err) {
        alert(`삭제 오류: ${err.message}`);
      } finally {
        delBtn.disabled = false;
      }
    });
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
