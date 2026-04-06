/* =============================================
   PANEL DE PRODUCTIVIDAD — app.js v2.0
   ============================================= */
"use strict";

// ─── CONSTANTS ───
const DB_USERS_KEY   = "panel_users_db_v2";
const SESSION_KEY    = "panel_user_session_v2";
const STORAGE_KEY    = "panel_productividad_actividades_v2";
const NOTES_KEY      = "panel_productividad_notas_v2";
const PREFS_KEY      = "panel_prefs_v2";
const DIAS_VISIBILIDAD_FINALIZADO = 5;

// ─── STATE ───
let usersDB   = [];
let actividades = [];
let notas     = [];
let currentUser = null;
let prefs     = { theme: "light", notifVencidas: true, notifLunes: true, notifSonido: false };
let sortState = { key: null, direction: null };
let colaboradorSeleccionado = "";
let dragSrcId = null;

// ─── INIT ───
document.addEventListener("DOMContentLoaded", async () => {
  cargarUsuariosDB();
  cargarPrefs();
  applyTheme(prefs.theme);
  checkLogin();
  await cargarCarpetaAutoGuardadoDesdeSesion();
  setGreeting();
  setupPasswordStrength();
});

// ─── HELPERS ───
function hoyISO() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
}
function pad(n) { return String(n).padStart(2,"0"); }
function ahoraMarca() {
  const d = new Date();
  return `${d.getFullYear()}${pad(d.getMonth()+1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}
function yyyyMmDdLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
}
function diferenciaDias(f1, f2) {
  return Math.floor((new Date(f2+"T00:00:00") - new Date(f1+"T00:00:00")) / 86400000);
}
function limpiarTextoId(t) {
  return String(t||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^A-Za-z0-9]/g,"").toUpperCase();
}
function esTareaVencida(item) {
  return item.estado !== "Finalizado" && !!item.fechaCompromiso && item.fechaCompromiso < hoyISO();
}
function textoVencida(item) { return esTareaVencida(item) ? "Sí" : "No"; }
function escapeHtml(v) {
  return String(v||"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
}
function generarIdActividad(colab, act) {
  return `${limpiarTextoId(colab).slice(0,5)}-${limpiarTextoId(act).slice(0,5)}-${ahoraMarca()}-${Math.random().toString(36).slice(2,5).toUpperCase()}`;
}
function getInitials(name) {
  const parts = String(name||"").trim().split(" ");
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return (parts[0]||"U").slice(0,2).toUpperCase();
}
function formatDate(dateStr) {
  if (!dateStr) return "-";
  const [y,m,d] = dateStr.split("-");
  return `${d}/${m}/${y}`;
}
function daysUntil(dateStr) {
  if (!dateStr) return null;
  return diferenciaDias(hoyISO(), dateStr);
}

// ─── TOAST ───
function showToast(msg, type = "info", duration = 3000) {
  const icons = { success: "✅", error: "❌", warning: "⚠️", info: "ℹ️" };
  const c = document.getElementById("toastContainer");
  if (!c) return;
  const t = document.createElement("div");
  t.className = `toast ${type}`;
  t.textContent = `${icons[type]||""} ${msg}`;
  c.appendChild(t);
  setTimeout(() => { if (t.parentNode) c.removeChild(t); }, duration + 300);
}

// ─── PREFERENCES ───
function cargarPrefs() {
  const data = localStorage.getItem(PREFS_KEY);
  if (data) {
    try { Object.assign(prefs, JSON.parse(data)); } catch(e) {}
  }
  if (document.getElementById("notifVencidas")) {
    document.getElementById("notifVencidas").checked = !!prefs.notifVencidas;
    document.getElementById("notifLunes").checked    = !!prefs.notifLunes;
    document.getElementById("notifSonido").checked   = !!prefs.notifSonido;
  }
}
function savePrefs() {
  prefs.notifVencidas = document.getElementById("notifVencidas")?.checked ?? true;
  prefs.notifLunes    = document.getElementById("notifLunes")?.checked ?? true;
  prefs.notifSonido   = document.getElementById("notifSonido")?.checked ?? false;
  localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  showToast("Preferencias guardadas", "success");
}

// ─── THEME ───
function applyTheme(theme) {
  document.body.className = `theme-${theme}`;
  prefs.theme = theme;
  localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  const btn = document.getElementById("themeToggle");
  if (btn) btn.textContent = theme === "dark" ? "☀️" : "🌙";
}
function setTheme(t) { applyTheme(t); showToast(`Tema "${t}" aplicado`, "success"); }
function toggleTheme() {
  const themes = ["light","dark","ocean"];
  const next = themes[(themes.indexOf(prefs.theme)+1) % themes.length];
  applyTheme(next);
}

// ─── GREETING ───
function setGreeting() {
  const h = new Date().getHours();
  let greet = h < 12 ? "Buenos días" : h < 18 ? "Buenas tardes" : "Buenas noches";
  const el = document.getElementById("dashboardGreeting");
  if (el) el.textContent = currentUser ? `${greet}, ${currentUser.name.split(" ")[0]} 👋` : greet;
}

// ─── PASSWORD STRENGTH ───
function setupPasswordStrength() {
  const inp = document.getElementById("regPassword");
  if (!inp) return;
  inp.addEventListener("input", () => {
    const v = inp.value;
    const el = document.getElementById("passStrength");
    if (!el) return;
    if (v.length === 0) { el.textContent = ""; return; }
    let strength = 0;
    if (v.length >= 8) strength++;
    if (/[A-Z]/.test(v)) strength++;
    if (/[0-9]/.test(v)) strength++;
    if (/[^A-Za-z0-9]/.test(v)) strength++;
    const labels = ["Muy débil","Débil","Aceptable","Fuerte"];
    const colors = ["#dc2626","#d97706","#2563eb","#16a34a"];
    el.textContent = `Fortaleza: ${labels[strength-1]||"Muy débil"}`;
    el.style.color = colors[strength-1]||colors[0];
  });
}

function togglePass(id) {
  const inp = document.getElementById(id);
  if (!inp) return;
  inp.type = inp.type === "password" ? "text" : "password";
}

// ─── AUTH ───
function cargarUsuariosDB() {
  const d = localStorage.getItem(DB_USERS_KEY);
  usersDB = d ? JSON.parse(d) : [];
}
function guardarUsuariosDB() {
  localStorage.setItem(DB_USERS_KEY, JSON.stringify(usersDB));
  programarAutoGuardado();
}
function showAuthBox(boxId) {
  ["loginBox","registerBox","recoverBox"].forEach(id => {
    document.getElementById(id).classList.add("hidden");
  });
  document.getElementById(boxId).classList.remove("hidden");
}
function registerUser() {
  const name     = document.getElementById("regFullName").value.trim();
  const role     = document.getElementById("regRole").value.trim();
  const username = document.getElementById("regUsername").value.trim().toLowerCase();
  const password = document.getElementById("regPassword").value;

  if (!name || !role || !username || !password) { showToast("Complete todos los campos","error"); return; }
  if (usersDB.find(u => u.username === username)) { showToast("Nombre de usuario ya existe","error"); return; }
  if (password.length < 4) { showToast("La contraseña debe tener al menos 4 caracteres","warning"); return; }

  usersDB.push({ name, role, username, password });
  guardarUsuariosDB();
  showToast("Usuario registrado exitosamente","success");
  document.getElementById("registerForm").reset();
  showAuthBox("loginBox");
}
function loginUser() {
  const username = document.getElementById("loginUsername").value.trim().toLowerCase();
  const password = document.getElementById("loginPassword").value;
  const user = usersDB.find(u => u.username === username && u.password === password);
  if (user) {
    currentUser = { username: user.username, name: user.name, role: user.role };
    localStorage.setItem(SESSION_KEY, JSON.stringify(currentUser));
    document.getElementById("loginForm").reset();
    checkLogin();
  } else {
    showToast("Usuario o contraseña incorrectos","error");
  }
}
function recoverPassword() {
  const username = document.getElementById("recoverUsername").value.trim().toLowerCase();
  const user = usersDB.find(u => u.username === username);
  if (user) {
    alert(`(Simulación) La contraseña para '${username}' es: ${user.password}`);
    document.getElementById("recoverForm").reset();
    showAuthBox("loginBox");
  } else {
    showToast("Usuario no encontrado","error");
  }
}
function isUserAdmin() {
  if (!currentUser) return false;
  const r = currentUser.role.toLowerCase();
  return r.includes("admin") || r.includes("gerente");
}
function checkLogin() {
  const session = localStorage.getItem(SESSION_KEY);
  if (session) {
    currentUser = JSON.parse(session);
    document.getElementById("authOverlay").classList.add("hidden");
    document.getElementById("mainContainer").classList.remove("hidden");
    setupUI();
    initApp();
    checkMondayAlert();
  } else {
    document.getElementById("authOverlay").classList.remove("hidden");
    document.getElementById("mainContainer").classList.add("hidden");
    showAuthBox("loginBox");
  }
}
function logout() {
  if (!confirm("¿Cerrar sesión?")) return;
  localStorage.removeItem(SESSION_KEY);
  currentUser = null;
  checkLogin();
}

function setupUI() {
  const initials = getInitials(currentUser.name);
  const sidebarAvatar = document.getElementById("sidebarAvatar");
  const topbarAvatar  = document.getElementById("topbarAvatar");
  const sidebarName   = document.getElementById("sidebarUserName");
  const sidebarRole   = document.getElementById("sidebarUserRole");
  const topbarName    = document.getElementById("topbarUserName");

  if (sidebarAvatar) sidebarAvatar.textContent = initials;
  if (topbarAvatar)  topbarAvatar.textContent  = initials;
  if (sidebarName)   sidebarName.textContent   = currentUser.name;
  if (sidebarRole)   sidebarRole.textContent   = currentUser.role + (isUserAdmin() ? " 🛡️" : "");
  if (topbarName)    topbarName.textContent     = currentUser.name.split(" ")[0];

  // Admin-only elements
  const adminSections = ["adminChartSection","adminCard","navReportes"];
  adminSections.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = isUserAdmin() ? "" : "none";
  });
  const adminTools2 = document.getElementById("adminTools2");
  if (adminTools2) adminTools2.style.display = isUserAdmin() ? "flex" : "none";

  // Profile info
  renderProfileInfo();
  cargarPrefs();
  setGreeting();
}

function renderProfileInfo() {
  const el = document.getElementById("profileInfo");
  if (!el || !currentUser) return;
  el.innerHTML = `
    <div class="profile-row"><label>Nombre</label><span>${escapeHtml(currentUser.name)}</span></div>
    <div class="profile-row"><label>Cargo</label><span>${escapeHtml(currentUser.role)}</span></div>
    <div class="profile-row"><label>Usuario</label><span>${escapeHtml(currentUser.username)}</span></div>
    <div class="profile-row"><label>Nivel</label><span>${isUserAdmin() ? "🛡️ Administrador" : "👤 Usuario"}</span></div>
  `;
}

function editarPerfil() {
  const nuevoNombre = prompt("Nuevo nombre completo:", currentUser.name);
  const nuevoCargo  = prompt("Nuevo cargo:", currentUser.role);
  if (nuevoNombre === null || nuevoCargo === null) return;
  if (nuevoNombre.trim()) {
    const user = usersDB.find(u => u.username === currentUser.username);
    if (user) {
      if (nuevoNombre.trim()) { user.name = nuevoNombre.trim(); currentUser.name = user.name; }
      if (nuevoCargo.trim())  { user.role = nuevoCargo.trim();  currentUser.role = user.role; }
      guardarUsuariosDB();
      localStorage.setItem(SESSION_KEY, JSON.stringify(currentUser));
      setupUI();
      showToast("Perfil actualizado","success");
    }
  }
}

// ─── USER MANAGEMENT ───
function abrirModalUsuarios() {
  if (!isUserAdmin()) return;
  document.getElementById("usersModalOverlay").classList.remove("hidden");
  renderTablaUsuarios();
}
function cerrarModalUsuarios() { document.getElementById("usersModalOverlay").classList.add("hidden"); }

function renderTablaUsuarios() {
  const tbody = document.getElementById("tbodyUsuarios");
  tbody.innerHTML = "";
  usersDB.forEach(u => {
    const isAdm = u.role.toLowerCase().includes("admin") || u.role.toLowerCase().includes("gerente");
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${escapeHtml(u.username)}</td>
      <td>${escapeHtml(u.name)}</td>
      <td>${escapeHtml(u.role)}</td>
      <td>${isAdm ? `<span class="badge badge-info">Admin</span>` : `<span class="badge baja">Usuario</span>`}</td>
      <td class="action-links">
        <button class="btn-secondary" onclick="editarUsuarioInfo('${u.username}')">✎</button>
        <button class="btn-danger" onclick="eliminarUsuario('${u.username}')">×</button>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

function editarUsuarioInfo(username) {
  const u = usersDB.find(x => x.username === username);
  if (!u) return;
  const nuevoNombre = prompt("Nuevo nombre:", u.name);
  const nuevoCargo  = prompt("Nuevo cargo:", u.role);
  if (nuevoNombre !== null && nuevoNombre.trim()) u.name = nuevoNombre.trim();
  if (nuevoCargo  !== null && nuevoCargo.trim())  u.role = nuevoCargo.trim();
  guardarUsuariosDB();
  renderTablaUsuarios();
  showToast("Usuario actualizado","success");
}

function eliminarUsuario(username) {
  if (username === currentUser.username) { showToast("No puedes eliminar tu propio usuario","warning"); return; }
  if (confirm(`¿Eliminar usuario '${username}'?`)) {
    usersDB = usersDB.filter(x => x.username !== username);
    guardarUsuariosDB();
    renderTablaUsuarios();
    showToast("Usuario eliminado","success");
  }
}

// ─── APP CORE ───
function initApp() {
  cargarActividades();
  cargarNotas();
  normalizarFechasFinalizacion();
  if (isUserAdmin()) actualizarFiltroColaborador();
  showSection("dashboard");
}

function cargarActividades() {
  const data = localStorage.getItem(STORAGE_KEY);
  actividades = data ? JSON.parse(data) : [];
}
function guardarActividades() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(actividades));
  programarAutoGuardado();
}

function normalizarFechasFinalizacion() {
  let cambios = false;
  actividades.forEach(a => {
    if (!a.idActividad) { a.idActividad = generarIdActividad(a.colaborador||"U", a.actividad||"T"); cambios = true; }
    if (a.estado === "Finalizado" && !a.fechaFinalizacion) { a.fechaFinalizacion = hoyISO(); cambios = true; }
    if (a.estado !== "Finalizado" && a.fechaFinalizacion)  { a.fechaFinalizacion = ""; cambios = true; }
  });
  if (cambios) guardarActividades();
}

function obtenerActividadesPermitidas() {
  if (isUserAdmin()) {
    return colaboradorSeleccionado
      ? actividades.filter(a => a.colaborador === colaboradorSeleccionado)
      : actividades;
  }
  return actividades.filter(a => a.colaborador === currentUser.name);
}

// ─── NAVIGATION ───
function showSection(sectionId) {
  document.querySelectorAll(".section").forEach(s => s.classList.remove("active"));
  document.querySelectorAll(".nav-item").forEach(n => n.classList.remove("active"));

  const sec = document.getElementById(`section-${sectionId}`);
  if (sec) sec.classList.add("active");
  const nav = document.querySelector(`[data-section="${sectionId}"]`);
  if (nav) nav.classList.add("active");

  const titles = {
    dashboard: "Dashboard",
    actividades: "Actividades",
    kanban: "Tablero Kanban",
    eisenhower: "Matriz Eisenhower",
    notas: "Notas Rápidas",
    reportes: "Reportes",
    configuracion: "Configuración"
  };
  const breadEl = document.getElementById("breadcrumbTitle");
  if (breadEl) breadEl.textContent = titles[sectionId] || sectionId;

  closeSidebar();
  renderSection(sectionId);
  window.scrollTo(0, 0);
}

function renderSection(sectionId) {
  switch (sectionId) {
    case "dashboard":    renderDashboard(); break;
    case "actividades":  renderTabla(); break;
    case "kanban":       renderKanban(); break;
    case "eisenhower":   renderMatriz(); break;
    case "notas":        renderNotas(); break;
    case "reportes":     renderReportes(); break;
    case "configuracion": renderProfileInfo(); break;
  }
}

function renderAll() {
  const activeSec = document.querySelector(".section.active");
  if (activeSec) {
    const id = activeSec.id.replace("section-","");
    renderSection(id);
  }
  updateBadges();
}

function updateBadges() {
  const data = obtenerActividadesPermitidas();
  const pending = data.filter(a => a.estado !== "Finalizado").length;
  document.getElementById("badgeActividades").textContent = pending;
  const notesCount = obtenerNotasPermitidas().length;
  document.getElementById("badgeNotas").textContent = notesCount;
}

// ─── SIDEBAR ───
function openSidebar() {
  document.getElementById("sidebar").classList.add("open");
  document.getElementById("sidebarOverlay").classList.remove("hidden");
  document.body.style.overflow = "hidden";
}
function closeSidebar() {
  document.getElementById("sidebar").classList.remove("open");
  document.getElementById("sidebarOverlay").classList.add("hidden");
  document.body.style.overflow = "";
}

// ─── ACTIVITY MODAL ───
function abrirModalActividad() {
  if (!document.getElementById("editId").value) {
    document.getElementById("fechaInicio").value = hoyISO();
    document.getElementById("modalTitle").textContent = "Nueva Actividad";
    document.getElementById("btnGuardar").textContent = "💾 Guardar actividad";
  }
  document.getElementById("activityModalOverlay").classList.remove("hidden");
}
function cerrarModalActividad() {
  document.getElementById("activityModalOverlay").classList.add("hidden");
  document.getElementById("editId").value = "";
  document.getElementById("activityForm").reset();
}

function guardarActividad() {
  const reqs = ["fechaInicio","fechaCompromiso","actividad","estado","prioridad","cuadrante"];
  if (reqs.some(id => !document.getElementById(id).value.trim())) {
    showToast("Complete todos los campos requeridos (*)","error"); return;
  }
  const editId    = document.getElementById("editId").value;
  const estadoSel = document.getElementById("estado").value;
  const datos = {
    fechaInicio:     document.getElementById("fechaInicio").value.trim(),
    fechaCompromiso: document.getElementById("fechaCompromiso").value.trim(),
    actividad:       document.getElementById("actividad").value.trim(),
    prioridad:       document.getElementById("prioridad").value,
    cuadrante:       document.getElementById("cuadrante").value,
    estado:          estadoSel,
    observacion:     document.getElementById("observacion").value.trim()
  };

  if (editId) {
    const i = actividades.findIndex(a => a.idActividad === editId);
    if (i > -1) {
      Object.assign(actividades[i], datos);
      if (estadoSel === "Finalizado" && !actividades[i].fechaFinalizacion) actividades[i].fechaFinalizacion = hoyISO();
      if (estadoSel !== "Finalizado") actividades[i].fechaFinalizacion = "";
    }
    showToast("Actividad actualizada","success");
  } else {
    datos.idActividad     = generarIdActividad(currentUser.name, datos.actividad);
    datos.fecha           = hoyISO();
    datos.colaborador     = currentUser.name;
    datos.cargo           = currentUser.role;
    datos.fechaFinalizacion = estadoSel === "Finalizado" ? hoyISO() : "";
    actividades.push(datos);
    showToast("Actividad creada","success");
  }

  guardarActividades();
  if (isUserAdmin()) actualizarFiltroColaborador();
  renderAll();
  cerrarModalActividad();
}

function editarActividad(id) {
  const act = actividades.find(a => a.idActividad === id);
  if (!act || (!isUserAdmin() && act.colaborador !== currentUser.name)) return;
  document.getElementById("editId").value           = act.idActividad;
  document.getElementById("fechaInicio").value      = act.fechaInicio || "";
  document.getElementById("fechaCompromiso").value  = act.fechaCompromiso || "";
  document.getElementById("actividad").value        = act.actividad || "";
  document.getElementById("prioridad").value        = act.prioridad || "";
  document.getElementById("cuadrante").value        = act.cuadrante || "";
  document.getElementById("estado").value           = act.estado || "";
  document.getElementById("observacion").value      = act.observacion || "";
  document.getElementById("modalTitle").textContent = "✎ Editar Actividad";
  document.getElementById("btnGuardar").textContent = "💾 Actualizar actividad";
  abrirModalActividad();
}

function eliminarActividad(id) {
  const act = actividades.find(a => a.idActividad === id);
  if (!act || (!isUserAdmin() && act.colaborador !== currentUser.name)) return;
  if (confirm("¿Eliminar esta actividad?")) {
    actividades = actividades.filter(a => a.idActividad !== id);
    guardarActividades();
    if (isUserAdmin()) actualizarFiltroColaborador();
    renderAll();
    showToast("Actividad eliminada","success");
  }
}

function verDetalleActividad(id) {
  const act = actividades.find(a => a.idActividad === id);
  if (!act) return;
  const el = document.getElementById("detailContent");
  const vencida = esTareaVencida(act);
  el.innerHTML = `
    <div class="detail-row"><div class="detail-label">ID</div><div><code style="font-size:12px;background:var(--surface-2);padding:3px 6px;border-radius:4px;">${escapeHtml(act.idActividad)}</code></div></div>
    <div class="detail-row"><div class="detail-label">Colaborador</div><div>${escapeHtml(act.colaborador)} — ${escapeHtml(act.cargo)}</div></div>
    <div class="detail-row"><div class="detail-label">Actividad</div><div><strong>${escapeHtml(act.actividad)}</strong></div></div>
    <div class="detail-row"><div class="detail-label">Estado</div><div><span class="status status-${(act.estado||"").toLowerCase().replace(/ /g,"")}">${escapeHtml(act.estado)}</span></div></div>
    <div class="detail-row"><div class="detail-label">Prioridad</div><div><span class="badge ${(act.prioridad||"").toLowerCase()}">${escapeHtml(act.prioridad)}</span></div></div>
    <div class="detail-row"><div class="detail-label">Cuadrante</div><div>${escapeHtml(act.cuadrante)}</div></div>
    <div class="detail-row"><div class="detail-label">Inicio</div><div>${formatDate(act.fechaInicio)}</div></div>
    <div class="detail-row"><div class="detail-label">Compromiso</div><div>${formatDate(act.fechaCompromiso)} ${vencida ? `<span class="vencida-si">⚠️ Vencida</span>` : ""}</div></div>
    <div class="detail-row"><div class="detail-label">Finalización</div><div>${formatDate(act.fechaFinalizacion)}</div></div>
    <div class="detail-row"><div class="detail-label">Observación</div><div>${escapeHtml(act.observacion||"-")}</div></div>
  `;
  const btnEdit = document.getElementById("btnEditFromDetail");
  if (btnEdit) btnEdit.onclick = () => { cerrarModalDetalle(); editarActividad(id); };
  document.getElementById("detailModalOverlay").classList.remove("hidden");
}
function cerrarModalDetalle() { document.getElementById("detailModalOverlay").classList.add("hidden"); }

// ─── RENDER DASHBOARD ───
function renderDashboard() {
  renderStats();
  renderUpcoming();
  renderRecent();
  renderDonutCharts();
  if (isUserAdmin()) renderGraficoCumplimiento();
}

function renderStats() {
  const data = obtenerActividadesPermitidas();
  const total = data.length;
  const fin   = data.filter(a => a.estado === "Finalizado").length;
  const ven   = data.filter(esTareaVencida).length;
  const pct   = total ? Math.round((fin / total) * 100) : 0;

  const sv = id => { const el = document.getElementById(id); if(el) el.textContent = id === "statCumplimiento" ? pct+"%" : (id === "statTotal" ? total : id === "statFinalizadas" ? fin : ven); };
  sv("statTotal"); sv("statFinalizadas"); sv("statVencidas"); sv("statCumplimiento");

  const bar = document.getElementById("progressBar");
  if (bar) bar.style.width = pct + "%";
}

function renderUpcoming() {
  const list = document.getElementById("upcomingList");
  if (!list) return;
  const today = hoyISO();
  const future = hoyISO().replace(/\d{2}$/, v => pad(parseInt(v) + 7));

  const items = obtenerActividadesPermitidas()
    .filter(a => a.estado !== "Finalizado" && a.fechaCompromiso)
    .sort((a,b) => a.fechaCompromiso.localeCompare(b.fechaCompromiso))
    .slice(0, 8);

  list.innerHTML = "";
  if (!items.length) { list.innerHTML = `<div class="empty-note text-center">No hay vencimientos próximos</div>`; return; }

  items.forEach(a => {
    const days = daysUntil(a.fechaCompromiso);
    const overdue = days !== null && days < 0;
    const near    = days !== null && days >= 0 && days <= 3;
    const cls     = overdue ? "overdue" : near ? "" : "ok";
    const dayTxt  = overdue ? `Vencida hace ${Math.abs(days)}d` : days === 0 ? "Vence hoy" : `${days}d`;
    const color   = overdue ? "var(--danger)" : near ? "var(--warning)" : "var(--success)";
    const d = document.createElement("div");
    d.className = `upcoming-item ${cls}`;
    d.innerHTML = `
      <div class="upcoming-meta">
        <div class="upcoming-title">${escapeHtml(a.actividad)}</div>
        <div class="upcoming-date">${escapeHtml(a.colaborador)} · ${formatDate(a.fechaCompromiso)}</div>
      </div>
      <span class="upcoming-days" style="color:${color}">${dayTxt}</span>
    `;
    list.appendChild(d);
  });
}

function renderRecent() {
  const el = document.getElementById("recentList");
  if (!el) return;
  const items = [...obtenerActividadesPermitidas()]
    .sort((a,b) => (b.fecha||"").localeCompare(a.fecha||""))
    .slice(0, 6);

  el.innerHTML = "";
  if (!items.length) { el.innerHTML = `<div class="empty-note text-center mt-12">Sin actividades recientes</div>`; return; }

  items.forEach(a => {
    const colors = { "Finalizado":"var(--success)", "En proceso":"var(--info)", "En espera":"var(--warning)", "Pendiente":"var(--muted)" };
    const d = document.createElement("div");
    d.className = "recent-item";
    d.onclick = () => verDetalleActividad(a.idActividad);
    d.innerHTML = `
      <div class="recent-dot" style="background:${colors[a.estado]||'var(--muted)'}"></div>
      <div class="recent-text">
        <div class="recent-title">${escapeHtml(a.actividad)}</div>
        <div class="recent-sub">${escapeHtml(a.colaborador)} · ${formatDate(a.fecha)}</div>
      </div>
      <div class="recent-meta">
        <span class="badge ${(a.prioridad||"").toLowerCase()}">${escapeHtml(a.prioridad)}</span>
        <span class="status status-${(a.estado||"").toLowerCase().replace(/ /g,"")}" style="font-size:10px;padding:2px 7px;">${escapeHtml(a.estado)}</span>
      </div>
    `;
    el.appendChild(d);
  });
}

// ─── DONUT CHARTS (Canvas) ───
function renderDonutCharts() {
  const data = obtenerActividadesPermitidas();

  // Status chart
  const statusData = {
    "Pendiente": data.filter(a => a.estado === "Pendiente").length,
    "En proceso": data.filter(a => a.estado === "En proceso").length,
    "En espera": data.filter(a => a.estado === "En espera").length,
    "Finalizado": data.filter(a => a.estado === "Finalizado").length
  };
  const statusColors = ["#64748b","#2563eb","#d97706","#16a34a"];
  drawDonut("statusChartCanvas", "statusLegend", statusData, statusColors);

  // Priority chart
  const prioData = {
    "Alta":  data.filter(a => a.prioridad === "Alta").length,
    "Media": data.filter(a => a.prioridad === "Media").length,
    "Baja":  data.filter(a => a.prioridad === "Baja").length
  };
  const prioColors = ["#dc2626","#d97706","#16a34a"];
  drawDonut("priorityChartCanvas", "priorityLegend", prioData, prioColors);
}

function drawDonut(canvasId, legendId, dataObj, colors) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const keys = Object.keys(dataObj);
  const vals = keys.map(k => dataObj[k]);
  const total = vals.reduce((a,b) => a+b, 0);

  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  if (total === 0) {
    ctx.fillStyle = "#e2e8f0";
    ctx.beginPath(); ctx.arc(W/2, H/2, 70, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = getComputedStyle(document.body).getPropertyValue("--surface") || "#fff";
    ctx.beginPath(); ctx.arc(W/2, H/2, 44, 0, Math.PI*2); ctx.fill();
    // Legend
    const leg = document.getElementById(legendId);
    if (leg) leg.innerHTML = keys.map((k,i) => `<div class="legend-item"><div class="legend-dot" style="background:${colors[i]}"></div><span>${escapeHtml(k)}: 0</span></div>`).join("");
    return;
  }

  let startAngle = -Math.PI/2;
  vals.forEach((val, i) => {
    if (val === 0) return;
    const slice = (val / total) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(W/2, H/2);
    ctx.arc(W/2, H/2, 75, startAngle, startAngle + slice);
    ctx.closePath();
    ctx.fillStyle = colors[i];
    ctx.fill();
    startAngle += slice;
  });

  // Donut hole
  const bg = document.body.classList.contains("theme-dark") ? "#1a2535" : "#ffffff";
  ctx.beginPath(); ctx.arc(W/2, H/2, 46, 0, Math.PI*2);
  ctx.fillStyle = bg; ctx.fill();

  // Center text
  ctx.fillStyle = getComputedStyle(document.body).getPropertyValue("--text") || "#1a2332";
  ctx.font = "bold 20px Segoe UI, sans-serif";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(total, W/2, H/2 - 6);
  ctx.font = "11px Segoe UI, sans-serif";
  ctx.fillStyle = "#718096";
  ctx.fillText("total", W/2, H/2 + 12);

  // Legend
  const leg = document.getElementById(legendId);
  if (leg) leg.innerHTML = keys.map((k,i) => `<div class="legend-item"><div class="legend-dot" style="background:${colors[i]}"></div><span>${escapeHtml(k)}: <strong>${vals[i]}</strong></span></div>`).join("");
}

// ─── RENDER TABLA ───
let filteredData = [];

function filtrarTabla() { renderTabla(); }
function limpiarFiltros() {
  ["searchInput","filtroEstado","filtroPrioridad","filtroVencida"].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = "";
  });
  renderTabla();
}

function renderTabla() {
  const tbody = document.getElementById("tbodyActividades");
  if (!tbody) return;
  tbody.innerHTML = "";

  let datos = obtenerActividadesPermitidas();

  // Filters
  const search    = (document.getElementById("searchInput")?.value||"").toLowerCase();
  const fEstado   = document.getElementById("filtroEstado")?.value  || "";
  const fPrio     = document.getElementById("filtroPrioridad")?.value || "";
  const fVencida  = document.getElementById("filtroVencida")?.value  || "";

  if (search)   datos = datos.filter(a => [a.actividad,a.colaborador,a.estado,a.prioridad,a.cuadrante,a.observacion].some(v => (v||"").toLowerCase().includes(search)));
  if (fEstado)  datos = datos.filter(a => a.estado   === fEstado);
  if (fPrio)    datos = datos.filter(a => a.prioridad === fPrio);
  if (fVencida === "si") datos = datos.filter(esTareaVencida);
  if (fVencida === "no") datos = datos.filter(a => !esTareaVencida(a));

  filteredData = [...datos];

  // Sort
  if (sortState.key && sortState.direction) {
    const dir = sortState.direction === "asc" ? 1 : -1;
    datos.sort((a,b) => {
      let vA = a[sortState.key] || "";
      let vB = b[sortState.key] || "";
      if (sortState.key === "vencida") { vA = textoVencida(a); vB = textoVencida(b); }
      return vA > vB ? dir : vA < vB ? -dir : 0;
    });
  }

  // Table count
  const countEl = document.getElementById("tableCount");
  if (countEl) countEl.textContent = `${datos.length} actividad${datos.length !== 1 ? "es" : ""}`;

  // Empty state
  const emptyEl = document.getElementById("emptyState");
  if (emptyEl) emptyEl.classList.toggle("hidden", datos.length > 0);

  datos.forEach(i => {
    const pr = (i.prioridad || "").toLowerCase();
    const st = (i.estado || "").toLowerCase().replace(/ /g,"");
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td class="action-links">
        <button class="btn-secondary" onclick="verDetalleActividad('${i.idActividad}')" title="Ver detalle">👁</button>
        <button class="btn-secondary" onclick="editarActividad('${i.idActividad}')" title="Editar">✎</button>
        <button class="btn-danger" onclick="eliminarActividad('${i.idActividad}')" title="Eliminar">×</button>
      </td>
      <td>${formatDate(i.fechaInicio)}</td>
      <td>${formatDate(i.fechaCompromiso)}</td>
      <td>${escapeHtml(i.colaborador||"")}</td>
      <td style="max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escapeHtml(i.actividad)}">${escapeHtml(i.actividad||"")}</td>
      <td>${i.prioridad ? `<span class="badge ${pr}">${escapeHtml(i.prioridad)}</span>` : ""}</td>
      <td style="max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escapeHtml(i.cuadrante)}">${escapeHtml(i.cuadrante||"")}</td>
      <td>${i.estado ? `<span class="status status-${st}">${escapeHtml(i.estado)}</span>` : ""}</td>
      <td>${esTareaVencida(i) ? `<span class="vencida-si">⚠️ Sí</span>` : `<span class="vencida-no">✓ No</span>`}</td>
    `;
    tbody.appendChild(tr);
  });

  actualizarIndicadoresOrden();
}

