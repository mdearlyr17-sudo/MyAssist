import express from "express";
import cors from "cors";
import makeWASocket, { useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, Browsers } from "@whiskeysockets/baileys";
import pino from "pino";
import qrcode from "qrcode-terminal";

// Cegah server crash akibat error internal retry/decrypt Baileys
process.on("uncaughtException", (err) => console.error("[Uncaught]", err.message));
process.on("unhandledRejection", (err) => console.error("[Unhandled]", err?.message || err));

const API_SECRET = "muhammaddearlyr171007";
const PORT = 3000;

const app = express();
app.use(cors());
app.use(express.json({ limit: "25mb" }));

let sock = null;
let isConnected = false;

async function startWA() {
  const { state, saveCreds } = await useMultiFileAuthState("auth_wa");
  const { version } = await fetchLatestBaileysVersion();

  sock = makeWASocket({
    version,
    logger: pino({ level: "silent" }),
    auth: state,
    browser: Browsers.ubuntu("Chrome"),
    syncFullHistory: false,
    markOnlineOnConnect: false,
    getMessage: async () => undefined
  });

  sock.ev.on("creds.update", saveCreds);
  sock.ev.on("connection.update", (update) => {
    const { connection, lastDisconnect, qr } = update;
    if (qr) {
      console.log("\n=== SCAN QR CODE INI DARI WHATSAPP DI HP KAMU ===");
      qrcode.generate(qr, { small: true });
    }
    if (connection === "open") {
      isConnected = true;
      console.log("WhatsApp terhubung dan siap mengirim PDF surat.");
    } else if (connection === "close") {
      isConnected = false;
      const code = lastDisconnect?.error?.output?.statusCode;
      if (code !== DisconnectReason.loggedOut) {
        setTimeout(startWA, 3000);
      } else {
        console.log("Sesi logout. Hapus folder auth_wa lalu jalankan npm start lagi.");
      }
    }
  });
}

app.get("/status", (req, res) => res.json({ connected: isConnected }));

app.post("/send-pdf", async (req, res) => {
  const { token, nomor, caption, fileName, base64 } = req.body;
  if (token !== API_SECRET) return res.status(401).json({ status: "error", message: "Token salah" });
  if (!isConnected || !sock) return res.status(503).json({ status: "error", message: "WA belum terhubung" });

  try {
    await sock.sendMessage(`${nomor}@s.whatsapp.net`, {
      document: Buffer.from(base64, "base64"),
      mimetype: "application/pdf",
      fileName: fileName || "Surat.pdf",
      caption: caption || ""
    });
    console.log(`Terkirim: ${fileName} -> ${nomor}`);
    res.json({ status: "ok" });
  } catch (err) {
    res.status(500).json({ status: "error", message: err.message });
  }
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Server WA berjalan di port ${PORT}`);
  startWA();
});
