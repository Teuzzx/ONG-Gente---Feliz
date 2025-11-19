// ==========================================
// FLUXO DE DOAÇÃO - LÓGICA COMPLETA
// ==========================================

let donationData = {
    amount: 0,
    method: 'pix',
    name: '',
    email: '',
    phone: '',
    timestamp: null
};
// server-side payment state
donationData.paymentId = null;
donationData.pixPayload = null;

let countdownInterval = null;

// ==========================================
// ETAPA 1: SELEÇÃO DE VALOR E MÉTODO
// ==========================================

// Selecionar valor pré-definido
document.querySelectorAll('.amount-btn').forEach(btn => {
    btn.addEventListener('click', function() {
        const value = parseFloat(this.getAttribute('data-value'));
        donationData.amount = value;
        document.getElementById('customAmount').value = '';
        
        // Remover classe ativa de todos os botões
        document.querySelectorAll('.amount-btn').forEach(b => b.classList.remove('active'));
        // Adicionar classe ativa ao botão clicado
        this.classList.add('active');
    });
});

// Selecionar valor customizado
document.getElementById('customAmount').addEventListener('change', function() {
    const value = parseFloat(this.value);
    if (value > 0) {
        donationData.amount = value;
        // Remover classe ativa de todos os botões pré-definidos
        document.querySelectorAll('.amount-btn').forEach(b => b.classList.remove('active'));
    }
});

// Selecionar método de pagamento
document.querySelectorAll('input[name="paymentMethod"]').forEach(radio => {
    radio.addEventListener('change', function() {
        donationData.method = this.value;
    });
});

// Botão "Continuar para Dados Pessoais"
document.getElementById('nextStep1').addEventListener('click', function() {
    if (donationData.amount <= 0) {
        alert('Por favor, selecione um valor para a doação.');
        return;
    }

    // Atualizar resumo
    document.getElementById('summaryAmount').textContent = `R$ ${donationData.amount.toFixed(2).replace('.', ',')}`;
    
    const methodNames = {
        'pix': 'PIX',
        'card': 'Cartão de Crédito',
        'transfer': 'Transferência Bancária'
    };
    document.getElementById('summaryMethod').textContent = methodNames[donationData.method];

    // Ir para etapa 2
    goToStep(2);
});

// ==========================================
// ETAPA 2: DADOS PESSOAIS
// ==========================================

document.getElementById('donationForm').addEventListener('submit', function(e) {
    e.preventDefault();

    donationData.name = document.getElementById('donorName').value;
    donationData.email = document.getElementById('donorEmail').value;
    donationData.phone = document.getElementById('donorPhone').value;

    // Atualizar resumo de pagamento
    document.getElementById('paymentDonorName').textContent = donationData.name;
    document.getElementById('paymentDonorEmail').textContent = donationData.email;
    document.getElementById('paymentDonorPhone').textContent = donationData.phone;
    document.getElementById('paymentAmount').textContent = `R$ ${donationData.amount.toFixed(2).replace('.', ',')}`;

    // Mostrar método de pagamento apropriado
    showPaymentMethod();

    // Ir para etapa 3
    goToStep(3);
});

document.getElementById('backStep2').addEventListener('click', function() {
    goToStep(1);
});

// ==========================================
// ETAPA 3: PAGAMENTO
// ==========================================

function showPaymentMethod() {
    // Esconder todos os métodos (com checagem de existência)
    const pixEl = document.getElementById('pixPayment'); if (pixEl) pixEl.style.display = 'none';
    const cardEl = document.getElementById('cardPayment'); if (cardEl) cardEl.style.display = 'none';
    const transferEl = document.getElementById('transferPayment'); if (transferEl) transferEl.style.display = 'none';

    // Mostrar o método selecionado
    if (donationData.method === 'pix') {
        if (pixEl) pixEl.style.display = 'block';
        // create server-side payment to get a PIX payload and payment id
        createPayment().then(() => {
            generateQRCode();
            startCountdown();
        }).catch(err => {
            console.error('Erro ao criar pagamento:', err);
            // fallback client-side QR
            generateQRCode();
            startCountdown();
        });
    } else if (donationData.method === 'card') {
        if (cardEl) cardEl.style.display = 'block';
    } else if (donationData.method === 'transfer') {
        if (transferEl) transferEl.style.display = 'block';
        const transferAmountEl = document.getElementById('transferAmount'); if (transferAmountEl) transferAmountEl.textContent = `R$ ${donationData.amount.toFixed(2).replace('.', ',')}`;
    }
}

