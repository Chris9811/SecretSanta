# 🎁 Secret Santa App (GitHub Pages, senza Database)

Applicazione web statica per organizzare un **Secret Santa** completo di **area admin**, **login con username e password per ogni partecipante**, **esclusioni flessibili**, **estrazione casuale** e **massima privacy**, pensata per essere ospitata gratuitamente su **GitHub Pages** senza alcun database né backend.

## ✨ Funzionalità principali

- **Area Partecipanti (`index.html`)**:
  - Login individuale tramite `username` e `password`.
  - Ogni utente può vedere **solo** la persona a cui deve fare il regalo (con eventuale wishlist/suggerimento).
  - Animazione di apertura pacco regalo con pulsante **"Nascondi nome"** anti-curiosi.
- **Area Admin (`admin.html`)**:
  - Gestione evento (nome, budget, data scambio, note).
  - Gestione partecipanti (aggiunta, modifica, eliminazione, generatore password, importazione multipla CSV/testo, copia messaggi d'invito pronti per WhatsApp/Telegram).
  - **Esclusioni fra partecipanti**:
    - Esclusioni **bidirezionali** (es. coppie `A ↔ B`) o **direzionali** (`A ↛ B`).
    - **Matrice interattiva** per attivare/disattivare velocemente le esclusioni.
    - **Verifica di fattibilità in tempo reale** per evitare configurazioni impossibili.
  - **Estrazione casuale** (algoritmo con backtracking MRV + forward checking e shuffle crittografico `crypto.getRandomValues`), con opzione per evitare scambi diretti (`A → B` e `B → A`).
  - Riepilogo abbinamenti **nascosto di default** (anti-spoiler se anche l'admin partecipa).

## 🔐 Come funziona senza Database (e perché è sicuro)

Tutti i dati vengono salvati in un unico file JSON statico: [`data/santa-data.json`](data/santa-data.json).

Per impedire che qualcuno apra `data/santa-data.json` su GitHub e legga gli abbinamenti o le password altrui:
1. Ogni partecipante ha una propria **busta cifrata** (`envelopes`) protetta con **PBKDF2 (HMAC-SHA256) + AES-GCM-256** derivati dal suo `username + password`.
2. Anche l'intero stato dell'organizzatore (`adminVault`: lista utenti, password, esclusioni, abbinamenti) è cifrato con le **credenziali Admin**.
3. Le modifiche fatte in Admin vengono salvate subito come bozza locale in `localStorage` per test immediati, e poi pubblicate sostituendo `data/santa-data.json` (via download + `git push`, oppure direttamente dal pannello Admin tramite **GitHub REST API** con Personal Access Token).

## 🚀 Avvio locale e test

Richiede Node.js (v20+):

```bash
# Esegui i test automatici (algoritmo estrazione, esclusioni, crittografia)
npm test

# Avvia il server statico locale su http://localhost:4173
npm start
```

> **Nota**: Web Crypto API richiede un contesto sicuro (`https://` come GitHub Pages, oppure `http://localhost`). Non aprire i file tramite `file://`.

## 🌐 Pubblicazione su GitHub Pages

1. Crea un repository su GitHub e fai push di questa cartella.
2. Nelle impostazioni del repository (**Settings → Pages**), seleziona **Deploy from a branch** → branch `main` e cartella `/ (root)`.
3. Apri `https://<tuo-utente>.github.io/<tuo-repo>/admin.html` per configurare evento, partecipanti, esclusioni ed eseguire l'estrazione.
4. Nella scheda **Salva & GitHub Pages**, scarica `santa-data.json` (e sostituisci `data/santa-data.json` facendo push) oppure usa la pubblicazione diretta tramite token GitHub.
5. Invia ai partecipanti il link `https://<tuo-utente>.github.io/<tuo-repo>/` insieme al loro username e password!
