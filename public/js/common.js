'use strict';

const Akasha = {
  // Chamada padrão à API. Sessão expirada (401) volta para o login, exceto na própria tela de login.
  async api(url, { method = 'GET', body } = {}) {
    const response = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401 && !url.startsWith('/api/login')) { location.href = '/'; throw new Error('Sessão expirada'); }
    if (!response.ok) {
      const error = new Error(data.error || 'Erro inesperado');
      error.status = response.status;
      error.data = data;
      throw error;
    }
    return data;
  },

  // Monta a barra superior e devolve { user, summary } para a página.
  async initPage() {
    const pageData = await Akasha.api('/api/me');
    const { user } = pageData;
    const topbar = document.getElementById('topbar');
    if (topbar) {
      topbar.className = 'topbar';
      topbar.innerHTML = `<a class="brand" href="/hub">AKASHA SYSTEM</a>
        <div class="who"><span><strong></strong><br><small></small></span><button class="btn ghost" type="button">Sair</button></div>`;
      topbar.querySelector('strong').textContent = user.heroName;
      topbar.querySelector('small').textContent = `@${user.username} · ${user.className} · ${user.age} anos`;
      topbar.querySelector('button').addEventListener('click', async () => {
        await Akasha.api('/api/logout', { method: 'POST' }).catch(() => {});
        location.href = '/';
      });
    }
    return pageData;
  },

  logScore(gameName, user, result) {
    console.log(`%c[AKASHA SYSTEM · ${gameName.toUpperCase()}]%c ${user.heroName} (${user.className}, ${user.age} anos) fez ${result.points} pontos`,
      'background:#d6a84f;color:#231a05;font-weight:bold;padding:2px 6px;border-radius:3px', 'color:inherit');
    console.table(result);
  },

  formatDuration(totalSeconds) {
    const minutes = Math.floor(totalSeconds / 60);
    return minutes ? `${minutes}min ${String(totalSeconds % 60).padStart(2, '0')}s` : `${totalSeconds}s`;
  },
};
