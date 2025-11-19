require('dotenv').config();
const express = require('express');
const cors = require('cors');
let sgMail = null;
try {
  sgMail = require('@sendgrid/mail');
} catch (e) {
  console.warn('Aviso: pacote @sendgrid/mail não está instalado. Emails não serão enviados até instalar essa dependência.');
}
const axios = require('axios');
const fs = require('fs').promises;
const path = require('path');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const validator = require('validator');
const morgan = require('morgan');

const app = express();
const port = process.env.PORT || 3000;

const SENDGRID_API_KEY = process.env.SENDGRID_API_KEY;
const DEFAULT_ORG_EMAIL = 'mateusvictorsantos02@gmail.com';
const EMAIL_FROM = process.env.EMAIL_FROM || DEFAULT_ORG_EMAIL;
const ORG_EMAIL = process.env.ORG_EMAIL || DEFAULT_ORG_EMAIL;
const FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN || '';
const RECAPTCHA_SECRET = process.env.RECAPTCHA_SECRET || '';
const RECAPTCHA_SITE_KEY = process.env.RECAPTCHA_SITE_KEY || '';
const DB_PATH = process.env.DB_PATH || './data.json';
const PDFKIT = (() => { try { return require('pdfkit'); } catch(e){ return null; }})();
const concat = (() => { try { return require('concat-stream'); } catch(e){ return null; }})();

if (!SENDGRID_API_KEY || !EMAIL_FROM) {
  console.warn('Aviso: SENDGRID_API_KEY e/ou EMAIL_FROM não configurados. Emails não serão enviados até configurar .env');
} else if (sgMail) {
  sgMail.setApiKey(SENDGRID_API_KEY);
}

// Segurança HTTP headers
app.use(helmet());

// Logging
app.use(morgan('combined'));

// Limites e parsing
const limiter = rateLimit({ windowMs: 1 * 60 * 1000, max: 20 }); // 20 requests por minuto por IP
app.use(limiter);
app.use(express.json({ limit: '10kb' })); // prevenir payloads enormes

// CORS: permitir origin configurada (se fornecer), senão permitir mesma origem
if (FRONTEND_ORIGIN) {
  app.use(cors({ origin: FRONTEND_ORIGIN }));
} else {
  app.use(cors());
}

// Inicializa um armazenamento JSON simples (sem dependências nativas)
const DB_FILE = path.resolve(DB_PATH || './data.json');

let db = {
  volunteers: [],
  donations: [],
  payments: [],
  sequences: { volunteers: 1, donations: 1, payments: 1 }
};

async function saveDb() {
  try {
    await fs.mkdir(path.dirname(DB_FILE), { recursive: true });
    await fs.writeFile(DB_FILE, JSON.stringify(db, null, 2), 'utf8');
  } catch (e) {
    console.error('Erro ao salvar DB JSON:', e);
  }
}

async function loadDb() {
  try {
    const txt = await fs.readFile(DB_FILE, 'utf8');
    const parsed = JSON.parse(txt || '{}');
    db = Object.assign({ volunteers: [], donations: [], payments: [], sequences: { volunteers: 1, donations: 1, payments: 1 } }, parsed);
    // ensure sequences exist
    db.sequences = db.sequences || { volunteers: 1, donations: 1, payments: 1 };
  } catch (e) {
    if (e.code === 'ENOENT') {
      await saveDb();
      console.log('DB JSON criado em', DB_FILE);
    } else {
      console.error('Erro ao carregar DB JSON:', e);
    }
  }
}

// synchronous helpers (they call async persistence in background)
function insertVolunteerSync(v) {
  const id = db.sequences.volunteers++;
  const entry = Object.assign({ id, created_at: new Date().toISOString() }, v);
  db.volunteers.push(entry);
  saveDb().catch(() => {});
  return id;
}

function insertDonationSync(d) {
  const id = db.sequences.donations++;
  const entry = Object.assign({ id, created_at: new Date().toISOString() }, d);
  db.donations.push(entry);
  saveDb().catch(() => {});
  return id;
}

function insertPaymentSync(p) {
  const id = db.sequences.payments++;
  const entry = Object.assign({ id, created_at: new Date().toISOString() }, p);
  db.payments.push(entry);
  saveDb().catch(() => {});
  return id;
}

