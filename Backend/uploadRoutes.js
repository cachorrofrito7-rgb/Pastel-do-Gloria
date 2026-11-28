const express = require("express");
const fs = require("fs");
const path = require("path");

const router = express.Router();

const UPLOAD_DIR = path.join(process.cwd(), "public", "uploads");
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// Se você já tiver middleware de autenticação (ex.: verificarToken), coloque-o antes do (req, res)
router.post("/api/admin/upload", (req, res) => {
  try {
    const rawBase64 = req.body?.imagemBase64 || req.body?.imagem || "";
    const nomeOriginal = String(req.body?.nomeArquivo || "foto.jpg");

    const match = String(rawBase64).match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
    if (!match) {
      return res.status(400).json({
        erro: "Imagem inválida. Envie uma imagem em base64 (JPEG, PNG ou WEBP)."
      });
    }

    const ext = match[1] === "jpeg" ? "jpg" : match[1];
    const buffer = Buffer.from(match[2], "base64");

    if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
      return res.status(400).json({
        erro: "Imagem vazia ou maior que 5 MB."
      });
    }

    const baseLimpo =
      nomeOriginal
        .replace(/\.[^.]+$/, "")
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, "-")
        .replace(/^-+|-+$/g, "") || "foto";

    const nomeFinal = `${baseLimpo}-${Date.now()}.${ext}`;
    const caminhoArquivo = path.join(UPLOAD_DIR, nomeFinal);

    fs.writeFileSync(caminhoArquivo, buffer);

    const urlPublica = `/uploads/${nomeFinal}`;
    return res.status(201).json({
      ok: true,
      url: urlPublica,
      arquivo: nomeFinal
    });
  } catch (err) {
    console.error("Erro ao salvar upload:", err);
    return res.status(500).json({ erro: "Erro interno ao salvar a imagem." });
  }
});

module.exports = router;
