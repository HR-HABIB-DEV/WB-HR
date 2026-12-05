'use strict';

const crypto = require('node:crypto');

const hash = value => crypto.createHash('sha256').update(String(value)).digest();

function authorized(request, username, password) {
  const header = request.headers.authorization || '';
  if (!header.startsWith('Basic ')) return false;

  try {
    const decoded = Buffer.from(header.slice(6), 'base64').toString('utf8');
    const separator = decoded.indexOf(':');
    if (separator < 0) return false;
    const receivedUsername = decoded.slice(0, separator);
    const receivedPassword = decoded.slice(separator + 1);
    return receivedUsername === username &&
      crypto.timingSafeEqual(hash(receivedPassword), hash(password));
  } catch {
    return false;
  }
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
}

function pairPage(status = 'starting', botName = 'HR HABIB BOT') {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHTML(botName)} — Pair Login</title>
<style>
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:20px;background:#080b13;color:#fff;font-family:Arial,sans-serif}
.card{width:100%;max-width:440px;padding:28px;background:#151b29;border:1px solid #29344c;border-radius:22px;box-shadow:0 20px 60px #0008}
.logo{text-align:center;font-size:29px;font-weight:800;color:#9b8cff}
.sub{text-align:center;color:#aab3c6;margin:10px 0 28px}
label{display:block;margin:12px 0 8px;color:#d5d9e5}
input{width:100%;padding:15px;border:1px solid #37435d;border-radius:12px;background:#0b1020;color:#fff;font-size:17px}
button{width:100%;padding:15px;margin-top:16px;border:0;border-radius:12px;background:#7657f5;color:#fff;font-size:15px;font-weight:700;cursor:pointer}
button:disabled{opacity:.55}
.result{display:none;margin-top:22px;padding:20px;background:#0b1020;border-radius:14px;text-align:center}
.code{font-size:30px;letter-spacing:5px;font-weight:800;color:#65e6a5;margin:18px 0;overflow-wrap:anywhere}
.note{font-size:13px;line-height:1.6;color:#aab3c6}
#error{white-space:pre-wrap;color:#ff8c8c;font-size:14px}
#status{color:#aab3c6;font-size:13px;text-align:center;margin-top:18px}
</style>
</head>
<body>
<main class="card">
 <div class="logo">🍘 HR HABIB BOT</div>
 <p class="sub">WhatsApp Personal Linked Device Login</p>
 <form id="form">
  <label for="phone">WhatsApp number with country code</label>
  <input id="phone" type="tel" inputmode="numeric" autocomplete="tel"
   placeholder="919876543210" minlength="10" maxlength="15" required>
  <button id="submit" type="submit">GET 8-CHARACTER CODE</button>
 </form>
 <p id="error"></p>
 <section class="result" id="result">
  <div class="note">Your WhatsApp pairing code</div>
  <div class="code" id="code"></div>
  <button type="button" id="copy">COPY CODE</button>
  <p class="note">On your primary phone open WhatsApp → Linked Devices → Link a device → Link with phone number, then enter this code.</p>
 </section>
 <p id="status">Connection: ${escapeHTML(status)}</p>
 <p class="note">Keep this page and your pairing code private.</p>
</main>
<script>
const form=document.getElementById('form');
const btn=document.getElementById('submit');
const errorBox=document.getElementById('error');
const result=document.getElementById('result');
let pairingCode='';
form.addEventListener('submit',async e=>{
 e.preventDefault();
 btn.disabled=true;btn.textContent='GENERATING...';
 errorBox.textContent='';result.style.display='none';
 try{
  const response=await fetch('/pair/request',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({phone:document.getElementById('phone').value})});
  const data=await response.json();
  if(!response.ok||!data.success)throw new Error(data.error||'Pairing request failed');
  pairingCode=data.code;
  document.getElementById('code').textContent=pairingCode;
  result.style.display='block';
 }catch(err){errorBox.textContent=err.message}
 finally{btn.disabled=false;btn.textContent='GET 8-CHARACTER CODE'}
});
document.getElementById('copy').addEventListener('click',async()=>{
 if(!pairingCode)return;
 try{await navigator.clipboard.writeText(pairingCode);alert('Code copied')}
 catch{alert('Please copy the code manually')}
});
</script>
</body>
</html>`;
}

module.exports = { authorized, escapeHTML, pairPage };