// ==========================================
// GERAÇÃO DE QR CODE (SIMULADA)
// ==========================================

function generateQRCode() {
    // Limpar QR Code anterior
    document.getElementById('qrCode').innerHTML = '';

    // Use server-provided payload if available, else fallback to simulated payload
    const pixData = donationData.pixPayload || `00020126580014br.gov.bcb.pix0136a8c5c41-e0b1-46e5-a028-ea928d12d5f5520400005303986540${donationData.amount.toFixed(2)}802BR5913ONG GENTE FELIZ6009FORTALEZA62410503***63041D3D`;

    // Gerar QR Code usando a biblioteca QRCode.js
    new QRCode(document.getElementById('qrCode'), {
        text: pixData,
        width: 250,
        height: 250,
        colorDark: '#00BCD4',
        colorLight: '#ffffff',
        correctLevel: QRCode.CorrectLevel.H
    });

    // Atualizar chave PIX
    document.getElementById('pixKey').value = pixData;
}

// Cria pagamento no backend e recebe payload + id
async function createPayment() {
    try {
        const resp = await fetch('/api/payments', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: donationData.name, email: donationData.email, amount: donationData.amount, method: donationData.method })
        });
        if (!resp.ok) throw new Error('failed to create payment');
        const json = await resp.json();
        donationData.paymentId = json.paymentId;
        donationData.pixPayload = json.pixPayload;
        // update pix key field if present
        const pixKeyEl = document.getElementById('pixKey');
        if (pixKeyEl && donationData.pixPayload) pixKeyEl.value = donationData.pixPayload;
        return json;
    } catch (err) {
        console.error('createPayment error', err);
        throw err;
    }
}

// ==========================================
// CONTAGEM REGRESSIVA (5 MINUTOS)
// ==========================================

