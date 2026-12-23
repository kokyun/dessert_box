const statusEl = document.getElementById('status');
const form = document.getElementById('search-form');
const input = document.getElementById('character-input');
const messageEl = document.getElementById('message');
const resultSection = document.getElementById('result-section');
const rosterBody = document.getElementById('roster-body');

async function checkHealth() {
  try {
    const res = await fetch('/api/health');
    const data = await res.json();
    const apiState = data.hasApiKey ? 'API 키 OK' : 'API 키 없음';
    statusEl.textContent = `DB: ${data.db} · ${apiState}`;
  } catch {
    statusEl.textContent = '서버 연결 실패';
  }
}

function parseItemLevel(levelStr) {
  return Number(String(levelStr || '0').replace(/,/g, '')) || 0;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const name = input.value.trim();
  if (!name) return;

  messageEl.textContent = '조회 중...';
  resultSection.hidden = true;
  rosterBody.innerHTML = '';

  try {
    const res = await fetch(`/api/roster/${encodeURIComponent(name)}`);
    const data = await res.json();

    if (!res.ok) {
      messageEl.textContent = data.error || '조회에 실패했습니다.';
      return;
    }

    const list = (data.siblings || []).sort(
      (a, b) => parseItemLevel(b.ItemAvgLevel) - parseItemLevel(a.ItemAvgLevel)
    );

    for (const c of list) {
      const tr = document.createElement('tr');
      const cells = [
        c.ServerName,
        c.CharacterName,
        c.CharacterClassName,
        String(c.CharacterLevel ?? ''),
        c.ItemAvgLevel,
      ];
      for (const value of cells) {
        const td = document.createElement('td');
        td.textContent = value;
        tr.appendChild(td);
      }
      rosterBody.appendChild(tr);
    }

    messageEl.textContent = `${data.characterName} 원정대 ${list.length}명 조회 완료`;
    resultSection.hidden = false;
  } catch (err) {
    messageEl.textContent = `오류: ${err.message}`;
  }
});

checkHealth();
