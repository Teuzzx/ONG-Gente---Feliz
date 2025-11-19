// Tenta importar a biblioteca qrcode (instalada via npm/bundler).
// Em ambientes sem bundler (ex.: abrindo `file://` diretamente), a
// importação pode falhar — fazemos um fallback e desabilitamos a
// geração de QRCode para não quebrar o restante do JS.
let QRCode = null;
(async () => {
    try {
        const mod = await import('qrcode');
        QRCode = mod && mod.default ? mod.default : mod;
    } catch (err) {
        console.warn('Biblioteca "qrcode" não disponível. QRCode desabilitado.', err);
    }
})();

// ===========================
// CONFIGURAÇÕES GLOBAIS (Carregadas do JSON)
// ===========================
let globalData = {};
let recaptchaSiteKey = null;
let _recaptchaScriptLoaded = false;

async function loadRecaptchaSiteKey() {
    if (recaptchaSiteKey !== null) return recaptchaSiteKey;
    try {
        const r = await fetch('/config');
        if (!r.ok) return null;
        const j = await r.json();
        recaptchaSiteKey = j.recaptchaSiteKey || null;
        return recaptchaSiteKey;
    } catch (err) {
        console.warn('Não foi possível obter recaptcha site key:', err);
        return null;
    }
}

function ensureRecaptchaLoaded(siteKey) {
    return new Promise((resolve) => {
        if (!siteKey) return resolve(false);
        if (typeof grecaptcha !== 'undefined' && _recaptchaScriptLoaded) return resolve(true);
        // Carrega script dinamicamente
        const s = document.createElement('script');
        s.src = `https://www.google.com/recaptcha/api.js?render=${siteKey}`;
        s.async = true;
        s.onload = () => {
            _recaptchaScriptLoaded = true;
            resolve(true);
        };
        s.onerror = () => resolve(false);
        document.head.appendChild(s);
    });
}

async function loadGlobalData() {
    try {
        const response = await fetch('/data.json');
        globalData = await response.json();
    } catch (error) {
        console.error('Erro ao carregar dados globais:', error);
    }
}

async function loadSiteConfig() {
    try {
        const r = await fetch('/config');
        if (!r.ok) return null;
        const j = await r.json();
        // populate recaptcha site key if present
        if (j.recaptchaSiteKey) recaptchaSiteKey = j.recaptchaSiteKey;
        // set org email in donation success message if present
        if (j.orgEmail) {
            const el = document.getElementById('orgEmailDisplay');
            if (el) el.textContent = j.orgEmail;
        }
        // allow frontend to know default payment method
        if (j.defaultPaymentMethod) globalData.defaultPaymentMethod = j.defaultPaymentMethod;
        return j;
    } catch (err) {
        console.warn('Não foi possível obter /config:', err);
        return null;
    }
}

// ===========================
// MENU HAMBURGER
// ===========================

function setupHamburgerMenu() {
    const hamburger = document.querySelector('.hamburger');
    const navMenu = document.querySelector('.nav-menu');

    if (hamburger && navMenu) {
        hamburger.addEventListener('click', () => {
            hamburger.classList.toggle('active');
            navMenu.classList.toggle('active');
        });

        // Fechar menu ao clicar em um link
        const navLinks = document.querySelectorAll('.nav-link');
        navLinks.forEach(link => {
            link.addEventListener('click', () => {
                hamburger.classList.remove('active');
                navMenu.classList.remove('active');
            });
        });
    }
}

// ===========================
// NAVBAR STICKY
// ===========================

function setupNavbarSticky() {
    window.addEventListener('scroll', () => {
        const navbar = document.querySelector('.navbar');
        if (navbar) {
            if (window.scrollY > 50) {
                navbar.style.boxShadow = '0 4px 20px rgba(0, 0, 0, 0.15)';
            } else {
                navbar.style.boxShadow = '0 2px 10px rgba(0, 0, 0, 0.1)';
            }
        }
    });
}

// ===========================
// SCROLL REVEAL (Fade-in)
// ===========================

function setupScrollReveal() {
    const observerOptions = {
        threshold: 0.15,
        rootMargin: '0px 0px -10% 0px'
    };

    const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                entry.target.classList.add('visible');
            } else {
                // Remove a classe quando o elemento sair da viewport para permitir animação ao subir/ descer
                entry.target.classList.remove('visible');
            }
        });
    }, observerOptions);

    // Observar todos os elementos com classe fade-in ou reveal-*
    const revealElements = document.querySelectorAll('.fade-in, .reveal-left, .reveal-right, .reveal-up');
    revealElements.forEach(element => {
        observer.observe(element);
    });
}