function ordenarTabla(key) {
  sortState.direction = (sortState.key === key && sortState.direction === "asc") ? "desc" : "asc";
  sortState.key = key;
  renderTabla();
}
function actualizarIndicadoresOrden() {
  document.querySelectorAll(".sort-indicator").forEach(el => el.textContent = "↕");
  if (sortState.key) {
    const el = document.getElementById(`sort-${sortState.key}`);
    if (el) el.textContent = sortState.direction === "asc" ? "▲" : "▼";
  }
}

// ─── RENDER KANBAN ───
function renderKanban() {
  const cols = ["Pendiente","En proceso","En espera","Finalizado"];
  cols.forEach(col => {
    const cardsEl = document.getElementById(`cards-${col}`);
    const cntEl   = document.getElementById(`cnt-${col}`);
    if (cardsEl) cardsEl.innerHTML = "";

    const items = obtenerActividadesPermitidas()
      .filter(a => a.estado === col)
      .filter(a => a.estado !== "Finalizado" || diferenciaDias(a.fechaFinalizacion||hoyISO(), hoyISO()) <= DIAS_VISIBILIDAD_FINALIZADO);

    if (cntEl) cntEl.textContent = items.length;
    if (!cardsEl) return;

    if (!items.length) {
      const placeholder = document.createElement("div");
      placeholder.className = "empty-note";
      placeholder.style.padding = "12px 8px";
      placeholder.textContent = "Sin tareas aquí";
      cardsEl.appendChild(placeholder);
    }

    items.forEach(a => {
      const pr = (a.prioridad || "").toLowerCase();
      const vencida = esTareaVencida(a);
      const card = document.createElement("div");
      card.className = "task-card";
      card.draggable = true;
      card.dataset.id = a.idActividad;
      card.style.borderLeftColor = vencida ? "var(--danger)" : (pr === "alta" ? "var(--danger)" : pr === "media" ? "var(--warning)" : "var(--success)");
      card.innerHTML = `
        <div class="task-compact-top">
          <h4 style="margin:0 0 4px;">${escapeHtml(a.actividad)}</h4>
        </div>
        <div class="task-compact-top">
          <span class="task-meta-inline">${escapeHtml(a.colaborador)} · ${formatDate(a.fechaCompromiso)}</span>
          <span class="badge ${pr}">${escapeHtml(a.prioridad)}</span>
        </div>
        ${vencida ? `<div style="font-size:11px;color:var(--danger);margin-top:4px;font-weight:700;">⚠️ Fecha vencida</div>` : ""}
        <div class="task-actions">
          <div>
            <label>Estado</label>
            <select onchange="cambiarEstadoKanban('${a.idActividad}', this.value)">
              <option value="Pendiente" ${a.estado==="Pendiente"?"selected":""}>Pendiente</option>
              <option value="En proceso" ${a.estado==="En proceso"?"selected":""}>En proceso</option>
              <option value="En espera" ${a.estado==="En espera"?"selected":""}>En espera</option>
              <option value="Finalizado" ${a.estado==="Finalizado"?"selected":""}>Finalizado</option>
            </select>
          </div>
          <div style="display:flex;gap:4px;align-items:flex-end;">
            <button class="btn-secondary" style="padding:4px 6px;font-size:10px;" onclick="verDetalleActividad('${a.idActividad}')">👁</button>
            <button class="btn-secondary" style="padding:4px 6px;font-size:10px;" onclick="editarActividad('${a.idActividad}')">✎</button>
          </div>
        </div>
      `;
      card.addEventListener("dragstart", e => { dragSrcId = a.idActividad; card.classList.add("dragging"); });
      card.addEventListener("dragend", () => { card.classList.remove("dragging"); dragSrcId = null; });
      cardsEl.appendChild(card);
    });
  });
}

