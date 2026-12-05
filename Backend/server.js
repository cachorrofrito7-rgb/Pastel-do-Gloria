const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, "dados-loja.json");
const UPLOADS_DIR = path.join(__dirname, "uploads");

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

app.use(cors());
app.use(express.json({ limit: "12mb" }));
app.use("/uploads", express.static(UPLOADS_DIR));
app.use(express.static(__dirname));

const TOKENS_ATIVOS = new Map();

function hashSenha(senha) {
  return crypto.createHash("sha256").update(String(senha || "")).digest("hex");
}

function limitarRaioKm(valor) {
  const n = Math.round(Number(valor) || 10);
  return Math.max(1, Math.min(50, n));
}

function dadosIniciais() {
  return {
    loja: {
      nome: "Pastel do Glória",
      whatsapp: "51993002005",
      enderecoCompleto: "Rua Manduca Nunes, 160 - Glória, Porto Alegre - RS",
      origemLat: -30.0565,
      origemLng: -51.2312,
      entregaAtiva: true,
      raioMaximoKm: 30,
      valorPorKm: 3,
      tempoEntrega: "de 45 minutos a 70 minutos",
      impressora: {
        autoImprimirNovoPedido: false,
        larguraPapel: "58mm",
        copias: 1,
        mostrarObservacoes: true
      }
    },
    usuarios: [
      {
        usuario: "gloria",
        nome: "Administrador",
        senhaHash: hashSenha("admin321"),
        role: "admin"
      }
    ],
    adicionais: [
      { id: "adic-1", nome: "Catupiry", tipo: "salgado", preco: 5, ativo: true },
      { id: "adic-2", nome: "Cheddar", tipo: "salgado", preco: 5, ativo: true },
      { id: "adic-3", nome: "Bacon", tipo: "salgado", preco: 6, ativo: true },
      { id: "adic-4", nome: "Nutella", tipo: "doce", preco: 7, ativo: true },
      { id: "adic-5", nome: "Morango", tipo: "doce", preco: 5, ativo: true }
    ],
    produtos: [
      {
        id: "salg-1",
        categoria: "salgados",
        nome: "Carne de Panela",
        descricao: "Carne de panela desfiada bem temperada",
        imagem: "carne-panela.jpg",
        tamanhos: { pequeno: 16, medio: 22, big: 29 },
        ativo: true
      },
      {
        id: "salg-2",
        categoria: "salgados",
        nome: "Frango com Catupiry",
        descricao: "Frango desfiado temperado com legítimo Catupiry",
        imagem: "frango-catupiry.jpg",
        tamanhos: { pequeno: 16, medio: 22, big: 29 },
        ativo: true
      },
      {
        id: "doce-1",
        categoria: "doces",
        nome: "Chocolate Branco Nestlé",
        descricao: "Chocolate branco cremoso derretido",
        imagem: "chocolate-branco.jpg",
        tamanhos: { pequeno: 18, medio: 24, big: 30 },
        ativo: true
      },
      {
        id: "beb-1",
        categoria: "bebidas",
        nome: "Coca-Cola 2L",
        descricao: "Refrigerante Coca-Cola garrafa 2 litros gelada",
        imagem: "coca-2l.jpg",
        precoUnico: 14,
        ativo: true
      }
    ],
    pedidos: [],
    fluxoCaixa: []
  };
}

function carregarDados() {
  if (!fs.existsSync(DATA_FILE)) {
    const inicial = dadosIniciais();
    fs.writeFileSync(DATA_FILE, JSON.stringify(inicial, null, 2), "utf8");
    return inicial;
  }
  try {
    const raw = fs.readFileSync(DATA_FILE, "utf8");
    const parsed = JSON.parse(raw);
    const base = dadosIniciais();
    return {
      loja: { ...base.loja, ...(parsed.loja || {}) },
      usuarios: Array.isArray(parsed.usuarios) && parsed.usuarios.length ? parsed.usuarios : base.usuarios,
      adicionais: Array.isArray(parsed.adicionais) ? parsed.adicionais : base.adicionais,
      produtos: Array.isArray(parsed.produtos) ? parsed.produtos : base.produtos,
      pedidos: Array.isArray(parsed.pedidos) ? parsed.pedidos : [],
      fluxoCaixa: Array.isArray(parsed.fluxoCaixa) ? parsed.fluxoCaixa : []
    };
  } catch {
    return dadosIniciais();
  }
}

