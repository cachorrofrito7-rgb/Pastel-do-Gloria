const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'store.json');

const ADMIN_USER = process.env.ADMIN_USER || 'admin';
const ADMIN_PASS = process.env.ADMIN_PASS || '1234';
const ADMIN_SECRET = process.env.ADMIN_SECRET || crypto.randomBytes(32).toString('hex');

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
    return {
      aberta: false,
      motivo: pausaHoje.motivo,
      texto: `Loja fechada • ${pausaHoje.motivo}`
    };
  }

  const regraDia = hf.dias[diaSemana];
  if (!regraDia || !regraDia.aberta) {
    return {
      aberta: false,
      motivo: 'dia_fechado',
      texto: `Loja fechada • ${regraDia?.nome || 'hoje'}`
    };
  }

  const abreMin = horaParaMinutos(regraDia.abre);
  const fechaMin = horaParaMinutos(regraDia.fecha);

  if (abreMin !== null && fechaMin !== null) {
    if (minutos >= abreMin && minutos <= fechaMin) {
      return {
        aberta: true,
        motivo: 'horario_funcionamento',
        texto: 'Loja aberta agora'
      };
    }
    return {
      aberta: false,
      motivo: minutos < abreMin ? 'antes_abertura' : 'apos_fechamento',
      texto: minutos < abreMin ? `Loja fechada • Abre às ${regraDia.abre}h` : 'Loja fechada agora'
    };
  }

  return {
    aberta: Boolean(loja.lojaAberta),
    motivo: 'fallback',
    texto: loja.lojaAberta ? 'Loja aberta agora' : 'Loja fechada no momento'
  };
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
      raioMaximoKm: 10,
      valorPorKm: 6,
      taxaMinima: 6,
      faixasEntrega: [],
      horariosFuncionamento: normalizarHorariosFuncionamento({ dias: DIAS_PADRAO, pausas: [] })
    },
    produtos: [],
    adicionais: [],
    pedidos: []
  };
}

function carregarEstado() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DATA_FILE)) {
    const inicial = criarEstadoInicial();
    fs.writeFileSync(DATA_FILE, JSON.stringify(inicial, null, 2), 'utf8');
    return inicial;
  }

  try {
    const raw = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    const base = criarEstadoInicial();
    const estado = {
      loja: {
        ...base.loja,
        ...(raw.loja || {}),
        horariosFuncionamento: normalizarHorariosFuncionamento(raw.loja?.horariosFuncionamento)
      },
      produtos: Array.isArray(raw.produtos) ? raw.produtos : [],
      adicionais: Array.isArray(raw.adicionais) ? raw.adicionais : [],
      pedidos: Array.isArray(raw.pedidos) ? raw.pedidos : []
    };
    return estado;
  } catch {
    return criarEstadoInicial();
  }
}

function salvarEstado(estado) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${DATA_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(estado, null, 2), 'utf8');
  fs.renameSync(tmp, DATA_FILE);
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
  if (!sessao) {
    return res.status(401).json({ error: 'Não autorizado.' });
  }
  req.admin = sessao;
  return next();
}

function distanciaHaversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

app.use(cors());
app.use(express.json({ limit: '2mb' }));
app.use(express.static(__dirname));

app.get('/api/health', (req, res) => {
  res.json({ ok: true, servico: 'pastel-do-gloria-api' });
});

app.post('/api/admin/login', (req, res) => {
  const usuario = String(req.body?.usuario || req.body?.user || '').trim();
  const senha = String(req.body?.senha || req.body?.password || '');

  if (usuario !== ADMIN_USER || senha !== ADMIN_PASS) {
    return res.status(401).json({ error: 'Usuário ou senha inválidos.' });
  }

  const exp = Date.now() + 1000 * 60 * 60 * 24 * 7;
  const token = assinarToken({ usuario, exp });
  return res.json({ token, exp });
});

app.get('/api/status-loja', (req, res) => {
  const statusLoja = obterStatusLoja(estado.loja);
  res.json({
    ...statusLoja,
    entregaAtiva: Boolean(estado.loja.entregaAtiva),
    horariosFuncionamento: estado.loja.horariosFuncionamento
  });
});

app.get('/api/horarios', (req, res) => {
  const horariosFuncionamento = normalizarHorariosFuncionamento(estado.loja.horariosFuncionamento);
  res.json({
    horariosFuncionamento,
    statusLoja: obterStatusLoja(estado.loja)
  });
});