function dragOver(e) {
  e.preventDefault();
  const col = e.currentTarget;
  col.classList.add("drag-over");
}
function drop(e, newStatus) {
  e.preventDefault();
  document.querySelectorAll(".kanban-col").forEach(c => c.classList.remove("drag-over"));
  if (!dragSrcId) return;
  cambiarEstadoKanban(dragSrcId, newStatus);
}

function cambiarEstadoKanban(id, val) {
  const i = actividades.findIndex(a => a.idActividad === id);
  if (i > -1) {
    if (val === "Finalizado" && actividades[i].estado !== "Finalizado") actividades[i].fechaFinalizacion = hoyISO();
    actividades[i].estado = val;
    if (val !== "Finalizado") actividades[i].fechaFinalizacion = "";
    guardarActividades();
    renderAll();
    showToast(`Estado actualizado: ${val}`, "success");
  }
}

// ─── RENDER MATRIX ───
function renderMatriz() {
  const q = {
    "Urgente e Importante":"qUrgImp",
    "Importante no Urgente":"qImpNoUrg",
    "Urgente no Importante":"qUrgNoImp",
    "No Urgente no Importante":"qNoUrgNoImp"
  };
  Object.values(q).forEach(id => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = "";
  });

  const visible = obtenerActividadesPermitidas()
    .filter(a => a.estado !== "Finalizado" || diferenciaDias(a.fechaFinalizacion||hoyISO(), hoyISO()) <= DIAS_VISIBILIDAD_FINALIZADO);

  visible.forEach(a => {
    if (!q[a.cuadrante]) return;
    const d = document.createElement("div");
    d.className = "eisenhower-item";
    d.style.cursor = "pointer";
    d.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
        <span>${escapeHtml(a.actividad)}</span>
        <span class="badge ${(a.prioridad||"").toLowerCase()}" style="flex-shrink:0;">${escapeHtml(a.prioridad)}</span>
      </div>
      <div style="font-size:11px;color:var(--muted);margin-top:3px;">${escapeHtml(a.colaborador)} · <span class="status status-${(a.estado||"").toLowerCase().replace(/ /g,"")}" style="font-size:10px;padding:2px 6px;">${escapeHtml(a.estado)}</span></div>
    `;
    d.onclick = () => verDetalleActividad(a.idActividad);
    document.getElementById(q[a.cuadrante]).appendChild(d);
  });

  Object.values(q).forEach(id => {
    const el = document.getElementById(id);
    if (el && el.children.length === 0) {
      const em = document.createElement("div");
      em.className = "empty-note";
      em.textContent = "Sin tareas en este cuadrante";
      el.appendChild(em);
    }
  });
}

// ─── ADMIN CHART ───
function actualizarFiltroColaborador() {
  const s = document.getElementById("filtroColaborador");
  if (!s) return;
  const val = colaboradorSeleccionado;
  const colabs = [...new Set(actividades.map(a => a.colaborador).filter(Boolean))].sort();
  s.innerHTML = `<option value="">Todos los colaboradores</option>`;
  colabs.forEach(c => s.appendChild(new Option(c, c)));
  s.value = colabs.includes(val) ? val : "";
  colaboradorSeleccionado = s.value;
}
function aplicarFiltroColaborador() {
  colaboradorSeleccionado = document.getElementById("filtroColaborador")?.value || "";
  renderAll();
}

function renderGraficoCumplimiento() {
  const c = document.getElementById("chartCumplimiento");
  if (!c) return;
  c.innerHTML = "";
  const r = {};
  obtenerActividadesPermitidas().forEach(a => {
    if (!r[a.colaborador]) r[a.colaborador] = { t: 0, f: 0 };
    r[a.colaborador].t++;
    if (a.estado === "Finalizado") r[a.colaborador].f++;
  });
  if (!Object.keys(r).length) {
    c.innerHTML = `<div class="empty-note text-center">No hay datos para mostrar</div>`;
    return;
  }
  Object.keys(r).sort().forEach(n => {
    const pct = r[n].t === 0 ? 0 : Math.round((r[n].f / r[n].t) * 100);
    const d = document.createElement("div");
    d.className = "bar-row";
    d.innerHTML = `
      <div class="bar-label">${escapeHtml(n)}</div>
      <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
      <div class="bar-value">${pct}% · ${r[n].f}/${r[n].t} · ${r[n].t - r[n].f} pendientes</div>
    `;
    c.appendChild(d);
  });
}

// ─── NOTES ───
function cargarNotas() {
  notas = JSON.parse(localStorage.getItem(NOTES_KEY) || "[]");
}
function guardarNotas() {
  localStorage.setItem(NOTES_KEY, JSON.stringify(notas));
  programarAutoGuardado();
}
function obtenerNotasPermitidas() {
  return isUserAdmin() ? notas : notas.filter(n => n.owner === currentUser.username);
}
function crearNota() {
  notas.unshift({ id: "n_" + Date.now(), text: "", color: "yellow", owner: currentUser.username, createdAt: hoyISO() });
  guardarNotas();
  renderNotas();
  showToast("Nota creada","success");
}
function updNota(id, txt) {
  const n = notas.find(x => x.id === id);
  if (n) { n.text = txt; guardarNotas(); }
}
function colNota(id, col) {
  const n = notas.find(x => x.id === id);
  if (n) { n.color = col; guardarNotas(); renderNotas(); }
}
function delNota(id) {
  if (confirm("¿Borrar esta nota?")) {
    notas = notas.filter(x => x.id !== id);
    guardarNotas();
    renderNotas();
    showToast("Nota eliminada","success");
  }
}

function renderNotas() {
  const c = document.getElementById("notesContainer");
  if (!c) return;
  c.innerHTML = "";
  const v = obtenerNotasPermitidas();
  if (!v.length) {
    c.innerHTML = `<div class="empty-state" style="grid-column:1/-1"><div class="empty-icon">📝</div><p>No hay notas. Crea tu primera nota.</p></div>`;
    return;
  }
  v.forEach(n => {
    const d = document.createElement("div");
    d.className = `note-card note-color-${n.color}`;
    d.innerHTML = `
      <textarea oninput="updNota('${n.id}', this.value)" placeholder="Escribe tu nota aquí...">${escapeHtml(n.text)}</textarea>
      <div class="note-actions">
        <div class="note-colors">
          <div class="color-btn" style="background:#fff9c4;" title="Amarillo" onclick="colNota('${n.id}','yellow')"></div>
          <div class="color-btn" style="background:#c8e6c9;" title="Verde"    onclick="colNota('${n.id}','green')"></div>
          <div class="color-btn" style="background:#bbdefb;" title="Azul"     onclick="colNota('${n.id}','blue')"></div>
          <div class="color-btn" style="background:#fce4ec;" title="Rosa"     onclick="colNota('${n.id}','pink')"></div>
          <div class="color-btn" style="background:#e8eaf6;" title="Violeta"  onclick="colNota('${n.id}','purple')"></div>
        </div>
        <button class="btn-del-note" onclick="delNota('${n.id}')">🗑 Borrar</button>
      </div>
    `;
    c.appendChild(d);
  });
  updateBadges();
}

// ─── REPORTS ───
function renderReportes() {
  if (!isUserAdmin()) return;
  const data = actividades;

  // Cumplimiento colaboradores
  renderGraficoCumplimiento();
  const colabEl = document.getElementById("reporteColaboradores");
  if (colabEl) { /* Already rendered by renderGraficoCumplimiento into chartCumplimiento */ }

  // Cuadrantes chart
  const cuadEl = document.getElementById("reporteCuadrantes");
  if (cuadEl) {
    cuadEl.innerHTML = "";
    const cuadMap = {};
    data.forEach(a => { cuadMap[a.cuadrante] = (cuadMap[a.cuadrante] || 0) + 1; });
    const total = data.length || 1;
    Object.keys(cuadMap).sort().forEach(k => {
      const pct = Math.round((cuadMap[k] / total) * 100);
      const d = document.createElement("div");
      d.className = "bar-row";
      d.innerHTML = `
        <div class="bar-label">${escapeHtml(k)}</div>
        <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
        <div class="bar-value">${cuadMap[k]} (${pct}%)</div>
      `;
      cuadEl.appendChild(d);
    });
  }

  // Summary
  const sumEl = document.getElementById("reporteResumen");
  if (sumEl) {
    const total = data.length;
    const fin   = data.filter(a => a.estado === "Finalizado").length;
    const ven   = data.filter(esTareaVencida).length;
    const alta  = data.filter(a => a.prioridad === "Alta" && a.estado !== "Finalizado").length;
    const pct   = total ? Math.round((fin/total)*100) : 0;
    sumEl.innerHTML = `
      <div class="report-row"><span>Total actividades</span><span>${total}</span></div>
      <div class="report-row"><span>Finalizadas</span><span style="color:var(--success)">${fin}</span></div>
      <div class="report-row"><span>Pendientes / En curso</span><span>${total - fin}</span></div>
      <div class="report-row"><span>Vencidas</span><span style="color:var(--danger)">${ven}</span></div>
      <div class="report-row"><span>Alta prioridad activas</span><span style="color:var(--warning)">${alta}</span></div>
      <div class="report-row"><span>Tasa de cumplimiento</span><span style="color:var(--primary)">${pct}%</span></div>
      <div class="report-row"><span>Colaboradores activos</span><span>${new Set(data.map(a=>a.colaborador).filter(Boolean)).size}</span></div>
    `;
  }

  // Vencidas list
  const venEl = document.getElementById("reporteVencidas");
  if (venEl) {
    venEl.innerHTML = "";
    const vencidas = data.filter(esTareaVencida).sort((a,b) => a.fechaCompromiso.localeCompare(b.fechaCompromiso));
    if (!vencidas.length) {
      venEl.innerHTML = `<div class="empty-note text-center">¡No hay actividades vencidas! 🎉</div>`;
    } else {
      vencidas.slice(0,10).forEach(a => {
        const daysLate = diferenciaDias(a.fechaCompromiso, hoyISO());
        const d = document.createElement("div");
        d.className = "vencida-item";
        d.innerHTML = `<strong>${escapeHtml(a.actividad)}</strong><span>${escapeHtml(a.colaborador)} · Venció: ${formatDate(a.fechaCompromiso)} (hace ${daysLate} día${daysLate !== 1 ? "s" : ""})</span>`;
        venEl.appendChild(d);
      });
    }
  }
}

// ─── EXPORT / IMPORT ───
function exportarXLSX() {
  if (typeof XLSX === "undefined") { showToast("Librería XLSX no disponible","error"); return; }
  const pass = prompt("Contraseña para proteger el Excel (dejar en blanco = sin protección):");
  if (pass === null) return;

  const data = actividades.map(a => ({
    ID_UNICO: a.idActividad,
    FECHA_REGISTRO: a.fecha,
    FECHA_INICIO: a.fechaInicio,
    FECHA_COMPROMISO: a.fechaCompromiso,
    FECHA_FINALIZACION: a.fechaFinalizacion,
    COLABORADOR: a.colaborador,
    CARGO: a.cargo,
    ACTIVIDAD: a.actividad,
    PRIORIDAD: a.prioridad,
    CUADRANTE: a.cuadrante,
    ESTADO: a.estado,
    VENCIDA: textoVencida(a),
    OBSERVACION: a.observacion
  }));

  const ws = XLSX.utils.json_to_sheet(data);
  if (pass) ws["!protect"] = { password: pass, selectLockedCells: true };

  // Column widths
  ws["!cols"] = [
    {wch:28},{wch:14},{wch:14},{wch:14},{wch:14},{wch:22},{wch:18},{wch:40},{wch:10},{wch:28},{wch:14},{wch:10},{wch:40}
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Actividades");
  XLSX.writeFile(wb, `${currentUser.username}_productividad_${hoyISO()}.xlsx`);
  showToast("Archivo Excel exportado","success");
}

function importarXLSX(e) {
  if (!e.target.files[0] || typeof XLSX === "undefined") return;
  const pass = prompt("Contraseña del archivo (si aplica, sino dejar en blanco):");
  if (pass === null) { e.target.value = ""; return; }

  const r = new FileReader();
  r.onload = ev => {
    try {
      const wb   = XLSX.read(new Uint8Array(ev.target.result), { type: "array" });
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "" });
      let add = 0, upd = 0;

      rows.forEach(row => {
        const id = String(row.ID_UNICO || "").trim();
        if (!id) return;
        const ex = actividades.find(a => a.idActividad === id);
        if (!ex) {
          actividades.push({
            idActividad: id,
            fecha: row.FECHA_REGISTRO || "",
            fechaInicio: row.FECHA_INICIO || "",
            fechaCompromiso: row.FECHA_COMPROMISO || "",
            fechaFinalizacion: row.FECHA_FINALIZACION || "",
            colaborador: row.COLABORADOR || "",
            cargo: row.CARGO || "",
            actividad: row.ACTIVIDAD || "",
            prioridad: row.PRIORIDAD || "",
            cuadrante: row.CUADRANTE || "",
            estado: row.ESTADO || "",
            observacion: row.OBSERVACION || ""
          });
          add++;
        } else if (row.ESTADO && row.ESTADO !== ex.estado) {
          ex.estado = row.ESTADO;
          ex.fechaFinalizacion = row.ESTADO === "Finalizado" ? (row.FECHA_FINALIZACION || hoyISO()) : "";
          upd++;
        }
      });

      guardarActividades();
      if (isUserAdmin()) actualizarFiltroColaborador();
      renderAll();
      showToast(`Importación completa: +${add} nuevas, ${upd} actualizadas`, "success", 5000);
    } catch(err) {
      showToast("Error al importar. Verifique el archivo.","error");
      console.error(err);
    }
    e.target.value = "";
  };
  r.readAsArrayBuffer(e.target.files[0]);
}

function limpiarTodo() {
  if (!isUserAdmin()) return;
  if (!confirm("⚠️ ¿VACIAR TODA la base de datos? Esta acción es irreversible.")) return;
  actividades = [];
  guardarActividades();
  colaboradorSeleccionado = "";
  actualizarFiltroColaborador();
  renderAll();
  showToast("Base de datos vaciada","warning");
}

// ─── MONDAY ALERT ───
function checkMondayAlert() {
  document.getElementById("chatbot").classList.remove("hidden");
  if (sessionStorage.getItem("chat_tip_v2") !== "1") {
    const day = new Date().getDay();

    if (day === 1 && prefs.notifLunes) {
      const data = obtenerActividadesPermitidas();
      const ven  = data.filter(esTareaVencida).length;
      const pen  = data.filter(a => a.estado !== "Finalizado").length;
      setTimeout(() => {
        addChatMsg(`🗓️ ¡Inicio de semana! Tienes ${pen} actividades pendientes y ${ven} vencidas.`, "bot");
        addChatMsg(`Escribe "ayuda" para ver todos los comandos disponibles.`, "bot");
      }, 1000);
    } else {
      setTimeout(() => {
        addChatMsg(`Hola ${currentUser.name.split(" ")[0]} 👋 Escribe "ayuda" para ver comandos del asistente.`, "bot");
      }, 1000);
    }

    if (prefs.notifVencidas) {
      const ven = obtenerActividadesPermitidas().filter(esTareaVencida).length;
      if (ven > 0) setTimeout(() => showToast(`⚠️ Tienes ${ven} actividad${ven!==1?"es":""} vencida${ven!==1?"s":""}`, "warning", 5000), 2000);
    }

    sessionStorage.setItem("chat_tip_v2", "1");
  }
}

// ─── CHATBOT ───
let chatFlow = { mode: null, draft: null, lastResults: [], selectedId: null };

function toggleChatbot() {
  const cb   = document.getElementById("chatbot");
  const icon = document.getElementById("chatToggleIcon");
  cb.classList.toggle("minimized");
  icon.style.transform = cb.classList.contains("minimized") ? "rotate(0deg)" : "rotate(180deg)";
}

function addChatMsg(text, sender) {
  const body = document.getElementById("chatBody");
  const d = document.createElement("div");
  d.className = `chat-msg ${sender === "bot" ? "msg-bot" : "msg-user"}`;
  d.textContent = String(text ?? "");
  body.appendChild(d);
  body.scrollTop = body.scrollHeight;
}

function normalizarEstado(s) {
  const v = String(s||"").trim().toLowerCase();
  if (v === "pendiente") return "Pendiente";
  if (v === "en proceso" || v === "proceso") return "En proceso";
  if (v === "en espera"  || v === "espera")  return "En espera";
  if (v === "finalizado" || v === "finalizada" || v === "terminado") return "Finalizado";
  return null;
}
function esFechaISO(v) { return /^\d{4}-\d{2}-\d{2}$/.test(String(v||"").trim()); }

function helpChat() {
  addChatMsg(`COMANDOS DISPONIBLES:

📋 CREAR:
  crear actividad <texto> | compromiso: YYYY-MM-DD | prioridad: Alta/Media/Baja | estado: ...

🔍 BUSCAR:
  buscar <texto>      → lista resultados
  ver <ID>            → detalle completo

✏️ ACTUALIZAR:
  1 / 2 / 3...        → selecciona resultado de búsqueda
  1 finalizado        → actualiza estado del #1
  actualizar estado <ID> a <estado>
  finalizar actividad <texto>

📊 INFO:
  resumen             → estadísticas generales
  vencidas            → muestra actividades vencidas
  pendientes          → actividades sin finalizar`, "bot");
}

function parseCrearActividad(raw) {
  const out = { actividad:"", fechaCompromiso:"", prioridad:"Media", estado:"Pendiente", cuadrante:"Importante no Urgente", observacion:"" };
  const text = String(raw||"").trim();
  if (!text) return out;

  const matchPara = text.match(/\bpara\s+(\d{4}-\d{2}-\d{2})\b/i);
  if (matchPara) out.fechaCompromiso = matchPara[1];

  const parts = text.split("|").map(p => p.trim()).filter(Boolean);
  if (parts.length > 0) {
    out.actividad = parts[0]
      .replace(/^(crear|nueva)\s+actividad[: ]*/i, "")
      .replace(/\s+para\s+\d{4}-\d{2}-\d{2}/i, "")
      .trim();
  }
  for (const p of parts.slice(1)) {
    const kv = p.split(":");
    const key   = (kv[0]||"").trim().toLowerCase();
    const value = (kv.slice(1).join(":")||"").trim();
    if (!key) continue;
    if (key.includes("compromiso")||key.includes("fecha")) { if(esFechaISO(value)) out.fechaCompromiso=value; }
    else if (key.includes("prioridad")) { out.prioridad = value.toLowerCase().includes("alta")?"Alta":value.toLowerCase().includes("baja")?"Baja":"Media"; }
    else if (key.includes("estado")) { const st=normalizarEstado(value); if(st) out.estado=st; }
    else if (key.includes("cuadrante")) {
      const allowed = ["Urgente e Importante","Importante no Urgente","Urgente no Importante","No Urgente no Importante"];
      const f = allowed.find(a=>a.toLowerCase()===value.toLowerCase());
      if (f) out.cuadrante = f;
    }
    else if (key.includes("obs")) { out.observacion = value; }
  }
  if (!out.fechaCompromiso) { const m=text.match(/\b(\d{4}-\d{2}-\d{2})\b/); if(m) out.fechaCompromiso=m[1]; }
  return out;
}

function crearActividadDesdeChat(payload) {
  if (!payload.actividad || payload.actividad.trim().length < 3) { addChatMsg("Actividad inválida (mínimo 3 caracteres).","bot"); return; }
  if (!payload.fechaCompromiso || !esFechaISO(payload.fechaCompromiso)) {
    chatFlow.mode = "create_wait_compromiso"; chatFlow.draft = payload;
    addChatMsg("¿Cuál es la FECHA COMPROMISO? (formato: YYYY-MM-DD)","bot"); return;
  }
  const nueva = {
    idActividad: generarIdActividad(currentUser.name, payload.actividad),
    fecha: hoyISO(), fechaInicio: hoyISO(),
    fechaCompromiso: payload.fechaCompromiso,
    fechaFinalizacion: payload.estado==="Finalizado" ? hoyISO() : "",
    colaborador: currentUser.name, cargo: currentUser.role,
    actividad: payload.actividad.trim(),
    prioridad: ["Alta","Media","Baja"].includes(payload.prioridad)?payload.prioridad:"Media",
    cuadrante: ["Urgente e Importante","Importante no Urgente","Urgente no Importante","No Urgente no Importante"].includes(payload.cuadrante)?payload.cuadrante:"Importante no Urgente",
    estado: normalizarEstado(payload.estado)||"Pendiente",
    observacion: (payload.observacion||"").trim()
  };
  actividades.push(nueva);
  guardarActividades();
  if(isUserAdmin()) actualizarFiltroColaborador();
  renderAll();
  chatFlow.selectedId = nueva.idActividad;
  addChatMsg(`✅ Actividad creada!\nID: ${nueva.idActividad}\nEstado: ${nueva.estado} | Compromiso: ${nueva.fechaCompromiso}`,"bot");
  showToast("Actividad creada desde chat","success");
}

function buscarActividadesDesdeChat(query) {
  const q = String(query||"").trim().toLowerCase();
  if (!q) { addChatMsg("Escribe: buscar <texto o id>","bot"); return; }
  const hits = obtenerActividadesPermitidas()
    .filter(a => [a.idActividad,a.actividad,a.estado,a.prioridad,a.fechaCompromiso].some(v=>(v||"").toLowerCase().includes(q)))
    .slice(0,8);
  if (!hits.length) { chatFlow.lastResults=[]; addChatMsg("No encontré actividades.","bot"); return; }
  chatFlow.lastResults = hits;
  addChatMsg(`${hits.length} resultado${hits.length!==1?"s":""} (escribe "1" para ver, "1 finalizado" para actualizar):`, "bot");
  hits.forEach((a,idx) => {
    const ven = esTareaVencida(a) ? "⚠️VENCIDA" : "✓OK";
    addChatMsg(`${idx+1}) [${a.estado}] [${a.prioridad}] ${ven} | ${a.actividad.slice(0,50)}`, "bot");
  });
}

function verActividadDesdeChat(ref) {
  const q = String(ref||"").trim().toLowerCase();
  const data = obtenerActividadesPermitidas();
  const hit = data.find(a=>a.idActividad.toLowerCase()===q) || data.find(a=>a.idActividad.toLowerCase().includes(q)) || data.find(a=>a.actividad.toLowerCase().includes(q));
  if (!hit) { addChatMsg("No encontré actividad con ese ID.","bot"); return; }
  chatFlow.selectedId = hit.idActividad;
  const v = esTareaVencida(hit);
  addChatMsg(`📋 DETALLE:\nActividad: ${hit.actividad}\nEstado: ${hit.estado}\nPrioridad: ${hit.prioridad}\nCompromiso: ${hit.fechaCompromiso||"-"}\n${v?"⚠️ VENCIDA":""}\nObservación: ${hit.observacion||"-"}\n\nEscribe un estado para actualizarlo.`,"bot");
}

function actualizarEstadoDesdeChat(ref, nuevoEstadoRaw) {
  const nuevoEstado = normalizarEstado(nuevoEstadoRaw);
  if (!nuevoEstado) { addChatMsg("Estado inválido. Usa: Pendiente | En proceso | En espera | Finalizado","bot"); return; }
  const q = String(ref||"").trim().toLowerCase();
  const data = obtenerActividadesPermitidas();
  const matches = data.filter(a=>a.idActividad.toLowerCase()===q||a.idActividad.toLowerCase().includes(q)||a.actividad.toLowerCase().includes(q));
  if (!matches.length) { addChatMsg("No encontré la actividad.","bot"); return; }
  if (matches.length > 1) {
    chatFlow.lastResults = matches.slice(0,8);
    addChatMsg(`${matches.length} coincidencias. Selecciona:`,"bot");
    chatFlow.lastResults.forEach((a,i)=>addChatMsg(`${i+1}) ${a.actividad.slice(0,60)}`,"bot"));
    return;
  }
  const act = matches[0];
  if (!isUserAdmin() && act.colaborador !== currentUser.name) { addChatMsg("Sin permiso para modificar esta actividad.","bot"); return; }
  act.estado = nuevoEstado;
  act.fechaFinalizacion = nuevoEstado==="Finalizado" ? hoyISO() : "";
  guardarActividades(); renderAll();
  chatFlow.selectedId = act.idActividad;
  addChatMsg(`✅ Actualizado: ${act.actividad.slice(0,40)} → ${nuevoEstado}`,"bot");
  showToast(`Estado: ${nuevoEstado}`, "success");
}

function manejarSeleccionPorNumero(raw) {
  const m = String(raw||"").trim().match(/^(\d{1,2})(?:\s+(.+))?$/);
  if (!m) return false;
  if (!chatFlow.lastResults?.length) { addChatMsg("No hay lista activa. Usa: buscar <texto>","bot"); return true; }
  const idx = parseInt(m[1],10)-1;
  if (idx<0||idx>=chatFlow.lastResults.length) { addChatMsg(`Número fuera de rango (1-${chatFlow.lastResults.length}).`,"bot"); return true; }
  const item = chatFlow.lastResults[idx];
  const rest = String(m[2]||"").trim();
  if (!rest||rest.toLowerCase()==="ver") { verActividadDesdeChat(item.idActividad); return true; }
  const st = normalizarEstado(rest);
  if (st) { actualizarEstadoDesdeChat(item.idActividad, st); return true; }
  addChatMsg(`Acción no válida. Ej: "1" o "1 finalizado".`,"bot"); return true;
}

function procesarComandoChat(inputRaw) {
  const input = String(inputRaw||"").trim();
  const lower = input.toLowerCase();

  if (chatFlow.mode === "create_wait_compromiso") {
    if (!esFechaISO(input)) { addChatMsg("Formato inválido. Escribe: YYYY-MM-DD","bot"); return; }
    chatFlow.draft.fechaCompromiso = input;
    const d = chatFlow.draft; chatFlow.mode=null; chatFlow.draft=null;
    crearActividadDesdeChat(d); return;
  }
  if (manejarSeleccionPorNumero(input)) return;
  if (lower==="ayuda"||lower==="help"||lower==="comandos") { helpChat(); return; }

  const stSolo = normalizarEstado(input);
  if (stSolo && chatFlow.selectedId) { actualizarEstadoDesdeChat(chatFlow.selectedId, stSolo); return; }

  const mBuscar = input.match(/^buscar\s+(.+)$/i);
  if (mBuscar) { buscarActividadesDesdeChat(mBuscar[1]); return; }

  const mVer = input.match(/^(ver|detalle)\s+(.+)$/i);
  if (mVer) { verActividadDesdeChat(mVer[2]); return; }

  const mCrear = input.match(/^(crear|nueva)\s+actividad[: ]*(.+)$/i);
  if (mCrear) { crearActividadDesdeChat(parseCrearActividad(mCrear[2])); return; }

  const mUpd = input.match(/^(actualizar\s+estado|actualizar|marcar)\s+(.+?)\s+(a|en)\s+(pendiente|en proceso|en espera|finalizado)$/i);
  if (mUpd) { actualizarEstadoDesdeChat(mUpd[2], mUpd[4]); return; }

  const mFin = input.match(/^finalizar\s+actividad\s+(.+)$/i);
  if (mFin) { actualizarEstadoDesdeChat(mFin[1], "Finalizado"); return; }

  const misDatos = obtenerActividadesPermitidas();
  if (lower.includes("resumen")||lower.includes("total")) {
    const t=misDatos.length, f=misDatos.filter(a=>a.estado==="Finalizado").length, v=misDatos.filter(esTareaVencida).length;
    addChatMsg(`📊 Resumen:\nTotal: ${t} | Finalizadas: ${f} | Vencidas: ${v}\nCumplimiento: ${t?Math.round(f/t*100):0}%`,"bot"); return;
  }
  if (lower.includes("vencida")) {
    addChatMsg(`Tienes ${misDatos.filter(esTareaVencida).length} actividades vencidas.`,"bot"); return;
  }
  if (lower.includes("pendiente")||lower.includes("pendientes")) {
    addChatMsg(`Tienes ${misDatos.filter(a=>a.estado!=="Finalizado").length} actividades sin finalizar.`,"bot"); return;
  }

  addChatMsg(`No entendí ese comando. Escribe "ayuda" para ver todos los comandos.`,"bot");
}

function sendChatMsg() {
  const input = document.getElementById("chatInput");
  const q = String(input.value||"").trim();
  if (!q) return;
  addChatMsg(q, "user");
  input.value = "";
  setTimeout(() => procesarComandoChat(q), 100);
}

// ─── AUTO-SAVE & BACKUP ───
const AUTOSAVE_DB_NAME   = "panel_autosave_v2";
const AUTOSAVE_STORE     = "handles";
const AUTOSAVE_HANDLE_KEY = "dirHandle";
const AUTOSAVE_JSON_NAME = "db_panel_productividad.json";
const AUTOSAVE_XLSX_NAME = "db_panel_productividad.xlsx";
const BACKUP_PREFIX      = "backup_";
const BACKUP_KEEP_DAYS   = 30;
const EXCEL_INTERVAL_MIN = 10;

let autoSaveDirHandle = null;
let autoSaveEnabled   = false;
let autoSaveTimer     = null;
let lastExcelSaveAt   = 0;

function soporteFileSystemAccess() { return "showDirectoryPicker" in window; }

function openAutoSaveDB() {
  return new Promise((res,rej) => {
    const req = indexedDB.open(AUTOSAVE_DB_NAME, 1);
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(AUTOSAVE_STORE)) req.result.createObjectStore(AUTOSAVE_STORE); };
    req.onsuccess = () => res(req.result);
    req.onerror   = () => rej(req.error);
  });
}
async function idbSet(key, val) {
  const db = await openAutoSaveDB();
  return new Promise((res,rej) => {
    const tx = db.transaction(AUTOSAVE_STORE,"readwrite");
    tx.objectStore(AUTOSAVE_STORE).put(val,key);
    tx.oncomplete = ()=>res(true); tx.onerror=()=>rej(tx.error);
  });
}
async function idbGet(key) {
  const db = await openAutoSaveDB();
  return new Promise((res,rej) => {
    const tx = db.transaction(AUTOSAVE_STORE,"readonly");
    const req = tx.objectStore(AUTOSAVE_STORE).get(key);
    req.onsuccess=()=>res(req.result||null); req.onerror=()=>rej(req.error);
  });
}
async function verificarPermiso(handle) {
  const opts = { mode:"readwrite" };
  if ((await handle.queryPermission(opts))==="granted") return true;
  if ((await handle.requestPermission(opts))==="granted") return true;
  return false;
}

function buildDBSnapshot() {
  return { version:"v2", savedAt:new Date().toISOString(), currentUser, actividades, notas, usersDB };
}
async function writeFileInDir(dirHandle, name, content, mime="application/json") {
  const fh = await dirHandle.getFileHandle(name,{create:true});
  const wr = await fh.createWritable();
  await wr.write(new Blob([content],{type:mime}));
  await wr.close();
}
async function listBackupFiles(dirHandle) {
  const backups = [];
  for await (const [name,handle] of dirHandle.entries()) {
    if (handle.kind==="file"&&name.startsWith(BACKUP_PREFIX)&&name.endsWith(".json")) backups.push(name);
  }
  return backups.sort();
}
async function rotarBackups(dirHandle) {
  const backups = await listBackupFiles(dirHandle);
  if (backups.length <= BACKUP_KEEP_DAYS) return;
  for (const name of backups.slice(0, backups.length-BACKUP_KEEP_DAYS)) {
    try { await dirHandle.removeEntry(name); } catch(e) {}
  }
}
async function asegurarBackupDiario(dirHandle) {
  const bName = `${BACKUP_PREFIX}${yyyyMmDdLocal()}.json`;
  let existe = false;
  try { await dirHandle.getFileHandle(bName,{create:false}); existe=true; } catch {}
  if (!existe) {
    await writeFileInDir(dirHandle, bName, JSON.stringify(buildDBSnapshot(),null,2));
    await rotarBackups(dirHandle);
  }
}
async function guardarExcelEnCarpeta(force=false) {
  try {
    if (!autoSaveEnabled||!autoSaveDirHandle||typeof XLSX==="undefined") return;
    const now = Date.now();
    if (!force && (now-lastExcelSaveAt) < EXCEL_INTERVAL_MIN*60000) return;
    const data = actividades.map(a=>({
      ID_UNICO:a.idActividad,FECHA_INICIO:a.fechaInicio,FECHA_COMPROMISO:a.fechaCompromiso,
      COLABORADOR:a.colaborador,ACTIVIDAD:a.actividad,PRIORIDAD:a.prioridad,ESTADO:a.estado,VENCIDA:textoVencida(a)
    }));
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb,ws,"Actividades");
    const ab = XLSX.write(wb,{bookType:"xlsx",type:"array"});
    const fh = await autoSaveDirHandle.getFileHandle(AUTOSAVE_XLSX_NAME,{create:true});
    const wr = await fh.createWritable();
    await wr.write(new Blob([ab],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));
    await wr.close();
    lastExcelSaveAt = now;
  } catch(e) { console.error("Error guardando Excel:",e); }
}

async function configurarCarpetaAutoGuardado() {
  try {
    if (!soporteFileSystemAccess()) { alert("Tu navegador no soporta esta función. Usa Chrome o Edge."); return; }
    const handle = await window.showDirectoryPicker();
    const ok = await verificarPermiso(handle);
    if (!ok) { showToast("Sin permiso de escritura","error"); return; }
    autoSaveDirHandle = handle;
    await idbSet(AUTOSAVE_HANDLE_KEY, handle);
    autoSaveEnabled = true;
    await guardarAhoraEnCarpeta();
    await asegurarBackupDiario(autoSaveDirHandle);
    await guardarExcelEnCarpeta(true);
    showToast("Carpeta configurada. Auto-guardado activo ✅","success");
  } catch(e) { console.error(e); showToast("No se pudo configurar la carpeta","warning"); }
}

async function cargarCarpetaAutoGuardadoDesdeSesion() {
  try {
    if (!soporteFileSystemAccess()) return;
    const handle = await idbGet(AUTOSAVE_HANDLE_KEY);
    if (!handle) return;
    const ok = await verificarPermiso(handle);
    if (!ok) return;
    autoSaveDirHandle = handle; autoSaveEnabled = true;
    await asegurarBackupDiario(autoSaveDirHandle);
  } catch(e) { console.warn("No se pudo recuperar auto-guardado:",e); }
}

async function guardarAhoraEnCarpeta() {
  try {
    if (!autoSaveEnabled||!autoSaveDirHandle) {
      showToast("Primero configura una carpeta","warning"); return;
    }
    await writeFileInDir(autoSaveDirHandle, AUTOSAVE_JSON_NAME, JSON.stringify(buildDBSnapshot(),null,2));
    await asegurarBackupDiario(autoSaveDirHandle);
    await guardarExcelEnCarpeta(true);
    showToast("Guardado en carpeta ✅","success");
  } catch(e) { console.error(e); showToast("Error al guardar en carpeta","error"); }
}

function programarAutoGuardado() {
  if (!autoSaveEnabled) return;
  clearTimeout(autoSaveTimer);
  autoSaveTimer = setTimeout(() => {
    guardarAhoraEnCarpeta();
    guardarExcelEnCarpeta(false);
  }, 1200);
}

async function restaurarDesdeArchivo() {
  try {
    const input = document.createElement("input");
    input.type = "file"; input.accept = ".json,application/json";
    input.onchange = async (e) => {
      const f = e.target.files?.[0]; if (!f) return;
      const txt = await f.text();
      let data;
      try { data = JSON.parse(txt); } catch { showToast("Archivo JSON inválido","error"); return; }
      if (!data||!Array.isArray(data.actividades)||!Array.isArray(data.notas)||!Array.isArray(data.usersDB)) {
        showToast("El JSON no tiene el formato correcto","error"); return;
      }
      if (!confirm("Esto reemplazará TODA la base actual. ¿Continuar?")) return;
      actividades = data.actividades; notas = data.notas; usersDB = data.usersDB;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(actividades));
      localStorage.setItem(NOTES_KEY, JSON.stringify(notas));
      localStorage.setItem(DB_USERS_KEY, JSON.stringify(usersDB));
      normalizarFechasFinalizacion();
      if (isUserAdmin()) actualizarFiltroColaborador();
      renderAll();
      if (autoSaveEnabled) await guardarAhoraEnCarpeta();
      showToast("Restauración completada ✅","success");
    };
    input.click();
  } catch(e) { console.error(e); showToast("No se pudo restaurar","error"); }
}
