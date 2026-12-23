const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = Number(process.env.PORT) || 3000;

const DATA_DIR = process.env.DATA_DIR || (
  fs.existsSync(path.join(__dirname, 'backend', 'data'))
    ? path.join(__dirname, 'backend', 'data')
    : path.join(__dirname, 'data')
);
const DATA_FILE = path.join(DATA_DIR, 'store.json');
const UPLOAD_DIR = path.join(DATA_DIR.endsWith('data') ? __dirname : DATA_DIR, 'uploads');

const ADMIN_USER = String(process.env.ADMIN_USER || 'gloria').trim();
const ADMIN_PASS = String(process.env.ADMIN_PASS || '1234');
const ADMIN_AUTH_FILE = path.join(DATA_DIR, 'admin-auth.json');

function hashSenha(senha, salt = null) {
  const s = salt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(senha), s, 64).toString('hex');
  return `${s}:${hash}`;
}

function verificarSenha(senha, armazenada) {
  if (!armazenada || !String(armazenada).includes(':')) return false;
  const [salt, hashHex] = String(armazenada).split(':');
  const atual = crypto.scryptSync(String(senha), salt, 64);
  const esperado = Buffer.from(hashHex, 'hex');
  if (atual.length !== esperado.length) return false;
  return crypto.timingSafeEqual(atual, esperado);
}

function carregarAdminAuth() {
  const padrao = {
    usuario: ADMIN_USER,
    senhaHash: hashSenha(ADMIN_PASS),
    dica: 'Padrão inicial da loja',
    atualizadoEm: new Date().toISOString()
  };
  try {
    if (fs.existsSync(ADMIN_AUTH_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(ADMIN_AUTH_FILE, 'utf8'));
      if (parsed && parsed.usuario && parsed.senhaHash) {
        return { ...padrao, ...parsed };
      }
    }
  } catch {}
  try {
    fs.writeFileSync(ADMIN_AUTH_FILE, JSON.stringify(padrao, null, 2), 'utf8');
  } catch {}
  return padrao;
}

function salvarAdminAuth(authObj) {
  try {
    fs.writeFileSync(ADMIN_AUTH_FILE, JSON.stringify(authObj, null, 2), 'utf8');
  } catch {}
}

let adminAuth = carregarAdminAuth();

const ADMIN_SECRET =
  process.env.ADMIN_SECRET ||
  crypto.createHash('sha256').update(`${ADMIN_USER}:${ADMIN_PASS}:pastel-do-gloria`).digest('hex');

const LOJA_ORIGEM = {
  nome: 'Pastel do Glória',
  endereco: 'Rua Manduca Nunes, 160 - Glória, Porto Alegre - RS',
  lat: Number(process.env.LOJA_LAT || -30.0685),
  lon: Number(process.env.LOJA_LON || -51.2275)
};

const DIAS_PADRAO = {
  0: { nome: 'Domingo', aberta: true, abre: '18:00', fecha: '23:00' },
  1: { nome: 'Segunda-Feira', aberta: false, abre: '18:00', fecha: '23:00' },
  2: { nome: 'Terça-Feira', aberta: true, abre: '18:00', fecha: '23:00' },
  3: { nome: 'Quarta-Feira', aberta: true, abre: '18:00', fecha: '23:00' },
  4: { nome: 'Quinta-Feira', aberta: true, abre: '18:00', fecha: '23:15' },
  5: { nome: 'Sexta-Feira', aberta: true, abre: '18:00', fecha: '23:00' },
  6: { nome: 'Sábado', aberta: true, abre: '18:00', fecha: '23:20' }
};

const PRODUTOS_PADRAO = [
  { id: 'combo-familia', nome: 'Combo família', categoria: 'combos', descricao: 'Combo família completo para compartilhar.', imagem: 'carne-panela.jpg', ativo: true, disponivel: true, precoUnico: 79 },
  { id: 'combo-casal', nome: 'Combo casal', categoria: 'combos', descricao: 'Combo casal para dois.', imagem: 'frango-catupiry.jpg', ativo: true, disponivel: true, precoUnico: 48 },
  { id: 'combo-individual', nome: 'Individual', categoria: 'combos', descricao: 'Combo individual.', imagem: 'calabresa-cheddar.jpg', ativo: true, disponivel: true, precoUnico: 26 }
];