// ===========================
// CONTADORES DINÂMICOS
// ===========================

function animateCounter(element, target) {
    let current = 0;
    const duration = 2000;
    const stepTime = 10;
    const totalSteps = duration / stepTime;
    const increment = target / totalSteps;

    const timer = setInterval(() => {
        current += increment;
        if (current >= target) {
            current = target;
            clearInterval(timer);
        }
        
        // Formatar número com separador de milhares
        element.textContent = Math.floor(current).toLocaleString('pt-BR');
    }, stepTime);
}

function setupDynamicCounters() {
    const counters = document.querySelectorAll('.counter-number');
    let counterAnimated = false;

    const counterObserver = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting && !counterAnimated) {
                counterAnimated = true;
                counters.forEach(counter => {
                    const target = parseInt(counter.getAttribute('data-target'));
                    animateCounter(counter, target);
                });
                counterObserver.unobserve(entry.target);
            }
        });
    }, { threshold: 0.5 });

    const countersSection = document.querySelector('.counters');
    if (countersSection) {
        counterObserver.observe(countersSection);
    }
}

// ===========================
// FUNCIONALIDADE DE DOAÇÃO PIX (SIMULADA)
// ===========================

function setupDonationPix() {
    const donationForm = document.getElementById('donationForm');
    const amountButtons = document.querySelectorAll('.amount-btn');
    const customAmountInput = document.getElementById('customAmount');
    const pixDetailsDiv = document.getElementById('pixDetails');
    const pixQrCodeCanvas = document.getElementById('pix-qr-code');
    const pixKeyInfo = document.getElementById('pixKeyInfo');
    const copyPixBtn = document.getElementById('copyPixBtn');

    if (!donationForm) return;

    let selectedAmount = 0;

    // 1. Seleção de Valor
    if (amountButtons && amountButtons.length > 0) {
        amountButtons.forEach(button => {
            button.addEventListener('click', () => {
                amountButtons.forEach(btn => btn.classList.remove('active'));
                button.classList.add('active');
                if (customAmountInput) customAmountInput.value = '';
                selectedAmount = parseFloat(button.getAttribute('data-amount'));
                generatePix(selectedAmount);
            });
        });
    }

    if (customAmountInput) {
        customAmountInput.addEventListener('input', () => {
            if (amountButtons && amountButtons.length > 0) amountButtons.forEach(btn => btn.classList.remove('active'));
            selectedAmount = parseFloat(customAmountInput.value.replace(',', '.')) || 0;
            generatePix(selectedAmount);
        });
    }

    // 2. Geração do PIX (Simulada)
    function generatePix(amount) {
        if (amount <= 0) {
            pixDetailsDiv.style.display = 'none';
            return;
        }

        pixDetailsDiv.style.display = 'block';
        
        // Simulação de dados PIX (Para fins de demonstração)
        const pixData = globalData && globalData.pix_info ? globalData.pix_info : null;
        if (!pixData) {
            if (pixDetailsDiv) pixDetailsDiv.style.display = 'none';
            console.warn('Dados PIX não disponíveis em globalData.');
            return;
        }

        const pixKey = pixData.key_value || '';
        const recipient = pixData.recipient || '';
        const city = pixData.city || '';
        const message = `${pixData.message || ''} - R$ ${amount.toFixed(2).replace('.', ',')}`;

        // Estrutura do Payload PIX (BR Code - Simplificado para simulação)
        // Em um ambiente real, o payload seria gerado por um backend seguro.
        const pixPayload = `00020126330014BR.GOV.BCB.PIX0111${pixKey}520400005303986540${amount.toFixed(2).replace('.', '')}5802BR5913${recipient}6008${city}62070503***6304`;

        // Geração do QR Code (somente se a biblioteca estiver disponível)
        if (QRCode && pixQrCodeCanvas) {
            try {
                QRCode.toCanvas(pixQrCodeCanvas, pixPayload, { errorCorrectionLevel: 'H', width: 250 }, function (error) {
                    if (error) console.error(error);
                });
                pixQrCodeCanvas.style.display = '';
            } catch (err) {
                console.error('Erro ao gerar QRCode:', err);
            }
        } else if (pixQrCodeCanvas) {
            pixQrCodeCanvas.style.display = 'none';
        }

        // Atualiza informações da chave
        pixKeyInfo.innerHTML = `
            <p><strong>Valor:</strong> R$ ${amount.toFixed(2).replace('.', ',')}</p>
            <p><strong>Chave PIX (${pixData.key_type}):</strong> ${pixKey}</p>
            <p><strong>Beneficiário:</strong> ${recipient}</p>
        `;

        // 3. Funcionalidade de Copiar Chave (Simulada)
        if (copyPixBtn) {
            copyPixBtn.onclick = () => {
            // Simula a cópia do código PIX
            navigator.clipboard.writeText(pixPayload).then(() => {
                const originalText = copyPixBtn.textContent;
                copyPixBtn.textContent = 'Copiado!';
                setTimeout(() => {
                    copyPixBtn.textContent = originalText;
                }, 2000);
            }).catch(err => {
                console.error('Erro ao copiar: ', err);
                alert('Erro ao copiar a chave PIX. Tente novamente.');
            });
            };
        }
    }

    // Inicializa com o primeiro valor ou 0
    if (amountButtons.length > 0) {
        amountButtons[0].click();
    } else {
        generatePix(0);
    }
}

