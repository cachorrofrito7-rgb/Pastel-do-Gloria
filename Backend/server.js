const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

const app = express();
const PORT = process.env.PORT || 3001;
const DATABASE_URL = process.env.DATABASE_URL || '';
const NODE_ENV = process.env.NODE_ENV || 'development';
const DATA_DIR = process.env.DATA_DIR || __dirname;
const DB_PATH = path.join(DATA_DIR, 'db.json');
fs.mkdirSync(DATA_DIR, { recursive: true });
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const ADMIN_USER = process.env.ADMIN_USER || (NODE_ENV === 'production' ? '' : 'gloria');
const ADMIN_PASS = process.env.ADMIN_PASS || (NODE_ENV === 'production' ? '' : 'admin321');
const ADMIN_SECRET =
  process.env.ADMIN_SECRET ||
  (NODE_ENV === 'production' ? '' : 'dev-chave-secreta-local-nao-usar-em-producao');

const DEFAULT_ORIGIN = {
  lat: -30.07554,
  lng: -51.19405,
  label: 'Glória, Porto Alegre - RS'
};

const pool = DATABASE_URL
  ? new Pool({
      connectionString: DATABASE_URL,
      ssl: { rejectUnauthorized: false }
    })
  : null;

app.disable('x-powered-by');
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use('/uploads', express.static(UPLOAD_DIR));
app.get(['/painel.html', '/painel'], (req, res) => res.sendFile(path.join(__dirname, 'painel.html')));
app.get(['/admin.html', '/admin'], (req, res) => res.sendFile(path.join(__dirname, 'admin.html')));
app.get('/index.html', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));
app.get(/\.(?:png|jpe?g|webp|gif|svg)$/i, (req, res, next) => {
  const nome = path.basename(req.path);
  if (nome !== req.path.slice(1)) return next();
  const direto = path.join(__dirname, nome);
  if (fs.existsSync(direto)) return res.sendFile(direto);

  const parsed = path.parse(nome);
  const candidatas = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.svg'];
  for (const ext of candidatas) {
    const alt = path.join(__dirname, `${parsed.name}${ext}`);
    if (fs.existsSync(alt)) return res.sendFile(alt);
  }
  return next();
});

function normalizarModoStatusLoja(valor) {
  const v = String(valor || '').toLowerCase().trim();
  if (v === 'manual_aberto' || v === 'forcado_aberto' || v === 'aberto') return 'manual_aberto';
  if (v === 'manual_fechado' || v === 'forcado_fechado' || v === 'fechado') return 'manual_fechado';
  return 'automatico';
}

function parseValorDecimal(val) {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : NaN;
  }
  if (val === undefined || val === null) return NaN;
  let str = String(val).trim().replace(/\s+/g, '').replace(/^R\$\s*/i, '');
  if (!str) return NaN;
  if (str.includes(',') && str.includes('.')) {
    str = str.replace(/\./g, '').replace(',', '.');
  } else if (str.includes(',')) {
    str = str.replace(',', '.');
  }
  const num = Number(str);
  return Number.isFinite(num) ? num : NaN;
}

function normalizarFaixasETarifa(faixasRaw, tarifaKmRaw) {
  const mapaTaxas = {};

  if (tarifaKmRaw && typeof tarifaKmRaw === 'object') {
    Object.keys(tarifaKmRaw).forEach((chave) => {
      const kmNum = Number(chave);
      const valNum = parseValorDecimal(tarifaKmRaw[chave]);
      if (Number.isFinite(kmNum) && kmNum > 0 && Number.isFinite(valNum) && valNum >= 0) {
        mapaTaxas[String(kmNum)] = Number(valNum.toFixed(2));
      }
    });
  }

  let faixasLista = [];
  if (Array.isArray(faixasRaw) && faixasRaw.length > 0) {
    faixasLista = faixasRaw
      .map((f) => ({
        ateKm: Number(f.ateKm),
        taxa: (f.taxa === null || f.taxa === undefined || String(f.taxa).trim() === '') ? 0 : parseValorDecimal(f.taxa)
      }))
      .filter((f) => Number.isFinite(f.ateKm) && f.ateKm > 0 && Number.isFinite(f.taxa) && f.taxa >= 0)
      .sort((a, b) => a.ateKm - b.ateKm)
      .map((f) => ({
        ateKm: f.ateKm,
        taxa: Number(f.taxa.toFixed(2))
      }));

    faixasLista.forEach((f) => {
      mapaTaxas[String(f.ateKm)] = f.taxa;
    });
  } else if (Object.keys(mapaTaxas).length > 0) {
    faixasLista = Object.keys(mapaTaxas)
      .map((k) => ({ ateKm: Number(k), taxa: mapaTaxas[k] }))
      .sort((a, b) => a.ateKm - b.ateKm);
  }

  return { faixasEntrega: faixasLista, tarifaKm: mapaTaxas };
}

const DEFAULT_ADICIONAIS = [
  { id: 'sal-catupiry', nome: 'Catupiry', tipo: 'salgado', preco: 5.0, ativo: true },
  { id: 'sal-cheddar', nome: 'Cheddar', tipo: 'salgado', preco: 5.0, ativo: true },
  { id: 'sal-bacon', nome: 'Bacon', tipo: 'salgado', preco: 6.0, ativo: true },
  { id: 'sal-ovo', nome: 'Ovo', tipo: 'salgado', preco: 3.0, ativo: true },
  { id: 'doce-nutella', nome: 'Nutella', tipo: 'doce', preco: 7.0, ativo: true },
  { id: 'doce-ninho', nome: 'Leite Ninho', tipo: 'doce', preco: 5.0, ativo: true },
  { id: 'doce-coco', nome: 'Coco ralado', tipo: 'doce', preco: 4.0, ativo: true },
  { id: 'doce-banana', nome: 'Banana', tipo: 'doce', preco: 3.0, ativo: true }
];