function getPaymentByIdSync(id) {
  return db.payments.find(x => String(x.id) === String(id));
}

function getPaymentByRefSync(ref) {
  return db.payments.find(x => x.payment_ref === ref);
}

function updatePaymentStatusSync(id, status) {
  const p = getPaymentByIdSync(id);
  if (p) {
    p.status = status;
    saveDb().catch(() => {});
    return true;
  }
  return false;
}

// load DB at startup
loadDb().catch(err => console.error('Erro ao carregar DB:', err));

app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

// Expor site key para frontend (não é segredo)
app.get('/config', (req, res) => {
  res.json({
    recaptchaSiteKey: RECAPTCHA_SITE_KEY || '',
    defaultPaymentMethod: 'pix',
    orgEmail: ORG_EMAIL
  });
});

// Endpoint para inscrições de voluntários
app.post('/api/volunteer', async (req, res) => {
  try {
    const { name, email, phone, area, motivation } = req.body || {};

    if (!name || !email) {
      return res.status(400).json({ error: 'name and email are required' });
    }

    // Verifica reCAPTCHA token primeiro
    const recaptchaToken = req.body.recaptchaToken || '';
    if (!RECAPTCHA_SECRET) {
      console.warn('RECAPTCHA_SECRET não configurado; pulando verificação.');
    } else {
      if (!recaptchaToken) {
        return res.status(400).json({ error: 'recaptcha token is required' });
      }

      // Verifica com Google
      try {
        const r = await axios.post('https://www.google.com/recaptcha/api/siteverify', null, {
          params: {
            secret: RECAPTCHA_SECRET,
            response: recaptchaToken,
            remoteip: req.ip
          }
        });

        const vr = r.data;
        if (!vr.success) {
          return res.status(403).json({ error: 'recaptcha verification failed', details: vr['error-codes'] || [] });
        }

        // opcional: checar score para v3
        if (typeof vr.score !== 'undefined' && vr.score < 0.45) {
          return res.status(403).json({ error: 'recaptcha score too low', score: vr.score });
        }
      } catch (recErr) {
        console.error('Erro ao verificar recaptcha:', recErr);
        return res.status(500).json({ error: 'recaptcha verification error' });
      }
    }

    // Validação básica e sanitização
    const safeEmail = (typeof email === 'string' && validator.isEmail(email.trim())) ? email.trim() : null;
    const safeName = (typeof name === 'string') ? validator.escape(name.trim()) : '';
    const safePhone = (typeof phone === 'string') ? validator.escape(phone.trim()) : '';
    const safeArea = (typeof area === 'string') ? validator.escape(area.trim()) : '';
    const safeMotivation = (typeof motivation === 'string') ? validator.escape(motivation.trim()) : '';

    if (!safeEmail) {
      return res.status(400).json({ error: 'invalid email' });
    }

    // Persistir inscrição no armazenamento JSON
    try {
      let recaptchaScore = null;
      insertVolunteerSync({ name: safeName, email: safeEmail, phone: safePhone, area: safeArea, motivation: safeMotivation, recaptcha_score: recaptchaScore, ip: req.ip || '' });
    } catch (dbErr) {
      console.error('Erro ao inserir no DB JSON:', dbErr);
    }

    // Envia e-mail de confirmação para o voluntário e notificação para a ONG
    if (SENDGRID_API_KEY && EMAIL_FROM) {
      const msgToVolunteer = {
        to: safeEmail,
        from: EMAIL_FROM,
        subject: 'Confirmação de inscrição como voluntário - ONG Gente Feliz',
        text: `Olá ${safeName},\n\nRecebemos sua inscrição como voluntário. Em breve entraremos em contato com mais detalhes.\n\nObrigado!`,
        html: `<p>Olá ${safeName},</p><p>Recebemos sua inscrição como voluntário na área <strong>${safeArea}</strong>. Em breve entraremos em contato com mais detalhes.</p><p>Motivação: ${safeMotivation}</p><p>Obrigado!</p>`
      };

      const msgToOrg = {
        to: ORG_EMAIL,
        from: EMAIL_FROM,
        subject: `Novo voluntário inscrito: ${safeName}`,
        text: `Novo voluntário:\nNome: ${safeName}\nEmail: ${safeEmail}\nTelefone: ${safePhone}\nÁrea: ${safeArea}\nMotivação: ${safeMotivation}`
      };

      await Promise.all([sgMail.send(msgToVolunteer), sgMail.send(msgToOrg)]);
    }

    return res.json({ ok: true, message: 'Inscrição recebida. E-mail de confirmação enviado (se configurado).' });
  } catch (err) {
    console.error('Erro /api/volunteer:', err);
    return res.status(500).json({ error: 'Erro interno' });
  }
});