app.post('/api/horarios', exigirAdmin, (req, res) => {
  const entrada = req.body?.horariosFuncionamento ?? req.body;
  const horariosFuncionamento = normalizarHorariosFuncionamento(entrada);
  const statusLoja = obterStatusLoja({ ...estado.loja, horariosFuncionamento });

  estado.loja.horariosFuncionamento = horariosFuncionamento;
  estado.loja.lojaAberta = statusLoja.aberta;
  salvarEstado(estado);

  res.json({
    ok: true,
    horariosFuncionamento,
    statusLoja
  });
});

app.get('/api/cardapio', (req, res) => {
  const statusLoja = obterStatusLoja(estado.loja);
  res.json({
    loja: {
      ...estado.loja,
      lojaAberta: statusLoja.aberta
    },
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
      horariosFuncionamento: hf
    };
  }
  if (Array.isArray(req.body?.produtos)) {
    estado.produtos = req.body.produtos;
  }
  if (Array.isArray(req.body?.adicionais)) {
    estado.adicionais = req.body.adicionais;
  }
  salvarEstado(estado);
  res.json({ ok: true, cardapio: estado });
});

app.post('/api/entrega/calcular', async (req, res) => {
  const endereco = String(req.body?.endereco || '').trim();
  const latInformada = Number(req.body?.lat);
  const lonInformada = Number(req.body?.lon);
  const temGps = Number.isFinite(latInformada) && Number.isFinite(lonInformada);

  if (!endereco && !temGps) {
    return res.status(400).json({ error: 'Informe o endereço de entrega ou as coordenadas GPS.' });
  }

  if (estado.loja.entregaAtiva === false) {
    return res.status(400).json({
      disponivel: false,
      error: 'As entregas estão pausadas no momento.'
    });
  }

  const raioMaximoKm = Math.max(1, Math.min(50, Number(estado.loja.raioMaximoKm || 10)));
  const valorPorKm = Number(estado.loja.valorPorKm ?? 6);
  const taxaMinima = Number(estado.loja.taxaMinima ?? 6);

  try {
    let lat = latInformada;
    let lon = lonInformada;
    let enderecoFormatado = endereco || `${lat.toFixed(6)}, ${lon.toFixed(6)}`;

    if (!temGps) {
      const consulta = encodeURIComponent(`${endereco}, Porto Alegre, RS, Brasil`);
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${consulta}`;
      const resp = await fetch(url, {
        headers: { 'User-Agent': 'PastelDoGloria/1.0 (contato@pasteldogloria.local)' },
        signal: AbortSignal.timeout(8000)
      });
      const resultados = await resp.json();

      if (!Array.isArray(resultados) || resultados.length === 0) {
        return res.status(404).json({
          disponivel: false,
          error: 'Endereço não encontrado. Tente incluir rua, número e bairro.'
        });
      }

      lat = Number(resultados[0].lat);
      lon = Number(resultados[0].lon);
      enderecoFormatado = resultados[0].display_name;
    }

    const distanciaKm = Number(distanciaHaversineKm(LOJA_ORIGEM.lat, LOJA_ORIGEM.lon, lat, lon).toFixed(2));

    if (distanciaKm > raioMaximoKm) {
      return res.json({
        disponivel: false,
        distanciaKm,
        raioMaximoKm,
        mensagem: `Fora do raio de ${raioMaximoKm} km (${distanciaKm.toFixed(1)} km).`
      });
    }

    const taxa = Number(Math.max(taxaMinima, distanciaKm * valorPorKm).toFixed(2));

    return res.json({
      disponivel: true,
      endereco: enderecoFormatado,
      lat,
      lon,
      origem: temGps ? 'gps' : 'mapa',
      distanciaKm,
      raioMaximoKm,
      valorPorKm,
      taxa,
      loja: {
        raioMaximoKm,
        valorPorKm,
        taxaMinima,
        tempoEntrega: estado.loja.tempoEntrega,
        entregaAtiva: estado.loja.entregaAtiva
      }
    });
  } catch {
    return res.status(502).json({
      disponivel: false,
      error: 'Falha ao consultar a distância do endereço.'
    });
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
    dataHoraLocal: String(req.body?.dataHoraLocal || ''),
    criadoEm: String(req.body?.criadoEm || new Date().toISOString())
  };

  estado.pedidos.unshift(pedido);
  estado.pedidos = estado.pedidos.slice(0, 500);
  salvarEstado(estado);
  res.status(201).json({ ok: true, id: pedido.id });
});

app.get('/api/pedidos', exigirAdmin, (req, res) => {
  res.json({ pedidos: estado.pedidos });
});

app.listen(PORT, () => {
  console.log(`Servidor rodando na porta ${PORT}`);
});