const DEFAULT_DB = {
  loja: {
    nome: 'Pastel do Glória',
    cidade: 'Porto Alegre - RS',
    bairro: 'Glória',
    whatsapp: '5551933002005',
    origemLat: DEFAULT_ORIGIN.lat,
    origemLng: DEFAULT_ORIGIN.lng,
    raioMaximoKm: 30,
    limite30Migrado: true,
    tempoEntrega: 'de 45 minutos a 70 minutos',
    mensagemAberta: 'Aberto para pedidos',
    modoStatusLoja: 'automatico',
    statusModo: 'automatico',
    lojaAberta: true,
    horariosFuncionamento: { dias: {}, pausas: [], modoStatusLoja: 'automatico' },
    entregaAtiva: true,
    freteBase: 7,
    kmBase: 30,
    adicionalPorKm: 0,
    tarifaKm: Object.fromEntries(Array.from({ length: 30 }, (_, i) => [String(i + 1), 7])),
    impressora: {
      autoImprimirNovoPedido: false,
      larguraPapel: '80mm',
      copias: 1,
      mostrarObservacoes: true
    }
  },
  faixasEntrega: Array.from({ length: 30 }, (_, i) => ({ ateKm: i + 1, taxa: 7 })),
  adicionais: DEFAULT_ADICIONAIS,
  pedidos: [],
  fluxoCaixa: [],
  produtos: [
    { id: 'combo-familia', nome: 'Combo família', categoria: 'combos', descricao: 'Combo família completo para compartilhar.', imagem: 'carne-panela.jpg', ativo: true, precoUnico: 79.00 },
    { id: 'combo-casal', nome: 'Combo casal', categoria: 'combos', descricao: 'Combo casal para dois.', imagem: 'frango-catupiry.jpg', ativo: true, precoUnico: 48.00 },
    { id: 'combo-individual', nome: 'Individual', categoria: 'combos', descricao: 'Combo individual.', imagem: 'calabresa-cheddar.jpg', ativo: true, precoUnico: 26.00 },
    { id: '0', nome: 'Carne e queijo', categoria: 'salgados', descricao: 'Carne e queijo derretido.', imagem: '0.jpg', ativo: true, tamanhos: { medio: 20.00, big: 27.00 } },
    { id: '1', nome: 'Carne com ovo', categoria: 'salgados', descricao: 'Carne com ovo.', imagem: '1.jpg', ativo: true, tamanhos: { medio: 20.00, big: 27.00 } },
    { id: '2', nome: 'Carne, ovo e queijo', categoria: 'salgados', descricao: 'Carne, ovo e queijo.', imagem: '2.jpg', ativo: true, tamanhos: { medio: 20.00, big: 27.00 } },
    { id: '3', nome: 'Carne completo', categoria: 'salgados', descricao: 'Ovo, azeitonas e queijo.', imagem: '3.jpg', ativo: true, tamanhos: { medio: 20.00, big: 27.00 } },
    { id: '4', nome: 'Frango com ovo', categoria: 'salgados', descricao: 'Frango com ovo.', imagem: '4.jpg', ativo: true, tamanhos: { medio: 20.00, big: 27.00 } },
    { id: '5', nome: 'Frango, ovo e queijo', categoria: 'salgados', descricao: 'Frango, ovo e queijo.', imagem: '5.jpg', ativo: true, tamanhos: { medio: 20.00, big: 27.00 } },
    { id: '6', nome: 'Frango Completo', categoria: 'salgados', descricao: 'Ovo, azeitonas e queijo.', imagem: '6.jpg', ativo: true, tamanhos: { medio: 20.00, big: 27.00 } },
    { id: '7', nome: 'Frango com queijo mussarela', categoria: 'salgados', descricao: 'Frango com queijo mussarela.', imagem: '7.jpg', ativo: true, tamanhos: { medio: 20.00, big: 27.00 } },
    { id: '8', nome: 'Frango 2 queijos', categoria: 'salgados', descricao: 'Cheddar e mussarela.', imagem: '8.jpg', ativo: true, tamanhos: { medio: 20.00, big: 27.00 } },
    { id: '9', nome: 'Calabresa, ovo e queijo', categoria: 'salgados', descricao: 'Calabresa, ovo e queijo.', imagem: '9.jpg', ativo: true, tamanhos: { medio: 20.00, big: 27.00 } },
    { id: '10', nome: 'Calabresa completo', categoria: 'salgados', descricao: 'Ovo, azeitona e queijo.', imagem: '10.jpg', ativo: true, tamanhos: { medio: 20.00, big: 27.00 } },
    { id: '11', nome: 'Calabresa 2 queijos', categoria: 'salgados', descricao: 'Cheddar e mussarela.', imagem: '11.jpg', ativo: true, tamanhos: { medio: 20.00, big: 27.00 } },
    { id: '12', nome: 'Calabresa com cheddar', categoria: 'salgados', descricao: 'Calabresa com cheddar.', imagem: '12.jpg', ativo: true, tamanhos: { medio: 20.00, big: 27.00 } },
    { id: '13', nome: 'Queijo mussarela', categoria: 'salgados', descricao: 'Queijo mussarela.', imagem: '13.jpg', ativo: true, tamanhos: { medio: 20.00, big: 27.00 } },
    { id: '14', nome: 'Palmito com mussarela', categoria: 'salgados', descricao: 'Palmito com mussarela.', imagem: '14.jpg', ativo: true, tamanhos: { medio: 17.00, big: 24.00 } },
    { id: '15', nome: 'Carne de panela com mussarela', categoria: 'salgados', descricao: 'Carne de panela com mussarela.', imagem: '15.jpg', ativo: true, tamanhos: { medio: 22.00, big: 30.00 } },
    { id: '16', nome: 'Carne de panela 2 queijos', categoria: 'salgados', descricao: 'Cheddar e mussarela.', imagem: '16.jpg', ativo: true, tamanhos: { medio: 22.00, big: 30.00 } },
    { id: '17', nome: 'Carne de panela', categoria: 'salgados', descricao: 'Catupiry e mussarela.', imagem: '17.jpg', ativo: true, tamanhos: { medio: 25.00, big: 33.00 } },
    { id: '18', nome: 'Alcatra com gorgonzola', categoria: 'salgados', descricao: 'Alcatra com gorgonzola.', imagem: '18.jpg', ativo: true, tamanhos: { medio: 32.00, big: 39.00 } },
    { id: '19', nome: 'Frango Catupiry', categoria: 'salgados', descricao: 'Frango com Catupiry.', imagem: '19.jpg', ativo: true, tamanhos: { medio: 23.00, big: 29.00 } },
    { id: '20', nome: 'Pizza', categoria: 'salgados', descricao: 'Queijo, tomate e orégano.', imagem: '20.jpg', ativo: true, tamanhos: { medio: 21.00, big: 27.00 } },
    { id: '21', nome: '3 queijos', categoria: 'salgados', descricao: 'Mussarela, catupiry, cheddar e oregano.', imagem: '21.jpg', ativo: true, tamanhos: { medio: 22.00, big: 28.00 } },
    { id: '22', nome: '4 queijos', categoria: 'salgados', descricao: 'Mussarela, catupiry, cheddar e gorgonzola.', imagem: '22.jpg', ativo: true, tamanhos: { medio: 24.00, big: 31.00 } },
    { id: '23', nome: 'Coração com queijo', categoria: 'salgados', descricao: 'Coração com queijo.', imagem: '23.jpg', ativo: true, tamanhos: { medio: 22.00, big: 30.00 } },
    { id: '24', nome: 'Coração 2 queijos', categoria: 'salgados', descricao: 'Coração com 2 queijos.', imagem: '24.jpg', ativo: true, tamanhos: { medio: 22.00, big: 30.00 } },
    { id: '25', nome: 'Coração, ovo, azeitonas e queijo', categoria: 'salgados', descricao: 'Coração, ovo, azeitonas e queijo.', imagem: '25.jpg', ativo: true, tamanhos: { medio: 22.00, big: 30.00 } },
    { id: '26', nome: 'Camarão com mussarela', categoria: 'salgados', descricao: 'Camarão com mussarela.', imagem: '26.jpg', ativo: true, tamanhos: { medio: 31.00, big: 38.00 } },
    { id: '27', nome: 'Camarão com catupiry', categoria: 'salgados', descricao: 'Camarão com catupiry.', imagem: '27.jpg', ativo: true, tamanhos: { medio: 35.00, big: 41.00 } },
    { id: '28', nome: 'Camarão, ovo, azeitona, queijo', categoria: 'salgados', descricao: 'Camarão, ovo, azeitona e queijo.', imagem: '28.jpg', ativo: true, tamanhos: { medio: 31.00, big: 38.00 } },
    { id: '29', nome: 'Chocolate branco néstle', categoria: 'doces', descricao: 'Chocolate branco Nestlé.', imagem: '29.jpg', ativo: true, tamanhos: { pequeno: 20.00, medio: 28.00, big: 38.00 } },
    { id: '30', nome: 'Chocolate preto néstle', categoria: 'doces', descricao: 'Chocolate preto Nestlé.', imagem: '30.jpg', ativo: true, tamanhos: { pequeno: 20.00, medio: 28.00, big: 38.00 } },
    { id: '31', nome: 'Meio a Meio', categoria: 'doces', descricao: 'Choc preto e branco.', imagem: '31.jpg', ativo: true, tamanhos: { pequeno: 20.00, medio: 28.00, big: 38.00 } },
    { id: '32', nome: 'Ouro branco com choc branco', categoria: 'doces', descricao: 'Ouro branco com chocolate branco.', imagem: '32.jpg', ativo: true, tamanhos: { pequeno: 20.00, medio: 28.00, big: 38.00 } },
    { id: '33', nome: 'Ouro branco com choc preto', categoria: 'doces', descricao: 'Ouro branco com chocolate preto.', imagem: '33.jpg', ativo: true, tamanhos: { pequeno: 20.00, medio: 28.00, big: 38.00 } },
    { id: '34', nome: 'Stikadinho meio a meio', categoria: 'doces', descricao: 'Stikadinho meio a meio.', imagem: '34.jpg', ativo: true, tamanhos: { pequeno: 20.00, medio: 28.00, big: 38.00 } },
    { id: '35', nome: 'Stikadinho choc preto', categoria: 'doces', descricao: 'Stikadinho com chocolate preto.', imagem: '35.jpg', ativo: true, tamanhos: { pequeno: 20.00, medio: 28.00, big: 38.00 } },
    { id: '36', nome: 'M&Ms com chocolate preto', categoria: 'doces', descricao: 'M&Ms com chocolate preto.', imagem: '36.jpg', ativo: true, tamanhos: { pequeno: 20.00, medio: 28.00, big: 38.00 } },
    { id: '37', nome: 'M&ms com chocolate branco', categoria: 'doces', descricao: 'M&Ms com chocolate branco.', imagem: '37.jpg', ativo: true, tamanhos: { pequeno: 20.00, medio: 28.00, big: 38.00 } },
    { id: '38', nome: 'Prestigio', categoria: 'doces', descricao: 'Chocolate preto e coco ralado.', imagem: '38.jpg', ativo: true, tamanhos: { pequeno: 20.00, medio: 28.00, big: 38.00 } },
    { id: '39', nome: 'Beijinho', categoria: 'doces', descricao: 'Chocolate branco com coco ralado.', imagem: '39.jpg', ativo: true, tamanhos: { pequeno: 20.00, medio: 28.00, big: 38.00 } },
    { id: '40', nome: 'Doce de leite mumu com banana', categoria: 'doces', descricao: 'Doce de leite Mumu com banana.', imagem: '40.jpg', ativo: true, tamanhos: { pequeno: 20.00, medio: 28.00, big: 38.00 } },
    { id: '42', nome: 'Romeu e Julieta', categoria: 'doces', descricao: 'Romeu e Julieta.', imagem: '42.jpg', ativo: true, tamanhos: { medio: 21.00, big: 25.00 } },
    { id: '43', nome: 'Nutella com Banana', categoria: 'doces', descricao: 'Nutella com banana.', imagem: '43.jpg', ativo: true, tamanhos: { medio: 30.00 } },
    { id: '44', nome: 'Nutella', categoria: 'doces', descricao: 'Nutella.', imagem: '44.jpg', ativo: true, tamanhos: { pequeno: 23.00 } },
    { id: '45', nome: 'Nutella com leite ninho', categoria: 'doces', descricao: 'Nutella com leite Ninho.', imagem: '45.jpg', ativo: true, tamanhos: { pequeno: 25.00 } },
    { id: '46', nome: 'Churros', categoria: 'doces', descricao: 'Doce de leite, açúcar e canela por fora.', imagem: '46.jpg', ativo: true, tamanhos: { pequeno: 19.00 } },
    { id: 'beb-coca-2l', nome: 'Coca-cola 2L', categoria: 'bebidas', descricao: 'Refrigerante 2 litros.', imagem: 'refri-2l.jpg', ativo: true, precoUnico: 14.00 },
    { id: 'beb-coca-zero-2l', nome: 'Coca-cola zero 2L', categoria: 'bebidas', descricao: 'Refrigerante zero 2 litros.', imagem: 'refri-2l.jpg', ativo: true, precoUnico: 14.00 },
    { id: 'beb-fruki-2l', nome: 'Fruki guarana 2L', categoria: 'bebidas', descricao: 'Guaraná Fruki 2 litros.', imagem: 'fruki.jpg', ativo: true, precoUnico: 11.00 },
    { id: 'beb-coca-lata', nome: 'Coca-cola lata', categoria: 'bebidas', descricao: 'Lata 350ml.', imagem: 'coca-lata.jpg', ativo: true, precoUnico: 6.00 },
    { id: 'beb-coca-zero-lata', nome: 'Coca-cola zero lata', categoria: 'bebidas', descricao: 'Lata 350ml.', imagem: 'coca-lata.jpg', ativo: true, precoUnico: 6.00 },
    { id: 'beb-fruki-lata', nome: 'Fruki guarana lata', categoria: 'bebidas', descricao: 'Lata 350ml.', imagem: 'guarana-lata.jpg', ativo: true, precoUnico: 6.00 },
    { id: 'beb-budweiser', nome: 'Cerveja Budweiser latão', categoria: 'bebidas', descricao: 'Latão gelado.', imagem: 'coca-lata.jpg', ativo: true, precoUnico: 10.00 },
    { id: 'beb-heineken', nome: 'Cerveja Heineken latão', categoria: 'bebidas', descricao: 'Latão gelado.', imagem: 'coca-lata.jpg', ativo: true, precoUnico: 10.00 },
    { id: 'beb-agua', nome: 'Água', categoria: 'bebidas', descricao: 'Água mineral sem gás.', imagem: 'agua-500ml.jpg', ativo: true, precoUnico: 3.50 },
    { id: 'beb-agua-gas', nome: 'Água com gás', categoria: 'bebidas', descricao: 'Água mineral com gás.', imagem: 'agua-500ml.jpg', ativo: true, precoUnico: 3.50 }
  ]
};