function startCountdown() {
    let timeLeft = 300; // 5 minutos em segundos

    function updateCountdown() {
        const minutes = Math.floor(timeLeft / 60);
        const seconds = timeLeft % 60;
        document.getElementById('countdownTime').textContent = 
            `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;

        if (timeLeft <= 60) {
            document.getElementById('countdownWarning').textContent = '⚠️ Tempo está acabando!';
            document.getElementById('countdownWarning').style.color = '#FF5722';
        }

        if (timeLeft <= 0) {
            clearInterval(countdownInterval);
            document.getElementById('countdownWarning').textContent = '❌ Tempo expirado! Por favor, tente novamente.';
            document.getElementById('countdownWarning').style.color = '#d32f2f';
            document.getElementById('confirmPayment').disabled = true;
            document.getElementById('confirmCardPayment').disabled = true;
            document.getElementById('confirmTransferPayment').disabled = true;
        }

        timeLeft--;
    }

    updateCountdown();
    countdownInterval = setInterval(updateCountdown, 1000);
}

// Copiar chave PIX
document.getElementById('copyPixKey').addEventListener('click', function() {
    const pixKey = document.getElementById('pixKey');
    pixKey.select();
    document.execCommand('copy');
    
    // Feedback visual
    const originalText = this.textContent;
    this.textContent = 'Copiado!';
    setTimeout(() => {
        this.textContent = originalText;
    }, 2000);
});

// Confirmar Pagamento PIX
document.getElementById('confirmPayment').addEventListener('click', function() {
    clearInterval(countdownInterval);
    completePayment();
});

// Confirmar Pagamento Cartão
document.getElementById('confirmCardPayment').addEventListener('click', function() {
    const cardNumber = document.getElementById('cardNumber').value;
    const cardExpiry = document.getElementById('cardExpiry').value;
    const cardCvv = document.getElementById('cardCvv').value;

    if (!cardNumber || !cardExpiry || !cardCvv) {
        alert('Por favor, preencha todos os dados do cartão.');
        return;
    }

    completePayment();
});

// Confirmar Transferência Bancária
document.getElementById('confirmTransferPayment').addEventListener('click', function() {
    completePayment();
});

document.getElementById('backStep3').addEventListener('click', function() {
    clearInterval(countdownInterval);
    goToStep(2);
});

// ==========================================
// CONCLUSÃO DO PAGAMENTO
// ==========================================

function completePayment() {
    donationData.timestamp = new Date();

    // Atualizar dados da tela de sucesso
    document.getElementById('successEmail').textContent = donationData.email;
    document.getElementById('successDonorName').textContent = donationData.name;
    document.getElementById('successAmount').textContent = `R$ ${donationData.amount.toFixed(2).replace('.', ',')}`;
    document.getElementById('successDate').textContent = donationData.timestamp.toLocaleDateString('pt-BR') + ' às ' + donationData.timestamp.toLocaleTimeString('pt-BR');

    // Se tivermos um pagamento criado no servidor, confirmamos esse pagamento
    (async () => {
        try {
            if (donationData.paymentId) {
                const resp = await fetch(`/api/payments/${donationData.paymentId}/confirm`, { method: 'POST' });
                if (resp.ok) {
                    showNotification('Doação confirmada — e-mail de agradecimento enviado!');
                } else {
                    console.warn('Erro ao confirmar pagamento no servidor:', resp.status);
                    showNotification('Doação registrada localmente. Não foi possível enviar confirmação por e-mail.');
                }
            } else {
                const resp = await fetch('/api/donation', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ name: donationData.name, email: donationData.email, amount: donationData.amount, method: donationData.method, note: '' })
                });
                if (resp.ok) {
                    showNotification('Doação confirmada — e-mail de agradecimento enviado!');
                } else {
                    showNotification('Doação registrada localmente. Não foi possível enviar confirmação por e-mail.');
                }
            }
        } catch (err) {
            console.error('Erro ao confirmar doação:', err);
            showNotification('Erro de rede. Doação registrada localmente.');
        } finally {
            // Ir para etapa 4 (sucesso)
            goToStep(4);
        }
    })();
}

// ==========================================
// SIMULAÇÃO DE ENVIO DE E-MAIL PARA A ONG
// ==========================================

function sendEmailToONG() {
    // Mantemos a função apenas para compatibilidade local (não usada quando servidor responde)
    const donations = JSON.parse(localStorage.getItem('donations') || '[]');
    donations.push({
        ...donationData,
        id: Date.now()
    });
    localStorage.setItem('donations', JSON.stringify(donations));
    showNotification('Doação armazenada localmente.');
}

// ==========================================
// FUNÇÕES AUXILIARES
// ==========================================

function goToStep(stepNumber) {
    // Esconder todos os passos
    document.querySelectorAll('.donation-step').forEach(step => {
        step.classList.add('hidden');
    });

    // Mostrar o passo desejado
    document.getElementById(`step${stepNumber}`).classList.remove('hidden');

    // Scroll para o topo
    document.querySelector('.donation-card').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function showNotification(message) {
    const notification = document.createElement('div');
    notification.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        background-color: #4CAF50;
        color: white;
        padding: 15px 20px;
        border-radius: 5px;
        box-shadow: 0 2px 10px rgba(0,0,0,0.2);
        z-index: 10000;
        font-family: 'Poppins', sans-serif;
        animation: slideIn 0.3s ease-out;
    `;
    notification.textContent = message;
    document.body.appendChild(notification);

    setTimeout(() => {
        notification.style.animation = 'slideOut 0.3s ease-out';
        setTimeout(() => notification.remove(), 300);
    }, 3000);
}

// Botão "Fazer Outra Doação"
document.getElementById('newDonation').addEventListener('click', function() {
    // Resetar dados
    donationData = {
        amount: 0,
        method: 'pix',
        name: '',
        email: '',
        phone: '',
        timestamp: null
    };

    // Limpar formulário
    document.getElementById('donationForm').reset();
    document.getElementById('customAmount').value = '';
    document.querySelectorAll('.amount-btn').forEach(b => b.classList.remove('active'));

    // Voltar para etapa 1
    goToStep(1);
});

// CSS para animações (adicionar ao head se necessário)
const style = document.createElement('style');
style.textContent = `
    .hidden {
        display: none !important;
    }

    .donation-step {
        animation: fadeIn 0.5s ease-out;
    }

    @keyframes fadeIn {
        from {
            opacity: 0;
            transform: translateY(10px);
        }
        to {
            opacity: 1;
            transform: translateY(0);
        }
    }

    @keyframes slideIn {
        from {
            transform: translateX(400px);
            opacity: 0;
        }
        to {
            transform: translateX(0);
            opacity: 1;
        }
    }

    @keyframes slideOut {
        from {
            transform: translateX(0);
            opacity: 1;
        }
        to {
            transform: translateX(400px);
            opacity: 0;
        }
    }

    .amount-btn.active {
        background-color: #00BCD4;
        color: white;
        border-color: #00BCD4;
    }
`;
document.head.appendChild(style);