// Endpoint para confirmações de doação (pode ser chamado pelo fluxo de pagamento)
app.post('/api/donation', async (req, res) => {
  try {
    const { name, email, amount, method, note } = req.body || {};

    if (!amount || !email) {
      return res.status(400).json({ error: 'email and amount are required' });
    }

    // Sanitização básica
    const safeEmail = (typeof email === 'string' && validator.isEmail(email.trim())) ? email.trim() : null;
    const safeName = (typeof name === 'string') ? validator.escape(name.trim()) : '';
    const safeMethod = (typeof method === 'string') ? validator.escape(method.trim()) : 'pix';
    const safeNote = (typeof note === 'string') ? validator.escape(note.trim()) : '';
    const safeAmount = parseFloat(amount);

    if (!safeEmail) {
      return res.status(400).json({ error: 'invalid email' });
    }

    // Persistir doação no DB JSON
    try {
      insertDonationSync({ name: safeName, email: safeEmail, amount: safeAmount, method: safeMethod, note: safeNote, ip: req.ip || '' });
    } catch (dbErr) {
      console.error('Erro ao inserir doação no DB JSON:', dbErr);
    }

    // Enviar e-mails
    if (SENDGRID_API_KEY && EMAIL_FROM) {
      const formattedAmount = safeAmount.toFixed(2).replace('.', ',');
      const msgToDonor = {
        to: safeEmail,
        from: EMAIL_FROM,
        subject: 'Obrigado pela sua doação — ONG Gente Feliz',
        text: `Olá ${safeName || ''},\n\nMuito obrigado pela sua generosa doação de R$ ${formattedAmount}. Sua contribuição ajuda a transformar vidas.\n\nAtenciosamente, ONG Gente Feliz`,
        html: `
          <div style="font-family: Poppins, Roboto, sans-serif; color: #212121;">
            <h2 style="color:#00BCD4;">Obrigado por apoiar a ONG Gente Feliz!</h2>
            <p>Olá ${safeName || ''},</p>
            <p>Recebemos sua doação de <strong>R$ ${formattedAmount}</strong>. Sua generosidade faz a diferença na vida de muitas pessoas.</p>
            <p style="margin-top:16px;"><em>Com gratidão,</em><br/><strong>Equipe ONG Gente Feliz</strong></p>
            <hr/>
            <p style="font-size:0.9rem;color:#666;">Este é um e-mail automático. Guarde-o como comprovante.</p>
          </div>
        `
      };

      const msgToOrg = {
        to: ORG_EMAIL,
        from: EMAIL_FROM,
        subject: `Nova doação recebida - R$ ${safeAmount.toFixed(2)}`,
        text: `Doação recebida:\nNome: ${safeName || 'Não informado'}\nEmail: ${safeEmail}\nValor: R$ ${safeAmount.toFixed(2)}`
      };

      // Attach PDF receipt if possible
      try {
        let attachments = [];
        if (PDFKIT && concat) {
          // create PDF buffer
          const doc = new PDFKIT();
          const stream = doc.pipe(concat(buffer => {
            // nothing here; we will use Promise wrapper below
          }));
          // build PDF
          doc.fontSize(18).fillColor('#00BCD4').text('Recibo de Doação', { align: 'center' });
          doc.moveDown();
          doc.fontSize(12).fillColor('#000').text(`Doador: ${safeName}`);
          doc.text(`Email: ${safeEmail}`);
          doc.text(`Valor: R$ ${safeAmount.toFixed(2)}`);
          doc.text(`Data: ${new Date().toLocaleString('pt-BR')}`);
          doc.moveDown();
          doc.text('Obrigado pela sua contribuição!', { continued: false });
          doc.end();
        }

        // generate PDF using a Promise with concat-stream
        let pdfBuffer = null;
        if (PDFKIT && concat) {
          pdfBuffer = await new Promise((resolve, reject) => {
            const doc = new PDFKIT();
            const cs = concat(resolve);
            doc.pipe(cs);
            doc.fontSize(18).fillColor('#00BCD4').text('Recibo de Doação', { align: 'center' });
            doc.moveDown();
            doc.fontSize(12).fillColor('#000').text(`Doador: ${safeName}`);
            doc.text(`Email: ${safeEmail}`);
            doc.text(`Valor: R$ ${safeAmount.toFixed(2)}`);
            doc.text(`Data: ${new Date().toLocaleString('pt-BR')}`);
            doc.moveDown();
            doc.text('Obrigado pela sua contribuição!', { continued: false });
            doc.end();
          });

          attachments.push({
            content: pdfBuffer.toString('base64'),
            filename: `recibo-${Date.now()}.pdf`,
            type: 'application/pdf',
            disposition: 'attachment'
          });
        }

        // send emails with attachments if any
        if (attachments.length > 0) {
          msgToDonor.attachments = attachments;
        }

        await Promise.all([sgMail.send(msgToDonor), sgMail.send(msgToOrg)]);
      } catch (sendErr) {
        console.error('Erro ao enviar emails com anexo:', sendErr);
        // fallback: try sending without attachments
        try { await Promise.all([sgMail.send(msgToDonor), sgMail.send(msgToOrg)]); } catch(e){ console.error(e); }
      }
    }

    return res.json({ ok: true, message: 'Doação registrada e confirmação enviada (se configurado).' });
  } catch (err) {
    console.error('Erro /api/donation:', err);
    return res.status(500).json({ error: 'Erro interno' });
  }
});

