const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = Number(process.env.PORT) || 3000;

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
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
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(ADMIN_AUTH_FILE, JSON.stringify(padrao, null, 2), 'utf8');
  } catch {}
  return padrao;
}

function salvarAdminAuth(authObj) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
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
  { id: 'combo-individual', nome: 'Individual', categoria: 'combos', descricao: 'Combo individual.', imagem: 'calabresa-cheddar.jpg', ativo: true, disponivel: true, precoUnico: 26 },
  { id: 'beb-coca-2l', nome: 'Coca-cola 2L', categoria: 'bebidas', descricao: 'Refrigerante 2 litros.', imagem: 'refri-2l.jpg', ativo: true, disponivel: true, precoUnico: 14 },
  { id: 'beb-agua', nome: 'Água', categoria: 'bebidas', descricao: 'Água mineral sem gás.', imagem: 'agua-500ml.jpg', ativo: true, disponivel: true, precoUnico: 3.5 }
];

const ADICIONAIS_PADRAO = [
  { id: 'sal-catupiry', nome: 'Catupiry', tipo: 'salgado', preco: 5, ativo: true, disponivel: true, imagem: 'quatro-queijos.jpg' },
  { id: 'doce-nutella', nome: 'Nutella', tipo: 'doce', preco: 7, ativo: true, disponivel: true, imagem: 'nutella-banana.jpg' }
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
  const ano = brDate.getFullYear();
  const mes = String(brDate.getMonth() + 1).padStart(2, '0');
  const diaMes = String(brDate.getDate()).padStart(2, '0');
  const dataIso = `${ano}-${mes}-${diaMes}`;
  const diaSemana = brDate.getDay();
  const minutos = brDate.getHours() * 60 + brDate.getMinutes();

  const pausaHoje = hf.pausas.find((p) => p.data === dataIso);
  if (pausaHoje) {
    return { aberta: false, motivo: pausaHoje.motivo, texto: `Loja fechada • ${pausaHoje.motivo}` };
  }

  const regraDia = hf.dias[diaSemana];
  if (!regraDia || !regraDia.aberta) {
    return { aberta: false, motivo: 'dia_fechado', texto: `Loja fechada • ${regraDia?.nome || 'hoje'}` };
  }

  const abreMin = horaParaMinutos(regraDia.abre);
  const fechaMin = horaParaMinutos(regraDia.fecha);
  if (abreMin !== null && fechaMin !== null) {
    if (minutos >= abreMin && minutos <= fechaMin) {
      return { aberta: true, motivo: 'horario_funcionamento', texto: 'Loja aberta agora' };
    }
    return {
      aberta: false,
      motivo: minutos < abreMin ? 'antes_abertura' : 'apos_fechamento',
      texto: minutos < abreMin ? `Loja fechada • Abre às ${regraDia.abre}h` : 'Loja fechada agora'
    };
  }

  return {
    aberta: Boolean(loja.lojaAberta),
    motivo: 'manual',
    texto: loja.lojaAberta ? 'Loja aberta agora' : 'Loja fechada no momento'
  };
}

