const API_URL = 'REPLACE_WITH_APPS_SCRIPT_WEB_APP_URL';

const state = {
  mode: 'display',
  view: 'cross',
  selectedCompId: '',
  pins: { referee: '', admin: '' },
  data: { settings: {}, competitions: [], teams: [], matches: [], auditLog: [] },
  zoom: { scale: 1, x: 0, y: 0 }
};

async function apiGet() {
  const res = await fetch(`${API_URL}?action=state`);
  const json = await res.json();
  if (!json.ok) throw new Error(json.error);
  state.data = json.data;
  if (!state.selectedCompId && state.data.competitions.length) {
    state.selectedCompId = state.data.competitions[0].id;
  }
}

async function apiPost(payload) {
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload)
  });
  const json = await res.json();
  if (!json.ok) throw new Error(json.error);
  if (json.data) state.data = json.data;
  return json;
}

function renderAll() {
  renderCompSelect();
  renderView();
  renderRolePanel();
}

function renderCompSelect() {
  const sel = document.getElementById('compSelect');
  sel.innerHTML = state.data.competitions.map(c =>
    `<option value="${c.id}" ${c.id === state.selectedCompId ? 'selected' : ''}>${c.name} (${c.format} · R${c.currentRound})</option>`
  ).join('') || '<option value="">No active competitions</option>';
}