// Criar pagamento (retorna pix payload e payment id)
app.post('/api/payments', async (req, res) => {
  try {
    const { name, email, amount, method } = req.body || {};
    if (!amount) return res.status(400).json({ error: 'amount required' });

    const safeAmount = parseFloat(amount);
    const safeMethod = (typeof method === 'string') ? validator.escape(method) : 'pix';
    const safeName = (typeof name === 'string') ? validator.escape(name) : '';
    const safeEmail = (typeof email === 'string' && validator.isEmail(email)) ? email : '';

    // Generate a payment reference
    const paymentRef = `PAY-${Date.now()}-${Math.floor(Math.random()*9000+1000)}`;

    // For PIX: create a simple simulated payload including the paymentRef so it can be correlated
    const pixPayload = `00020126580014br.gov.bcb.pix01${paymentRef}520400005303986540${safeAmount.toFixed(2)}5802BR5913ONG GENTE FELIZ6009FORTALEZA62410503${paymentRef}6304`; 

    // Persist payment as pending (JSON DB)
    try {
      const paymentId = insertPaymentSync({ payment_ref: paymentRef, name: safeName, email: safeEmail, amount: safeAmount, method: safeMethod, pix_payload: pixPayload, status: 'pending' });
      return res.json({ ok: true, paymentId, pixPayload, paymentRef });
    } catch (dberr) {
      console.error('Erro ao criar payment no DB JSON:', dberr);
      return res.status(500).json({ error: 'db error' });
    }
  } catch (err) {
    console.error('Erro /api/payments:', err);
    return res.status(500).json({ error: 'internal' });
  }
});

