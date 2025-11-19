# Site da ONG Gente Feliz - Versão Profissional e Responsiva

Este projeto contém a versão aprimorada e profissional do site da ONG Gente Feliz, seguindo as diretrizes de design moderno, responsividade e a paleta de cores da marca.

## Estrutura do Projeto

```
project_ong/
├── css/
│   └── styles.css  (Estilos globais e responsivos)
├── js/
│   └── script.js   (Lógica de navegação, animações, PIX e Voluntariado)
├── data.json       (Dados centralizados para conteúdo dinâmico)
├── index.html      (Página Inicial)
├── missao.html     (Página de Missão, Visão e Valores)
├── projetos.html   (Página de Projetos com filtros)
├── doacao.html     (Página de Doações com simulação de PIX)
├── voluntariado.html (Página de Voluntariado com simulação de e-mail)
├── transparencia.html (Página de Transparência com gráfico de fundos)
├── noticias.html   (Página de Notícias)
└── contato.html    (Página de Contato)
```

## Funcionalidades Chave

1.  **Design Profissional e Responsivo:** Layout moderno, adaptável a todos os dispositivos (desktop, tablet, mobile).
2.  **Paleta de Cores:** Utilização da paleta de cores do logo da ONG (Ciano Suave, Preto e Laranja de Destaque).
3.  **Animações:** Animações sutis (fade-in) para um visual mais dinâmico e polido.
4.  **Simulação de Doação PIX:** Na página `doacao.html`, o usuário pode selecionar um valor e gerar um QR Code (simulado) para o pagamento via PIX.
5.  **Simulação de Cadastro de Voluntário:** Na página `voluntariado.html`, o formulário simula o envio de um e-mail de boas-vindas após o cadastro.
6.  **Transparência:** Inclusão de um gráfico de distribuição de fundos na página `transparencia.html` (utilizando Chart.js).

## Como Usar

Basta substituir os arquivos existentes no seu ambiente local pelos arquivos desta pasta.

**Observação sobre PIX e E-mail:**
As funcionalidades de PIX e envio de e-mail de boas-vindas são **simuladas** no frontend. Em um ambiente de produção real, elas exigiriam:
*   **PIX:** Integração com um gateway de pagamento (ex: PagSeguro, Mercado Pago, API de um banco) para gerar QR Codes dinâmicos e seguros.
*   **E-mail:** Integração com um serviço de e-mail marketing (ex: Mailchimp, SendGrid) para o disparo de mensagens em massa.
