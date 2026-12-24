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
const DB_PATH = path.join(__dirname, 'db.json');
const UPLOAD_DIR = path.join(__dirname, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const ADMIN_USER = process.env.ADMIN_USER || (NODE_ENV === 'production' ? '' : 'gloria');
const ADMIN_PASS = process.env.ADMIN_PASS || (NODE_ENV === 'production' ? '' : 'admin321');
const ADMIN_SECRET =
  process.env.ADMIN_SECRET ||
  (NODE_ENV === 'production' ? '' : 'dev-chave-secreta-local-nao-usar-em-producao');

const DEFAULT_ORIGIN = {
  lat: -30.0565,
  lng: -51.2312,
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
        taxa: parseValorDecimal(f.taxa)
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
    whatsapp: '51933002005',
    origemLat: DEFAULT_ORIGIN.lat,
    origemLng: DEFAULT_ORIGIN.lng,
    raioMaximoKm: 10,
    tempoEntrega: 'de 45 minutos a 70 minutos',
    mensagemAberta: 'Aberto para pedidos',
    entregaAtiva: true,
    tarifaKm: {
      '1': null,
      '2': null,
      '3': null,
      '4': null,
      '5': null,
      '6': null,
      '7': null,
      '8': null,
      '9': null,
      '10': null
    },
    impressora: {
      autoImprimirNovoPedido: false,
      larguraPapel: '80mm',
      copias: 1,
      mostrarObservacoes: true
    }
  },
  faixasEntrega: [
    { ateKm: 1, taxa: null },
    { ateKm: 2, taxa: 9.0 },
    { ateKm: 3, taxa: 12.0 },
    { ateKm: 4, taxa: 15.0 },
    { ateKm: 5, taxa: 18.0 },
    { ateKm: 6, taxa: 21.0 },
    { ateKm: 7, taxa: 24.0 },
    { ateKm: 8, taxa: 27.0 },
    { ateKm: 9, taxa: 30.0 },
    { ateKm: 10, taxa: 33.0 }
  ],
  adicionais: DEFAULT_ADICIONAIS,
  pedidos: [],
  fluxoCaixa: [],
  produtos: [
    { id: 'combo-familia', nome: 'Combo família', categoria: 'combos', descricao: 'Combo família completo para compartilhar.', imagem: 'carne-panela.jpg', ativo: true, precoUnico: 79.00 },
    { id: 'combo-casal', nome: 'Combo casal', categoria: 'combos', descricao: 'Combo casal para dois.', imagem: 'frango-catupiry.jpg', ativo: true, precoUnico: 48.00 },
    { id: 'combo-individual', nome: 'Individual', categoria: 'combos', descricao: 'Combo individual.', imagem: 'calabresa-cheddar.jpg', ativo: true, precoUnico: 26.00 },
    { id: '1', nome: '1 - Carne com ovo', categoria: 'salgados', descricao: 'Pastel tradicional de carne com ovo.', imagem: 'carne-moida-queijo-ovo.jpg', ativo: true, tamanhos: { medio: 20.00, big: 27.00 } },
    { id: '2', nome: '2 - Carne, ovo e queijo', categoria: 'salgados', descricao: 'Carne, ovo e queijo.', imagem: 'carne-moida-queijo-ovo.jpg', ativo: true, tamanhos: { medio: 20.00, big: 27.00 } },
    { id: '3', nome: '3 - Carne completo', categoria: 'salgados', descricao: 'Ovo, azeitonas e queijo.', imagem: 'carne-moida-queijo-ovo.jpg', ativo: true, tamanhos: { medio: 20.00, big: 27.00 } },
    { id: '4', nome: '4 - Frango com ovo', categoria: 'salgados', descricao: 'Frango com ovo.', imagem: 'frango-catupiry.jpg', ativo: true, tamanhos: { medio: 20.00, big: 27.00 } },
    { id: '5', nome: '5 - Frango, ovo e queijo', categoria: 'salgados', descricao: 'Frango, ovo e queijo.', imagem: 'frango-catupiry.jpg', ativo: true, tamanhos: { medio: 20.00, big: 27.00 } },
    { id: '6', nome: '6 - Frango Completo', categoria: 'salgados', descricao: 'Ovo, azeitonas e queijo.', imagem: 'frango-catupiry.jpg', ativo: true, tamanhos: { medio: 20.00, big: 27.00 } },
    { id: '7', nome: '7 - Frango com queijo mussarela', categoria: 'salgados', descricao: 'Frango com queijo mussarela.', imagem: 'frango-catupiry.jpg', ativo: true, tamanhos: { medio: 20.00, big: 27.00 } },
    { id: '8', nome: '8 - Frango 2 queijos', categoria: 'salgados', descricao: 'Cheddar e mussarela.', imagem: 'frango-catupiry.jpg', ativo: true, tamanhos: { medio: 20.00, big: 27.00 } },
    { id: '9', nome: '9 - Calabresa, ovo e queijo', categoria: 'salgados', descricao: 'Calabresa, ovo e queijo.', imagem: 'calabresa-cheddar.jpg', ativo: true, tamanhos: { medio: 20.00, big: 27.00 } },
    { id: '10', nome: '10 - Calabresa completo', categoria: 'salgados', descricao: 'Ovo, azeitona e queijo.', imagem: 'calabresa-cheddar.jpg', ativo: true, tamanhos: { medio: 20.00, big: 27.00 } },
    { id: '11', nome: '11 - Calabresa 2 queijos', categoria: 'salgados', descricao: 'Cheddar e mussarela.', imagem: 'calabresa-cheddar.jpg', ativo: true, tamanhos: { medio: 20.00, big: 27.00 } },
    { id: '12', nome: '12 - Calabresa com cheddar', categoria: 'salgados', descricao: 'Calabresa com cheddar.', imagem: 'calabresa-cheddar.jpg', ativo: true, tamanhos: { medio: 20.00, big: 27.00 } },
    { id: '13', nome: '13 - Queijo mussarela', categoria: 'salgados', descricao: 'Queijo mussarela.', imagem: 'quatro-queijos.jpg', ativo: true, tamanhos: { medio: 20.00, big: 27.00 } },
    { id: '14', nome: '14 - Palmito com mussarela', categoria: 'salgados', descricao: 'Palmito com mussarela.', imagem: 'quatro-queijos.jpg', ativo: true, tamanhos: { medio: 17.00, big: 24.00 } },
    { id: '15', nome: '15 - Carne de panela com mussarela', categoria: 'salgados', descricao: 'Carne de panela com mussarela.', imagem: 'carne-panela.jpg', ativo: true, tamanhos: { medio: 22.00, big: 30.00 } },
    { id: '16', nome: '16 - Carne de panela 2 queijos', categoria: 'salgados', descricao: 'Cheddar e mussarela.', imagem: 'carne-panela.jpg', ativo: true, tamanhos: { medio: 22.00, big: 30.00 } },
    { id: '17', nome: '17 - Carne de panela', categoria: 'salgados', descricao: 'Catupiry e mussarela.', imagem: 'carne-panela.jpg', ativo: true, tamanhos: { medio: 25.00, big: 33.00 } },
    { id: '18', nome: '18 - Alcatra com gorgonzola', categoria: 'salgados', descricao: 'Alcatra com gorgonzola.', imagem: 'carne-panela.jpg', ativo: true, tamanhos: { medio: 32.00, big: 39.00 } },
    { id: '19', nome: '19 - Frango Catupiry', categoria: 'salgados', descricao: 'Frango com Catupiry.', imagem: 'frango-catupiry.jpg', ativo: true, tamanhos: { medio: 23.00, big: 29.00 } },
    { id: '20', nome: '20 - Pizza', categoria: 'salgados', descricao: 'Queijo, tomate e orégano.', imagem: 'quatro-queijos.jpg', ativo: true, tamanhos: { medio: 21.00, big: 27.00 } },
    { id: '21', nome: '21 - 3 queijos', categoria: 'salgados', descricao: 'Mussarela, catupiry, cheddar e oregano.', imagem: 'quatro-queijos.jpg', ativo: true, tamanhos: { medio: 22.00, big: 28.00 } },
    { id: '22', nome: '22 - 4 queijos', categoria: 'salgados', descricao: 'Mussarela, catupiry, cheddar e gorgonzola.', imagem: 'quatro-queijos.jpg', ativo: true, tamanhos: { medio: 24.00, big: 31.00 } },
    { id: '23', nome: '23 - Coração com queijo', categoria: 'salgados', descricao: 'Coração com queijo.', imagem: 'carne-panela.jpg', ativo: true, tamanhos: { medio: 22.00, big: 30.00 } },
    { id: '24', nome: '24 - Coração 2 queijos', categoria: 'salgados', descricao: 'Coração com 2 queijos.', imagem: 'carne-panela.jpg', ativo: true, tamanhos: { medio: 22.00, big: 30.00 } },
    { id: '25', nome: '25 - Coração, ovo, azeitonas e queijo', categoria: 'salgados', descricao: 'Coração, ovo, azeitonas e queijo.', imagem: 'carne-panela.jpg', ativo: true, tamanhos: { medio: 22.00, big: 30.00 } },
    { id: '26', nome: '26 - Camarão com mussarela', categoria: 'salgados', descricao: 'Camarão com mussarela.', imagem: 'camarao-especial.jpeg', ativo: true, tamanhos: { medio: 31.00, big: 38.00 } },
    { id: '27', nome: '27 - Camarão com catupiry', categoria: 'salgados', descricao: 'Camarão com catupiry.', imagem: 'camarao-especial.jpeg', ativo: true, tamanhos: { medio: 35.00, big: 41.00 } },
    { id: '28', nome: '28 - Camarão, ovo, azeitona, queijo', categoria: 'salgados', descricao: 'Camarão, ovo, azeitona e queijo.', imagem: 'camarao-especial.jpeg', ativo: true, tamanhos: { medio: 31.00, big: 38.00 } },
    { id: '29', nome: '29 - Chocolate branco néstle', categoria: 'doces', descricao: 'Chocolate branco Nestlé.', imagem: 'ouro-branco.jpg', ativo: true, tamanhos: { pequeno: 20.00, medio: 28.00, big: 38.00 } },
    { id: '30', nome: '30 - Chocolate preto néstle', categoria: 'doces', descricao: 'Chocolate preto Nestlé.', imagem: 'mms.jpg', ativo: true, tamanhos: { pequeno: 20.00, medio: 28.00, big: 38.00 } },
    { id: '31', nome: '31 - Meio a Meio', categoria: 'doces', descricao: 'Choc preto e branco.', imagem: 'ouro-branco.jpg', ativo: true, tamanhos: { pequeno: 20.00, medio: 28.00, big: 38.00 } },
    { id: '32', nome: '32 - Ouro branco com choc branco', categoria: 'doces', descricao: 'Ouro branco com chocolate branco.', imagem: 'ouro-branco.jpg', ativo: true, tamanhos: { pequeno: 20.00, medio: 28.00, big: 38.00 } },
    { id: '33', nome: '33 - Ouro branco com choc preto', categoria: 'doces', descricao: 'Ouro branco com chocolate preto.', imagem: 'ouro-branco.jpg', ativo: true, tamanhos: { pequeno: 20.00, medio: 28.00, big: 38.00 } },
    { id: '34', nome: '34 - Stikadinho meio a meio', categoria: 'doces', descricao: 'Stikadinho meio a meio.', imagem: 'chocolate-coco.jpg', ativo: true, tamanhos: { pequeno: 20.00, medio: 28.00, big: 38.00 } },
    { id: '35', nome: '35 - Stikadinho choc preto', categoria: 'doces', descricao: 'Stikadinho com chocolate preto.', imagem: 'chocolate-coco.jpg', ativo: true, tamanhos: { pequeno: 20.00, medio: 28.00, big: 38.00 } },
    { id: '36', nome: '36 - M&Ms com chocolate preto', categoria: 'doces', descricao: 'M&Ms com chocolate preto.', imagem: 'mms.jpg', ativo: true, tamanhos: { pequeno: 20.00, medio: 28.00, big: 38.00 } },
    { id: '37', nome: '37 - M&ms com chocolate branco', categoria: 'doces', descricao: 'M&Ms com chocolate branco.', imagem: 'mms.jpg', ativo: true, tamanhos: { pequeno: 20.00, medio: 28.00, big: 38.00 } },
    { id: '38', nome: '38 - Prestigio', categoria: 'doces', descricao: 'Chocolate preto e coco ralado.', imagem: 'chocolate-coco.jpg', ativo: true, tamanhos: { pequeno: 20.00, medio: 28.00, big: 38.00 } },
    { id: '39', nome: '39 - Beijinho', categoria: 'doces', descricao: 'Chocolate branco com coco ralado.', imagem: 'chocolate-coco.jpg', ativo: true, tamanhos: { pequeno: 20.00, medio: 28.00, big: 38.00 } },
    { id: '40', nome: '40 - Doce de leite mumu com banana', categoria: 'doces', descricao: 'Doce de leite Mumu com banana.', imagem: 'doce-mumu.jpg', ativo: true, tamanhos: { pequeno: 20.00, medio: 28.00, big: 38.00 } },
    { id: '42', nome: '42 - Romeu e Julieta', categoria: 'doces', descricao: 'Romeu e Julieta.', imagem: 'doce-mumu.jpg', ativo: true, tamanhos: { medio: 21.00, big: 25.00 } },
    { id: '43', nome: '43 - Nutella com Banana', categoria: 'doces', descricao: 'Nutella com banana.', imagem: 'nutella-banana.jpg', ativo: true, tamanhos: { medio: 30.00 } },
    { id: '44', nome: '44 - Nutella', categoria: 'doces', descricao: 'Nutella.', imagem: 'nutella-banana.jpg', ativo: true, tamanhos: { pequeno: 23.00 } },
    { id: '45', nome: '45 - Nutella com leite ninho', categoria: 'doces', descricao: 'Nutella com leite Ninho.', imagem: 'nutella-banana.jpg', ativo: true, tamanhos: { pequeno: 25.00 } },
    { id: '46', nome: '46 - Churros', categoria: 'doces', descricao: 'Doce de leite, açúcar e canela por fora.', imagem: 'doce-mumu.jpg', ativo: true, tamanhos: { pequeno: 19.00 } },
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
  const produtosBase = Array.isArray(base.produtos) && base.produtos.length > 0 ? base.produtos : DEFAULT_DB.produtos;
  const combosPadrao = DEFAULT_DB.produtos.filter((p) => p.categoria === 'combos');
  const temAlgumCombo = produtosBase.some((p) => String(p.categoria || '').toLowerCase().includes('combo'));
  const produtosComCombos = temAlgumCombo ? produtosBase : [...combosPadrao, ...produtosBase];

  const { faixasEntrega, tarifaKm } = normalizarFaixasETarifa(
    base.faixasEntrega,
    base.loja && base.loja.tarifaKm ? base.loja.tarifaKm : DEFAULT_DB.loja.tarifaKm
  );

  const faixasFinais = faixasEntrega.length > 0 ? faixasEntrega : DEFAULT_DB.faixasEntrega;
  const tarifaKmFinal = Object.keys(tarifaKm).length > 0
    ? tarifaKm
    : Object.fromEntries(faixasFinais.map((f) => [String(f.ateKm), f.taxa]));

  return {
    loja: {
      ...DEFAULT_DB.loja,
      ...(base.loja || {}),
      tarifaKm: tarifaKmFinal,
      impressora: {
        ...DEFAULT_DB.loja.impressora,
        ...((base.loja && base.loja.impressora) || {})
      }
    },
    faixasEntrega: faixasFinais,
    adicionais: Array.isArray(base.adicionais) ? normalizarAdicionais(base.adicionais) : DEFAULT_ADICIONAIS,
    pedidos: Array.isArray(base.pedidos) ? base.pedidos.slice(0, 500) : [],
    fluxoCaixa: Array.isArray(base.fluxoCaixa) ? base.fluxoCaixa.slice(0, 1000) : [],
    produtos: produtosComCombos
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
  }
}

let state = loadDbLocal();
let versaoCardapio = Date.now();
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
    saveDbLocal(state);
    console.log('Dados carregados do PostgreSQL (Neon).');
  }
}

