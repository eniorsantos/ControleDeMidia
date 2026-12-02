// ══════════════════════════════════════════════════════════════
// PLAYERS PAGE
// ══════════════════════════════════════════════════════════════

import { useState, useEffect, useCallback } from "react";
import { API_BASE, tokenStore, authHeaders, handle401 } from "./media-admin-panel.jsx";

// Pagination component
function Pagination({ page, pages, total, perPage, onChange }) {
  if (pages <= 1) return null;
  const start = Math.max(1, page - 2);
  const end = Math.min(pages, start + 4);
  return (
    <div className="pagination">
      <span>{total} itens</span>
      <button onClick={() => onChange(1)} disabled={page === 1} title="Primeira">««</button>
      <button onClick={() => onChange(page - 1)} disabled={page === 1} title="Anterior">«</button>
      {[...Array(end - start + 1)].map((_, i) => {
        const p = start + i;
        return (
          <button key={p} className={page === p ? "active" : ""} onClick={() => onChange(p)}>{p}</button>
        );
      })}
      <button onClick={() => onChange(page + 1)} disabled={page === pages} title="Próxima">»</button>
      <button onClick={() => onChange(pages)} disabled={page === pages} title="Última">»»</button>
    </div>
  );
}

const api = {
  get: (path) => fetch(`${API_BASE}${path}`, { headers: authHeaders() }).then(async r => {
    if (r.status === 401) { handle401(); throw new Error("Sessão expirada"); }
    const data = await r.json();
    if (!r.ok) throw new Error(data.detail || `Erro ${r.status}`);
    return data;
  }),
  post: (path, body) => fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: authHeaders(body !== null && body !== undefined ? { "Content-Type": "application/json" } : {}),
    ...(body !== null && body !== undefined ? { body: JSON.stringify(body) } : {}),
  }).then(async r => {
    if (r.status === 401) { handle401(); throw new Error("Sessão expirada"); }
    const data = await r.json();
    if (!r.ok) throw new Error(data.detail || `Erro ${r.status}`);
    return data;
  }),
  patch: (path, body) => fetch(`${API_BASE}${path}`, {
    method: "PATCH", headers: authHeaders({ "Content-Type": "application/json" }), body: JSON.stringify(body)
  }).then(async r => {
    if (r.status === 401) { handle401(); throw new Error("Sessão expirada"); }
    const data = await r.json();
    if (!r.ok) throw new Error(data.detail || `Erro ${r.status}`);
    return data;
  }),
  delete: (path) => fetch(`${API_BASE}${path}`, { method: "DELETE", headers: authHeaders() }).then(async r => {
    if (r.status === 401) { handle401(); throw new Error("Sessão expirada"); }
    const data = await r.json();
    if (!r.ok) throw new Error(data.detail || `Erro ${r.status}`);
    return data;
  }),
};

const OS_OPTIONS = [
  { value: "windows", label: "Windows" },
  { value: "linux", label: "Linux" },
  { value: "android", label: "Android" },
  { value: "ios", label: "iOS" },
  { value: "web", label: "Web (Browser)" },
  { value: "other", label: "Outro" },
];

const RESOLUTION_OPTIONS = [
  { value: "480p", label: "480p (SD)", sub: "854×480" },
  { value: "720p", label: "720p (HD)", sub: "1280×720" },
  { value: "1080p", label: "1080p (FHD)", sub: "1920×1080" },
  { value: "1440p", label: "1440p (QHD)", sub: "2560×1440" },
  { value: "4K", label: "4K (UHD)", sub: "3840×2160" },
  { value: "custom", label: "Personalizado", sub: "Manual" },
];

const STATUS_BADGES = {
  true:  { class: "status-badge active", text: "Ativo" },
  false: { class: "status-badge inactive", text: "Inativo" },
};

