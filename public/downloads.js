// ==================== 놀이터 > 다운로드 (간식창고 Windows 오버레이 등) ====================
(function () {
  const navBtn = document.getElementById('nav-downloads');
  const rootEl = document.getElementById('downloads-root');

  const REPO_URL = 'https://github.com/kokyun/laorskt-overlay';
  const DIRECT_EXE_URL = 'https://github.com/kokyun/laorskt-overlay/releases/latest/download/LaorsktOverlay.exe';
  const RELEASES_API = 'https://api.github.com/repos/kokyun/laorskt-overlay/releases/latest';
  const RELEASES_PAGE = 'https://github.com/kokyun/laorskt-overlay/releases';

  let releaseMeta = null;
  let loadedOnce = false;

  function dEl(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }

  function fmtBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n <= 0) return '-';
    if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
    return `${Math.round(n / 1024)} KB`;
  }

  function render() {
    if (!rootEl) return;
    rootEl.innerHTML = '';

    // 헤더 카드
    const head = dEl('section', 'card');
    const title = dEl('div', 'card-title');
    title.appendChild(dEl('span', '', '다운로드 · 간식창고 유틸리티'));
    head.appendChild(title);
    head.appendChild(dEl('p', 'muted', '공대원 편의를 위한 초경량 Windows 보조 프로그램을 바로 내려받을 수 있습니다.'));
    rootEl.appendChild(head);

    // 메인 다운로드 카드: 마력주입 오버레이
    const card = dEl('section', 'card dl-hero-card');
    const top = dEl('div', 'dl-hero-top');

    const info = dEl('div', 'dl-hero-info');
    const badges = dEl('div', 'dl-badges');
    badges.append(
      dEl('span', 'badge green', 'Windows 10/11 (x64)'),
      dEl('span', 'badge', '단일 EXE · 설치 불필요'),
      dEl('span', 'badge gold', '게임 메모리 무접촉')
    );
    info.append(
      badges,
      dEl('h3', 'dl-title', '간식창고 마력주입 오버레이'),
      dEl('p', 'muted', 'F8 한 번으로 인게임 마력주입 6칸을 캡처·판독해 종결 / 리롤 추천 / 애매 / 예상 가치 / 1순위 리롤 대상을 게임 위에 투명하게 띄워줍니다.')
    );

    const actions = dEl('div', 'dl-actions');
    const exeAsset = releaseMeta?.assets?.find((a) => String(a.name || '').toLowerCase().endsWith('.exe'));
    const dlLink = document.createElement('a');
    dlLink.className = 'btn-primary dl-btn-main';
    dlLink.href = exeAsset?.browser_download_url || DIRECT_EXE_URL;
    dlLink.target = '_blank';
    dlLink.rel = 'noopener noreferrer';
    dlLink.textContent = '⬇ LaorsktOverlay.exe 다운로드';

    const metaParts = [];
    if (releaseMeta?.tag_name) metaParts.push(`버전: ${releaseMeta.tag_name}`);
    if (exeAsset?.size) metaParts.push(`크기: ${fmtBytes(exeAsset.size)}`);
    if (exeAsset?.updated_at) metaParts.push(`업데이트: ${String(exeAsset.updated_at).slice(0, 10)}`);
    if (!metaParts.length) metaParts.push('최신 빌드 자동 연결 (GitHub Release)');

    const subLinks = dEl('div', 'dl-sub-links');
    const ghLink = document.createElement('a');
    ghLink.href = REPO_URL;
    ghLink.target = '_blank';
    ghLink.rel = 'noopener noreferrer';
    ghLink.textContent = '소스코드 (GitHub) ↗';
    const relLink = document.createElement('a');
    relLink.href = RELEASES_PAGE;
    relLink.target = '_blank';
    relLink.rel = 'noopener noreferrer';
    relLink.textContent = '릴리즈 페이지 ↗';
    subLinks.append(ghLink, relLink);

    actions.append(dlLink, dEl('div', 'dl-meta muted', metaParts.join(' · ')), subLinks);
    top.append(info, actions);
    card.appendChild(top);

    // 사용 방법 & 단축키
    const grid = dEl('div', 'dl-guide-grid');

    const howBox = dEl('div', 'dl-guide-box');
    howBox.appendChild(dEl('div', 'dl-guide-title', '사용 방법'));
    const ol = document.createElement('ol');
    ol.className = 'dl-guide-list';
    [
      '로스트아크 화면 모드를 반드시 「전체 창모드」로 설정합니다.',
      '다운로드한 LaorsktOverlay.exe를 실행합니다.',
      '게임에서 마력주입 창을 띄운 뒤 F9를 눌러 6칸(옵션 3 + 등급 3) 영역을 드래그해 저장합니다.',
      '이후 F8을 누르면 즉시 판독되어 게임 위에 클릭 통과 툴팁이 뜹니다.',
    ].forEach((txt) => ol.appendChild(dEl('li', '', txt)));
    howBox.appendChild(ol);

    const keyBox = dEl('div', 'dl-guide-box');
    keyBox.appendChild(dEl('div', 'dl-guide-title', '단축키 & 특징'));
    const ul = document.createElement('ul');
    ul.className = 'dl-guide-list';
    [
      'F8: 현재 마력주입 6칸 즉시 판독 (평소 CPU 0%)',
      'F9: 6칸 캡처 영역 다시 지정',
      'ESC: 오버레이 툴팁 즉시 숨김 (기본 6초 후 자동 숨김)',
      'Windows 11 「창 게임 최적화」 켜두면 전체 창모드에서도 쾌적합니다.',
    ].forEach((txt) => ul.appendChild(dEl('li', '', txt)));
    keyBox.appendChild(ul);

    grid.append(howBox, keyBox);
    card.appendChild(grid);

    const notice = dEl(
      'div',
      'dl-notice',
      '※ 입력 자동화/매크로 없이 단순 화면 캡처·표시용으로만 동작합니다. Windows SmartScreen 경고가 뜨면 「추가 정보 → 실행」으로 실행할 수 있으며, 제3자 오버레이 사용에 대한 최종 판단과 책임은 사용자에게 있습니다.'
    );
    card.appendChild(notice);

    rootEl.appendChild(card);
  }

  async function loadDownloadsView() {
    render();
    if (loadedOnce) return;
    loadedOnce = true;
    try {
      const res = await fetch(RELEASES_API, { cache: 'no-store' });
      if (res.ok) {
        releaseMeta = await res.json();
        render();
      }
    } catch {
      // 기본 DIRECT_EXE_URL 유지
    }
  }

  window.loadDownloadsView = loadDownloadsView;
  if (navBtn) navBtn.addEventListener('click', loadDownloadsView);
})();