function criarEstadoInicial() {
  return {
    versao: Date.now(),
    atualizadoEm: new Date().toISOString(),
    loja: {
      nome: LOJA_ORIGEM.nome,
      badge: 'Delivery & Retirada',
      slogan: 'Pastéis crocantes feitos na hora',
      logoArquivo: '',
      whatsapp: '5551933002005',
      enderecoCurto: '📍 R. Manduca Nunes, 160 - Glória, POA',
      enderecoCompleto: LOJA_ORIGEM.endereco,
      horario: '🕒 Ter a Dom: 18h às 23:30',
      tempoEntrega: 'de 45 minutos a 70 minutos',
      entregaAtiva: true,
      lojaAberta: true,
      maxAdicionaisPorItem: 5,
      maxBebidasPorItem: 4,
      raioMaximoKm: 30,
      faixaBaseKm: 2,
      valorPorKm: 7,
      taxaMinima: 7,
      faixasEntrega: [],
      banner: { ativo: false, imagem: '', texto: '' },
      upsell: {
        ativo: true,
        filtroPadrao: 'todos',
        fraseDoces: 'Que tal adicionar um pastel doce para fechar com chave de ouro?',
        fraseAdicionais: 'Que tal adicionar {adicional} extra no seu pastel?',
        fraseBebidas: 'Que tal adicionar um refrigerante bem gelado para acompanhar?',
        maxCards: 4
      },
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
  estadoAtual.versao = Date.now();
  estadoAtual.atualizadoEm = new Date().toISOString();
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const conteudo = JSON.stringify(estadoAtual, null, 2);
    const tmp = `${DATA_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, conteudo, 'utf8');
    fs.renameSync(tmp, DATA_FILE);
    persistenciaEmMemoria = false;
  } catch (err) {
    try {
      fs.writeFileSync(DATA_FILE, JSON.stringify(estadoAtual, null, 2), 'utf8');
      persistenciaEmMemoria = false;
    } catch {
      persistenciaEmMemoria = true;
      console.warn('[store] Falha ao gravar em disco, mantendo em memória:', err?.message || err);
    }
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
      versao: Number(raw.versao || Date.now()),
      atualizadoEm: raw.atualizadoEm || new Date().toISOString(),
      loja: {
        ...inicial.loja,
        ...(raw.loja || {}),
        valorPorKm: Number(raw.loja?.valorPorKm ?? 7),
        taxaMinima: Number(raw.loja?.taxaMinima ?? raw.loja?.valorPorKm ?? 7),
        horariosFuncionamento: normalizarHorariosFuncionamento(raw.loja?.horariosFuncionamento)
      },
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

function assinarToken(payloadObj) {
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const sig = crypto.createHmac('sha256', ADMIN_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verificarToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  const esperado = crypto.createHmac('sha256', ADMIN_SECRET).update(payload).digest('base64url');
  if (sig.length !== esperado.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(esperado))) return null;
  try {
    const dados = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!dados.exp || Date.now() > dados.exp) return null;
    return dados;
  } catch {
    return null;
  }
}

function exigirAdmin(req, res, next) {
  const authHeader = String(req.headers.authorization || '');
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const sessao = verificarToken(token);
  if (!sessao) return res.status(401).json({ error: 'Não autorizado.' });
  req.admin = sessao;
  return next();
}

function distanciaHaversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

app.disable('x-powered-by');
app.use(cors({ origin: true, credentials: false }));
app.use(express.json({ limit: '10mb' }));
app.use(express.static(__dirname));
app.use('/uploads', express.static(UPLOAD_DIR));

app.get('/api/health', (req, res) => {
  res.json({ ok: true, servico: 'pastel-do-gloria-api', persistenciaEmMemoria, versao: estado.versao });
});

app.get('/api/sync', (req, res) => {
  const statusLoja = obterStatusLoja(estado.loja);
  res.json({ versao: estado.versao, atualizadoEm: estado.atualizadoEm, statusLoja });
});

app.post('/api/upload', exigirAdmin, (req, res) => {
  try {
    const nomeOriginal = String(req.body?.nome || 'foto.jpg');
    const dataUrl = String(req.body?.base64 || '');
    const match = dataUrl.match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
    if (!match) return res.status(400).json({ error: 'Formato inválido. Use JPG, PNG ou WEBP.' });
    const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
    const buffer = Buffer.from(match[2], 'base64');
    if (!buffer.length || buffer.length > 4 * 1024 * 1024) return res.status(400).json({ error: 'Imagem vazia ou maior que 4 MB.' });
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    const baseLimpo = path.basename(nomeOriginal, path.extname(nomeOriginal)).toLowerCase().replace(/[^a-z0-9-_]/g, '-').slice(0, 32) || 'item';
    const arquivo = `${baseLimpo}-${Date.now()}.${ext}`;
    fs.writeFileSync(path.join(UPLOAD_DIR, arquivo), buffer);
    return res.status(201).json({ ok: true, imagem: `uploads/${arquivo}` });
  } catch {
    return res.status(500).json({ error: 'Falha ao salvar a imagem.' });
  }
});

app.post('/api/admin/login', (req, res) => {
  const usuario = String(req.body?.usuario || req.body?.user || '').trim();
  const senha = String(req.body?.senha || req.body?.password || '');
  const usuarioOk = usuario === adminAuth.usuario;
  const senhaOk = verificarSenha(senha, adminAuth.senhaHash);
  if (!usuarioOk || !senhaOk) return res.status(401).json({ error: 'Usuário ou senha inválidos.' });
  const exp = Date.now() + 1000 * 60 * 60 * 24 * 7;
  const token = assinarToken({ usuario: adminAuth.usuario, exp });
  return res.json({ token, exp, usuario: adminAuth.usuario, dica: adminAuth.dica || '' });
});

app.get('/api/admin/conta', exigirAdmin, (req, res) => {
  res.json({ ok: true, usuario: adminAuth.usuario, dica: adminAuth.dica || '', atualizadoEm: adminAuth.atualizadoEm || null });
});

app.post('/api/admin/conta', exigirAdmin, (req, res) => {
  const novoUsuario = String(req.body?.usuario || '').trim();
  const novaSenha = String(req.body?.novaSenha || '');
  const dica = String(req.body?.dica || '').trim();
  if (novoUsuario && novoUsuario.length < 2) return res.status(400).json({ error: 'Usuário deve ter pelo menos 2 caracteres.' });
  if (novaSenha && novaSenha.length < 4) return res.status(400).json({ error: 'A nova senha deve ter pelo menos 4 caracteres.' });
  if (novoUsuario) adminAuth.usuario = novoUsuario;
  if (novaSenha) adminAuth.senhaHash = hashSenha(novaSenha);
  if (req.body?.dica !== undefined) adminAuth.dica = dica;
  adminAuth.atualizadoEm = new Date().toISOString();
  salvarAdminAuth(adminAuth);
  const exp = Date.now() + 1000 * 60 * 60 * 24 * 7;
  const token = assinarToken({ usuario: adminAuth.usuario, exp });
  res.json({ ok: true, token, exp, usuario: adminAuth.usuario, dica: adminAuth.dica || '' });
});

app.post('/api/admin/recuperar', (req, res) => {
  const usuario = String(req.body?.usuario || '').trim();
  const whatsappLoja = String(req.body?.whatsapp || '').replace(/\D/g, '');
  const codigoMestre = String(req.body?.codigoMestre || '').trim();
  const novaSenha = String(req.body?.novaSenha || '');
  const whatsCadastrado = String(estado.loja?.whatsapp || '').replace(/\D/g, '');
  const codigoEsperado = String(process.env.ADMIN_RECOVERY_CODE || 'GLORIA2026').trim();
  const bateUsuario = !usuario || usuario === adminAuth.usuario || usuario === ADMIN_USER;
  const bateWhats = whatsappLoja && whatsCadastrado && whatsappLoja.slice(-8) === whatsCadastrado.slice(-8);
  const bateCodigo = codigoMestre && codigoMestre === codigoEsperado;
  if (!bateUsuario || (!bateWhats && !bateCodigo)) {
    return res.status(403).json({ error: 'Dados de verificação não conferem.', dica: adminAuth.dica || '' });
  }
  if (!novaSenha) return res.json({ ok: true, verificado: true, usuario: adminAuth.usuario, dica: adminAuth.dica || '' });
  if (novaSenha.length < 4) return res.status(400).json({ error: 'A nova senha deve ter pelo menos 4 caracteres.' });
  adminAuth.senhaHash = hashSenha(novaSenha);
  adminAuth.atualizadoEm = new Date().toISOString();
  salvarAdminAuth(adminAuth);
  const exp = Date.now() + 1000 * 60 * 60 * 24 * 7;
  const token = assinarToken({ usuario: adminAuth.usuario, exp });
  res.json({ ok: true, token, exp, usuario: adminAuth.usuario, dica: adminAuth.dica || '' });
});

app.get('/api/status-loja', (req, res) => {
  const statusLoja = obterStatusLoja(estado.loja);
  res.json({ ...statusLoja, entregaAtiva: Boolean(estado.loja.entregaAtiva), horariosFuncionamento: estado.loja.horariosFuncionamento, versao: estado.versao });
});

app.get('/api/horarios', (req, res) => {
  res.json({ horariosFuncionamento: normalizarHorariosFuncionamento(estado.loja.horariosFuncionamento), statusLoja: obterStatusLoja(estado.loja), versao: estado.versao });
});

app.post('/api/horarios', exigirAdmin, (req, res) => {
  const entrada = req.body?.horariosFuncionamento ?? req.body;
  const horariosFuncionamento = normalizarHorariosFuncionamento(entrada);
  estado.loja.horariosFuncionamento = horariosFuncionamento;
  const statusLoja = obterStatusLoja(estado.loja);
  estado.loja.lojaAberta = statusLoja.aberta;
  salvarEstado(estado);
  res.json({ ok: true, horariosFuncionamento, statusLoja, versao: estado.versao });
});

app.get('/api/cardapio', (req, res) => {
  const statusLoja = obterStatusLoja(estado.loja);
  res.json({
    versao: estado.versao,
    atualizadoEm: estado.atualizadoEm,
    loja: { ...estado.loja, lojaAberta: statusLoja.aberta },
    statusLoja,
    produtos: estado.produtos,
    adicionais: estado.adicionais
  });
});

app.post('/api/cardapio', exigirAdmin, (req, res) => {
  if (req.body?.loja && typeof req.body.loja === 'object') {
    const hf = req.body.loja.horariosFuncionamento
      ? normalizarHorariosFuncionamento(req.body.loja.horariosFuncionamento)
      : estado.loja.horariosFuncionamento;
    estado.loja = {
      ...estado.loja,
      ...req.body.loja,
      raioMaximoKm: Math.max(1, Math.min(50, Number(req.body.loja.raioMaximoKm ?? estado.loja.raioMaximoKm ?? 30))),
      faixaBaseKm: Math.max(0, Math.min(20, Number(req.body.loja.faixaBaseKm ?? estado.loja.faixaBaseKm ?? 2))),
      valorPorKm: Math.max(0, Number(req.body.loja.valorPorKm ?? estado.loja.valorPorKm ?? 7)),
      taxaMinima: Math.max(0, Number(req.body.loja.taxaMinima ?? estado.loja.taxaMinima ?? 7)),
      maxAdicionaisPorItem: Math.max(0, Math.min(20, Number(req.body.loja.maxAdicionaisPorItem ?? estado.loja.maxAdicionaisPorItem ?? 5))),
      maxBebidasPorItem: Math.max(0, Math.min(20, Number(req.body.loja.maxBebidasPorItem ?? estado.loja.maxBebidasPorItem ?? 4))),
      banner: { ...(estado.loja.banner || {}), ...(req.body.loja.banner || {}) },
      upsell: { ...(estado.loja.upsell || {}), ...(req.body.loja.upsell || {}) },
      horariosFuncionamento: hf
    };
  }
  if (Array.isArray(req.body?.produtos)) {
    estado.produtos = req.body.produtos
      .filter((p) => p && String(p.nome || '').trim())
      .map((p, i) => {
        const ativo = p.ativo !== undefined ? Boolean(p.ativo) : (p.disponivel !== undefined ? Boolean(p.disponivel) : true);
        return { ...p, id: String(p.id || `prod-${Date.now()}-${i}`), ativo, disponivel: ativo };
      });
  }
  if (Array.isArray(req.body?.adicionais)) {
    estado.adicionais = req.body.adicionais;
  }
  const statusLoja = obterStatusLoja(estado.loja);
  estado.loja.lojaAberta = statusLoja.aberta;
  salvarEstado(estado);
  res.json({ ok: true, versao: estado.versao, statusLoja, cardapio: estado });
});

app.post('/api/entrega/calcular', async (req, res) => {
  const endereco = String(req.body?.endereco || '').trim();
  const cepInformado = String(req.body?.cep || '').replace(/\D/g, '');
  const latInformada = Number(req.body?.lat);
  const lonInformada = Number(req.body?.lon);
  const temGps = Number.isFinite(latInformada) && Number.isFinite(lonInformada);

  if (!endereco && !temGps && cepInformado.length !== 8) {
    return res.status(400).json({ error: 'Informe o endereço de entrega, CEP ou coordenadas GPS.' });
  }
  if (estado.loja.entregaAtiva === false) {
    return res.status(400).json({ disponivel: false, error: 'As entregas estão pausadas no momento.' });
  }

  const raioMaximoKm = Math.max(1, Math.min(50, Number(estado.loja.raioMaximoKm ?? 30)));
  const faixaBaseKm = Math.max(0, Math.min(20, Number(estado.loja.faixaBaseKm ?? 2)));
  const valorPorKm = Math.max(0, Number(estado.loja.valorPorKm ?? 7));
  const taxaMinima = Math.max(0, Number(estado.loja.taxaMinima ?? 7));

  try {
    let lat = latInformada;
    let lon = lonInformada;
    let enderecoFormatado = endereco || `${lat.toFixed(6)}, ${lon.toFixed(6)}`;

    if (!temGps) {
      const q = encodeURIComponent(`${endereco}, Porto Alegre, RS, Brasil`);
      const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&countrycodes=br&limit=3&q=${q}`, {
        headers: { 'User-Agent': 'PastelDoGloria/1.0' },
        signal: AbortSignal.timeout(7000)
      });
      const results = await r.json();
      if (!Array.isArray(results) || !results.length) {
        return res.status(404).json({ disponivel: false, error: 'Endereço não encontrado.' });
      }
      lat = Number(results[0].lat);
      lon = Number(results[0].lon);
      enderecoFormatado = results[0].display_name || endereco;
    }

    const linhaRetaKm = Number(distanciaHaversineKm(LOJA_ORIGEM.lat, LOJA_ORIGEM.lon, lat, lon).toFixed(2));
    let distanciaKm = linhaRetaKm;
    try {
      const osrm = await fetch(`https://router.project-osrm.org/route/v1/driving/${LOJA_ORIGEM.lon},${LOJA_ORIGEM.lat};${lon},${lat}?overview=false`, {
        signal: AbortSignal.timeout(5000)
      });
      if (osrm.ok) {
        const j = await osrm.json();
        const dist = j?.routes?.[0]?.distance;
        if (Number.isFinite(Number(dist))) distanciaKm = Number((Number(dist) / 1000).toFixed(2));
      }
    } catch {}

    if (distanciaKm > raioMaximoKm) {
      return res.json({ disponivel: false, distanciaKm, raioMaximoKm, mensagem: `Fora do raio de ${raioMaximoKm} km.` });
    }

    const taxa = distanciaKm <= faixaBaseKm
      ? Number(taxaMinima.toFixed(2))
      : Number((taxaMinima + (distanciaKm - faixaBaseKm) * valorPorKm).toFixed(2));

    res.json({
      disponivel: true,
      endereco: enderecoFormatado,
      distanciaKm,
      linhaRetaKm,
      raioMaximoKm,
      faixaBaseKm,
      valorPorKm,
      taxaMinima,
      taxa,
      loja: {
        raioMaximoKm,
        faixaBaseKm,
        valorPorKm,
        taxaMinima,
        tempoEntrega: estado.loja.tempoEntrega,
        entregaAtiva: estado.loja.entregaAtiva
      }
    });
  } catch {
    res.status(502).json({ disponivel: false, error: 'Falha ao consultar a distância.' });
  }
});