// Confirmar pagamento (poderá ser chamado pelo webhook do PSP ou manualmente)
app.post('/api/payments/:id/confirm', async (req, res) => {
  try {
    const id = req.params.id;
    const payment = getPaymentByIdSync(id);
    if (!payment) return res.status(404).json({ error: 'payment not found' });
    if (payment.status === 'confirmed') return res.json({ ok: true, message: 'already confirmed' });

    // Mark as confirmed
    updatePaymentStatusSync(id, 'confirmed');

    // Create donation record and send emails (reuse logic from /api/donation)
    const safeName = payment.name || '';
    const safeEmail = payment.email || '';
    const safeAmount = payment.amount || 0;
    const safeMethod = payment.method || 'pix';

    try {
      insertDonationSync({ name: safeName, email: safeEmail, amount: safeAmount, method: safeMethod, note: `payment_ref:${payment.payment_ref}`, ip: '' });
    } catch (dbErr) {
      console.error('Erro ao inserir doação pelo confirm no DB JSON:', dbErr);
    }

    // Send emails to donor and org
    if (SENDGRID_API_KEY && EMAIL_FROM) {
      const formattedAmount = parseFloat(safeAmount).toFixed(2).replace('.', ',');
      const msgToDonor = {
        to: safeEmail,
        from: EMAIL_FROM,
        subject: 'Obrigado pela sua doação — ONG Gente Feliz',
        text: `Olá ${safeName || ''},\n\nMuito obrigado pela sua generosa doação de R$ ${formattedAmount}. Sua contribuição ajuda a transformar vidas.\n\nAtenciosamente, ONG Gente Feliz`,
        html: `
          <div style="font-family: Poppins, Roboto, sans-serif; color: #212121;">
            <h2 style="color:#00BCD4;">Obrigado por apoiar a ONG Gente Feliz!</h2>
            <p>Olá ${safeName || ''},</p>
            <p>Recebemos sua doação de <strong>R$ ${formattedAmount}</strong>. Sua generosidade faz a diferença na vida de muitas pessoas.</p>
            <p style="margin-top:16px;"><em>Com gratidão,</em><br/><strong>Equipe ONG Gente Feliz</strong></p>
            <hr/>
            <p style="font-size:0.9rem;color:#666;">Este é um e-mail automático. Guarde-o como comprovante.</p>
          </div>
        `
      };

      const msgToOrg = {
        to: ORG_EMAIL,
        from: EMAIL_FROM,
        subject: `Nova doação confirmada - R$ ${parseFloat(safeAmount).toFixed(2)}`,
        text: `Doação confirmada:\nNome: ${safeName || 'Não informado'}\nEmail: ${safeEmail}\nValor: R$ ${parseFloat(safeAmount).toFixed(2)}\nRef: ${payment.payment_ref}`
      };

      // try to attach PDF
      try {
        let attachments = [];
        if (PDFKIT && concat) {
          const pdfBuffer = await new Promise((resolve, reject) => {
            const doc = new PDFKIT();
            const cs = concat(resolve);
            doc.pipe(cs);
            doc.fontSize(18).fillColor('#00BCD4').text('Recibo de Doação', { align: 'center' });
            doc.moveDown();
            doc.fontSize(12).fillColor('#000').text(`Doador: ${safeName}`);
            doc.text(`Email: ${safeEmail}`);
            doc.text(`Valor: R$ ${parseFloat(safeAmount).toFixed(2)}`);
            doc.text(`Ref: ${payment.payment_ref}`);
            doc.moveDown();
            doc.text('Muito obrigado pela sua contribuição!', { continued: false });
            doc.end();
          });

          attachments.push({
            content: pdfBuffer.toString('base64'),
            filename: `recibo-${payment.payment_ref}.pdf`,
            type: 'application/pdf',
            disposition: 'attachment'
          });
        }

        if (attachments.length > 0) msgToDonor.attachments = attachments;
        await Promise.all([sgMail.send(msgToDonor), sgMail.send(msgToOrg)]);
      } catch (sendErr) {
        console.error('Erro ao enviar emails na confirm:', sendErr);
        try { await Promise.all([sgMail.send(msgToDonor), sgMail.send(msgToOrg)]); } catch (e) { console.error(e); }
      }
    }

    return res.json({ ok: true, message: 'payment confirmed and donation recorded' });
  } catch (err) {
    console.error('Erro /api/payments/:id/confirm', err);
    return res.status(500).json({ error: 'internal' });
  }
});

// PSP webhook endpoint (simulated)
app.post('/api/payments/webhook', async (req, res) => {
  try {
    const { paymentRef } = req.body || {};
    if (!paymentRef) return res.status(400).json({ error: 'paymentRef required' });
    const payment = getPaymentByRefSync(paymentRef);
    if (!payment) return res.status(404).json({ error: 'payment not found' });

    // mark confirmed and process
    updatePaymentStatusSync(payment.id, 'confirmed');

    // mirror minimal behavior: insert donation and send emails
    try {
      insertDonationSync({ name: payment.name || '', email: payment.email || '', amount: payment.amount || 0, method: payment.method || 'pix', note: `webhook_ref:${payment.payment_ref}`, ip: '' });
    } catch (dbErr) { console.error(dbErr); }

    res.json({ ok: true });
  } catch (err) {
    console.error('Webhook error', err);
    res.status(500).json({ error: 'internal' });
  }
});

app.listen(port, () => {
  console.log(`Server running on port ${port}`);
});
