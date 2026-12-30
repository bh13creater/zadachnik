// Password fields and the login POST stay on the accounts origin, outside GitHub Pages.
export function renderSignIn(siteOrigin) {
  const nonce = crypto.randomUUID();
  const parentOrigin = new URL(siteOrigin).origin;
  const content = `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Вход в кабинет</title>
<style nonce="${nonce}">
  * { box-sizing:border-box }
  html,body { margin:0; color:#16243c; font:16px/1.45 system-ui,-apple-system,sans-serif }
  form { padding:4px; display:grid; gap:20px }
  [hidden], [role=alert]:empty { display:none }
  label { display:block; font-size:15px; font-weight:550; margin-bottom:7px }
  input,button { font:inherit; color:inherit; width:100%; min-width:0; border-radius:11px; height:52px }
  input { padding:0 15px; border:1px solid #afbdd2; background:white }
  button { cursor:pointer; padding:0; border:none; font-weight:600; background:none; touch-action:manipulation }
  input:hover { border-color:#758aa9 }
  input:focus { border-color:#244bd5 }
  :focus-visible { outline:3px solid #254bd5; outline-offset:2px }
  button[type=submit] { background:#244bd5; color:white; margin-top:5px }
  button[type=submit]:hover { background:#1639b8 }
  button:disabled { opacity:.72; cursor:progress }
  .field { position:relative }
  .field input { padding-right:52px }
  #reveal { position:absolute; right:3px; top:3px; height:46px; width:46px; color:#52637d; display:grid; place-items:center }
  #reveal:hover { color:#244bd5 }
  #reveal[aria-pressed=false] .slash { display:none }
  #mode { justify-self:center; font-size:15px; font-weight:500; color:#304d89; width:auto; padding-inline:10px; height:44px; margin-top:-11px }
  #mode:hover { text-decoration:underline; text-underline-offset:4px }
  [role=alert] { margin:0; color:#a32b28; font-size:15px }
  form > div { min-width:0 }
  @media(max-width:440px) { form { gap:16px } }
</style>
</head>
<body>
<form id="entry" method="post">
  <div id="pair"><label for="login">Логин</label><input id="login" name="login" maxlength="128" required autocomplete="username" autocapitalize="none" spellcheck="false"></div>
  <div>
    <label for="password" id="secret">Пароль</label>
    <div class="field">
      <input id="password" name="password" type="password" required autocomplete="current-password" maxlength="256" autocapitalize="none" spellcheck="false">
      <button id="reveal" type="button" aria-pressed="false" aria-label="Показать пароль">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M2 12S5.2 5 12 5s10 7 10 7-3.2 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/><path class="slash" d="M4 3l16 18"/></svg>
      </button>
    </div>
  </div>
  <p role="alert" id="error"></p>
  <button type="submit">Войти</button>
  <button type="button" id="mode">Войти по коду</button>
</form>
<script nonce="${nonce}">
  'use strict';
  const form=document.querySelector('form');
  const login=form.elements.login, password=form.elements.password;
  const mode=document.querySelector('#mode'), reveal=document.querySelector('#reveal');
  const submit=form.querySelector('[type=submit]'), error=document.querySelector('#error');
  const send=message=>parent.postMessage(message,${JSON.stringify(parentOrigin)});
  let useCode=false;
  function show(visible) {
    password.type=visible?'text':'password';
    reveal.setAttribute('aria-pressed',String(visible));
    reveal.setAttribute('aria-label',(visible?'Скрыть ':'Показать ')+(useCode?'код':'пароль'));
  }
  reveal.onclick=()=>show(password.type==='password');
  mode.onclick=()=>{
    useCode=!useCode;
    document.querySelector('#pair').hidden=login.disabled=useCode;
    document.querySelector('#secret').textContent=useCode?'Код доступа':'Пароль';
    mode.textContent=useCode?'Войти по логину и паролю':'Войти по коду';
    form.reset();
    error.textContent='';
    show(false);
    (useCode?password:login).focus();
  };
  form.onsubmit=async event=>{
    event.preventDefault();
    if(submit.disabled)return;
    mode.disabled=submit.disabled=true;
    submit.textContent='Входим…';
    error.textContent='';
    show(false);
    try {
      const body=useCode?{key:password.value.trim()}:{login:login.value.trim(),password:password.value.trim()};
      const response=await fetch('/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),credentials:'omit',cache:'no-store',redirect:'error'});
      const data=await response.json();
      if(!response.ok||!data.key){
        error.textContent=data.error||'Не удалось войти. Попробуйте ещё раз.';
        password.focus();
        password.select();
        return;
      }
      form.reset();
      send({type:'signed-in',key:data.key});
    } catch {error.textContent='Нет связи. Проверьте подключение и повторите вход.'}
    finally {mode.disabled=submit.disabled=false;submit.textContent='Войти'}
  };
  const resize=()=>send({type:'size',height:Math.ceil(form.getBoundingClientRect().height)});
  resize();
  new ResizeObserver(resize).observe(form);
</script>
</body></html>`;
  return new Response(content, { headers: {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; frame-ancestors ${parentOrigin}; base-uri 'none'; form-action 'none'`,
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
  } });
}