function renderView() {
  const panel = document.getElementById('viewPanel');
  const comp = state.data.competitions.find(c => c.id === state.selectedCompId);
  if (!comp) {
    panel.innerHTML = '<p>No competition selected.</p>';
    return;
  }
  const teams = state.data.teams.filter(t => t.competitionId === comp.id);
  const matches = state.data.matches.filter(m => m.competitionId === comp.id);

  if (state.view === 'cross') {
    const byId = Object.fromEntries(teams.map(t => [t.id, t]));
    const rows = teams.map(rowTeam => {
      const cells = teams.map(colTeam => {
        if (rowTeam.id === colTeam.id) return '<td>—</td>';
        const m = matches.find(x => (x.teamAId === rowTeam.id && x.teamBId === colTeam.id) || (x.teamAId === colTeam.id && x.teamBId === rowTeam.id));
        if (!m) return '<td></td>';
        const isA = m.teamAId === rowTeam.id;
        const status = isA ? m.statusA : m.statusB;
        const pts = isA ? m.pointsA : m.pointsB;
        return `<td>${status === 'D' ? '<span class="badge-d">D</span>' : (status ? pts : '')}</td>`;
      }).join('');
      return `<tr><th>${rowTeam.name}</th>${cells}</tr>`;
    }).join('');
    panel.innerHTML = `<h3>Cross Table — ${comp.name}</h3><div style="overflow:auto"><table><thead><tr><th>Team</th>${teams.map(t => `<th>${t.name}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;
    return;
  }

  if (state.view === 'pool') {
    const pools = {};
    teams.forEach(t => { pools[t.pool] = pools[t.pool] || []; pools[t.pool].push(t); });
    panel.innerHTML = `<h3>Pool Draw — ${comp.name}</h3>` + Object.keys(pools).map(p => {
      const list = pools[p].sort((a, b) => Number(b.points) - Number(a.points));
      return `<h4>${p}</h4><table><thead><tr><th>Team</th><th>Pts</th><th>W-L</th><th>Status</th></tr></thead><tbody>${
        list.map(t => `<tr><td>${t.name}</td><td>${t.points}</td><td>${t.wins}-${t.losses}</td><td>${t.defaulted ? '<span class="badge-d">D (Out)</span>' : 'Active'}</td></tr>`).join('')
      }</tbody></table>`;
    }).join('');
    return;
  }

  // Progressive zoomable bracket: only reveal columns up to currentRound
  const maxRound = Math.max(1, Number(comp.currentRound || 1));
  const byId = Object.fromEntries(teams.map(t => [t.id, t]));
  const cols = [];
  for (let r = 1; r <= maxRound; r++) {
    const rMatches = matches.filter(m => Number(m.round) === r);
    cols.push(`<div class="bracket-col"><strong>Round ${r}</strong>${
      rMatches.map(m => `<div class="match-box">
        <div>${byId[m.teamAId]?.name || 'TBD'} (${m.statusA === 'D' ? 'D' : m.pointsA})</div>
        <div>${byId[m.teamBId]?.name || 'Bye/TBD'} (${m.statusB === 'D' ? 'D' : m.pointsB})</div>
      </div>`).join('')
    }</div>`);
  }
  panel.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
      <h3>Zoomable Bracket (Rounds 1–${maxRound} unlocked)</h3>
      <div>
        <button class="secondary" id="zoomIn">+</button>
        <button class="secondary" id="zoomOut">-</button>
        <button class="secondary" id="zoomReset">Reset</button>
      </div>
    </div>
    <div class="bracket-viewport" id="bracketViewport">
      <div class="bracket-canvas" id="bracketCanvas">${cols.join('')}</div>
    </div>`;
  bindBracketPanZoom();
}

function bindBracketPanZoom() {
  const vp = document.getElementById('bracketViewport');
  const cv = document.getElementById('bracketCanvas');
  if (!vp || !cv) return;
  const apply = () => { cv.style.transform = `translate(${state.zoom.x}px,${state.zoom.y}px) scale(${state.zoom.scale})`; };
  document.getElementById('zoomIn').onclick = () => { state.zoom.scale = Math.min(2.5, state.zoom.scale + 0.2); apply(); };
  document.getElementById('zoomOut').onclick = () => { state.zoom.scale = Math.max(0.5, state.zoom.scale - 0.2); apply(); };
  document.getElementById('zoomReset').onclick = () => { state.zoom = { scale: 1, x: 0, y: 0 }; apply(); };

  let dragging = false, sx = 0, sy = 0;
  vp.onpointerdown = e => { dragging = true; sx = e.clientX - state.zoom.x; sy = e.clientY - state.zoom.y; vp.setPointerCapture(e.pointerId); };
  vp.onpointermove = e => { if (!dragging) return; state.zoom.x = e.clientX - sx; state.zoom.y = e.clientY - sy; apply(); };
  vp.onpointerup = () => { dragging = false; };
  apply();
}

function renderRolePanel() {
  const panel = document.getElementById('rolePanel');
  const comp = state.data.competitions.find(c => c.id === state.selectedCompId);
  const teams = comp ? state.data.teams.filter(t => t.competitionId === comp.id) : [];

  if (state.mode === 'display') {
    panel.innerHTML = `<p><strong>Observer Mode:</strong> Read-only live view. Switch to Referee or Admin to enter scores or manage competitions.</p>`;
    return;
  }

  if (state.mode === 'referee') {
    panel.innerHTML = `
      <h3>Referee Scoring (Blind — Current Points Hidden)</h3>
      <div class="grid-form">
        <input id="refPin" type="password" placeholder="Referee PIN" value="${state.pins.referee}" />
        <select id="refRound">${[1,2,3,4,5,6].map(r => `<option value="${r}">Round ${r}</option>`).join('')}</select>
        <select id="refTeam">${teams.map(t => `<option value="${t.id}">${t.name}</option>`).join('')}</select>
        <input id="refPoints" type="number" placeholder="Points" />
        <select id="refStatus"><option value="OK">Points</option><option value="D">D (Default / Disqualified)</option></select>
        <button class="primary" id="btnConfirmScore">Confirm</button>
      </div>
      ${comp && comp.format === 'ladder' ? `<div style="margin-top:12px"><button class="secondary" id="btnLadderShuffle">Shuffle Scored / Defaulted Ladder Teams</button></div>` : ''}
    `;
    document.getElementById('btnConfirmScore').onclick = async () => {
      try {
        state.pins.referee = document.getElementById('refPin').value;
        await apiPost({
          action: 'submitScore',
          pin: state.pins.referee,
          competitionId: state.selectedCompId,
          round: Number(document.getElementById('refRound').value),
          teamId: document.getElementById('refTeam').value,
          points: Number(document.getElementById('refPoints').value || 0),
          status: document.getElementById('refStatus').value
        });
        alert('Saved.');
        renderAll();
      } catch (e) { alert(e.message); }
    };
    const shuffleBtn = document.getElementById('btnLadderShuffle');
    if (shuffleBtn) {
      shuffleBtn.onclick = async () => {
        try {
          state.pins.referee = document.getElementById('refPin').value;
          await apiPost({ action: 'ladderShuffle', pin: state.pins.referee, competitionId: state.selectedCompId });
          alert('Eligible ladder teams shuffled.');
          renderAll();
        } catch (e) { alert(e.message); }
      };
    }
    return;
  }

  // Admin mode
  panel.innerHTML = `
    <h3>Admin Controls</h3>
    <div class="grid-form">
      <input id="admPin" type="password" placeholder="Admin PIN" value="${state.pins.admin}" />
      <input id="cmpName" placeholder="Competition Name" />
      <select id="cmpFormat">
        <option value="pool">Pool Play (8+ teams)</option>
        <option value="single">Single Elimination</option>
        <option value="swiss">Swiss (4–5 rounds)</option>
        <option value="ladder">Ladder / Pyramid</option>
      </select>
      <input id="cmpTeams" placeholder="Teams (comma separated)" />
      <button class="primary" id="btnCreateCmp">Create Competition</button>
      <button class="secondary" id="btnDeleteCmp">Delete Selected</button>
      <button class="secondary" id="btnProgress">Advance Round</button>
    </div>
    <div class="grid-form" style="margin-top:12px">
      <input id="newRefPin" type="password" placeholder="New Referee PIN" />
      <input id="newAdmPin" type="password" placeholder="New Admin PIN" />
      <label><input type="checkbox" id="lockToggle" ${state.data.settings.lockRefereeEdits ? 'checked' : ''} /> Lock Referee Edits After Submit</label>
      <label><input type="checkbox" id="ladderAdminToggle" ${state.data.settings.ladderShuffleRequiresAdmin ? 'checked' : ''} /> Ladder Shuffle Requires Admin</label>
      <button class="primary" id="btnSaveSettings">Save Security Settings</button>
    </div>
  `;

  document.getElementById('btnCreateCmp').onclick = async () => {
    try {
      state.pins.admin = document.getElementById('admPin').value;
      const teamsList = document.getElementById('cmpTeams').value.split(',').map(s => s.trim()).filter(Boolean);
      await apiPost({
        action: 'createCompetition',
        pin: state.pins.admin,
        name: document.getElementById('cmpName').value,
        format: document.getElementById('cmpFormat').value,
        teams: teamsList
      });
      renderAll();
    } catch (e) { alert(e.message); }
  };

  document.getElementById('btnDeleteCmp').onclick = async () => {
    try {
      state.pins.admin = document.getElementById('admPin').value;
      await apiPost({ action: 'deleteCompetition', pin: state.pins.admin, competitionId: state.selectedCompId });
      state.selectedCompId = state.data.competitions[0]?.id || '';
      renderAll();
    } catch (e) { alert(e.message); }
  };

  document.getElementById('btnProgress').onclick = async () => {
    try {
      state.pins.admin = document.getElementById('admPin').value;
      await apiPost({ action: 'progressRound', pin: state.pins.admin, competitionId: state.selectedCompId });
      renderAll();
    } catch (e) { alert(e.message); }
  };

  document.getElementById('btnSaveSettings').onclick = async () => {
    try {
      state.pins.admin = document.getElementById('admPin').value;
      await apiPost({
        action: 'updateSettings',
        pin: state.pins.admin,
        newRefereePin: document.getElementById('newRefPin').value || undefined,
        newAdminPin: document.getElementById('newAdmPin').value || undefined,
        lockRefereeEdits: document.getElementById('lockToggle').checked,
        ladderShuffleRequiresAdmin: document.getElementById('ladderAdminToggle').checked
      });
      alert('Settings updated.');
      renderAll();
    } catch (e) { alert(e.message); }
  };
}

document.querySelectorAll('.mode-switch button').forEach(btn => {
  btn.onclick = () => {
    document.querySelectorAll('.mode-switch button').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.mode = btn.dataset.mode;
    renderRolePanel();
  };
});

document.querySelectorAll('.view-tabs button').forEach(btn => {
  btn.onclick = () => {
    document.querySelectorAll('.view-tabs button').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.view = btn.dataset.view;
    renderView();
  };
});

document.getElementById('compSelect').onchange = e => {
  state.selectedCompId = e.target.value;
  renderAll();
};

(async () => {
  try {
    await apiGet();
    renderAll();
  } catch (e) {
    document.getElementById('viewPanel').innerHTML = `<p>Connect API_URL in <code>frontend/app.js</code> (${e.message})</p>`;
  }
})();