const IMAGENS_PADRAO_POR_ID = Object.fromEntries(
  DEFAULT_DB.produtos.map((p) => [String(p.id), p.imagem])
);

const IMAGENS_ANTIGAS_REPETIDAS = new Set([
  'carne-moida-queijo-ovo.jpg',
  'quatro-queijos.jpg',
  'camarao-especial.jpeg',
  'ouro-branco.jpg',
  'mms.jpg',
  'chocolate-coco.jpg',
  'doce-mumu.jpg',
  'nutella-banana.jpg'
]);

function sincronizarProdutosComIndex(listaProdutos) {
  const mapaExistentes = new Map();
  listaProdutos.forEach((p) => {
    const idStr = String(p.id);
    const imgAtual = String(p.imagem || '').trim();
    const imgIndex = IMAGENS_PADRAO_POR_ID[idStr];
    let imgSincronizada =
      imgIndex && (!imgAtual || IMAGENS_ANTIGAS_REPETIDAS.has(imgAtual))
        ? imgIndex
        : imgAtual;

    if (/^\d+$/.test(idStr) && (!imgSincronizada || /\.(?:jpeg)$/i.test(imgSincronizada))) {
      const jpgDireto = path.join(__dirname, `${idStr}.jpg`);
      if (fs.existsSync(jpgDireto)) {
        imgSincronizada = `${idStr}.jpg`;
      }
    }

    mapaExistentes.set(idStr, {
      ...p,
      id: idStr,
      imagem: imgSincronizada
    });
  });

  return Array.from(mapaExistentes.values());
}

function normalizarAdicionais(lista) {
  if (!Array.isArray(lista)) return DEFAULT_ADICIONAIS;
  return lista
    .map((a, idx) => {
      const precoParsed = parseValorDecimal(a.preco);
      return {
        id: String(a.id || `adic-${idx + 1}`).slice(0, 60),
        nome: String(a.nome || '').trim().slice(0, 80),
        tipo: String(a.tipo || 'salgado').toLowerCase().includes('doce') ? 'doce' : 'salgado',
        preco: Number.isFinite(precoParsed) && precoParsed >= 0 ? Number(precoParsed.toFixed(2)) : 0,
        ativo: a.ativo !== undefined ? Boolean(a.ativo) : true
      };
    })
    .filter((a) => a.nome);
}

function normalizarEstado(parsed) {
  const base = parsed && typeof parsed === 'object' ? parsed : {};
  const produtosBase = Array.isArray(base.produtos) ? base.produtos : DEFAULT_DB.produtos;
  const produtosSincronizados = sincronizarProdutosComIndex(produtosBase);

  const { faixasEntrega, tarifaKm } = normalizarFaixasETarifa(
    base.faixasEntrega,
    base.loja && base.loja.tarifaKm ? base.loja.tarifaKm : DEFAULT_DB.loja.tarifaKm
  );

  const faixasFinais = faixasEntrega.length > 0 ? faixasEntrega : DEFAULT_DB.faixasEntrega;
  const tarifaKmFinal = Object.keys(tarifaKm).length > 0
    ? tarifaKm
    : Object.fromEntries(faixasFinais.map((f) => [String(f.ateKm), f.taxa]));

  const lojaBase = base.loja || {};
  const horariosBase = lojaBase.horariosFuncionamento && typeof lojaBase.horariosFuncionamento === 'object'
    ? lojaBase.horariosFuncionamento
    : DEFAULT_DB.loja.horariosFuncionamento;
  const modoStatusLoja = normalizarModoStatusLoja(
    lojaBase.modoStatusLoja || lojaBase.statusModo || horariosBase.modoStatusLoja
  );
  const lojaAberta = typeof lojaBase.lojaAberta === 'boolean'
    ? lojaBase.lojaAberta
    : modoStatusLoja !== 'manual_fechado';

  return {
    loja: {
      ...DEFAULT_DB.loja,
      ...lojaBase,
      modoStatusLoja,
      statusModo: modoStatusLoja,
      lojaAberta,
      horariosFuncionamento: {
        dias: horariosBase.dias && typeof horariosBase.dias === 'object' ? horariosBase.dias : {},
        pausas: Array.isArray(horariosBase.pausas) ? horariosBase.pausas : [],
        modoStatusLoja
      },
      raioMaximoKm: !lojaBase.limite30Migrado && Number(lojaBase.raioMaximoKm) === 10 ? 30 : Math.min(30, Number(lojaBase.raioMaximoKm ?? 30)),
      limite30Migrado: true,
      tarifaKm: tarifaKmFinal,
      impressora: {
        ...DEFAULT_DB.loja.impressora,
        ...(lojaBase.impressora || {})
      }
    },
    faixasEntrega: faixasFinais,
    adicionais: Array.isArray(base.adicionais) ? normalizarAdicionais(base.adicionais) : DEFAULT_ADICIONAIS,
    pedidos: Array.isArray(base.pedidos) ? base.pedidos.slice(0, 500) : [],
    fluxoCaixa: Array.isArray(base.fluxoCaixa) ? base.fluxoCaixa.slice(0, 1000) : [],
    produtos: produtosSincronizados,
    usuariosAdmin: Array.isArray(base.usuariosAdmin) ? base.usuariosAdmin : []
  };
}

function loadDbLocal() {
  try {
    if (!fs.existsSync(DB_PATH)) {
      const inicial = JSON.parse(JSON.stringify(DEFAULT_DB));
      fs.writeFileSync(DB_PATH, JSON.stringify(inicial, null, 2), 'utf8');
      return inicial;
    }
    const raw = fs.readFileSync(DB_PATH, 'utf8');
    return normalizarEstado(JSON.parse(raw));
  } catch (err) {
    console.error('Erro ao ler db.json, usando padrão em memória:', err.message);
    return JSON.parse(JSON.stringify(DEFAULT_DB));
  }
}

function saveDbLocal(data) {
  try {
    fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2), 'utf8');
  } catch (err) {
    console.error('Erro ao salvar db.json:', err.message);
    throw err;
  }
}

let state = loadDbLocal();
let filaEscrita = Promise.resolve();