const ADICIONAIS_PADRAO = [
  { id: 'sal-catupiry', nome: 'Catupiry', tipo: 'salgado', preco: 5, ativo: true, disponivel: true, imagem: 'quatro-queijos.jpg' },
  { id: 'sal-cheddar', nome: 'Cheddar', tipo: 'salgado', preco: 5, ativo: true, disponivel: true, imagem: 'calabresa-cheddar.jpg' }
];

function normalizarHora(valor, fallback) {
  const s = String(valor || '').trim();
  return /^\d{2}:\d{2}$/.test(s) ? s : fallback;
}

function horaParaMinutos(hhmm) {
  const m = String(hhmm || '').trim().match(/^(\d{2}):(\d{2})$/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

function normalizarHorariosFuncionamento(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const diasSrc = src.dias && typeof src.dias === 'object' ? src.dias : {};
  const dias = {};
  for (let i = 0; i <= 6; i++) {
    const padrao = DIAS_PADRAO[i];
    const atual = diasSrc[i] || diasSrc[String(i)] || {};
    dias[i] = {
      nome: String(atual.nome || padrao.nome),
      aberta: atual.aberta !== undefined ? Boolean(atual.aberta) : padrao.aberta,
      abre: normalizarHora(atual.abre, padrao.abre),
      fecha: normalizarHora(atual.fecha, padrao.fecha)
    };
  }
  const pausas = Array.isArray(src.pausas)
    ? src.pausas
        .filter((p) => p && /^\d{4}-\d{2}-\d{2}$/.test(String(p.data || '').trim()))
        .map((p, idx) => ({
          id: String(p.id || `pausa-${p.data}-${idx + 1}`),
          data: String(p.data).trim(),
          motivo: String(p.motivo || 'Pausa programada').trim()
        }))
        .sort((a, b) => a.data.localeCompare(b.data))
    : [];
  return { dias, pausas };
}

function obterStatusLoja(loja, agora = new Date()) {
  const hf = normalizarHorariosFuncionamento(loja.horariosFuncionamento);
  const brDate = new Date(agora.toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' }));
  const dataIso = `${brDate.getFullYear()}-${String(brDate.getMonth() + 1).padStart(2, '0')}-${String(brDate.getDate()).padStart(2, '0')}`;
  const pausaHoje = hf.pausas.find((p) => p.data === dataIso);
  if (pausaHoje) return { aberta: false, motivo: pausaHoje.motivo, texto: `Loja fechada • ${pausaHoje.motivo}` };

  const regraDia = hf.dias[brDate.getDay()];
  if (!regraDia || !regraDia.aberta) return { aberta: false, motivo: 'dia_fechado', texto: `Loja fechada • ${regraDia?.nome || 'hoje'}` };

  const minutos = brDate.getHours() * 60 + brDate.getMinutes();
  const abreMin = horaParaMinutos(regraDia.abre);
  const fechaMin = horaParaMinutos(regraDia.fecha);
  if (abreMin !== null && fechaMin !== null) {
    if (minutos >= abreMin && minutos <= fechaMin) return { aberta: true, motivo: 'horario_funcionamento', texto: 'Loja aberta agora' };
    return { aberta: false, motivo: minutos < abreMin ? 'antes_abertura' : 'apos_fechamento', texto: minutos < abreMin ? `Loja fechada • Abre às ${regraDia.abre}h` : 'Loja fechada agora' };
  }
  return { aberta: Boolean(loja.lojaAberta), motivo: 'fallback', texto: loja.lojaAberta ? 'Loja aberta agora' : 'Loja fechada no momento' };
}

function criarEstadoInicial() {
  return {
    loja: {
      nome: LOJA_ORIGEM.nome,
      whatsapp: '5551933002005',
      enderecoCurto: '📍 R. Manduca Nunes, 160 - Glória, POA',
      enderecoCompleto: LOJA_ORIGEM.endereco,
      horario: '🕒 Ter a Dom: 18h às 23:30',
      tempoEntrega: 'de 45 minutos a 70 minutos',
      entregaAtiva: true,
      lojaAberta: true,
      raioMaximoKm: 30,
      faixaBaseKm: 2,
      valorPorKm: 7,
      taxaMinima: 7,
      banner: { ativo: false, imagem: '', texto: '' },
      horariosFuncionamento: normalizarHorariosFuncionamento({ dias: DIAS_PADRAO, pausas: [] })
    },
    produtos: JSON.parse(JSON.stringify(PRODUTOS_PADRAO)),
    adicionais: JSON.parse(JSON.stringify(ADICIONAIS_PADRAO)),
    pedidos: [],
    fluxoCaixa: []
  };
}

let persistenciaEmMemoria = false;

function salvarEstado(estadoAtual) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = `${DATA_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(estadoAtual, null, 2), 'utf8');
    fs.renameSync(tmp, DATA_FILE);
    persistenciaEmMemoria = false;
  } catch {
    persistenciaEmMemoria = true;
  }
}

function carregarEstado() {
  const inicial = criarEstadoInicial();
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    if (!fs.existsSync(DATA_FILE)) {
      salvarEstado(inicial);
      return inicial;
    }
    const raw = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    return {
      loja: { ...inicial.loja, ...(raw.loja || {}), horariosFuncionamento: normalizarHorariosFuncionamento(raw.loja?.horariosFuncionamento) },
      produtos: Array.isArray(raw.produtos) && raw.produtos.length ? raw.produtos : inicial.produtos,
      adicionais: Array.isArray(raw.adicionais) && raw.adicionais.length ? raw.adicionais : inicial.adicionais,
      pedidos: Array.isArray(raw.pedidos) ? raw.pedidos : [],
      fluxoCaixa: Array.isArray(raw.fluxoCaixa) ? raw.fluxoCaixa : []
    };
  } catch {
    return inicial;
  }
}

let estado = carregarEstado();
let estadoVersao = Date.now();

let PgPool = null;
try { ({ Pool: PgPool } = require('pg')); } catch (_) {}

const DATABASE_URL = String(process.env.DATABASE_URL || '').trim();
let pgPool = null;
let pgConectado = false;

async function inicializarPostgres() {
  if (!DATABASE_URL || !PgPool) return;
  try {
    const useSsl = process.env.PGSSL === 'false'
      ? false
      : (DATABASE_URL.includes('render.com') || DATABASE_URL.includes('neon.tech') || DATABASE_URL.includes('supabase') || process.env.PGSSL === 'true'
          ? { rejectUnauthorized: false }
          : false);
    pgPool = new PgPool({ connectionString: DATABASE_URL, ssl: useSsl });
    await pgPool.query(`
      CREATE TABLE IF NOT EXISTS pg_store_snapshot (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        estado_json JSONB NOT NULL,
        versao BIGINT NOT NULL DEFAULT 1,
        atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    const res = await pgPool.query('SELECT estado_json, versao FROM pg_store_snapshot WHERE id = 1');
    if (res.rows.length > 0 && res.rows[0].estado_json) {
      const remoto = res.rows[0].estado_json;
      estado = {
        ...estado,
        loja: { ...estado.loja, ...(remoto.loja || {}) },
        produtos: Array.isArray(remoto.produtos) && remoto.produtos.length ? remoto.produtos : estado.produtos,
        adicionais: Array.isArray(remoto.adicionais) && remoto.adicionais.length ? remoto.adicionais : estado.adicionais,
        pedidos: Array.isArray(remoto.pedidos) ? remoto.pedidos : estado.pedidos,
        fluxoCaixa: Array.isArray(remoto.fluxoCaixa) ? remoto.fluxoCaixa : estado.fluxoCaixa
      };
      estadoVersao = Number(res.rows[0].versao || Date.now());
      salvarEstado(estado);
    } else {
      await persistirPostgres(estado);
    }
    pgConectado = true;
    console.log('[pg] Conectado ao PostgreSQL ativo.');
  } catch (err) {
    pgConectado = false;
    console.warn('[pg] Falha ao conectar no PostgreSQL, mantendo fallback local:', err?.message || err);
  }
}

async function persistirPostgres(estadoAtual) {
  if (!pgPool) return;
  estadoVersao = Date.now();
  await pgPool.query(
    `INSERT INTO pg_store_snapshot (id, estado_json, versao, atualizado_em)
     VALUES (1, $1::jsonb, $2, NOW())
     ON CONFLICT (id) DO UPDATE SET estado_json = EXCLUDED.estado_json, versao = EXCLUDED.versao, atualizado_em = NOW()`,
    [JSON.stringify(estadoAtual), estadoVersao]
  ).catch(() => {});
}

function assinarToken(payloadObj) {
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const sig = crypto.createHmac('sha256', ADMIN_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verificarToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  const esperado = crypto.createHmac('sha256', ADMIN_SECRET).update(payload).digest('base64url');
  if (sig.length !== esperado.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(esperado))) return null;
  try {
    const dados = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return dados.exp && Date.now() <= dados.exp ? dados : null;
  } catch {
    return null;
  }
}

function exigirAdmin(req, res, next) {
  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  const sessao = verificarToken(token);
  if (!sessao) return res.status(401).json({ error: 'Não autorizado.' });
  req.admin = sessao;
  return next();
}

app.disable('x-powered-by');
app.use(cors({ origin: true, credentials: false }));
app.use(express.json({ limit: '10mb' }));

const FRONTEND_DIR = fs.existsSync(path.join(__dirname, 'frontend', 'index.html'))
  ? path.join(__dirname, 'frontend')
  : (fs.existsSync(path.join(__dirname, 'Frontend', 'index.html'))
      ? path.join(__dirname, 'Frontend')
      : __dirname);

app.use(express.static(FRONTEND_DIR));
if (FRONTEND_DIR !== __dirname) {
  app.use(express.static(__dirname));
}

function resolverArquivoFrontend(nomeArquivo) {
  const candidatos = [
    path.join(FRONTEND_DIR, nomeArquivo),
    path.join(__dirname, nomeArquivo),
    path.join(__dirname, 'frontend', nomeArquivo),
    path.join(__dirname, 'Frontend', nomeArquivo)
  ];
  for (const c of candidatos) {
    if (fs.existsSync(c)) return c;
  }
  return candidatos[0];
}

app.get('/', (req, res) => res.sendFile(resolverArquivoFrontend('index.html')));
app.get('/admin', (req, res) => res.sendFile(resolverArquivoFrontend('admin.html')));
app.get('/admin.html', (req, res) => res.sendFile(resolverArquivoFrontend('admin.html')));
app.use('/uploads', express.static(UPLOAD_DIR));

app.get('/api/health', (req, res) => res.json({ ok: true, servico: 'pastel-do-gloria-api', persistenciaEmMemoria }));
app.get('/api/cardapio', (req, res) => {
  const statusLoja = obterStatusLoja(estado.loja);
  res.json({ loja: { ...estado.loja, lojaAberta: statusLoja.aberta }, statusLoja, produtos: estado.produtos, adicionais: estado.adicionais });
});
app.post('/api/admin/login', (req, res) => {
  const usuario = String(req.body?.usuario || req.body?.user || '').trim();
  const senha = String(req.body?.senha || req.body?.password || '');
  if (usuario !== adminAuth.usuario || !verificarSenha(senha, adminAuth.senhaHash)) {
    return res.status(401).json({ error: 'Usuário ou senha inválidos.' });
  }
  const exp = Date.now() + 1000 * 60 * 60 * 24 * 7;
  res.json({ token: assinarToken({ usuario: adminAuth.usuario, exp }), exp, usuario: adminAuth.usuario });
});
app.post('/api/cardapio', exigirAdmin, async (req, res) => {
  if (req.body?.loja && typeof req.body.loja === 'object') {
    estado.loja = { ...estado.loja, ...req.body.loja };
  }
  if (Array.isArray(req.body?.produtos)) {
    estado.produtos = req.body.produtos.filter((p) => p && String(p.nome || '').trim());
  }
  if (Array.isArray(req.body?.adicionais)) {
    estado.adicionais = req.body.adicionais.filter((a) => a && String(a.nome || '').trim());
  }
  salvarEstado(estado);
  await persistirPostgres(estado);
  res.json({ ok: true, cardapio: estado });
});
app.get('/api/pedidos', exigirAdmin, (req, res) => res.json({ pedidos: estado.pedidos }));
app.post('/api/pedidos', async (req, res) => {
  const pedido = { ...req.body, id: String(req.body?.id || `PED-${Date.now()}`), criadoEm: new Date().toISOString() };
  estado.pedidos.unshift(pedido);
  estado.pedidos = estado.pedidos.slice(0, 500);
  salvarEstado(estado);
  await persistirPostgres(estado);
  res.status(201).json({ ok: true, id: pedido.id });
});

app.use((err, req, res, next) => {
  console.error('[express]', err?.message || err);
  res.status(500).json({ error: 'Erro interno no servidor.' });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Servidor rodando na porta ${PORT}`);
  inicializarPostgres().catch(() => {});
});