// ===========================
// FUNCIONALIDADE DE VOLUNTARIADO (SIMULADA)
// ===========================

function setupVolunteerForm() {
    const volunteerForm = document.getElementById('volunteerForm');
    const successMessage = document.getElementById('volunteerSuccessMessage');

    if (!volunteerForm) return;

    volunteerForm.addEventListener('submit', (e) => {
        e.preventDefault();
        // Validação simples
        const name = document.getElementById('name').value.trim();
        const email = document.getElementById('email').value.trim();
        const phone = document.getElementById('phone') ? document.getElementById('phone').value.trim() : '';
        const area = document.getElementById('area') ? document.getElementById('area').value : '';
        const motivation = document.getElementById('motivation') ? document.getElementById('motivation').value.trim() : '';
        const terms = document.getElementById('terms').checked;

        if (!name || !email || !terms) {
            alert('Por favor, preencha todos os campos obrigatórios e aceite os termos.');
            return;
        }

        if (!isValidEmail(email)) {
            alert('Por favor, insira um email válido.');
            return;
        }

        const submitBtn = volunteerForm.querySelector('button[type="submit"]');
        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = 'Enviando...';
            // opcional: adicionar spinner via CSS
        }

        // Envia inscrição para o backend que mandará o e-mail de confirmação (com reCAPTCHA v3)
        (async () => {
            try {
                const siteKey = await loadRecaptchaSiteKey();
                let recaptchaToken = null;
                if (siteKey) {
                    const ok = await ensureRecaptchaLoaded(siteKey);
                    if (ok && typeof grecaptcha !== 'undefined' && grecaptcha.execute) {
                        try {
                            recaptchaToken = await grecaptcha.execute(siteKey, { action: 'volunteer_submit' });
                        } catch (rx) {
                            console.warn('Erro ao executar grecaptcha:', rx);
                        }
                    }
                }

                const resp = await fetch('/api/volunteer', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ name, email, phone, area, motivation, recaptchaToken })
                });

                if (resp.ok) {
                    const data = await resp.json();
                    successMessage.style.display = 'block';
                    successMessage.textContent = `Obrigado, ${name}! ${data.message || 'Inscrição recebida.'}`;
                    volunteerForm.reset();
                } else {
                    console.warn('Resposta do servidor:', resp.status);
                    const text = await resp.text();
                    console.warn('Resposta body:', text);
                    successMessage.style.display = 'block';
                    successMessage.textContent = `Erro ao enviar inscrição. Tente novamente mais tarde.`;
                }
            } catch (err) {
                console.error('Erro ao enviar inscrição de voluntário:', err);
                successMessage.style.display = 'block';
                successMessage.textContent = `Erro ao enviar. Tente novamente mais tarde.`;
            } finally {
                if (submitBtn) {
                    submitBtn.disabled = false;
                    submitBtn.textContent = 'Enviar Inscrição';
                }
                setTimeout(() => {
                    successMessage.style.display = 'none';
                }, 5000);
            }
        })();
    });
}

// Função para validar email
function isValidEmail(email) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
}

// ===========================
// INICIALIZAÇÃO
// ===========================

document.addEventListener('DOMContentLoaded', async () => {
    await loadGlobalData();
    await loadSiteConfig();
    setupHamburgerMenu();
    setupNavbarSticky();
    setupScrollReveal();
    setupDynamicCounters();
    setupDonationPix();
    setupVolunteerForm();
    
    console.log('Website ONG Gente Feliz carregado com sucesso!');
});