async function initPostgres() {
  if (!pool) {
    console.log('DATABASE_URL não configurada; usando persistência local em db.json.');
    return;
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS estado_loja (
      id TEXT PRIMARY KEY,
      dados JSONB NOT NULL,
      atualizado_em TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS fluxo_caixa (
      id TEXT PRIMARY KEY,
      tipo TEXT NOT NULL,
      valor NUMERIC(12, 2) NOT NULL,
      descricao TEXT NOT NULL,
      categoria TEXT NOT NULL,
      pagamento TEXT NOT NULL,
      data_hora_local TEXT NOT NULL,
      origem TEXT NOT NULL DEFAULT 'manual',
      timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS imagens (
      id TEXT PRIMARY KEY,
      mime TEXT NOT NULL,
      dados BYTEA NOT NULL,
      nome TEXT,
      criado_em TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  const res = await pool.query('SELECT dados FROM estado_loja WHERE id = $1', ['gloria']);
  if (res.rows.length === 0) {
    const inicial = normalizarEstado(state);
    await pool.query(
      'INSERT INTO estado_loja (id, dados, atualizado_em) VALUES ($1, $2::jsonb, NOW())',
      ['gloria', JSON.stringify(inicial)]
    );
    state = inicial;
    saveDbLocal(state);
    console.log('PostgreSQL inicializado com dados padrão do Pastel do Glória.');
  } else {
    state = normalizarEstado(res.rows[0].dados);
    await saveDb(state);
    console.log('Dados carregados e sincronizados do PostgreSQL (Neon).');
  }
}

function saveDb(data) {
  const snapshot = normalizarEstado(data);
  state = snapshot;
  saveDbLocal(snapshot);

  if (!pool) return Promise.resolve();

  filaEscrita = filaEscrita.catch(() => {})
    .then(() =>
      pool.query(
        `INSERT INTO estado_loja (id, dados, atualizado_em)
         VALUES ($1, $2::jsonb, NOW())
         ON CONFLICT (id)
         DO UPDATE SET dados = EXCLUDED.dados, atualizado_em = NOW()`,
        ['gloria', JSON.stringify(snapshot)]
      )
    )
    .catch((err) => {
      console.error('Erro ao salvar no PostgreSQL:', err.message);
      throw err;
    });

  return filaEscrita;
}

async function listarFluxoCaixaBanco() {
  if (!pool) {
    return Array.isArray(state.fluxoCaixa) ? state.fluxoCaixa : [];
  }
  const { rows } = await pool.query(`
    SELECT
      id,
      tipo,
      valor::float AS valor,
      descricao,
      categoria,
      pagamento,
      data_hora_local AS "dataHoraLocal",
      origem,
      timestamp
    FROM fluxo_caixa
    ORDER BY timestamp DESC
  `);
  return rows;
}

async function upsertLancamentoCaixa(registro) {
  state.fluxoCaixa = Array.isArray(state.fluxoCaixa) ? state.fluxoCaixa : [];
  const idx = state.fluxoCaixa.findIndex((item) => item.id === registro.id);
  if (idx >= 0) state.fluxoCaixa[idx] = registro;
  else state.fluxoCaixa.unshift(registro);
  saveDbLocal(state);

  if (!pool) return;

  await pool.query(
    `
    INSERT INTO fluxo_caixa (
      id, tipo, valor, descricao, categoria, pagamento, data_hora_local, origem, timestamp
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
    ON CONFLICT (id) DO UPDATE SET
      tipo = EXCLUDED.tipo,
      valor = EXCLUDED.valor,
      descricao = EXCLUDED.descricao,
      categoria = EXCLUDED.categoria,
      pagamento = EXCLUDED.pagamento,
      data_hora_local = EXCLUDED.data_hora_local,
      origem = EXCLUDED.origem,
      timestamp = EXCLUDED.timestamp
    `,
    [
      registro.id,
      registro.tipo,
      registro.valor,
      registro.descricao,
      registro.categoria,
      registro.pagamento,
      registro.dataHoraLocal,
      registro.origem || 'manual',
      registro.timestamp || new Date().toISOString()
    ]
  );
}

function signToken(payloadObj) {
  if (!ADMIN_SECRET) {
    throw new Error('ADMIN_SECRET não configurado.');
  }
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', ADMIN_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string' || !ADMIN_SECRET) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', ADMIN_SECRET)
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;

  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data.exp || Date.now() > data.exp) return null;
    return data;
  } catch {
    return null;
  }
}

function requireAdmin(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const session = verifyToken(token);
  if (!session) {
    return res.status(401).json({ error: 'Não autorizado. Faça login novamente.' });
  }
  const u = usuarioAtual(session.sub);
  if (!u || session.cred !== versaoCredencial(u)) {
    return res.status(401).json({ error: 'Sessão inválida. Faça login novamente.' });
  }
  req.admin = { ...session, role: u.role };
  next();
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function validarEnderecoDigitado(endereco) {
  const texto = String(endereco || '').trim();
  if (!texto) throw new Error('Informe rua, número e bairro para calcular a entrega.');
  if (
    /\b(arraial do cabo|rio de janeiro|s[aã]o paulo|niter[oó]i|cabo frio|rj|sp)\b/i.test(texto) ||
    (/,\s*[A-Z]{2}\b/i.test(texto) && !/\bRS\b/i.test(texto))
  ) {
    throw new Error('Endereço fora de Porto Alegre. A entrega é somente na região da loja.');
  }
  if (!/\b\d+[A-Za-z]?\b/.test(texto)) {
    throw new Error('Informe o número do imóvel para localizar o endereço corretamente.');
  }
  return texto;
}

async function geocodeEnderecoPortoAlegre(endereco) {
  const texto = validarEnderecoDigitado(endereco);
  const numero = texto.match(/\b\d+[A-Za-z]?\b/)?.[0]?.toLowerCase();

  const buscar = async (query) => {
    const url = new URL('https://nominatim.openstreetmap.org/search');
    url.search = new URLSearchParams({
      format: 'jsonv2',
      addressdetails: '1',
      limit: '5',
      countrycodes: 'br',
      q: query
    });
    const response = await fetch(url, {
      headers: {
        'User-Agent': process.env.GEOCODER_USER_AGENT || 'PastelDoGloria/1.0 (delivery app)',
        'Accept-Language': 'pt-BR'
      },
      signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) throw new Error('Serviço de localização indisponível. Tente novamente.');
    return response.json();
  };

  const isPortoAlegre = (r) => {
    const a = r.address || {};
    const cidade = (a.city || a.town || a.municipality || a.county || a.state_district || '').toLowerCase();
    return a.country_code === 'br' && (cidade.includes('porto alegre') || String(r.display_name || '').toLowerCase().includes('porto alegre'));
  };

  let results = await buscar(`${texto}, Porto Alegre, RS, Brasil`);
  let geo =
    results.find((r) => isPortoAlegre(r) && String(r.address?.house_number || '').toLowerCase() === numero) ||
    results.find((r) => isPortoAlegre(r));

  if (!geo) {
    const semNumero = texto.replace(/,?\s*\b\d+[A-Za-z]?\b.*$/, '').trim();
    if (semNumero && semNumero !== texto) {
      results = await buscar(`${semNumero}, Porto Alegre, RS, Brasil`);
      geo = results.find((r) => isPortoAlegre(r));
    }
  }

  if (!geo) {
    throw new Error('Não foi possível localizar esse endereço em Porto Alegre. Confira o nome da rua e o bairro.');
  }

  return {
    lat: Number(geo.lat),
    lng: Number(geo.lon),
    displayName: geo.display_name
  };
}

let origemResolvida = null;
async function obterOrigemEntrega() {
  const latLoja = Number(state.loja.origemLat);
  const lngLoja = Number(state.loja.origemLng);
  if (state.loja.origemConfirmada === true && Number.isFinite(latLoja) && Number.isFinite(lngLoja)) {
    return { lat: latLoja, lng: lngLoja };
  }
  if (!origemResolvida) {
    try {
      const geo = await geocodeEnderecoPortoAlegre('Rua Manduca Nunes, 160, Glória');
      origemResolvida = { lat: geo.lat, lng: geo.lng };
    } catch {
      origemResolvida = { lat: DEFAULT_ORIGIN.lat, lng: DEFAULT_ORIGIN.lng };
    }
  }
  return origemResolvida;
}

async function distanciaPorRota(lat1, lng1, lat2, lng2) {
  const base = (process.env.ROUTING_URL || 'https://router.project-osrm.org').replace(/\/$/, '');
  const url = `${base}/route/v1/driving/${lng1},${lat1};${lng2},${lat2}?overview=false`;
  const resp = await fetch(url, {
    headers: { 'User-Agent': process.env.GEOCODER_USER_AGENT || 'PastelDoGloria/1.0 (delivery app)' },
    signal: AbortSignal.timeout(10000)
  });
  if (!resp.ok) throw new Error('Não foi possível calcular a rota de entrega. Tente novamente.');
  const data = await resp.json();
  if (data.code !== 'Ok' || !Number.isFinite(data.routes?.[0]?.distance)) {
    throw new Error('Não foi possível calcular a rota de entrega.');
  }
  return data.routes[0].distance / 1000;
}

function calcularTaxaPorDistancia(distanciaKm, loja) {
  const distancia = Number(distanciaKm);
  const limite = Math.min(30, Number(loja.raioMaximoKm ?? 30));
  if (!Number.isFinite(distancia) || distancia < 0 || !Number.isFinite(limite) || limite <= 0) {
    throw new Error('Configuração ou distância de entrega inválida.');
  }
  if (distancia > limite) return { foraDoRaio: true, limiteKm: limite, taxa: null };

  const faixas = Array.isArray(state.faixasEntrega) ? state.faixasEntrega : [];
  const faixaMatch = faixas.find((f) => Number(f.ateKm) >= distancia && Number(f.ateKm) <= limite);
  if (faixaMatch && Number.isFinite(Number(faixaMatch.taxa))) {
    return { foraDoRaio: false, limiteKm: limite, taxa: Number(Number(faixaMatch.taxa).toFixed(2)) };
  }

  const base = Number(loja.freteBase ?? 7);
  const kmBase = Number(loja.kmBase ?? 2);
  const adicional = Number(loja.adicionalPorKm ?? 0);
  const extraKm = Math.max(0, Math.ceil(distancia - kmBase));
  const taxa = Number((base + extraKm * adicional).toFixed(2));
  return { foraDoRaio: false, limiteKm: limite, taxa };
}

function slugifyId(nome) {
  return (
    String(nome || 'item')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') +
    '-' +
    Date.now().toString().slice(-4)
  );
}

app.get('/health', (req, res) => res.json({ ok: true, servico: 'Pastel do Glória API', status: 'online' }));

app.get('/', (req, res) => {
  res.json({
    ok: true,
    servico: 'Pastel do Glória API',
    status: 'online',
    banco: pool ? 'postgresql' : 'json'
  });
});

app.get('/api/imagens/:id', async (req, res) => {
  if (!pool) return res.status(503).send('Banco Neon não configurado.');
  try {
    const id = String(req.params.id || '').replace(/[^a-zA-Z0-9_-]/g, '');
    const { rows } = await pool.query('SELECT mime, dados FROM imagens WHERE id = $1', [id]);
    if (!rows.length) return res.status(404).send('Imagem não encontrada.');
    res.set('Content-Type', rows[0].mime);
    res.set('Cache-Control', 'public, max-age=31536000, immutable');
    return res.send(rows[0].dados);
  } catch (err) {
    console.error('Erro ao buscar imagem no Neon:', err.message);
    return res.status(500).send('Erro ao carregar imagem.');
  }
});

app.post('/api/cardapio', requireAdmin, async (req, res) => {
  try {
    const { loja, produtos, adicionais } = req.body || {};
    if (produtos !== undefined && !Array.isArray(produtos)) return res.status(400).json({ error: 'Produtos inválidos.' });
    if (adicionais !== undefined && !Array.isArray(adicionais)) return res.status(400).json({ error: 'Adicionais inválidos.' });
    if (loja && typeof loja === 'object') {
      for (const k of ['freteBase', 'kmBase', 'adicionalPorKm', 'raioMaximoKm']) {
        if (loja[k] !== undefined && (!Number.isFinite(Number(loja[k])) || Number(loja[k]) < 0 || (['kmBase', 'raioMaximoKm'].includes(k) && Number(loja[k]) === 0) || (k === 'raioMaximoKm' && Number(loja[k]) > 30))) {
          return res.status(400).json({ error: 'Configuração de entrega inválida.' });
        }
      }
      const permitidos = ['nome', 'whatsapp', 'tempoEntrega', 'raioMaximoKm', 'valorPorKm', 'entregaAtiva', 'freteBase', 'kmBase', 'adicionalPorKm', 'origemLat', 'origemLng', 'origemConfirmada', 'modoStatusLoja', 'statusModo', 'lojaAberta', 'horariosFuncionamento'];
      if (loja.origemConfirmada === true && (!Number.isFinite(Number(loja.origemLat)) || !Number.isFinite(Number(loja.origemLng)) || Math.abs(Number(loja.origemLat)) > 90 || Math.abs(Number(loja.origemLng)) > 180 || loja.origemLat == null || loja.origemLng == null)) {
        return res.status(400).json({ error: 'Coordenadas da loja inválidas.' });
      }
      for (const k of permitidos) if (loja[k] !== undefined) state.loja[k] = loja[k];
    }
    if (Array.isArray(produtos)) state.produtos = produtos.map((p) => ({ ...p, id: String(p.id) }));
    if (Array.isArray(adicionais)) state.adicionais = normalizarAdicionais(adicionais);
    await saveDb(state);
    res.json({ ok: true, loja: state.loja, produtos: state.produtos, adicionais: state.adicionais });
  } catch (e) {
    res.status(500).json({ error: 'Erro ao salvar cardápio.' });
  }
});

app.get('/api/horarios', (req, res) => {
  const hf = state.loja.horariosFuncionamento || { dias: {}, pausas: [] };
  const modoStatusLoja = normalizarModoStatusLoja(
    state.loja.modoStatusLoja || state.loja.statusModo || hf.modoStatusLoja
  );
  const lojaAberta = typeof state.loja.lojaAberta === 'boolean'
    ? state.loja.lojaAberta
    : modoStatusLoja !== 'manual_fechado';

  res.json({
    ...hf,
    dias: hf.dias || {},
    pausas: Array.isArray(hf.pausas) ? hf.pausas : [],
    modoStatusLoja,
    lojaAberta,
    horariosFuncionamento: { ...hf, modoStatusLoja }
  });
});

app.post('/api/horarios', requireAdmin, async (req, res) => {
  const body = req.body || {};
  const horarios = body.horariosFuncionamento || body;
  if (!horarios || typeof horarios.dias !== 'object' || !Array.isArray(horarios.pausas)) {
    return res.status(400).json({ error: 'Horários inválidos.' });
  }

  const modoStatusLoja = normalizarModoStatusLoja(
    body.modoStatusLoja || body.statusModo || horarios.modoStatusLoja || state.loja.modoStatusLoja
  );
  const lojaAberta = typeof body.lojaAberta === 'boolean'
    ? body.lojaAberta
    : modoStatusLoja !== 'manual_fechado';

  const horariosNormalizados = {
    ...horarios,
    modoStatusLoja
  };

  state.loja.horariosFuncionamento = horariosNormalizados;
  state.loja.modoStatusLoja = modoStatusLoja;
  state.loja.statusModo = modoStatusLoja;
  state.loja.lojaAberta = lojaAberta;

  await saveDb(state);
  res.json({
    ok: true,
    horariosFuncionamento: state.loja.horariosFuncionamento,
    modoStatusLoja: state.loja.modoStatusLoja,
    lojaAberta: state.loja.lojaAberta
  });
});

app.get('/api/sync', (req, res) => {
  const versao = crypto.createHash('sha256').update(JSON.stringify({
    loja: state.loja,
    produtos: state.produtos,
    adicionais: state.adicionais,
    faixasEntrega: state.faixasEntrega
  })).digest('hex');
  res.set('Cache-Control', 'no-store').json({ versao });
});

app.get('/api/cardapio', (req, res) => {
  const produtosAtivos = state.produtos.filter((p) => Boolean(p.ativo));
  const adicionaisAtivos = (state.adicionais || []).filter((a) => Boolean(a.ativo));
  res.json({
    loja: { ...state.loja, faixasEntrega: state.faixasEntrega, tarifaKm: state.loja.tarifaKm },
    faixasEntrega: state.faixasEntrega,
    adicionais: adicionaisAtivos,
    produtos: produtosAtivos
  });
});

app.post('/api/pedidos', async (req, res) => {
  try {
    const body = req.body || {};
    const valorTotal = parseValorDecimal(body.total ?? body.valorTotal ?? body.valor ?? 0);
    if (!Number.isFinite(valorTotal) || valorTotal <= 0 || valorTotal > 100000) {
      return res.status(400).json({ error: 'Total do pedido inválido.' });
    }

    const agora = new Date();
    const idPedido = String(body.id || body.numero || Date.now()).trim().slice(0, 60);
    const clienteNome = String(body.cliente?.nome || body.clienteNome || body.cliente || 'Cliente').trim().slice(0, 120);
    const formaPgtoRaw = String(body.pagamento?.forma || body.formaPagamento || body.pagamento || 'Pix').toLowerCase();

    let pagamento = 'Pix';
    if (formaPgtoRaw.includes('dinheir')) pagamento = 'Dinheiro';
    else if (formaPgtoRaw.includes('cart') || formaPgtoRaw.includes('crédit') || formaPgtoRaw.includes('credit') || formaPgtoRaw.includes('débit') || formaPgtoRaw.includes('debit')) pagamento = 'Cartão';
    else if (formaPgtoRaw.includes('transf')) pagamento = 'Transferência';

    const pedidoSalvo = {
      ...body,
      id: idPedido,
      clienteNome,
      pagamento,
      taxaEntrega: body.tipoEntrega && String(body.tipoEntrega).toLowerCase().includes('retir') ? 0 : (Number.isFinite(Number(body.taxaEntrega)) && Number(body.taxaEntrega) >= 0 ? Number(Number(body.taxaEntrega).toFixed(2)) : 0),
      total: Number(valorTotal.toFixed(2)),
      status: body.status || 'confirmado',
      criadoEm: body.criadoEm || agora.toISOString()
    };

    state.pedidos = Array.isArray(state.pedidos) ? state.pedidos : [];
    if (state.pedidos.some((p) => String(p.id) === idPedido)) return res.status(409).json({ error: 'Pedido já registrado.' });
    state.pedidos.unshift(pedidoSalvo);
    await saveDb(state);

    const extrasResumo = Array.isArray(body.itensOriginais)
      ? body.itensOriginais
          .flatMap((it) => Array.isArray(it.adicionais) ? it.adicionais : [])
          .map((ad) => `${ad.qtd || 1}x ${ad.nome}`)
      : [];
    const sufixoExtras = extrasResumo.length ? ` (${extrasResumo.slice(0, 4).join(', ')})` : '';

    await upsertLancamentoCaixa({
      id: `vitrine-${idPedido}`,
      tipo: 'entrada',
      valor: Number(valorTotal.toFixed(2)),
      descricao: `Pedido #${idPedido} • ${clienteNome}${sufixoExtras}`.slice(0, 140),
      categoria: 'Pedido Vitrine',
      pagamento,
      dataHoraLocal: body.dataHoraLocal || agora.toISOString(),
      origem: 'vitrine',
      timestamp: pedidoSalvo.criadoEm
    });

    return res.status(201).json({ ok: true, pedido: pedidoSalvo, idLancamentoCaixa: `vitrine-${idPedido}` });
  } catch (err) {
    console.error('Erro em POST /api/pedidos:', err);
    return res.status(500).json({ error: 'Erro ao registrar pedido.' });
  }
});

async function atualizarPedidoAdminHandler(req, res) {
  try {
    const idParam = String(req.params.id || '').trim();
    if (!idParam) {
      return res.status(400).json({ error: 'ID do pedido inválido.' });
    }

    state.pedidos = Array.isArray(state.pedidos) ? state.pedidos : [];
    const idx = state.pedidos.findIndex((p) => String(p.id || p.codigo || p.numero || '') === idParam);
    if (idx === -1) {
      return res.status(404).json({ error: 'Pedido não encontrado.' });
    }

    const atual = state.pedidos[idx];
    const body = { ...(req.body || {}) };
    delete body.taxaEntrega;
    delete body.frete;
    delete body.valorEntrega;
    delete body.taxa_entrega;

    const atualizado = {
      ...atual,
      ...body,
      id: atual.id || idParam,
      taxaEntrega: atual.taxaEntrega
    };

    state.pedidos[idx] = atualizado;
    await saveDb(state);

    return res.json({ ok: true, pedido: atualizado });
  } catch (err) {
    console.error('Erro ao atualizar pedido:', err.message);
    return res.status(500).json({ error: 'Erro ao atualizar pedido.' });
  }
}

app.patch('/api/admin/pedidos/:id', requireAdmin, atualizarPedidoAdminHandler);
app.put('/api/admin/pedidos/:id', requireAdmin, atualizarPedidoAdminHandler);

app.post('/api/entrega/calcular', async (req, res) => {
  try {
    if (state.loja && state.loja.entregaAtiva === false) {
      return res.status(400).json({ error: 'Cálculo de entrega pausado no momento.' });
    }

    const { endereco, lat, lng, lon } = req.body || {};
    const lngFinal = lng ?? lon;
    const { lat: origemLat, lng: origemLng } = await obterOrigemEntrega();
    const raioMax = Number(state.loja.raioMaximoKm ?? 30);
    const temGps = lat != null && lngFinal != null;
    let destinoLat, destinoLng, enderecoEncontrado = '';
    if (temGps) {
      destinoLat = Number(lat);
      destinoLng = Number(lngFinal);
      if (!Number.isFinite(destinoLat) || !Number.isFinite(destinoLng) || Math.abs(destinoLat) > 90 || Math.abs(destinoLng) > 180) {
        return res.status(400).json({ error: 'Coordenadas GPS inválidas.' });
      }
      enderecoEncontrado = String(endereco || '').slice(0, 220);
    } else {
      const geo = await geocodeEnderecoPortoAlegre(endereco);
      destinoLat = geo.lat;
      destinoLng = geo.lng;
      enderecoEncontrado = geo.displayName;
    }
    const linhaReta = haversineKm(origemLat, origemLng, destinoLat, destinoLng);
    if (linhaReta > raioMax) {
      return res.json({ disponivel: false, distanciaKm: null, taxa: null, endereco: enderecoEncontrado, mensagem: `Localização fora da área de entrega. Entregamos em até ${raioMax} km da loja.` });
    }
    let distanciaBruta;
    try {
      distanciaBruta = await distanciaPorRota(origemLat, origemLng, destinoLat, destinoLng);
    } catch {
      distanciaBruta = linhaReta * 1.25;
    }
    const calculo = calcularTaxaPorDistancia(distanciaBruta, state.loja);
    const distanciaKm = Number(distanciaBruta.toFixed(2));
    if (calculo.foraDoRaio) {
      return res.json({ disponivel: false, distanciaKm, taxa: null, endereco: enderecoEncontrado, mensagem: `Localização fora da área de entrega. A rota tem ${distanciaKm.toFixed(2).replace('.', ',')} km e entregamos em até ${raioMax} km.` });
    }
    return res.json({ disponivel: true, distanciaKm, taxa: calculo.taxa, endereco: enderecoEncontrado });
  } catch (err) {
    console.error('Erro em /api/entrega/calcular:', err);
    return res.status(400).json({ error: err.message || 'Não foi possível calcular a entrega.' });
  }
});

function hashSenha(senha) {
  const salt = crypto.randomBytes(16).toString('hex');
  return salt + ':' + crypto.scryptSync(senha, salt, 64).toString('hex');
}

function confereSenha(senha, hash) {
  try {
    const [salt, digest] = hash.split(':');
    const atual = crypto.scryptSync(senha, salt, 64);
    const esperado = Buffer.from(digest, 'hex');
    return atual.length === esperado.length && crypto.timingSafeEqual(atual, esperado);
  } catch {
    return false;
  }
}

function usuarioAtual(nome) {
  const login = String(nome || '').toLowerCase();
  const cadastrado = (state.usuariosAdmin || []).find((u) => u.usuario === login);
  if (cadastrado) return cadastrado;
  if (login === String(ADMIN_USER).toLowerCase()) return { usuario: login, nome: login, role: 'admin', senhaHash: 'env:' + ADMIN_PASS };
  return null;
}

function publicUser(u) { return { usuario: u.usuario, nome: u.nome, role: u.role }; }
function versaoCredencial(u) { return crypto.createHash('sha256').update(u.senhaHash).digest('hex'); }
function exigeGestor(req, res, next) {
  if (req.admin.role !== 'admin') return res.status(403).json({ error: 'Apenas administradores podem gerenciar usuários.' });
  next();
}

app.post('/api/auth/login', (req, res) => {
  if (!ADMIN_USER || !ADMIN_PASS || !ADMIN_SECRET) return res.status(503).json({ error: 'Credenciais administrativas não configuradas.' });
  const { usuario, senha } = req.body || {};
  const u = usuarioAtual(String(usuario || '').trim());
  if (!u || typeof senha !== 'string' || senha.length > 256 || !(u.senhaHash.startsWith('env:') ? senha === ADMIN_PASS : confereSenha(senha, u.senhaHash))) {
    return res.status(401).json({ error: 'Usuário ou senha inválidos.' });
  }
  const token = signToken({ sub: u.usuario, role: u.role, cred: versaoCredencial(u), exp: Date.now() + 86400000 });
  res.json({ token, usuario: publicUser(u) });
});

app.post('/api/auth/senha', requireAdmin, async (req, res) => {
  const { senhaAtual, novaSenha } = req.body || {};
  if (typeof senhaAtual !== 'string' || typeof novaSenha !== 'string' || novaSenha.length < 8 || novaSenha.length > 256) {
    return res.status(400).json({ error: 'Informe a senha atual e uma nova senha de 8 a 256 caracteres.' });
  }
  const u = usuarioAtual(req.admin.sub);
  if (!(u.senhaHash.startsWith('env:') ? senhaAtual === ADMIN_PASS : confereSenha(senhaAtual, u.senhaHash))) {
    return res.status(400).json({ error: 'Senha atual incorreta.' });
  }
  const novo = { ...u, senhaHash: hashSenha(novaSenha) };
  state.usuariosAdmin = [...(state.usuariosAdmin || []).filter((x) => x.usuario !== u.usuario), novo];
  await saveDb(state);
  res.json({ ok: true });
});

app.get('/api/admin/usuarios', requireAdmin, exigeGestor, (req, res) => {
  const users = [...(state.usuariosAdmin || [])];
  const root = usuarioAtual(ADMIN_USER);
  if (root && !users.some((u) => u.usuario === root.usuario)) users.unshift(root);
  res.json({ usuarios: users.map(publicUser) });
});

app.post('/api/admin/usuarios', requireAdmin, exigeGestor, async (req, res) => {
  const { nome, usuario, senha, role } = req.body || {};
  const login = String(usuario || '').trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,40}$/.test(login) || typeof senha !== 'string' || senha.length < 8 || senha.length > 256 || !['admin', 'operador'].includes(role)) {
    return res.status(400).json({ error: 'Login inválido, senha deve ter 8 a 256 caracteres e perfil deve ser admin ou operador.' });
  }
  if (usuarioAtual(login)) return res.status(409).json({ error: 'Usuário já cadastrado.' });
  const u = { nome: String(nome || login).trim().slice(0, 100), usuario: login, role, senhaHash: hashSenha(senha) };
  state.usuariosAdmin = [...(state.usuariosAdmin || []), u];
  await saveDb(state);
  res.status(201).json({ usuario: publicUser(u) });
});

app.post('/api/admin/upload', requireAdmin, async (req, res) => {
  if (!pool) {
    return res.status(503).json({ error: 'DATABASE_URL do Neon não configurada.' });
  }
  try {
    const { produtoId, nomeArquivo } = req.body || {};
    const rawBase64 = req.body?.imagemBase64 || req.body?.dataUrl || req.body?.imagem || '';
    const match = String(rawBase64).trim().match(/^data:(image\/(?:jpeg|jpg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/i);
    if (!match) {
      return res.status(400).json({
        error: 'Imagem inválida. Envie uma imagem em base64 (JPEG, PNG, WEBP ou GIF).'
      });
    }

    const mime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
    const buffer = Buffer.from(match[2], 'base64');

    if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
      return res.status(400).json({
        error: 'Imagem vazia ou maior que 5 MB.'
      });
    }

    const baseLimpo =
      String(nomeArquivo || 'foto')
        .replace(/\.[^.]+$/, '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'foto';

    const id = `${baseLimpo}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    await pool.query(
      'INSERT INTO imagens (id, mime, dados, nome) VALUES ($1, $2, $3, $4)',
      [id, mime, buffer, String(nomeArquivo || 'foto.jpg').slice(0, 80)]
    );

    const url = `/api/imagens/${id}`;
    let produtoAtualizado = null;
    if (produtoId) {
      const idx = state.produtos.findIndex((p) => String(p.id) === String(produtoId));
      if (idx !== -1) {
        state.produtos[idx] = { ...state.produtos[idx], imagem: url };
        produtoAtualizado = state.produtos[idx];
        await saveDb(state);
      }
    }

    return res.status(201).json({
      ok: true,
      id,
      url,
      produto: produtoAtualizado
    });
  } catch (err) {
    console.error('Erro ao salvar upload no Neon:', err);
    return res.status(500).json({ error: 'Erro interno ao salvar a imagem.' });
  }
});

async function responderDadosAdmin(req, res) {
  const fluxoCaixa = await listarFluxoCaixaBanco().catch(() => state.fluxoCaixa || []);
  res.json({
    loja: { ...state.loja, faixasEntrega: state.faixasEntrega, tarifaKm: state.loja.tarifaKm },
    faixasEntrega: state.faixasEntrega,
    adicionais: state.adicionais || [],
    pedidos: state.pedidos || [],
    fluxoCaixa,
    produtos: state.produtos
  });
}

app.get('/api/admin/produtos', requireAdmin, responderDadosAdmin);
app.get('/api/admin/dados', requireAdmin, responderDadosAdmin);

app.get('/api/admin/fluxo-caixa', requireAdmin, async (req, res) => {
  try {
    const lancamentos = await listarFluxoCaixaBanco();
    return res.json({ lancamentos, fluxoCaixa: lancamentos });
  } catch (err) {
    console.error('Erro GET /api/admin/fluxo-caixa:', err.message);
    return res.status(500).json({ error: 'Erro ao buscar fluxo de caixa.' });
  }
});

app.post('/api/admin/fluxo-caixa', requireAdmin, async (req, res) => {
  try {
    const body = req.body || {};
    const id = String(body.id || `fc-${Date.now()}`).trim().slice(0, 60);
    const tipo = body.tipo === 'saida' ? 'saida' : 'entrada';
    const valor = parseValorDecimal(body.valor || 0);
    const descricao = String(body.descricao || body.categoria || 'Lançamento').trim().slice(0, 140);
    const categoria = String(body.categoria || 'Outros').trim().slice(0, 80);
    const pagamento = String(body.pagamento || 'Pix').trim().slice(0, 40);
    const dataHoraLocal = String(body.dataHoraLocal || new Date().toISOString()).trim();
    const origem = body.origem === 'vitrine' ? 'vitrine' : 'manual';
    const timestamp = body.timestamp && !Number.isNaN(new Date(body.timestamp).getTime())
      ? new Date(body.timestamp).toISOString()
      : new Date().toISOString();

    if (!Number.isFinite(valor) || valor <= 0 || valor > 100000) {
      return res.status(400).json({ error: 'Valor inválido.' });
    }

    const registro = {
      id,
      tipo,
      valor: Number(valor.toFixed(2)),
      descricao,
      categoria,
      pagamento,
      dataHoraLocal,
      origem,
      timestamp
    };

    await upsertLancamentoCaixa(registro);
    return res.json({ ok: true, id, registro });
  } catch (err) {
    console.error('Erro POST /api/admin/fluxo-caixa:', err.message);
    return res.status(500).json({ error: 'Erro ao salvar lançamento no banco.' });
  }
});

app.delete('/api/admin/fluxo-caixa/:id', requireAdmin, async (req, res) => {
  try {
    const id = String(req.params.id || '').trim();
    if (!id) {
      return res.status(400).json({ error: 'ID inválido.' });
    }

    const existente = (await listarFluxoCaixaBanco()).find((item) => String(item.id) === id);
    if (!existente) return res.status(404).json({ error: 'Lançamento não encontrado.' });

    state.fluxoCaixa = (state.fluxoCaixa || []).filter((item) => String(item.id) !== id);
    if (existente.origem === 'vitrine' || id.startsWith('vitrine-')) {
      const pedidoId = id.replace(/^vitrine-/, '');
      state.pedidos = (state.pedidos || []).filter((p) => String(p.id) !== pedidoId);
    }
    await saveDb(state);

    if (pool) {
      await pool.query('DELETE FROM fluxo_caixa WHERE id = $1', [id]);
    }

    return res.json({ ok: true, id, origem: existente.origem || 'manual' });
  } catch (err) {
    console.error('Erro DELETE /api/admin/fluxo-caixa/:id:', err.message);
    return res.status(500).json({ error: 'Erro ao excluir lançamento no banco.' });
  }
});

app.put('/api/admin/adicionais', requireAdmin, async (req, res) => {
  const lista = req.body?.adicionais;
  if (!Array.isArray(lista)) {
    return res.status(400).json({ error: 'Envie uma lista válida em adicionais.' });
  }

  state.adicionais = normalizarAdicionais(lista);
  await saveDb(state);
  return res.json({ ok: true, adicionais: state.adicionais });
});

app.post('/api/admin/produtos', requireAdmin, async (req, res) => {
  const body = req.body || {};
  if (!body.nome || !String(body.nome).trim()) {
    return res.status(400).json({ error: 'Nome do produto é obrigatório.' });
  }

  const novoProduto = {
    id: body.id ? String(body.id).trim().slice(0, 60) : slugifyId(body.nome),
    nome: String(body.nome).trim().slice(0, 120),
    categoria: String(body.categoria || 'salgados').trim().slice(0, 40),
    descricao: String(body.descricao || '').trim().slice(0, 240),
    imagem: String(body.imagem || '0.jpg').trim().slice(0, 2000000),
    ativo: body.ativo !== undefined ? Boolean(body.ativo) : true
  };

  if (body.precoUnico !== undefined && body.precoUnico !== null && body.precoUnico !== '') {
    const precoUnico = parseValorDecimal(body.precoUnico);
    novoProduto.precoUnico = Number.isFinite(precoUnico) && precoUnico >= 0 ? Number(precoUnico.toFixed(2)) : 0;
  } else {
    const t = body.tamanhos || {};
    const tamanhos = {};
    ['pequeno', 'medio', 'big'].forEach((k) => {
      const val = parseValorDecimal(t[k]);
      if (t[k] !== undefined && t[k] !== null && t[k] !== '' && Number.isFinite(val) && val >= 0) {
        tamanhos[k] = Number(val.toFixed(2));
      }
    });
    if (Object.keys(tamanhos).length === 0) {
      tamanhos.medio = 20.0;
      tamanhos.big = 27.0;
    }
    novoProduto.tamanhos = tamanhos;
  }

  state.produtos.push(novoProduto);
  await saveDb(state);
  return res.status(201).json({ produto: novoProduto });
});

app.put('/api/admin/produtos/:id', requireAdmin, async (req, res) => {
  const { id } = req.params;
  const idx = state.produtos.findIndex((p) => p.id === id);
  if (idx === -1) {
    return res.status(404).json({ error: 'Produto não encontrado.' });
  }

  const atual = state.produtos[idx];
  const body = req.body || {};

  const atualizado = {
    ...atual,
    nome: body.nome !== undefined && String(body.nome).trim() ? String(body.nome).trim().slice(0, 120) : atual.nome,
    categoria: body.categoria !== undefined ? String(body.categoria).trim().slice(0, 40) : atual.categoria,
    descricao: body.descricao !== undefined ? String(body.descricao).trim().slice(0, 240) : atual.descricao,
    imagem: body.imagem !== undefined ? String(body.imagem).trim().slice(0, 2000000) : atual.imagem,
    ativo: body.ativo !== undefined ? Boolean(body.ativo) : atual.ativo
  };

  if (body.precoUnico !== undefined && body.precoUnico !== null && body.precoUnico !== '') {
    const pu = parseValorDecimal(body.precoUnico);
    atualizado.precoUnico = Number.isFinite(pu) && pu >= 0 ? Number(pu.toFixed(2)) : 0;
    delete atualizado.tamanhos;
  } else if (body.tamanhos && typeof body.tamanhos === 'object') {
    const tamanhos = { ...(atual.tamanhos || {}) };
    ['pequeno', 'medio', 'big'].forEach((k) => {
      const val = parseValorDecimal(body.tamanhos[k]);
      if (body.tamanhos[k] !== undefined && body.tamanhos[k] !== null && body.tamanhos[k] !== '' && Number.isFinite(val) && val >= 0) {
        tamanhos[k] = Number(val.toFixed(2));
      }
    });
    atualizado.tamanhos = tamanhos;
    delete atualizado.precoUnico;
  }

  state.produtos[idx] = atualizado;
  await saveDb(state);
  return res.json({ produto: atualizado });
});

async function alternarProduto(req, res) {
  const { id } = req.params;
  const produto = state.produtos.find((p) => p.id === id);
  if (!produto) {
    return res.status(404).json({ error: 'Produto não encontrado.' });
  }

  if (req.body && typeof (req.body.ativo ?? req.body.disponivel) === 'boolean') {
    produto.ativo = req.body.ativo ?? req.body.disponivel;
  } else {
    produto.ativo = !produto.ativo;
  }

  produto.disponivel = produto.ativo;
  await saveDb(state);
  return res.json({ produto });
}
app.patch('/api/admin/produtos/:id/toggle', requireAdmin, alternarProduto);
app.patch('/api/admin/produtos/:id/disponibilidade', requireAdmin, alternarProduto);

app.delete('/api/admin/produtos/:id', requireAdmin, async (req, res) => {
  const { id } = req.params;
  const antes = state.produtos.length;
  state.produtos = state.produtos.filter((p) => p.id !== id);
  if (state.produtos.length === antes) {
    return res.status(404).json({ error: 'Produto não encontrado.' });
  }
  await saveDb(state);
  return res.json({ ok: true, id });
});

app.put('/api/admin/entrega', requireAdmin, async (req, res) => {
  const { faixasEntrega, tarifaKm, raioMaximoKm, entregaAtiva, tempoEntrega, freteBase, kmBase, adicionalPorKm } = req.body || {};
  for (const [k, v] of Object.entries({ freteBase, kmBase, adicionalPorKm })) {
    if (v !== undefined) {
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0 || (k === 'kmBase' && n === 0)) {
        return res.status(400).json({ error: 'Configuração de entrega inválida.' });
      }
      state.loja[k] = n;
    }
  }
  const normalizado = normalizarFaixasETarifa(faixasEntrega, tarifaKm);

  if (normalizado.faixasEntrega.length === 0) {
    return res.status(400).json({ error: 'Nenhuma faixa válida encontrada.' });
  }

  state.faixasEntrega = normalizado.faixasEntrega;
  state.loja.tarifaKm = {
    ...(state.loja.tarifaKm || {}),
    ...normalizado.tarifaKm
  };

  if (raioMaximoKm !== undefined && Number.isFinite(Number(raioMaximoKm)) && Number(raioMaximoKm) > 0 && Number(raioMaximoKm) <= 30) {
    state.loja.raioMaximoKm = Number(raioMaximoKm);
  }
  if (raioMaximoKm !== undefined && (!Number.isFinite(Number(raioMaximoKm)) || Number(raioMaximoKm) <= 0 || Number(raioMaximoKm) > 30)) {
    return res.status(400).json({ error: 'Limite de entrega deve ser entre 1 e 30 km.' });
  }
  if (typeof entregaAtiva === 'boolean') {
    state.loja.entregaAtiva = entregaAtiva;
  }
  if (tempoEntrega !== undefined) {
    state.loja.tempoEntrega = String(tempoEntrega).trim().slice(0, 120);
  }

  await saveDb(state);
  return res.json({
    ok: true,
    faixasEntrega: state.faixasEntrega,
    tarifaKm: state.loja.tarifaKm,
    raioMaximoKm: state.loja.raioMaximoKm,
    entregaAtiva: state.loja.entregaAtiva,
    tempoEntrega: state.loja.tempoEntrega
  });
});

app.put('/api/admin/loja', requireAdmin, async (req, res) => {
  const body = req.body || {};
  const impressoraAtual = state.loja.impressora || {};
  const impEntrada = body.impressora && typeof body.impressora === 'object' ? body.impressora : {};
  const modoRecebido = body.modoStatusLoja ?? body.statusModo;
  const modoStatusLoja = modoRecebido !== undefined
    ? normalizarModoStatusLoja(modoRecebido)
    : normalizarModoStatusLoja(state.loja.modoStatusLoja);
  const lojaAberta = typeof body.lojaAberta === 'boolean'
    ? body.lojaAberta
    : (modoRecebido !== undefined ? modoStatusLoja !== 'manual_fechado' : state.loja.lojaAberta);
  const horariosEntrada = body.horariosFuncionamento && typeof body.horariosFuncionamento === 'object'
    ? { ...body.horariosFuncionamento, modoStatusLoja }
    : state.loja.horariosFuncionamento;

  state.loja = {
    ...state.loja,
    ...(body.nome !== undefined && String(body.nome).trim() ? { nome: String(body.nome).trim().slice(0, 120) } : {}),
    ...(body.whatsapp !== undefined ? { whatsapp: String(body.whatsapp).replace(/\D/g, '').slice(0, 20) } : {}),
    ...(body.mensagemAberta !== undefined ? { mensagemAberta: String(body.mensagemAberta).trim().slice(0, 120) } : {}),
    ...(body.tempoEntrega !== undefined ? { tempoEntrega: String(body.tempoEntrega).trim().slice(0, 120) } : {}),
    modoStatusLoja,
    statusModo: modoStatusLoja,
    lojaAberta,
    horariosFuncionamento: horariosEntrada,
    ...(body.origemLat !== undefined && Number.isFinite(Number(body.origemLat))
      ? { origemLat: Number(body.origemLat) }
      : {}),
    ...(body.origemLng !== undefined && Number.isFinite(Number(body.origemLng))
      ? { origemLng: Number(body.origemLng) }
      : {}),
    impressora: {
      autoImprimirNovoPedido:
        impEntrada.autoImprimirNovoPedido !== undefined
          ? Boolean(impEntrada.autoImprimirNovoPedido)
          : Boolean(impressoraAtual.autoImprimirNovoPedido),
      larguraPapel: impEntrada.larguraPapel !== undefined ? (impEntrada.larguraPapel === '58mm' ? '58mm' : '80mm') : (impressoraAtual.larguraPapel || '80mm'),
      copias: impEntrada.copias !== undefined ? (Number(impEntrada.copias) === 2 ? 2 : 1) : (impressoraAtual.copias || 1),
      mostrarObservacoes:
        impEntrada.mostrarObservacoes !== undefined
          ? Boolean(impEntrada.mostrarObservacoes)
          : impressoraAtual.mostrarObservacoes !== undefined
            ? Boolean(impressoraAtual.mostrarObservacoes)
            : true
    }
  };
  await saveDb(state);
  return res.json({ loja: state.loja });
});

async function iniciarServidor() {
  if (NODE_ENV === 'production' && (!ADMIN_USER || !ADMIN_PASS || !ADMIN_SECRET)) {
    console.error('ERRO: Defina ADMIN_USER, ADMIN_PASS e ADMIN_SECRET nas variáveis de ambiente em produção.');
    process.exit(1);
  }

  try {
    await initPostgres();
  } catch (err) {
    console.error('Falha ao conectar no PostgreSQL, mantendo estado local:', err.message);
  }

  app.listen(PORT, () => {
    console.log(`Backend Pastel do Glória rodando na porta ${PORT}`);
  });
}

iniciarServidor();