function saveDb(data) {
  const snapshot = normalizarEstado(data);
  state = snapshot;
  saveDbLocal(snapshot);

  if (!pool) return Promise.resolve();

  filaEscrita = filaEscrita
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
  req.admin = session;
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

function limparEnderecoBusca(raw) {
  return String(raw || '')
    .replace(/\s+/g, ' ')
    .replace(/\b(apto|ap|bloco|bl|casa|fundos|frente)\b.*$/i, '')
    .trim();
}

async function consultarNominatim(query) {
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&q=${encodeURIComponent(query)}`;
  const response = await fetch(url, {
    headers: {
      'User-Agent': 'PastelDoGloriaApp/1.0 (contato@pasteldogloria.local)',
      'Accept-Language': 'pt-BR'
    },
    signal: AbortSignal.timeout(8000)
  });

  if (!response.ok) return null;
  const results = await response.json();
  if (Array.isArray(results) && results.length > 0) {
    return {
      lat: parseFloat(results[0].lat),
      lng: parseFloat(results[0].lon),
      displayName: results[0].display_name
    };
  }
  return null;
}

async function geocodeEnderecoPortoAlegre(endereco) {
  const limpo = limparEnderecoBusca(endereco);
  if (!limpo) return null;
  const semVirgula = limpo.replace(/,/g, ' ').replace(/\s+/g, ' ');
  const partes = limpo.split(',').map((p) => p.trim()).filter(Boolean);
  const semBairro = partes.length >= 2 ? `${partes[0]}, ${partes[1]}` : limpo;

  const tentativas = [
    `${limpo}, Porto Alegre, Rio Grande do Sul, Brasil`,
    `${semVirgula}, Porto Alegre, RS, Brasil`,
    `${semBairro}, Porto Alegre, RS, Brasil`
  ];

  for (const query of tentativas) {
    try {
      const geo = await consultarNominatim(query);
      if (geo && Number.isFinite(geo.lat) && Number.isFinite(geo.lng)) {
        return geo;
      }
    } catch {
      // Tenta próxima variação
    }
  }

  return null;
}

function calcularTaxaPorDistancia(distanciaKm, faixas, raioMax = 10) {
  const ordenadas = [...faixas]
    .map((f) => ({ ateKm: Number(f.ateKm), taxa: parseValorDecimal(f.taxa) }))
    .filter((f) => Number.isFinite(f.ateKm) && Number.isFinite(f.taxa))
    .sort((a, b) => a.ateKm - b.ateKm);

  const limite = Number(raioMax) || 10;
  if (distanciaKm > limite) {
    return { foraDoRaio: true, limiteKm: limite, taxa: null };
  }

  for (const faixa of ordenadas) {
    if (distanciaKm <= faixa.ateKm) {
      return { foraDoRaio: false, limiteKm: limite, taxa: faixa.taxa, faixaAteKm: faixa.ateKm };
    }
  }

  const ultima = ordenadas[ordenadas.length - 1];
  return {
    foraDoRaio: false,
    limiteKm: limite,
    taxa: ultima ? ultima.taxa : 33.0,
    faixaAteKm: ultima ? ultima.ateKm : limite
  };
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

app.get('/', (req, res) => {
  res.json({
    ok: true,
    servico: 'Pastel do Glória API',
    status: 'online',
    banco: pool ? 'postgresql' : 'json'
  });
});

app.get('/api/cardapio', (req, res) => {
  const produtosAtivos = state.produtos.filter((p) => Boolean(p.ativo));
  const adicionaisAtivos = (state.adicionais || []).filter((a) => Boolean(a.ativo));
  res.json({
    loja: state.loja,
    faixasEntrega: state.faixasEntrega,
    adicionais: adicionaisAtivos,
    produtos: produtosAtivos,
    versao: versaoCardapio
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
      total: Number(valorTotal.toFixed(2)),
      status: body.status || 'confirmado',
      criadoEm: body.criadoEm || agora.toISOString()
    };

    state.pedidos = Array.isArray(state.pedidos) ? state.pedidos : [];
    state.pedidos.unshift(pedidoSalvo);
    await saveDb(state);

    await upsertLancamentoCaixa({
      id: `vitrine-${idPedido}`,
      tipo: 'entrada',
      valor: Number(valorTotal.toFixed(2)),
      descricao: `Pedido #${idPedido} • ${clienteNome}`,
      categoria: 'Pedido Vitrine',
      pagamento,
      dataHoraLocal: body.dataHoraLocal || agora.toISOString(),
      origem: 'vitrine',
      timestamp: pedidoSalvo.criadoEm
    });

    return res.status(201).json({ ok: true, pedido: pedidoSalvo });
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

    const { endereco, lat, lng } = req.body || {};
    const origemLat = Number(state.loja.origemLat ?? DEFAULT_ORIGIN.lat);
    const origemLng = Number(state.loja.origemLng ?? DEFAULT_ORIGIN.lng);
    const raioMax = Number(state.loja.raioMaximoKm ?? 10);

    let destinoLat = Number(lat);
    let destinoLng = Number(lng);
    let enderecoEncontrado = endereco ? String(endereco).trim().slice(0, 220) : '';

    if (!Number.isFinite(destinoLat) || !Number.isFinite(destinoLng)) {
      if (!enderecoEncontrado) {
        return res.status(400).json({ error: 'Informe o endereço ou coordenadas para calcular a entrega.' });
      }
      const geo = await geocodeEnderecoPortoAlegre(enderecoEncontrado);
      if (!geo) {
        return res.status(404).json({
          error: 'Endereço não encontrado em Porto Alegre. Tente incluir rua, número e bairro.'
        });
      }
      destinoLat = geo.lat;
      destinoLng = geo.lng;
      enderecoEncontrado = geo.displayName;
    }

    const distanciaBruta = haversineKm(origemLat, origemLng, destinoLat, destinoLng);
    const distanciaKm = Number(distanciaBruta.toFixed(2));
    const calculo = calcularTaxaPorDistancia(distanciaKm, state.faixasEntrega, raioMax);

    if (calculo.foraDoRaio) {
      return res.json({
        disponivel: false,
        distanciaKm,
        raioMaximoKm: raioMax,
        taxa: null,
        endereco: enderecoEncontrado,
        mensagem: `Entrega disponível apenas até ${raioMax} km da Glória (distância calculada: ${distanciaKm} km).`
      });
    }

    return res.json({
      disponivel: true,
      distanciaKm,
      raioMaximoKm: raioMax,
      faixaAteKm: calculo.faixaAteKm,
      taxa: Number(calculo.taxa.toFixed(2)),
      endereco: enderecoEncontrado
    });
  } catch (err) {
    console.error('Erro em /api/entrega/calcular:', err);
    return res.status(500).json({ error: 'Erro interno ao calcular a entrega.' });
  }
});

