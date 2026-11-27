// ══════════════════════════════════════════════════════════════
// PLAYLIST LOGS PAGE - Separate component for easier management
// ══════════════════════════════════════════════════════════════

import { useState, useEffect, useCallback } from "react";
import { API_BASE, tokenStore, authHeaders, handle401 } from "./media-admin-panel.jsx";

// Pagination component (copied from main app)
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
};

export function PlaylistLogsPage() {
  const [data,       setData]       = useState({ items: [], total: 0, pages: 1 });
  const [page,       setPage]       = useState(1);
  const [search,     setSearch]     = useState("");
  const [filterMediaId, setFilterMediaId] = useState("");
  const [filterMediaName, setFilterMediaName] = useState("");
  const [filterDate, setFilterDate] = useState("");
  const [filterSynced, setFilterSynced] = useState("");
  const [summary,    setSummary]    = useState(null);
  const [loading,    setLoading]    = useState(true);

  const load = useCallback(async (p = page) => {
    setLoading(true);
    let url = `/playlist-logs/?page=${p}&per_page=20`;
    if (search)     url += `&playlist_slug=${encodeURIComponent(search)}`;
    if (filterMediaId) url += `&media_id=${encodeURIComponent(filterMediaId)}`;
    if (filterMediaName) url += `&media_name=${encodeURIComponent(filterMediaName)}`;
    if (filterDate) url += `&start_date=${filterDate}`;
    if (filterSynced !== "") url += `&synced_only=${filterSynced}`;
    const r = await api.get(url).catch(() => ({}));
    setData({ items: r.items || [], total: r.total || 0, pages: r.pages || 1 });
    setLoading(false);
  }, [page, search, filterMediaId, filterMediaName, filterDate, filterSynced]);

  const loadSummary = useCallback(async () => {
    let url = `/playlist-logs/summary?`;
    if (filterDate) url += `&start_date=${filterDate}`;
    const r = await api.get(url).catch(() => null);
    setSummary(r);
  }, [filterDate]);

  useEffect(() => { load(1); loadSummary(); }, [search, filterMediaId, filterMediaName, filterDate, filterSynced]);
  useEffect(() => { load(page); }, [page]);

  const formatDate = (d) => d ? new Date(d).toLocaleString("pt-BR") : "—";

  return (
    <div>
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-header" style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-end" }}>
          <h3 style={{ margin: 0, flex: 1, minWidth: 200 }}>📊 Logs de Exibição de Playlist</h3>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <input type="text" placeholder="Buscar por slug..." value={search}
              onChange={e => { setSearch(e.target.value); setPage(1); }} style={{ width: 220 }} />
            <input type="text" placeholder="ID da mídia..." value={filterMediaId}
              onChange={e => { setFilterMediaId(e.target.value); setPage(1); }} style={{ width: 120 }} />
            <input type="text" placeholder="Nome da mídia..." value={filterMediaName}
              onChange={e => { setFilterMediaName(e.target.value); setPage(1); }} style={{ width: 200 }} />
            <input type="date" value={filterDate}
              onChange={e => { setFilterDate(e.target.value); setPage(1); }} style={{ width: 160 }} />
            <select value={filterSynced} onChange={e => { setFilterSynced(e.target.value); setPage(1); }} style={{ width: 140 }}>
              <option value="">Todos (sincronizados + pendentes)</option>
              <option value="true">Apenas sincronizados</option>
              <option value="false">Apenas pendentes (synced=false)</option>
            </select>
          </div>

          {summary && (
            <div style={{ display: "flex", gap: 24, fontSize: 13, color: "var(--muted)", marginTop: 8, flexWrap: "wrap" }}>
              <div><span style={{color:"var(--info)",fontWeight:700}}>{summary.totals.total_views}</span> visualizações totais</div>
              <div><span style={{color:"var(--accent)",fontWeight:700}}>{summary.totals.playlists_active}</span> playlists ativas</div>
              <div><span style={{color:"var(--neon2)",fontWeight:700}}>{summary.totals.total_duration_secs?.toFixed(0) || 0}s</span> duração total</div>
            </div>
          )}
        </div>

        <div style={{ overflowX: "auto" }}>
          <table className="table">
            <thead>
              <tr>
                <th>Data/Hora</th>
                <th>Playlist</th>
                <th>Mídia</th>
                <th>Tipo</th>
                <th style={{textAlign: "center"}}>Duração (s)</th>
                <th>Device</th>
                <th style={{textAlign: "center"}}><span className="status-badge active" style={{fontSize:10,padding:"2px 8px"}}><span className="dot"></span> Sincronizado</span></th>
                <th>Idempotency Key</th>
              </tr>
            </thead>
            <tbody>
              {data.items.length === 0 ? (
                <tr><td colSpan={8} style={{textAlign: "center", padding: 32, color: "var(--muted)"}}>Nenhum log encontrado</td></tr>
              ) : (
                data.items.map((log) => (
                  <tr key={log.id} style={{ fontSize: 12 }}>
                    <td style={{whiteSpace:"nowrap"}}>{formatDate(log.viewed_at)}</td>
                    <td style={{maxWidth:200,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
                      <strong>{log.playlist_name || log.playlist_slug}</strong>
                      <div style={{fontSize:10,color:"var(--muted)",fontFamily:"'DM Mono',monospace"}}>{log.playlist_slug}</div>
                    </td>
                    <td style={{maxWidth:200,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
                      {log.media_name || "—"}
                      {log.media_id && <span style={{fontSize:10,color:"var(--muted)",marginLeft:4}}>[#{log.media_id}]</span>}
                    </td>
                    <td>{log.media_type ? log.media_type.toUpperCase() : "—"}</td>
                    <td style={{textAlign: "center", fontFamily: "'DM Mono',monospace"}}>{log.duration_secs || "—"}</td>
                    <td style={{maxWidth:150,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",fontSize:10,fontFamily:"'DM Mono',monospace"}}>{log.device_id || "—"}</td>
                    <td style={{textAlign: "center"}}>
                      {log.synced ? (
                        <span className="status-badge active" style={{fontSize:10,padding:"2px 8px"}}><span className="dot"></span> Sim</span>
                      ) : (
                        <span className="status-badge paused" style={{fontSize:10,padding:"2px 8px"}}><span className="dot"></span> Pendente</span>
                      )}
                    </td>
                    <td style={{fontSize:9,fontFamily:"'DM Mono',monospace",color:"var(--muted)",maxWidth:200,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
                      {log.idempotency_key || "—"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Pagination page={page} pages={data.pages} total={data.total} perPage={20} onChange={setPage} />
      </div>

      {summary && summary.playlists.length > 0 && (
        <div className="card">
          <div className="card-header"><h3 style={{margin:0}}>📈 Resumo por Playlist</h3></div>
          <div style={{overflowX:"auto"}}>
            <table className="table">
              <thead>
                <tr>
                  <th>Playlist</th>
                  <th style={{textAlign: "center"}}>Visualizações</th>
                  <th style={{textAlign: "center"}}>Dias Ativos</th>
                  <th style={{textAlign: "center"}}>Duração Total (s)</th>
                </tr>
              </thead>
              <tbody>
                {summary.playlists.map((p) => (
                  <tr key={p.slug}>
                    <td><strong>{p.name || p.slug}</strong><br/><span style={{fontSize:10,color:"var(--muted)",fontFamily:"'DM Mono',monospace"}}>{p.slug}</span></td>
                    <td style={{textAlign: "center", fontWeight: 600, color: "var(--info)"}}>{p.total_views}</td>
                    <td style={{textAlign: "center"}}>{p.active_days}</td>
                    <td style={{textAlign: "center", fontFamily: "'DM Mono',monospace"}}>{p.total_duration_secs}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {summary && summary.top_media.length > 0 && (
        <div className="card">
          <div className="card-header"><h3 style={{margin:0}}>🎬 Top Mídias Mais Exibidas</h3></div>
          <div style={{overflowX:"auto"}}>
            <table className="table">
              <thead>
                <tr>
                  <th>Mídia</th>
                  <th>Tipo</th>
                  <th style={{textAlign: "center"}}>Visualizações</th>
                </tr>
              </thead>
              <tbody>
                {summary.top_media.map((m, i) => (
                  <tr key={m.media_id}>
                    <td>{m.media_name || "—"}{m.media_id && <span style={{fontSize:10,color:"var(--muted)",marginLeft:4}}>[#{m.media_id}]</span>}</td>
                    <td>{m.media_type ? m.media_type.toUpperCase() : "—"}</td>
                    <td style={{textAlign: "center", fontWeight: 600}}>{m.views}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}