// ══════════════════════════════════════════════════════════════
// PLAYERS PAGE
// ══════════════════════════════════════════════════════════════

import { useState, useEffect, useCallback } from "react";
import { API_BASE, tokenStore, authHeaders, handle401 } from "./media-admin-panel.jsx";

// ──────────────────────────────────────────────────────────────
// CUSTOM LAYOUT EDITOR — Editor visual de zonas (Admin Panel)
// ──────────────────────────────────────────────────────────────
function CustomLayoutEditorAdmin({customLayout, onChange, mediaFiles}) {
  const [selectedZoneId, setSelectedZoneId] = useState(null);
  const [editingName, setEditingName] = useState(customLayout?.name || "Meu Layout");
  const [canvasRef, setCanvasRef] = useState(null);

  const zones = customLayout?.zones || [];
  const zoneColors = ["#00f5c4", "#b060ff", "#ffb400", "#ff4444", "#44aaff", "#00ff88", "#ff88ff", "#88ffff"];
  const FIT_MODES = [
    { key: "contain", lbl: "Conter (ajustar)" },
    { key: "cover", lbl: "Cobrir (preencher)" },
    { key: "fill", lbl: "Esticar (distensionar)" },
  ];

  // Adicionar nova zona
  const addZone = () => {
    const newZone = {
      id: `zone_${Date.now()}`,
      label: String.fromCharCode(65 + zones.length),
      x: 10 + (zones.length % 3) * 30,
      y: 10 + Math.floor(zones.length / 3) * 30,
      w: 30,
      h: 30,
      fitMode: "contain",
    };
    const newLayout = { name: editingName, zones: [...zones, newZone] };
    onChange(newLayout);
    setSelectedZoneId(newZone.id);
  };

  // Atualizar zona
  const updateZone = (zoneId, updates) => {
    const newLayout = {
      name: editingName,
      zones: zones.map(z => z.id === zoneId ? { ...z, ...updates } : z),
    };
    onChange(newLayout);
  };

  // Remover zona
  const removeZone = (zoneId) => {
    const newLayout = zones.length <= 1 ? null : { name: editingName, zones: zones.filter(z => z.id !== zoneId) };
    onChange(newLayout);
    if (selectedZoneId === zoneId) setSelectedZoneId(null);
  };

  // Limpar layout
  const clearLayout = () => {
    onChange(null);
    setSelectedZoneId(null);
  };

  // Duplicar zona
  const duplicateZone = (zone) => {
    const newZone = {
      ...zone,
      id: `zone_${Date.now()}`,
      label: String.fromCharCode(65 + zones.length),
      x: Math.min(zone.x + 5, 65),
      y: Math.min(zone.y + 5, 65),
    };
    const newLayout = { name: editingName, zones: [...zones, newZone] };
    onChange(newLayout);
  };

  // Presets rápidos
  const applyPreset = (presetZones) => {
    const newLayout = { name: editingName, zones: presetZones };
    onChange(newLayout);
  };

  if (!customLayout) {
    return (
      <div>
        <div style={{display:"flex",gap:6,marginBottom:8,alignItems:"center"}}>
          <input
            className="inp"
            style={{flex:1,fontSize:11}}
            placeholder="Nome do layout..."
            value={editingName}
            onChange={e => setEditingName(e.target.value)}
          />
          <button className="btn btn-primary btn-sm" onClick={() => {
            const newLayout = { name: editingName, zones: [] };
            onChange(newLayout);
          }}>
            + CRIAR NOVO
          </button>
        </div>
        <div style={{fontSize:9,color:"var(--muted)",fontFamily:"'DM Mono',monospace"}}>
          Crie um layout personalizado definindo a área total (100%×100%) e subdividindo em zonas.
          Cada zona pode ter tamanho, posição e modo de ajuste independentes.
        </div>
      </div>
    );
  }

  const zone = zones.find(z => z.id === selectedZoneId);

  // Preview canvas
  const renderPreview = () => (
    <div className="zone-preview" style={{marginBottom: 12}}>
      <div className="zone-preview-canvas" ref={setCanvasRef} style={{position:"relative",width:"100%",height:180,background:"var(--bg3)",border:"1px solid var(--b2)",borderRadius:6,overflow:"hidden"}}>
        {zones.map((zone, i) => (
          <div
            key={zone.id}
            className={`zone-preview-zone${selectedZoneId === zone.id ? " selected" : ""}`}
            style={{
              position: "absolute",
              left: `${zone.x}%`,
              top: `${zone.y}%`,
              width: `${zone.w}%`,
              height: `${zone.h}%`,
              background: zoneColors[i % zoneColors.length] + "40",
              border: selectedZoneId === zone.id ? "2px solid var(--amber)" : `1px solid ${zoneColors[i % zoneColors.length]}`,
              borderRadius: 4,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
            onClick={() => setSelectedZoneId(zone.id)}
          >
            <span className="zone-preview-label" style={{fontSize:10,fontWeight:700,color:"var(--fg)",textShadow:"0 0 3px #000"}}>{zone.label}</span>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <div>
      {/* Header */}
      <div style={{display:"flex",gap:6,marginBottom:8,alignItems:"center",flexWrap:"wrap"}}>
        <input
          className="inp"
          style={{flex:1,minWidth:120,fontSize:11}}
          placeholder="Nome do layout..."
          value={editingName}
          onChange={e => { setEditingName(e.target.value); onChange({...customLayout, name: e.target.value}); }}
        />
        <button className="btn btn-primary btn-sm" onClick={addZone} title="Adicionar zona">+ ZONA</button>
        <button className="btn btn-ghost btn-sm" onClick={clearLayout} title="Limpar layout">🗑</button>
      </div>

      {/* Presets rápidos */}
      <div style={{display:"flex",gap:4,flexWrap:"wrap",marginBottom:8}}>
        <button className="pill" style={{fontSize:9,padding:"2px 6px"}} onClick={() => applyPreset([
          {id:`z1`,label:"A",x:0,y:0,w:50,h:100,fitMode:"contain"},
          {id:`z2`,label:"B",x:50,y:0,w:50,h:50,fitMode:"contain"},
          {id:`z3`,label:"C",x:50,y:50,w:50,h:50,fitMode:"contain"},
        ])}>📐 2-col</button>
        <button className="pill" style={{fontSize:9,padding:"2px 6px"}} onClick={() => applyPreset([
          {id:`z1`,label:"A",x:0,y:0,w:100,h:50,fitMode:"contain"},
          {id:`z2`,label:"B",x:0,y:50,w:50,h:50,fitMode:"contain"},
          {id:`z3`,label:"C",x:50,y:50,w:50,h:50,fitMode:"contain"},
        ])}>📊 2-row</button>
        <button className="pill" style={{fontSize:9,padding:"2px 6px"}} onClick={() => applyPreset([
          {id:`z1`,label:"A",x:0,y:0,w:50,h:50,fitMode:"contain"},
          {id:`z2`,label:"B",x:50,y:0,w:50,h:50,fitMode:"contain"},
          {id:`z3`,label:"C",x:0,y:50,w:50,h:50,fitMode:"contain"},
          {id:`z4`,label:"D",x:50,y:50,w:50,h:50,fitMode:"contain"},
        ])}>⧉ 2×2</button>
        <button className="pill" style={{fontSize:9,padding:"2px 6px"}} onClick={() => applyPreset([
          {id:`z1`,label:"A",x:0,y:0,w:66,h:66,fitMode:"contain"},
          {id:`z2`,label:"B",x:66,y:0,w:34,h:33,fitMode:"contain"},
          {id:`z3`,label:"C",x:66,y:33,w:34,h:33,fitMode:"contain"},
          {id:`z4`,label:"D",x:66,y:66,w:34,h:34,fitMode:"contain"},
        ])}>🎬 Hero+3</button>
        <button className="pill" style={{fontSize:9,padding:"2px 6px"}} onClick={() => applyPreset([
          {id:`z1`,label:"A",x:0,y:0,w:100,h:33,fitMode:"contain"},
          {id:`z2`,label:"B",x:0,y:33,w:100,h:34,fitMode:"contain"},
          {id:`z3`,label:"C",x:0,y:67,w:100,h:33,fitMode:"contain"},
        ])}>🖥 Video Wall</button>
      </div>

      {/* Preview visual */}
      {renderPreview()}

      {/* Lista de zonas */}
      <div className="zone-list" style={{maxHeight:200,overflow:"auto",marginBottom:8}}>
        {zones.map((zone, i) => (
          <div
            key={zone.id}
            className={`zone-list-item${selectedZoneId === zone.id ? " selected" : ""}`}
            onClick={() => setSelectedZoneId(zone.id)}
            style={{display:"flex",alignItems:"center",gap:8,padding:"6px 8px",background: selectedZoneId === zone.id ? "rgba(255,180,0,0.1)" : "var(--bg3)", border: "1px solid", borderColor: selectedZoneId === zone.id ? "var(--amber)" : "var(--b2)", borderRadius: 6, marginBottom: 4, cursor: "pointer"}}
          >
            <div className="zone-list-color" style={{width:12,height:12,borderRadius:3,background: zoneColors[i % zoneColors.length]}} />
            <div className="zone-list-info" style={{flex:1,minWidth:0}}>
              <span className="zone-list-name" style={{fontSize:11,fontFamily:"'DM Mono',monospace"}}>{zone.label} — {zone.w}%×{zone.h}% @ {zone.x}%,{zone.y}%</span>
              <span className="zone-list-pos" style={{fontSize:10,color:"var(--muted)"}}>fit: {zone.fitMode || "contain"}</span>
            </div>
            <span className="zone-list-fit" style={{fontSize:10,color:"var(--muted)",fontFamily:"'DM Mono',monospace"}}>{zone.fitMode || "contain"}</span>
            <button className="zone-list-del btn btn-ghost btn-sm" onClick={e=>{e.stopPropagation();duplicateZone(zone);}} title="Duplicar" style={{padding:"2px 6px",fontSize:10}}>📋</button>
            <button className="zone-list-del btn btn-danger btn-sm" onClick={e=>{e.stopPropagation();removeZone(zone.id);}} title="Remover" style={{padding:"2px 6px",fontSize:10}}>✕</button>
          </div>
        ))}
      </div>

      {/* Editor da zona selecionada */}
      {zone && (
        <div className="zone-form" style={{padding:12,background:"var(--bg3)",border:"1px solid var(--b2)",borderRadius:6,marginTop:8}}>
          <div style={{display:"flex",flexDirection:"column",gap:8}}>
            <div>
              <label style={{fontSize:9,color:"var(--muted)",display:"block",marginBottom:2}}>Rótulo (A-Z)</label>
              <input className="inp" style={{fontSize:11,width:60}} value={zone.label} onChange={e => updateZone(zone.id, {label: e.target.value.toUpperCase().substring(0,1)})} maxLength={1} />
            </div>
            <div>
              <label style={{fontSize:9,color:"var(--muted)",display:"block",marginBottom:2}}>Ajuste (Fit Mode)</label>
              <select className="inp" style={{fontSize:11,width:200}} value={zone.fitMode || "contain"} onChange={e => updateZone(zone.id, {fitMode: e.target.value})}>
                {FIT_MODES.map(f => <option key={f.key} value={f.key}>{f.lbl}</option>)}
              </select>
            </div>
            <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:8}}>
              <div>
                <label style={{fontSize:9,color:"var(--muted)",display:"block",marginBottom:2}}>X (%)</label>
                <input className="inp" type="number" min="0" max="95" step="1" style={{fontSize:11}} value={zone.x} onChange={e => updateZone(zone.id, {x: Math.max(0, Math.min(95, parseInt(e.target.value)||0))})} />
              </div>
              <div>
                <label style={{fontSize:9,color:"var(--muted)",display:"block",marginBottom:2}}>Y (%)</label>
                <input className="inp" type="number" min="0" max="95" step="1" style={{fontSize:11}} value={zone.y} onChange={e => updateZone(zone.id, {y: Math.max(0, Math.min(95, parseInt(e.target.value)||0))})} />
              </div>
              <div>
                <label style={{fontSize:9,color:"var(--muted)",display:"block",marginBottom:2}}>Largura (%)</label>
                <input className="inp" type="number" min="5" max="100" step="1" style={{fontSize:11}} value={zone.w} onChange={e => updateZone(zone.id, {w: Math.max(5, Math.min(100 - zone.x, parseInt(e.target.value)||5))})} />
              </div>
              <div>
                <label style={{fontSize:9,color:"var(--muted)",display:"block",marginBottom:2}}>Altura (%)</label>
                <input className="inp" type="number" min="5" max="100" step="1" style={{fontSize:11}} value={zone.h} onChange={e => updateZone(zone.id, {h: Math.max(5, Math.min(100 - zone.y, parseInt(e.target.value)||5))})} />
              </div>
            </div>
            <div style={{display:"flex",gap:4,marginTop:4}}>
              <button className="btn btn-ghost btn-sm" onClick={() => duplicateZone(zone)}>📋 Duplicar</button>
              <button className="btn btn-danger btn-sm" onClick={() => removeZone(zone.id)}>🗑 Remover</button>
            </div>
          </div>
        </div>
      )}

      {/* Dica de uso */}
      <div style={{fontSize:9,color:"var(--muted)",fontFamily:"'DM Mono',monospace",marginTop:8,lineHeight:1.5}}>
        💡 Clique numa zona no preview ou na lista para editar · Área total = 100%×100% · Cada zona reproduz mídia independente da playlist
      </div>
    </div>
  );
}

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

const TICKER_SPEED_OPTIONS = [
  { value: "slow", label: "Lento" },
  { value: "med", label: "Normal" },
  { value: "fast", label: "Rápido" },
];

const OVERLAY_POS_OPTIONS = [
  { value: "TL", label: "Sup. Esq." },
  { value: "TR", label: "Sup. Dir." },
  { value: "C", label: "Centro" },
  { value: "BL", label: "Inf. Esq." },
  { value: "BR", label: "Inf. Dir." },
];

const FIT_MODE_OPTIONS = [
  { value: "contain", label: "Conter (ajustar)" },
  { value: "cover", label: "Cobrir (preencher)" },
  { value: "fill", label: "Esticar (distensionar)" },
];

const TRANSITION_OPTIONS = [
  { value: "none", label: "Corte direto" },
  { value: "fade", label: "Fade" },
  { value: "slide-left", label: "Slide ←" },
  { value: "slide-up", label: "Slide ↑" },
  { value: "zoom-in", label: "Zoom in" },
  { value: "flip", label: "Flip" },
  { value: "glitch", label: "Glitch" },
  { value: "dissolve", label: "Dissolve" },
];

const SPLIT_LAYOUT_OPTIONS = [
  { value: "off", label: "Desligado" },
  { value: "h2", label: "Horizontal (2 lados)" },
  { value: "v2", label: "Vertical (2 lados)" },
  { value: "pip-lg", label: "PiP Grande" },
];

const GRID_LAYOUT_OPTIONS = [
  { value: "off", label: "Desligado" },
  { value: "2x1", label: "2×1 Horizontal" },
  { value: "1x2", label: "1×2 Vertical" },
  { value: "2x2", label: "2×2 Grade" },
  { value: "3x1", label: "3×1 Horizontal" },
  { value: "2x1b", label: "Grande + Pequeno" },
  { value: "3x2", label: "3×2 Grade" },
];

const FLEX_LAYOUT_OPTIONS = [
  { value: "off", label: "Desligado" },
  { value: "main-side", label: "Principal + Lateral" },
  { value: "left-stack", label: "Empilhado Esquerda" },
  { value: "top-bottom", label: "Topo + Base (3)" },
  { value: "quad-split", label: "Quad Split (4)" },
  { value: "hero-3", label: "Hero + 3" },
  { value: "video-wall", label: "Video Wall (3)" },
  { value: "portrait-main", label: "Retrato + Principal" },
];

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
    api.get("/playlists/?status=active&per_page=100").then(r => setPlaylists(r.items || [])).catch(() => {});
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
      os_type: "web", os_version: "", device_id: "", is_active: true,
      // LED / Ticker
      ticker_on: false, ticker_text: "Bem-vindo! Confira nossas ofertas especiais.", ticker_speed: "med",
      // Overlay
      overlay_on: false, overlay_text: "", overlay_pos: "BR", overlay_size: 22,
      // Display / Rendering
      fit_mode: "contain", transition: "none", img_dur: 10,
      // Visual effects
      scanlines: false, vignette: false, pip: false, hud_always: false,
      // Layout
      split_layout: "off", grid_layout: "off", flex_layout: "off", custom_layout: null,
      // Advanced
      kiosk_timer: false, ntp_sync: true,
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
      device_id: player.device_id || "", is_active: player.is_active,
      // LED / Ticker
      ticker_on: player.ticker_on ?? false,
      ticker_text: player.ticker_text || "Bem-vindo! Confira nossas ofertas especiais.",
      ticker_speed: player.ticker_speed || "med",
      // Overlay
      overlay_on: player.overlay_on ?? false,
      overlay_text: player.overlay_text || "",
      overlay_pos: player.overlay_pos || "BR",
      overlay_size: player.overlay_size ?? 22,
      // Display / Rendering
      fit_mode: player.fit_mode || "contain",
      transition: player.transition || "none",
      img_dur: player.img_dur ?? 10,
      // Visual effects
      scanlines: player.scanlines ?? false,
      vignette: player.vignette ?? false,
      pip: player.pip ?? false,
      hud_always: player.hud_always ?? false,
      // Layout
      split_layout: player.split_layout || "off",
      grid_layout: player.grid_layout || "off",
      flex_layout: player.flex_layout || "off",
      custom_layout: player.custom_layout || null,
      // Advanced
      kiosk_timer: player.kiosk_timer ?? false,
      ntp_sync: player.ntp_sync ?? true,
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
        // LED / Ticker
        ticker_on: modal.ticker_on,
        ticker_text: modal.ticker_text?.trim() || null,
        ticker_speed: modal.ticker_speed,
        // Overlay
        overlay_on: modal.overlay_on,
        overlay_text: modal.overlay_text?.trim() || null,
        overlay_pos: modal.overlay_pos,
        overlay_size: Number(modal.overlay_size),
        // Display / Rendering
        fit_mode: modal.fit_mode,
        transition: modal.transition,
        img_dur: Number(modal.img_dur),
        // Visual effects
        scanlines: modal.scanlines,
        vignette: modal.vignette,
        pip: modal.pip,
        hud_always: modal.hud_always,
        // Layout
        split_layout: modal.split_layout,
        grid_layout: modal.grid_layout,
        flex_layout: modal.flex_layout,
        custom_layout: modal.custom_layout,
        // Advanced
        kiosk_timer: modal.kiosk_timer,
        ntp_sync: modal.ntp_sync,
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

  const unlinkPlaylist = async (player) => {
    if (!confirm(`Desvincular a playlist do player "${player.name}"?`)) return;
    try {
      await api.patch(`/players/${player.id}`, { playlist_id: null });
      alert("Playlist desvinculada!");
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

                {/* LED / TICKER */}
                <div className="form-group full">
                  <label style={{display:"flex",alignItems:"center",gap:8}}>
                    <input type="checkbox" checked={modal.ticker_on} onChange={e => setModal({...modal, ticker_on: e.target.checked})} />
                    <span>📰 Ticker / Rodapé</span>
                  </label>
                </div>
                {modal.ticker_on && (
                  <>
                    <div className="form-group full">
                      <label>Texto do Ticker</label>
                      <textarea value={modal.ticker_text} onChange={e => setModal({...modal, ticker_text: e.target.value})} placeholder="Texto do ticker..." rows={2} />
                    </div>
                    <div className="form-group">
                      <label>Velocidade</label>
                      <select value={modal.ticker_speed} onChange={e => setModal({...modal, ticker_speed: e.target.value})}>
                        {TICKER_SPEED_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </select>
                    </div>
                  </>
                )}

                {/* OVERLAY TEXTO SOBREPOSTO */}
                <div className="form-group full">
                  <label style={{display:"flex",alignItems:"center",gap:8}}>
                    <input type="checkbox" checked={modal.overlay_on} onChange={e => setModal({...modal, overlay_on: e.target.checked})} />
                    <span>🏷️ Texto Sobreposto</span>
                  </label>
                </div>
                {modal.overlay_on && (
                  <>
                    <div className="form-group full">
                      <label>Texto do Overlay</label>
                      <input value={modal.overlay_text} onChange={e => setModal({...modal, overlay_text: e.target.value})} placeholder="Texto sobreposto na tela..." />
                    </div>
                    <div className="form-group">
                      <label>Posição</label>
                      <select value={modal.overlay_pos} onChange={e => setModal({...modal, overlay_pos: e.target.value})}>
                        {OVERLAY_POS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label} ({o.value})</option>)}
                      </select>
                    </div>
                    <div className="form-group">
                      <label>Tamanho (px)</label>
                      <input type="number" min="10" max="80" value={modal.overlay_size} onChange={e => setModal({...modal, overlay_size: Number(e.target.value)})} />
                    </div>
                  </>
                )}

                {/* DISPLAY / RENDERING */}
                <div className="form-group full">
                  <label>Modo de Ajuste (Fit Mode)</label>
                  <select value={modal.fit_mode} onChange={e => setModal({...modal, fit_mode: e.target.value})}>
                    {FIT_MODE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                </div>
                <div className="form-group full">
                  <label>Transição entre Mídias</label>
                  <select value={modal.transition} onChange={e => setModal({...modal, transition: e.target.value})}>
                    {TRANSITION_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                </div>
                <div className="form-group full">
                  <label>Duração por Imagem (segundos)</label>
                  <input type="range" min="2" max="60" value={modal.img_dur}
                    onChange={e => setModal({...modal, img_dur: Number(e.target.value)})}
                    style={{width: "70%"}} />
                  <span style={{fontFamily: "'DM Mono', monospace", marginLeft: 8}}>{modal.img_dur}s</span>
                </div>

                {/* VISUAL EFFECTS */}
                <div className="form-group full">
                  <div className="sec-lbl" style={{marginBottom: 8}}>EFEITOS VISUAIS</div>
                  <div className="form-group">
                    <label style={{display:"flex",alignItems:"center",gap:8}}>
                      <input type="checkbox" checked={modal.scanlines} onChange={e => setModal({...modal, scanlines: e.target.checked})} />
                      <span>📺 Scanlines</span>
                    </label>
                  </div>
                  <div className="form-group">
                    <label style={{display:"flex",alignItems:"center",gap:8}}>
                      <input type="checkbox" checked={modal.vignette} onChange={e => setModal({...modal, vignette: e.target.checked})} />
                      <span>🌑 Vinheta</span>
                    </label>
                  </div>
                  <div className="form-group">
                    <label style={{display:"flex",alignItems:"center",gap:8}}>
                      <input type="checkbox" checked={modal.pip} onChange={e => setModal({...modal, pip: e.target.checked})} />
                      <span>🖼️ Preview PiP</span>
                    </label>
                  </div>
                  <div className="form-group">
                    <label style={{display:"flex",alignItems:"center",gap:8}}>
                      <input type="checkbox" checked={modal.hud_always} onChange={e => setModal({...modal, hud_always: e.target.checked})} />
                      <span>📊 HUD sempre visível</span>
                    </label>
                  </div>
                </div>

                {/* LAYOUTS */}
                <div className="form-group full">
                  <div className="sec-lbl" style={{marginBottom: 8}}>LAYOUTS</div>

                  {/* Split Screen */}
                  <div className="form-group full">
                    <label>Split Screen</label>
                    <select value={modal.split_layout} onChange={e => setModal({...modal, split_layout: e.target.value, grid_layout: "off", flex_layout: "off", custom_layout: null})}>
                      {SPLIT_LAYOUT_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  </div>

                  {/* Grid Layout */}
                  <div className="form-group full">
                    <label>Modo Grade</label>
                    <select value={modal.grid_layout} onChange={e => setModal({...modal, grid_layout: e.target.value, split_layout: "off", flex_layout: "off", custom_layout: null})}>
                      {GRID_LAYOUT_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  </div>

                  {/* Flex Layouts */}
                  <div className="form-group full">
                    <label>Layouts Flexíveis</label>
                    <select value={modal.flex_layout} onChange={e => setModal({...modal, flex_layout: e.target.value, split_layout: "off", grid_layout: "off", custom_layout: null})}>
                      {FLEX_LAYOUT_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  </div>

                  {/* Custom Layout */}
                  <div className="form-group full">
                    <div className="sec-lbl" style={{marginBottom: 8,display:"flex",alignItems:"center",gap:8,justifyContent:"space-between"}}>
                      <span>🎨 Layout Personalizado</span>
                      {modal.custom_layout && (
                        <button type="button" className="btn btn-ghost btn-sm"
                          onClick={() => setModal({...modal, custom_layout: null, split_layout: "off", grid_layout: "off", flex_layout: "off"})}>
                          Limpar
                        </button>
                      )}
                    </div>
                    <CustomLayoutEditorAdmin
                      customLayout={modal.custom_layout}
                      onChange={(newLayout) => setModal({...modal, custom_layout: newLayout, split_layout: "off", grid_layout: "off", flex_layout: "off"})}
                      mediaFiles={[]}
                    />
                  </div>
                </div>

                {/* ADVANCED OPTIONS */}
                <div className="form-group full">
                  <div className="sec-lbl" style={{marginBottom: 8}}>OPÇÕES AVANÇADAS</div>
                  <div className="form-group">
                    <label style={{display:"flex",alignItems:"center",gap:8}}>
                      <input type="checkbox" checked={modal.kiosk_timer} onChange={e => setModal({...modal, kiosk_timer: e.target.checked})} />
                      <span>⏱️ Timer no modo quiosque</span>
                    </label>
                  </div>
                  <div className="form-group">
                    <label style={{display:"flex",alignItems:"center",gap:8}}>
                      <input type="checkbox" checked={modal.ntp_sync} onChange={e => setModal({...modal, ntp_sync: e.target.checked})} />
                      <span>🕐 Sincronizar relógio (NTP)</span>
                    </label>
                  </div>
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
                        {player.playlist_id && (
                          <button className="btn btn-warning btn-sm btn-icon" onClick={() => unlinkPlaylist(player)} title="Desvincular playlist">⛓</button>
                        )}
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