export function PlayersPage() {
  const [data,        setData]        = useState({ items: [], total: 0, pages: 1 });
  const [page,        setPage]        = useState(1);
  const [search,      setSearch]      = useState("");
  const [filterOs,    setFilterOs]    = useState("");
  const [filterActive, setFilterActive] = useState("");
  const [filterPlaylist, setFilterPlaylist] = useState("");
  const [playlists,   setPlaylists]   = useState([]);
  const [modal,       setModal]       = useState(null);
  const [loading,     setLoading]     = useState(true);
  const [saving,      setSaving]      = useState(false);

  // Carrega playlists para o dropdown
  useEffect(() => {
    api.get("/playlists/?status=active&per_page=200").then(r => setPlaylists(r.items || [])).catch(() => {});
  }, []);

  const load = useCallback(async (p = page) => {
    setLoading(true);
    let url = `/players/?page=${p}&per_page=20`;
    if (search)     url += `&search=${encodeURIComponent(search)}`;
    if (filterOs)   url += `&os_type=${encodeURIComponent(filterOs)}`;
    if (filterActive !== "") url += `&is_active=${filterActive}`;
    if (filterPlaylist) url += `&playlist_id=${encodeURIComponent(filterPlaylist)}`;
    const r = await api.get(url).catch(() => ({}));
    setData({ items: r.items || [], total: r.total || 0, pages: r.pages || 1 });
    setLoading(false);
  }, [page, search, filterOs, filterActive, filterPlaylist]);

  useEffect(() => { load(1); }, [search, filterOs, filterActive, filterPlaylist]);
  useEffect(() => { load(page); }, [page]);

  const osLabel = (os) => {
    const opt = OS_OPTIONS.find(o => o.value === os);
    return opt ? opt.label : os;
  };

  const formatDate = (d) => d ? new Date(d).toLocaleString("pt-BR") : "—";

  const openNew = () => {
    setModal({
      name: "", description: "", playlist_id: "", width: 1920, height: 1080,
      resolution: "1080p", resolution_custom: "",
      os_type: "web", os_version: "", device_id: "", is_active: true
    });
  };

  const openEdit = (player) => {
    setModal({
      id: player.id,
      name: player.name, description: player.description || "",
      playlist_id: player.playlist_id || "",
      width: player.width, height: player.height,
      resolution: player.resolution || "1080p", resolution_custom: player.resolution_custom || "",
      os_type: player.os_type || "web", os_version: player.os_version || "",
      device_id: player.device_id || "", is_active: player.is_active
    });
  };

  const closeModal = () => setModal(null);

  const submit = async () => {
    if (!modal.name?.trim()) { alert("Nome é obrigatório"); return; }
    setSaving(true);
    try {
      const body = {
        name: modal.name.trim(),
        description: modal.description?.trim() || null,
        playlist_id: modal.playlist_id ? Number(modal.playlist_id) : null,
        width: Number(modal.width),
        height: Number(modal.height),
        resolution: modal.resolution || null,
        resolution_custom: modal.resolution === "custom" ? modal.resolution_custom : null,
        os_type: modal.os_type,
        os_version: modal.os_version?.trim() || null,
        device_id: modal.device_id?.trim() || null,
        is_active: modal.is_active,
      };
      if (modal.id) {
        await api.patch(`/players/${modal.id}`, body);
        alert("Player atualizado!");
      } else {
        await api.post("/players/", body);
        alert("Player criado!");
      }
      closeModal();
      load(1);
    } catch(e) { alert(`Erro: ${e.message}`); }
    setSaving(false);
  };

  const del = async (player) => {
    if (!confirm(`Remover o player "${player.name}"?`)) return;
    try {
      await api.delete(`/players/${player.id}`);
      alert("Player removido!");
      load(1);
    } catch(e) { alert(`Erro: ${e.message}`); }
  };

  return (
    <div>
      {modal && (
        <div className="modal-overlay" onClick={closeModal}>
          <div className="modal" onClick={e => e.stopPropagation()} style={{maxWidth: 500}}>
            <div className="modal-header">
              <h3>{modal.id ? "Editar Player" : "Novo Player"}</h3>
              <button className="modal-close" onClick={closeModal}>✕</button>
            </div>
            <div className="modal-body" style={{padding: 20}}>
              <div className="form-grid form-grid-2">
                <div className="form-group full">
                  <label>Nome *</label>
                  <input value={modal.name} onChange={e => setModal({...modal, name: e.target.value})} placeholder="Ex: TV Recepção" />
                </div>
                <div className="form-group full">
                  <label>Descrição</label>
                  <textarea value={modal.description} onChange={e => setModal({...modal, description: e.target.value})} placeholder="Descrição opcional..." />
                </div>
                <div className="form-group">
                  <label>Playlist</label>
                  <select value={modal.playlist_id} onChange={e => setModal({...modal, playlist_id: e.target.value})}>
                    <option value="">— Sem playlist vinculada —</option>
                    {playlists.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label>Sistema Operacional</label>
                  <select value={modal.os_type} onChange={e => setModal({...modal, os_type: e.target.value})}>
                    {OS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label>Resolução</label>
                  <select value={modal.resolution} onChange={e => setModal({...modal, resolution: e.target.value, resolution_custom: e.target.value === "custom" ? "" : modal.resolution_custom})}>
                    {RESOLUTION_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                </div>
                {modal.resolution === "custom" && (
                  <>
                    <div className="form-group">
                      <label>Largura Personalizada (px)</label>
                      <input type="number" min="1" max="7680" value={modal.resolution_custom?.split("x")[0] || 1920}
                        onChange={e => setModal({...modal, resolution_custom: `${Number(e.target.value)}x${modal.resolution_custom?.split("x")[1] || 1080}`})} />
                    </div>
                    <div className="form-group">
                      <label>Altura Personalizada (px)</label>
                      <input type="number" min="1" max="4320" value={modal.resolution_custom?.split("x")[1] || 1080}
                        onChange={e => setModal({...modal, resolution_custom: `${modal.resolution_custom?.split("x")[0] || 1920}x${Number(e.target.value)}`})} />
                    </div>
                  </>
                )}
                <div className="form-group">
                  <label>Largura (px)</label>
                  <input type="number" min="1" max="7680" value={modal.width} onChange={e => setModal({...modal, width: Number(e.target.value)})} />
                </div>
                <div className="form-group">
                  <label>Altura (px)</label>
                  <input type="number" min="1" max="4320" value={modal.height} onChange={e => setModal({...modal, height: Number(e.target.value)})} />
                </div>
                <div className="form-group">
                  <label>Versão do SO</label>
                  <input value={modal.os_version} onChange={e => setModal({...modal, os_version: e.target.value})} placeholder="Ex: 10, 11, 22.04" />
                </div>
                <div className="form-group">
                  <label>Device ID (opcional)</label>
                  <input value={modal.device_id} onChange={e => setModal({...modal, device_id: e.target.value})} placeholder="ID único do dispositivo" style={{fontFamily: "'DM Mono', monospace", fontSize: 12}} />
                </div>
                <div className="form-group">
                  <label>Status</label>
                  <select value={String(modal.is_active)} onChange={e => setModal({...modal, is_active: e.target.value === "true"})}>
                    <option value="true">Ativo</option>
                    <option value="false">Inativo</option>
                  </select>
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-ghost" onClick={closeModal}>Cancelar</button>
              <button className="btn btn-primary" onClick={submit} disabled={saving}>
                {saving ? "Salvando..." : modal.id ? "Atualizar" : "Criar"}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="card">
        <div className="card-header" style={{display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12}}>
          <h3 style={{margin: 0}}>🖥 Players</h3>
          <button className="btn btn-primary" onClick={openNew}>+ Novo Player</button>
        </div>

        <div className="card-header" style={{display: "flex", gap: 8, flexWrap: "wrap"}}>
          <input type="text" placeholder="Buscar por nome..." value={search}
            onChange={e => { setSearch(e.target.value); setPage(1); }} style={{width: 220}} />
          <select value={filterOs} onChange={e => { setFilterOs(e.target.value); setPage(1); }} style={{width: 160}}>
            <option value="">Todos os SOs</option>
            {OS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <select value={filterActive} onChange={e => { setFilterActive(e.target.value); setPage(1); }} style={{width: 140}}>
            <option value="">Todos</option>
            <option value="true">Ativos</option>
            <option value="false">Inativos</option>
          </select>
          <select value={filterPlaylist} onChange={e => { setFilterPlaylist(e.target.value); setPage(1); }} style={{width: 200}}>
            <option value="">Todas as playlists</option>
            <option value="0">— Sem playlist —</option>
            {playlists.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>

        <div style={{overflowX: "auto"}}>
          <table className="table">
            <thead>
              <tr>
                <th>Nome</th>
                <th>Playlist</th>
                <th>Dimensões</th>
                <th>Resolução</th>
                <th>Sistema</th>
                <th>Device ID</th>
                <th>Status</th>
                <th>Última vez</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {data.items.length === 0 ? (
                <tr><td colSpan={9} style={{textAlign: "center", padding: 32, color: "var(--muted)"}}>Nenhum player encontrado</td></tr>
              ) : (
                data.items.map((player) => (
                  <tr key={player.id}>
                    <td><strong>{player.name}</strong>{player.description && <><br/><span style={{fontSize:11,color:"var(--muted)"}}>{player.description}</span></>}</td>
                    <td>
                      {player.playlist_id ? (
                        <>
                          {player.playlist?.name || `ID: ${player.playlist_id}`}
                          <><br/><span style={{fontSize:10,color:"var(--muted)",fontFamily:"'DM Mono',monospace"}}>#{player.playlist_id}</span></>
                        </>
                      ) : (
                        <span style={{color:"var(--muted)"}}>— Sem playlist —</span>
                      )}
                    </td>
                    <td style={{fontFamily:"'DM Mono',monospace"}}>{player.width} × {player.height}</td>
                    <td style={{fontFamily:"'DM Mono',monospace",fontSize:11}}>
                      {player.resolution === "custom" && player.resolution_custom
                        ? player.resolution_custom
                        : player.resolution || "—"}
                    </td>
                    <td>{osLabel(player.os_type)}</td>
                    <td style={{fontFamily:"'DM Mono',monospace",fontSize:11,color:player.device_id?"var(--info)":"var(--muted)"}}>{player.device_id || "—"}</td>
                    <td><span className={STATUS_BADGES[player.is_active].class} style={{fontSize:10,padding:"2px 8px"}}><span className="dot"></span> {STATUS_BADGES[player.is_active].text}</span></td>
                    <td style={{whiteSpace:"nowrap",fontSize:12}}>{formatDate(player.last_seen_at)}</td>
                    <td>
                      <div style={{display:"flex",gap:4}}>
                        <button className="btn btn-ghost btn-sm btn-icon" onClick={() => openEdit(player)} title="Editar">✏</button>
                        <button className="btn btn-danger btn-sm btn-icon" onClick={() => del(player)} title="Remover">🗑</button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Pagination page={page} pages={data.pages} total={data.total} perPage={20} onChange={setPage} />
      </div>
    </div>
  );
}