app.post('/api/pedidos', (req, res) => {
  const pedido = {
    id: String(req.body?.id || `PED-${Date.now()}`),
    clienteNome: String(req.body?.clienteNome || 'Cliente'),
    telefone: String(req.body?.telefone || ''),
    tipoEntrega: String(req.body?.tipoEntrega || 'Entrega (Delivery)'),
    endereco: String(req.body?.endereco || ''),
    distanciaKm: req.body?.distanciaKm ?? null,
    pagamento: String(req.body?.pagamento || 'Pix'),
    obs: String(req.body?.obs || ''),
    subtotal: Number(req.body?.subtotal || 0),
    taxaEntrega: Number(req.body?.taxaEntrega || 0),
    total: Number(req.body?.total || 0),
    itens: Array.isArray(req.body?.itens) ? req.body.itens : [],
    impresso: false,
    impressoEm: null,
    dataHoraLocal: String(req.body?.dataHoraLocal || ''),
    criadoEm: String(req.body?.criadoEm || new Date().toISOString())
  };
  estado.pedidos.unshift(pedido);
  estado.pedidos = estado.pedidos.slice(0, 500);
  salvarEstado(estado);
  res.status(201).json({ ok: true, id: pedido.id, pedido });
});

app.get('/api/pedidos', exigirAdmin, (req, res) => {
  res.json({ pedidos: estado.pedidos });
});

app.patch('/api/pedidos/:id/impresso', exigirAdmin, (req, res) => {
  const id = String(req.params.id || '').trim();
  const alvo = estado.pedidos.find((p) => p.id === id);
  if (!alvo) return res.status(404).json({ error: 'Pedido não encontrado.' });
  alvo.impresso = req.body?.impresso !== undefined ? Boolean(req.body.impresso) : true;
  alvo.impressoEm = alvo.impresso ? new Date().toISOString() : null;
  salvarEstado(estado);
  res.json({ ok: true, pedido: alvo });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Servidor rodando na porta ${PORT}`);
});
