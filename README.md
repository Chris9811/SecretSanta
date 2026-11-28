# 🎁 Secret Santa App (GitHub Pages + Google Apps Script, senza DB)

Applicazione web statica per organizzare un **Secret Santa** su **GitHub Pages** senza database:
- I partecipanti si **registrano autonomamente** scegliendo nome, username, password e wishlist.
- L'organizzatore imposta le **esclusioni** fra partecipanti, esegue l'**estrazione casuale** e pubblica il risultato.
- Ogni utente accede con `username` e `password` e può vedere **solo** la persona a cui farà il regalo.

## ✨ Funzionalità principali

- **Area Partecipanti (`index.html`)**:
  - **Registrazione autonoma (`📝 Registrati`)** tramite Google Apps Script collegato a un Google Foglio.
  - **Login individuale (`🔑 Accedi`)** con stato di attesa prima dell'estrazione e rivelazione animata del pacco regalo dopo l'estrazione (con pulsante **Nascondi nome**).
- **Area Admin (`admin.html`)**:
  - Scheda **📝 Registrazione Google** con codice `Code.gs` pronto da copiare (vedi anche [`gas/Code.gs`](gas/Code.gs)) e test connessione.
  - Sincronizzazione automatica/manuale degli iscritti da Google, più aggiunta/modifica manuale o import CSV.
  - **Esclusioni fra partecipanti** (bidirezionali `A ↔ B` o direzionali `A ↛ B`, matrice interattiva, verifica di fattibilità in tempo reale).
  - **Estrazione casuale** (backtracking MRV + shuffle crittografico `crypto.getRandomValues`) con riepilogo nascosto di default (anti-spoiler).
  - Pubblicazione live su Google Apps Script e/o aggiornamento di [`data/santa-data.json`](data/santa-data.json) su GitHub Pages.

## 🔐 Sicurezza e Privacy (Zero Password in Chiaro)

- Quando un partecipante si registra da solo, il browser genera una coppia di chiavi **RSA-OAEP (2048 bit)** e cifra la chiave privata sul dispositivo con **PBKDF2-HMAC-SHA256 + AES-GCM-256** derivati dal suo `username + password`.
- Su Google Foglio vengono salvati solo la chiave pubblica e la chiave privata cifrata: **né Google né l'Admin conoscono la password del partecipante**.
- Durante l'estrazione, l'Admin cifra la busta del destinatario con la chiave pubblica di ciascun partecipante, mentre `adminVault` resta cifrato con le credenziali Admin.

## 🚀 Avvio locale e test

Richiede Node.js (v20+):

```bash
npm test
npm start
```

> **Nota**: Web Crypto API richiede `https://` (GitHub Pages) oppure `http://localhost`.

## 🌐 Configurazione su GitHub Pages + Google Apps Script

1. Apri `https://chris9811.github.io/SecretSanta/admin.html` e crea evento + credenziali Admin.
2. Vai nella scheda **📝 Registrazione Google**, crea un foglio su `sheets.new`, apri **Estensioni → Apps Script**, incolla il codice copiato dall'app e fai **Esegui il deployment → App web** (*Esegui come: Me*, *Chi ha accesso: Chiunque*).
3. Incolla l'URL `/exec` in Admin e salva.
4. Vai in **🚀 Pubblica** e pubblica una volta `data/santa-data.json` su GitHub (con token o scaricando il file) così il sito su GitHub Pages conosce l'URL dello script.
5. Condividi `https://chris9811.github.io/SecretSanta/` con i partecipanti: si registreranno da soli, poi li sincronizzi in Admin, imposti le esclusioni, estrai e pubblichi live su Google!