function salvarDados(dados) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(dados, null, 2), "utf8");
}

function autenticar(req, res, next) {
  const auth = req.headers.authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token || !TOKENS_ATIVOS.has(token)) {
    return res.status(401).json({ error: "Não autorizado." });
  }
  req.usuarioSessao = TOKENS_ATIVOS.get(token);
  next();
}

function calcularHaversineKm(lat1, lon1, lat2, lon2) {
  const toRad = deg => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(2));
}

async function geocodificarEnderecoPOA(endereco) {
  const qBase = String(endereco || "").trim();
  const consulta = /porto alegre/i.test(qBase) ? qBase : `${qBase}, Porto Alegre, RS, Brasil`;
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&q=${encodeURIComponent(consulta)}`;

  const res = await fetch(url, {
    headers: {
      "User-Agent": "PastelDoGloriaDelivery/1.0 (contato@pasteldogloria.com.br)",
      "Accept-Language": "pt-BR,pt;q=0.9"
    }
  });

  if (!res.ok) return null;
  const lista = await res.json();
  if (!Array.isArray(lista) || !lista.length) return null;

  const item = lista[0];
  const lat = Number(item.lat);
  const lng = Number(item.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  return {
    lat,
    lng,
    enderecoFormatado: item.display_name || consulta
  };
}

// --- ROTAS PÚBLICAS (VITRINE) ---

app.get("/api/cardapio", (req, res) => {
  const dados = carregarDados();
  res.json({
    loja: dados.loja,
    adicionais: dados.adicionais.filter(a => a.ativo !== false),
    produtos: dados.produtos.filter(p => p.ativo !== false)
  });
});

app.post("/api/calcular-entrega", async (req, res) => {
  try {
    const dados = carregarDados();
    const loja = dados.loja;

    if (loja.entregaAtiva === false) {
      return res.json({
        disponivel: false,
        mensagem: "O serviço de entrega está pausado no momento."
      });
    }

    const endereco = String(req.body?.endereco || "").trim();
    if (!endereco || endereco.length < 5) {
      return res.status(400).json({ error: "Informe o endereço completo para calcular a entrega." });
    }

    const destino = await geocodificarEnderecoPOA(endereco);
    if (!destino) {
      return res.status(404).json({
        error: "Endereço não encontrado. Inclua rua, número e bairro em Porto Alegre."
      });
    }

    const origemLat = Number(loja.origemLat ?? -30.0565);
    const origemLng = Number(loja.origemLng ?? -51.2312);
    const distanciaKm = calcularHaversineKm(origemLat, origemLng, destino.lat, destino.lng);
    const raioMaximoKm = limitarRaioKm(loja.raioMaximoKm ?? 10);
    const valorPorKm = Number(loja.valorPorKm ?? 3);

    if (distanciaKm > raioMaximoKm) {
      return res.json({
        disponivel: false,
        distanciaKm,
        destino: { lat: destino.lat, lng: destino.lng },
        endereco: destino.enderecoFormatado,
        mensagem: `Fora do raio máximo de ${raioMaximoKm} km (${distanciaKm} km).`
      });
    }

    const kmCobrado = Math.max(1, Math.ceil(distanciaKm));
    const taxa = Number((kmCobrado * valorPorKm).toFixed(2));

    res.json({
      disponivel: true,
      distanciaKm,
      kmCobrado,
      valorPorKm,
      taxa,
      destino: { lat: destino.lat, lng: destino.lng },
      endereco: destino.enderecoFormatado
    });
  } catch (err) {
    res.status(500).json({ error: "Erro interno ao calcular a entrega." });
  }
});

app.post("/api/pedidos", (req, res) => {
  const dados = carregarDados();
  const body = req.body || {};

  const pedido = {
    id: String(body.id || `PED-${Date.now()}`),
    clienteNome: String(body.clienteNome || "Cliente").trim(),
    telefone: String(body.telefone || "").trim(),
    tipoEntrega: String(body.tipoEntrega || "Entrega (Delivery)").trim(),
    endereco: String(body.endereco || "").trim(),
    distanciaKm: body.distanciaKm ?? null,
    pagamento: String(body.pagamento || "Pix").trim(),
    obs: String(body.obs || "").trim(),
    subtotal: Number(body.subtotal || 0),
    taxaEntrega: Number(body.taxaEntrega || 0),
    total: Number(body.total || 0),
    itens: Array.isArray(body.itens) ? body.itens : [],
    dataHoraLocal: body.dataHoraLocal || new Date().toISOString(),
    criadoEm: body.criadoEm || new Date().toISOString()
  };

  dados.pedidos.unshift(pedido);
  if (dados.pedidos.length > 200) dados.pedidos = dados.pedidos.slice(0, 200);

  if (pedido.total > 0) {
    dados.fluxoCaixa.unshift({
      id: `fc-${pedido.id}`,
      tipo: "entrada",
      valor: pedido.total,
      pagamento: pedido.pagamento || "Pix",
      categoria: "Pedido Vitrine",
      descricao: `Pedido ${pedido.id} - ${pedido.clienteNome}`,
      origem: "vitrine",
      dataHoraLocal: pedido.dataHoraLocal,
      timestamp: pedido.criadoEm
    });
  }

  salvarDados(dados);
  res.status(201).json({ ok: true, pedido });
});

// --- AUTENTICAÇÃO ---

app.post("/api/auth/login", (req, res) => {
  const dados = carregarDados();
  const usuario = String(req.body?.usuario || "").trim().toLowerCase();
  const senha = String(req.body?.senha || "");

  const encontrado = dados.usuarios.find(
    u => u.usuario.toLowerCase() === usuario && u.senhaHash === hashSenha(senha)
  );

  if (!encontrado) {
    return res.status(401).json({ error: "Usuário ou senha inválidos." });
  }

  const token = crypto.randomBytes(24).toString("hex");
  TOKENS_ATIVOS.set(token, { usuario: encontrado.usuario, role: encontrado.role });
  res.json({ token, usuario: encontrado.usuario, nome: encontrado.nome });
});

app.post("/api/auth/register", (req, res) => {
  const dados = carregarDados();
  const usuario = String(req.body?.usuario || "").trim().toLowerCase();
  const senha = String(req.body?.senha || "");
  const nome = String(req.body?.nome || usuario).trim();

  if (usuario.length < 3 || senha.length < 4) {
    return res.status(400).json({ error: "Usuário (mín. 3) e senha (mín. 4) obrigatórios." });
  }
  if (dados.usuarios.some(u => u.usuario.toLowerCase() === usuario)) {
    return res.status(409).json({ error: "Este nome de usuário já existe." });
  }

  const novo = { usuario, nome, senhaHash: hashSenha(senha), role: "admin" };
  dados.usuarios.push(novo);
  salvarDados(dados);

  const token = crypto.randomBytes(24).toString("hex");
  TOKENS_ATIVOS.set(token, { usuario: novo.usuario, role: novo.role });
  res.status(201).json({ token, usuario: novo.usuario, nome: novo.nome });
});

app.put("/api/auth/senha", autenticar, (req, res) => {
  const dados = carregarDados();
  const usuarioAlvo = String(req.body?.usuarioAlvo || req.usuarioSessao.usuario).trim().toLowerCase();
  const senhaAtual = String(req.body?.senhaAtual || "");
  const novaSenha = String(req.body?.novaSenha || "");

  if (novaSenha.length < 4) {
    return res.status(400).json({ error: "A nova senha deve ter pelo menos 4 caracteres." });
  }

  const alvo = dados.usuarios.find(u => u.usuario.toLowerCase() === usuarioAlvo);
  if (!alvo) {
    return res.status(404).json({ error: "Usuário não encontrado." });
  }
  if (alvo.senhaHash !== hashSenha(senhaAtual)) {
    return res.status(401).json({ error: "Senha atual incorreta." });
  }

  alvo.senhaHash = hashSenha(novaSenha);
  salvarDados(dados);
  res.json({ ok: true });
});

// --- ROTAS ADMINISTRATIVAS ---

app.get("/api/admin/produtos", autenticar, (req, res) => {
  const dados = carregarDados();
  res.json({
    loja: dados.loja,
    produtos: dados.produtos,
    adicionais: dados.adicionais,
    pedidos: dados.pedidos,
    fluxoCaixa: dados.fluxoCaixa,
    usuarios: dados.usuarios.map(u => ({
      usuario: u.usuario,
      nome: u.nome,
      role: u.role || "admin"
    }))
  });
});

app.post("/api/admin/usuarios", autenticar, (req, res) => {
  const dados = carregarDados();
  const usuario = String(req.body?.usuario || "").trim().toLowerCase();
  const senha = String(req.body?.senha || "");
  const nome = String(req.body?.nome || usuario).trim();
  const role = req.body?.role === "operador" ? "operador" : "admin";

  if (usuario.length < 3 || senha.length < 4) {
    return res.status(400).json({ error: "Login (mín. 3) e senha (mín. 4) são obrigatórios." });
  }
  if (dados.usuarios.some(u => u.usuario.toLowerCase() === usuario)) {
    return res.status(409).json({ error: "Login já cadastrado." });
  }

  dados.usuarios.push({ usuario, nome, senhaHash: hashSenha(senha), role });
  salvarDados(dados);
  res.status(201).json({ ok: true, usuario: { usuario, nome, role } });
});

app.put("/api/admin/loja", autenticar, (req, res) => {
  const dados = carregarDados();
  if (req.body?.impressora) {
    dados.loja.impressora = {
      ...dados.loja.impressora,
      ...req.body.impressora
    };
  }
  salvarDados(dados);
  res.json({ ok: true, loja: dados.loja });
});

app.put("/api/admin/entrega", autenticar, (req, res) => {
  const dados = carregarDados();
  const body = req.body || {};
  dados.loja.entregaAtiva = body.entregaAtiva !== false;
  dados.loja.raioMaximoKm = limitarRaioKm(body.raioMaximoKm ?? 10);
  dados.loja.valorPorKm = Math.max(0, Number(body.valorPorKm ?? 3));
  dados.loja.tempoEntrega = String(body.tempoEntrega || "de 45 minutos a 70 minutos").trim();
  salvarDados(dados);
  res.json({ ok: true, loja: dados.loja });
});

app.put("/api/admin/adicionais", autenticar, (req, res) => {
  const dados = carregarDados();
  if (Array.isArray(req.body?.adicionais)) {
    dados.adicionais = req.body.adicionais;
    salvarDados(dados);
  }
  res.json({ ok: true, adicionais: dados.adicionais });
});

app.post("/api/admin/produtos", autenticar, (req, res) => {
  const dados = carregarDados();
  const body = req.body || {};
  const novo = {
    id: `prod-${Date.now()}`,
    categoria: String(body.categoria || "salgados"),
    nome: String(body.nome || "Item").trim(),
    descricao: String(body.descricao || "").trim(),
    imagem: String(body.imagem || "").trim(),
    ativo: body.ativo !== false
  };
  if (body.tamanhos) {
    novo.tamanhos = body.tamanhos;
  } else {
    novo.precoUnico = Number(body.precoUnico || 0);
  }
  dados.produtos.unshift(novo);
  salvarDados(dados);
  res.status(201).json({ ok: true, produto: novo });
});

app.put("/api/admin/produtos/:id", autenticar, (req, res) => {
  const dados = carregarDados();
  const idx = dados.produtos.findIndex(p => p.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "Produto não encontrado." });

  const atual = dados.produtos[idx];
  const body = req.body || {};
  dados.produtos[idx] = {
    ...atual,
    nome: body.nome !== undefined ? String(body.nome).trim() : atual.nome,
    descricao: body.descricao !== undefined ? String(body.descricao).trim() : atual.descricao,
    imagem: body.imagem !== undefined ? String(body.imagem).trim() : atual.imagem,
    tamanhos: body.tamanhos !== undefined ? body.tamanhos : atual.tamanhos,
    precoUnico: body.precoUnico !== undefined ? Number(body.precoUnico) : atual.precoUnico
  };
  salvarDados(dados);
  res.json({ ok: true, produto: dados.produtos[idx] });
});

app.patch("/api/admin/produtos/:id/toggle", autenticar, (req, res) => {
  const dados = carregarDados();
  const prod = dados.produtos.find(p => p.id === req.params.id);
  if (!prod) return res.status(404).json({ error: "Produto não encontrado." });

  prod.ativo = Boolean(req.body?.ativo);
  salvarDados(dados);
  res.json({ ok: true, produto: prod });
});

app.delete("/api/admin/produtos/:id", autenticar, (req, res) => {
  const dados = carregarDados();
  dados.produtos = dados.produtos.filter(p => p.id !== req.params.id);
  salvarDados(dados);
  res.json({ ok: true });
});

app.post("/api/admin/upload", autenticar, (req, res) => {
  try {
    const dataUrl = String(req.body?.imagemBase64 || req.body?.imagem || "");
    const match = dataUrl.match(/^data:image\/(png|jpe?g|webp);base64,(.+)$/i);
    if (!match) {
      return res.status(400).json({ error: "Formato de imagem inválido." });
    }
    const ext = match[1].toLowerCase() === "jpeg" ? "jpg" : match[1].toLowerCase();
    const buffer = Buffer.from(match[2], "base64");
    const nomeArquivo = `foto-${Date.now()}.${ext}`;
    fs.writeFileSync(path.join(UPLOADS_DIR, nomeArquivo), buffer);
    res.json({ ok: true, url: `uploads/${nomeArquivo}` });
  } catch {
    res.status(500).json({ error: "Erro ao salvar imagem." });
  }
});

app.post("/api/admin/fluxo-caixa", autenticar, (req, res) => {
  const dados = carregarDados();
  const body = req.body || {};
  const lancamento = {
    id: String(body.id || `fc-${Date.now()}`),
    tipo: body.tipo === "saida" ? "saida" : "entrada",
    valor: Number(body.valor || 0),
    pagamento: String(body.pagamento || "Pix"),
    categoria: String(body.categoria || "Geral"),
    descricao: String(body.descricao || ""),
    origem: String(body.origem || "manual"),
    dataHoraLocal: body.dataHoraLocal || new Date().toISOString(),
    timestamp: body.timestamp || new Date().toISOString()
  };
  dados.fluxoCaixa.unshift(lancamento);
  salvarDados(dados);
  res.status(201).json({ ok: true, lancamento });
});

app.delete("/api/admin/fluxo-caixa/:id", autenticar, (req, res) => {
  const dados = carregarDados();
  dados.fluxoCaixa = dados.fluxoCaixa.filter(l => l.id !== req.params.id);
  salvarDados(dados);
  res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`Servidor Pastel do Glória rodando na porta ${PORT}`);
});