app.post('/api/admin/login', (req, res) => {
  req.url = '/api/auth/login';
  app._router.handle(req, res, () => {});
});
app.post('/api/auth/login', (req, res) => {
  if (!ADMIN_USER || !ADMIN_PASS || !ADMIN_SECRET) {
    return res.status(503).json({
      error: 'Credenciais administrativas não configuradas no servidor.'
    });
  }

  const { usuario, senha } = req.body || {};
  const userNorm = String(usuario || '').trim().toLowerCase();
  const expectedUserNorm = String(ADMIN_USER).trim().toLowerCase();

  if (userNorm === expectedUserNorm && String(senha || '') === String(ADMIN_PASS)) {
    try {
      const token = signToken({
        sub: userNorm,
        role: 'admin',
        exp: Date.now() + 1000 * 60 * 60 * 24
      });
      return res.json({ token, usuario: userNorm });
    } catch {
      return res.status(500).json({ error: 'Erro ao gerar sessão.' });
    }
  }
  return res.status(401).json({ error: 'Usuário ou senha inválidos.' });
});

app.post('/api/admin/upload', requireAdmin, (req, res) => {
  try {
    const rawBase64 = req.body?.imagemBase64 || req.body?.imagem || '';
    const nomeOriginal = String(req.body?.nomeArquivo || 'foto.jpg');

    const match = String(rawBase64).match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
    if (!match) {
      return res.status(400).json({
        error: 'Imagem inválida. Envie uma imagem em base64 (JPEG, PNG ou WEBP).'
      });
    }

    const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
    const buffer = Buffer.from(match[2], 'base64');

    if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
      return res.status(400).json({
        error: 'Imagem vazia ou maior que 5 MB.'
      });
    }

    const baseLimpo =
      nomeOriginal
        .replace(/\.[^.]+$/, '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'foto';

    const nomeFinal = `${baseLimpo}-${Date.now()}.${ext}`;
    const caminhoArquivo = path.join(UPLOAD_DIR, nomeFinal);

    fs.writeFileSync(caminhoArquivo, buffer);

    return res.status(201).json({
      ok: true,
      url: `/uploads/${nomeFinal}`,
      arquivo: nomeFinal
    });
  } catch (err) {
    console.error('Erro ao salvar upload:', err);
    return res.status(500).json({ error: 'Erro interno ao salvar a imagem.' });
  }
});

