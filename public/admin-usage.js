// ==================== 관리자 전용: R1(Pages/Functions) · D1 · R2 사용량 통계 대시보드 ====================
(function () {
  const navBtn = document.getElementById('nav-admin-usage');
  const contentEl = document.getElementById('admin-usage-content');
  const refreshBtn = document.getElementById('admin-usage-refresh');
  const statusEl = document.getElementById('admin-usage-status');

  function uEl(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }

  function fmtBytes(bytes) {
    const b = Number(bytes || 0);
    if (b >= 1024 * 1024 * 1024) return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
    if (b >= 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(2)} MB`;
    if (b >= 1024) return `${(b / 1024).toFixed(1)} KB`;
    return `${b} B`;
  }

  function levelClass(pct, warnPct) {
    if (pct >= warnPct) return 'danger';
    if (pct >= warnPct * 0.7) return 'warn';
    return 'safe';
  }

  function makeGaugeCard({ title, mainValue, subValue, pct, warnPct, details = [] }) {
    const lvl = levelClass(pct, warnPct);
    const card = uEl('section', `card usage-gauge-card is-${lvl}`);
    const head = uEl('div', 'card-title');
    head.appendChild(uEl('span', '', title));
    head.appendChild(uEl('span', `badge ${lvl === 'danger' ? 'warn' : lvl === 'warn' ? 'gold' : 'green'}`, `${pct}%`));
    card.appendChild(head);

    card.appendChild(uEl('div', 'usage-main-val', mainValue));
    card.appendChild(uEl('div', 'usage-sub-val', subValue));

    const barWrap = uEl('div', 'usage-bar-track');
    const barFill = uEl('div', `usage-bar-fill is-${lvl}`);
    barFill.style.width = `${Math.max(1.5, Math.min(100, pct))}%`;
    const thresholdLine = uEl('div', 'usage-threshold-line');
    thresholdLine.style.left = `${Math.max(0, Math.min(100, warnPct))}%`;
    thresholdLine.title = `위험 임계치 ${warnPct}%`;
    barWrap.append(barFill, thresholdLine);
    card.appendChild(barWrap);

    if (details.length) {
      const dl = uEl('div', 'usage-detail-list');
      for (const [k, v] of details) {
        const row = uEl('div', 'usage-detail-row');
        row.append(uEl('span', 'muted', k), uEl('strong', '', v));
        dl.appendChild(row);
      }
      card.appendChild(dl);
    }
    return card;
  }

  async function loadAdminUsage() {
    if (!contentEl) return;
    if (!window.authState?.isAdmin) {
      contentEl.innerHTML = '';
      if (statusEl) statusEl.textContent = '관리자 로그인 후 이용할 수 있습니다.';
      return;
    }

    if (statusEl) statusEl.textContent = 'D1 · R2 · Pages/Functions 사용량 측정 중...';
    contentEl.innerHTML = '';

    try {
      const res = await fetch('/api/admin/usage', { cache: 'no-store', credentials: 'same-origin' });
      const data = await res.json();
      if (!res.ok) {
        if (statusEl) statusEl.textContent = data.error || '조회 실패';
        return;
      }

      const { stats, settings, isWarning, hasResendKey, checkedAt } = data;
      const warnPct = Number(settings?.warn_pct || 90);
      if (statusEl) {
        const timeText = checkedAt ? new Date(checkedAt).toLocaleString('ko-KR') : '';
        statusEl.textContent = `측정 완료 (${timeText}) · 위험 기준 ${warnPct}% · 알림 수신: ${settings.alert_email}`;
      }

      // 1) 알림 배너 + 임계치/메일 설정 카드
      const alertCard = uEl('section', `card usage-alert-card ${isWarning ? 'is-danger' : 'is-safe'}`);
      const aTitle = uEl('div', 'card-title');
      aTitle.appendChild(
        uEl(
          'span',
          '',
          isWarning
            ? `🚨 경고: 최고 사용량 ${stats.maxPct}% (임계치 ${warnPct}% 초과)`
            : `✅ 안정 구간: 최고 사용량 ${stats.maxPct}% / 위험 기준 ${warnPct}%`
        )
      );
      aTitle.appendChild(
        uEl('span', `badge ${hasResendKey ? 'green' : 'warn'}`, hasResendKey ? '메일 API 연결됨' : 'RESEND_API_KEY 필요')
      );
      alertCard.appendChild(aTitle);

      const form = uEl('form', 'usage-config-form');
      const emailInput = document.createElement('input');
      emailInput.type = 'email';
      emailInput.value = settings.alert_email || 'minkyun93@gmail.com';
      emailInput.placeholder = '알림 받을 이메일';
      emailInput.required = true;

      const pctInput = document.createElement('input');
      pctInput.type = 'number';
      pctInput.min = '10';
      pctInput.max = '100';
      pctInput.value = String(warnPct);
      pctInput.style.width = '88px';

      const saveBtn = uEl('button', 'btn-primary', '설정 저장');
      saveBtn.type = 'submit';
      const testBtn = uEl('button', 'btn-secondary', '테스트 메일 발송');
      testBtn.type = 'button';

      const msg = uEl('span', 'message', '');

      form.append(
        uEl('label', 'usage-inline-lbl', '알림 메일'),
        emailInput,
        uEl('label', 'usage-inline-lbl', '위험선(%)'),
        pctInput,
        saveBtn,
        testBtn
      );
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        saveBtn.disabled = true;
        msg.textContent = '저장 중...';
        try {
          const r = await fetch('/api/admin/usage', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({
              action: 'save_config',
              alert_email: emailInput.value.trim(),
              warn_pct: Number(pctInput.value),
            }),
          });
          const d = await r.json();
          msg.textContent = r.ok ? '✅ 저장되었습니다.' : d.error || '저장 실패';
          if (r.ok) loadAdminUsage();
        } finally {
          saveBtn.disabled = false;
        }
      });

      testBtn.addEventListener('click', async () => {
        testBtn.disabled = true;
        msg.textContent = '메일 발송 시도 중...';
        try {
          const r = await fetch('/api/admin/usage', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ action: 'test_email' }),
          });
          const d = await r.json();
          msg.textContent = r.ok ? '✅ 테스트 메일 발송 완료!' : `⚠️ ${d.result?.error || d.error || '발송 실패'}`;
        } finally {
          testBtn.disabled = false;
        }
      });

      alertCard.append(form, msg);
      if (settings.last_alert_at) {
        alertCard.appendChild(uEl('div', 'message', `최근 발송 기록: ${settings.last_alert_at} (UTC)`));
      }
      contentEl.appendChild(alertCard);

      // 2) 3종 게이지 카드 (Pages/Functions · D1 · R2)
      const grid = uEl('div', 'usage-grid');
      grid.appendChild(
        makeGaugeCard({
          title: 'Pages / Functions (R1 예상)',
          mainValue: `${stats.pages.estDailyReq.toLocaleString('ko-KR')} req/일`,
          subValue: `무료 한도: 일 ${stats.pages.limitDailyReq.toLocaleString('ko-KR')} req`,
          pct: stats.pages.pct,
          warnPct,
          details: [
            ['산정 방식', '활성 회원·앨범 기준 추정치'],
            ['과금 기준', '무료 초과 시 유료 플랜 전환'],
          ],
        })
      );

      grid.appendChild(
        makeGaugeCard({
          title: 'D1 Database (laorskt-db)',
          mainValue: `${fmtBytes(stats.d1.bytes)} / 5 GB`,
          subValue: `총 ${stats.d1.totalRows.toLocaleString('ko-KR')}행`,
          pct: stats.d1.pct,
          warnPct,
          details: [
            ['일일 무료 읽기', `${stats.d1.readsDailyFree.toLocaleString('ko-KR')}행`],
            ['일일 무료 쓰기', `${stats.d1.writesDailyFree.toLocaleString('ko-KR')}행`],
          ],
        })
      );

      grid.appendChild(
        makeGaugeCard({
          title: 'R2 Storage (laorskt-album)',
          mainValue: `${fmtBytes(stats.r2.bytes)} / 10 GB`,
          subValue: stats.r2.bound
            ? `저장 파일 ${stats.r2.objects.toLocaleString('ko-KR')}개${stats.r2.truncated ? '+' : ''}`
            : 'R2 미연결',
          pct: stats.r2.pct,
          warnPct,
          details: [
            ['월 무료 업로드(A)', `${stats.r2.classAFree.toLocaleString('ko-KR')}회`],
            ['월 무료 조회(B)', `${stats.r2.classBFree.toLocaleString('ko-KR')}회`],
            ['트래픽(Egress)', '완전 무료 (무제한)'],
          ],
        })
      );
      if (stats.ai) {
        grid.appendChild(
          makeGaugeCard({
            title: 'Gemini AI (실측 사용량)',
            mainValue: `오늘 ${stats.ai.todayCalls.toLocaleString('ko-KR')}회`,
            subValue: `오늘 ${stats.ai.todayTokens.toLocaleString('ko-KR')} 토큰 · 이번 달 ${stats.ai.monthCalls.toLocaleString('ko-KR')}회`,
            pct: stats.ai.pct,
            warnPct,
            details: [
              ['일일 참고 한도', `${stats.ai.limitDailyCalls.toLocaleString('ko-KR')}회`],
              ['이번 달 총 토큰', `${stats.ai.monthTokens.toLocaleString('ko-KR')} tok`],
              ['API 키 상태', stats.ai.configured ? '연결됨' : '미설정'],
            ],
          })
        );
      }
      contentEl.appendChild(grid);

      // 2-1) AI 기능별 호출 통계
      if (stats.ai?.byFeature?.length) {
        const aiCard = uEl('section', 'card');
        aiCard.appendChild(uEl('h3', 'card-title', 'Gemini AI 기능별 호출 통계 (이번 달)'));
        const aiWrap = uEl('div', 'table-wrap');
        const aiTbl = uEl('table', 'party-table');
        const aiHead = document.createElement('thead');
        const ahr = document.createElement('tr');
        ['기능', '호출 수', '누적 토큰'].forEach((h) => ahr.appendChild(uEl('th', '', h)));
        aiHead.appendChild(ahr);
        const aiBody = document.createElement('tbody');
        for (const f of stats.ai.byFeature) {
          const tr = document.createElement('tr');
          tr.append(
            uEl('td', '', f.feature || 'general'),
            uEl('td', '', `${Number(f.calls || 0).toLocaleString('ko-KR')}회`),
            uEl('td', '', `${Number(f.tokens || 0).toLocaleString('ko-KR')} tok`)
          );
          aiBody.appendChild(tr);
        }
        aiTbl.append(aiHead, aiBody);
        aiWrap.appendChild(aiTbl);
        aiCard.appendChild(aiWrap);
        contentEl.appendChild(aiCard);
      }

      // 3) D1 테이블별 행 수 상세
      const tblCard = uEl('section', 'card');
      tblCard.appendChild(uEl('h3', 'card-title', 'D1 테이블별 저장 행 수'));
      const tWrap = uEl('div', 'table-wrap');
      const table = uEl('table', 'party-table');
      const thead = document.createElement('thead');
      const hr = document.createElement('tr');
      ['테이블', '행 수'].forEach((h) => hr.appendChild(uEl('th', '', h)));
      thead.appendChild(hr);
      const tbody = document.createElement('tbody');
      for (const [k, v] of Object.entries(stats.d1.tableCounts || {})) {
        const tr = document.createElement('tr');
        tr.append(uEl('td', '', k), uEl('td', '', v === null ? '-' : `${v.toLocaleString('ko-KR')}건`));
        tbody.appendChild(tr);
      }
      table.append(thead, tbody);
      tWrap.appendChild(table);
      tblCard.appendChild(tWrap);
      contentEl.appendChild(tblCard);
    } catch (err) {
      if (statusEl) statusEl.textContent = `오류: ${err.message}`;
    }
  }

  if (refreshBtn) refreshBtn.addEventListener('click', loadAdminUsage);
  window.loadAdminUsageView = loadAdminUsage;
  if (navBtn) navBtn.addEventListener('click', loadAdminUsage);
})();