async function responderDadosAdmin(req, res) {
  const fluxoCaixa = await listarFluxoCaixaBanco().catch(() => state.fluxoCaixa || []);
  res.json({
    loja: state.loja,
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
    return res.json({ lancamentos });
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

    state.fluxoCaixa = (state.fluxoCaixa || []).filter((item) => item.id !== id);
    saveDbLocal(state);

    if (pool) {
      await pool.query('DELETE FROM fluxo_caixa WHERE id = $1', [id]);
    }

    return res.json({ ok: true });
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
    imagem: String(body.imagem || 'carne-panela.jpg').trim().slice(0, 2000000),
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

app.patch('/api/admin/produtos/:id/toggle', requireAdmin, async (req, res) => {
  const { id } = req.params;
  const produto = state.produtos.find((p) => p.id === id);
  if (!produto) {
    return res.status(404).json({ error: 'Produto não encontrado.' });
  }

  if (req.body && typeof req.body.ativo === 'boolean') {
    produto.ativo = req.body.ativo;
  } else {
    produto.ativo = !produto.ativo;
  }

  await saveDb(state);
  return res.json({ produto });
});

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
  const { faixasEntrega, tarifaKm, raioMaximoKm, entregaAtiva, tempoEntrega } = req.body || {};
  const normalizado = normalizarFaixasETarifa(faixasEntrega, tarifaKm);

  if (normalizado.faixasEntrega.length === 0) {
    return res.status(400).json({ error: 'Nenhuma faixa válida encontrada.' });
  }

  state.faixasEntrega = normalizado.faixasEntrega;
  state.loja.tarifaKm = {
    ...(state.loja.tarifaKm || {}),
    ...normalizado.tarifaKm
  };

  if (raioMaximoKm !== undefined && Number.isFinite(Number(raioMaximoKm)) && Number(raioMaximoKm) > 0) {
    state.loja.raioMaximoKm = Number(raioMaximoKm);
  }
  if (typeof entregaAtiva === 'boolean') {
    state.loja.entregaAtiva = entregaAtiva;
  }
  if (tempoEntrega !== undefined) {
    state.loja.tempoEntrega = String(tempoEntrega).trim().slice(0, 120);
  }

  await saveDb(state);
  return res.json({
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

  state.loja = {
    ...state.loja,
    ...(body.nome !== undefined && String(body.nome).trim() ? { nome: String(body.nome).trim().slice(0, 120) } : {}),
    ...(body.whatsapp !== undefined ? { whatsapp: String(body.whatsapp).replace(/\D/g, '').slice(0, 20) } : {}),
    ...(body.mensagemAberta !== undefined ? { mensagemAberta: String(body.mensagemAberta).trim().slice(0, 120) } : {}),
    ...(body.tempoEntrega !== undefined ? { tempoEntrega: String(body.tempoEntrega).trim().slice(0, 120) } : {}),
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
      larguraPapel: impEntrada.larguraPapel === '58mm' ? '58mm' : '80mm',
      copias: Number(impEntrada.copias) === 2 ? 2 : 1,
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


app.get('/api/sync', (req, res) => {
  res.json({ ok: true, versao: versaoCardapio, atualizadoEm: new Date(versaoCardapio).toISOString() });
});

app.get('/api/horarios', (req, res) => {
  const hf = (state.loja && state.loja.horariosFuncionamento) || {
    dias: {
      0: { nome: 'Domingo', aberta: true, abre: '18:00', fecha: '23:00' },
      1: { nome: 'Segunda-Feira', aberta: false, abre: '18:00', fecha: '23:00' },
      2: { nome: 'Terça-Feira', aberta: true, abre: '18:00', fecha: '23:00' },
      3: { nome: 'Quarta-Feira', aberta: true, abre: '18:00', fecha: '23:00' },
      4: { nome: 'Quinta-Feira', aberta: true, abre: '18:00', fecha: '23:15' },
      5: { nome: 'Sexta-Feira', aberta: true, abre: '18:00', fecha: '23:00' },
      6: { nome: 'Sábado', aberta: true, abre: '18:00', fecha: '23:20' }
    },
    pausas: []
  };
  res.json({ ok: true, horariosFuncionamento: hf, versao: versaoCardapio });
});

app.post('/api/horarios', requireAdmin, async (req, res) => {
  const hf = req.body?.horariosFuncionamento || req.body || {};
  state.loja = {
    ...state.loja,
    horariosFuncionamento: {
      dias: hf.dias || (state.loja && state.loja.horariosFuncionamento && state.loja.horariosFuncionamento.dias) || {},
      pausas: Array.isArray(hf.pausas) ? hf.pausas : []
    }
  };
  await saveDb(state);
  return res.json({ ok: true, horariosFuncionamento: state.loja.horariosFuncionamento, versao: versaoCardapio });
});

app.post('/api/cardapio', requireAdmin, async (req, res) => {
  const body = req.body || {};
  if (body.loja && typeof body.loja === 'object') {
    state.loja = { ...state.loja, ...body.loja };
  }
  if (Array.isArray(body.produtos)) {
    state.produtos = body.produtos;
  }
  if (Array.isArray(body.adicionais)) {
    state.adicionais = normalizarAdicionais(body.adicionais);
  }
  await saveDb(state);
  return res.json({ ok: true, versao: versaoCardapio, loja: state.loja, produtos: state.produtos, adicionais: state.adicionais });
});


app.get('/api/pedidos', requireAdmin, (req, res) => {
  res.json({ pedidos: Array.isArray(state.pedidos) ? state.pedidos : [] });
});

app.get('/api/fluxo-caixa', requireAdmin, async (req, res) => {
  const lancamentos = await listarFluxoCaixaBanco().catch(() => state.fluxoCaixa || []);
  const dataFiltro = String(req.query.data || '').trim();
  const filtrados = dataFiltro
    ? lancamentos.filter((l) => String(l.timestamp || l.dataHoraLocal || '').startsWith(dataFiltro))
    : lancamentos;
  const entradas = filtrados.filter((l) => l.tipo === 'entrada').reduce((s, l) => s + Number(l.valor || 0), 0);
  const saidas = filtrados.filter((l) => l.tipo === 'saida').reduce((s, l) => s + Number(l.valor || 0), 0);
  res.json({ lancamentos: filtrados, resumo: { entradas, saidas, saldo: entradas - saidas } });
});

app.post('/api/fluxo-caixa', requireAdmin, (req, res, next) => {
  req.url = '/api/admin/fluxo-caixa';
  app._router.handle(req, res, next);
});

app.delete('/api/fluxo-caixa/:id', requireAdmin, (req, res, next) => {
  req.url = `/api/admin/fluxo-caixa/${req.params.id}`;
  app._router.handle(req, res, next);
});

app.post('/api/upload', requireAdmin, (req, res, next) => {
  req.url = '/api/admin/upload';
  app._router.handle(req, res, next);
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
