export const HTML = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>CF Mail Panel</title>
<style>
  :root{color-scheme:light dark;--bg:#f6f7f9;--card:#fff;--text:#17202a;--muted:#667085;--line:#dfe3e8;--accent:#f6821f;--ok:#12805c;--bad:#c0392b}
  @media(prefers-color-scheme:dark){:root{--bg:#111418;--card:#1b2027;--text:#f2f4f7;--muted:#a6b0bf;--line:#303842}}
  *{box-sizing:border-box}body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:var(--bg);color:var(--text)}
  main{max-width:920px;margin:0 auto;padding:28px 18px 56px}h1{font-size:30px;margin:0 0 8px}h2{font-size:20px;margin:0 0 14px}
  .sub{color:var(--muted);line-height:1.6}.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:22px;margin:18px 0}
  label{display:block;font-weight:650;margin:16px 0 7px}input,select{width:100%;padding:12px;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--text);font-size:16px}
  button{border:0;border-radius:10px;padding:11px 18px;background:var(--accent);color:#fff;font-weight:700;cursor:pointer;margin-top:18px}
  button.secondary{background:transparent;color:var(--text);border:1px solid var(--line)}button.danger{background:var(--bad)}
  .row{display:flex;gap:12px;flex-wrap:wrap;align-items:center}.row>*{flex:1}.hint{color:var(--muted);font-size:14px;line-height:1.6}
  .msg{padding:13px 15px;border-radius:10px;margin:14px 0;display:none;line-height:1.6}.msg.ok{display:block;background:#e8f7f1;color:#075f43}.msg.err{display:block;background:#fdecea;color:#8f1d12}
  table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:11px 8px;border-bottom:1px solid var(--line);vertical-align:top}
  .badge{display:inline-block;padding:3px 9px;border-radius:999px;background:#eef2f6;color:#344054;font-size:13px}
  .okText{color:var(--ok);font-weight:700}.badText{color:var(--bad);font-weight:700}.hidden{display:none!important}
  code{background:#eef2f6;color:#17202a;padding:2px 6px;border-radius:6px;word-break:break-all}
  ol{line-height:1.8;padding-left:22px}.topbar{display:flex;justify-content:space-between;gap:16px;align-items:flex-start}
</style>
</head>
<body>
<main>
  <div class="topbar">
    <div><h1>CF Mail Panel</h1><div class="sub">用任意名字的域名邮箱收信，自动转发到你现有的邮箱。</div></div>
    <button id="logoutBtn" class="secondary hidden">退出登录</button>
  </div>
  <div id="msg" class="msg"></div>

  <section id="authCard" class="card hidden">
    <h2 id="authTitle">登录</h2>
    <p class="hint" id="authHint"></p>
    <label>管理员密码</label>
    <input id="password" type="password" autocomplete="current-password" placeholder="请输入密码">
    <div id="confirmWrap" class="hidden">
      <label>再次输入密码</label>
      <input id="password2" type="password" autocomplete="new-password" placeholder="再次输入密码">
      <p class="hint">至少 10 位，必须包含大写字母、小写字母、数字和符号。</p>
    </div>
    <button id="authBtn">登录</button>
  </section>

  <section id="setupCard" class="card hidden">
    <h2>首次设置</h2>
    <p class="hint">先粘贴 API Token，面板会读出你托管在 Cloudflare 的域名列表，你选择一个域名即可，不用手填。之后面板会自动配置邮箱 DNS 和 Email Routing，你不需要手动添加任何 DNS 记录。</p>
    <label>Cloudflare API Token</label>
    <input id="cfToken" type="password" placeholder="粘贴最小权限 API Token">
    <p class="hint">创建方法：Cloudflare 后台 → 我的个人资料 → API 令牌 → 创建令牌 → 自定义令牌。权限只选：区域 DNS 编辑、区域 Email Routing Rules 编辑、帐户 Email Routing Addresses 编辑；区域资源包含你想用的域名。不要使用 Global API Key。</p>
    <button id="loadZonesBtn" class="secondary">读取我的域名列表</button>
    <label>选择使用哪个域名</label>
    <select id="domain"><option value="">先读取域名列表</option></select>
    <label>转发到哪个现有邮箱</label>
    <input id="defaultTarget" type="email" placeholder="例如 your-name@gmail.com">
    <p class="hint">Cloudflare 会给这个邮箱发一封验证邮件，点开链接验证后才能收到转发。</p>
    <label>Worker 名称</label>
    <input id="workerName" placeholder="cf-mail-panel">
    <p class="hint">一般不用改。面板会把整个域名的邮件交给这个 Worker 处理。</p>
    <button id="setupBtn">自动配置邮箱</button>
  </section>

  <section id="dash" class="hidden">
    <div class="card">
      <h2>邮箱状态</h2>
      <div id="health"></div>
      <div class="row">
        <button id="healthBtn" class="secondary">重新检测</button>
        <button id="repairBtn">自动修复</button>
      </div>
    </div>

    <div class="card">
      <h2>新建邮箱别名</h2>
      <div class="row">
        <div><label>名字</label><input id="aliasName" placeholder="例如 github"></div>
        <div><label>转发到</label><input id="aliasTarget" type="email" placeholder="your-name@gmail.com"></div>
      </div>
      <label>备注</label>
      <input id="aliasNote" placeholder="例如 GitHub 注册用">
      <button id="addAliasBtn">添加别名</button>
      <p class="hint">添加后立刻可用，不需要改 DNS。转发目标如果是第一次使用，Cloudflare 会发验证邮件。</p>
    </div>

    <div class="card">
      <h2>我的邮箱别名</h2>
      <div id="aliases"></div>
    </div>

    <div class="card">
      <h2>最近转发</h2>
      <div id="logs"></div>
    </div>

    <div class="card">
      <h2>设置</h2>
      <p class="hint" id="settingsText"></p>
      <label>未创建的名字收到邮件时</label>
      <select id="catchAllPolicy">
        <option value="reject">拒收（推荐）</option>
        <option value="default">转发到默认邮箱</option>
      </select>
      <button id="saveSettingsBtn" class="secondary">保存设置</button>
    </div>
  </section>
</main>
<script>
const $=id=>document.getElementById(id);
let state=null;
function showMsg(text,ok=true){const m=$('msg');m.textContent=text;m.className='msg '+(ok?'ok':'err');window.scrollTo({top:0,behavior:'smooth'})}
async function api(path,options={}){
  const res=await fetch(path,{headers:{'content-type':'application/json'},...options});
  const data=await res.json().catch(()=>({}));
  if(!res.ok)throw new Error(data.error||'操作失败，请稍后重试');
  return data;
}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
async function load(){
  state=await api('/api/state');
  $('authCard').classList.toggle('hidden',state.authenticated);
  $('logoutBtn').classList.toggle('hidden',!state.authenticated);
  $('setupCard').classList.toggle('hidden',!state.authenticated||state.configured);
  $('dash').classList.toggle('hidden',!state.authenticated||!state.configured);
  if(!state.authenticated){
    const setup=!state.hasPassword;
    $('authTitle').textContent=setup?'设置管理员密码':'登录';
    $('authHint').textContent=setup?'第一次使用先设置管理员密码。设置完成前，面板功能不可用。':'输入管理员密码进入面板。';
    $('authBtn').textContent=setup?'设置密码并进入':'登录';
    $('confirmWrap').classList.toggle('hidden',!setup);
  }
  if(state.authenticated&&!state.configured){
    $('workerName').value=state.suggestedWorkerName||'cf-mail-panel';
  }
  if(state.authenticated&&state.configured){
    $('settingsText').textContent='域名：'+state.domain+'；默认转发邮箱：'+state.defaultTarget+'；API Token：'+(state.tokenConfigured?'已配置（'+state.tokenMask+'）':'未配置');
    $('catchAllPolicy').value=state.catchAllPolicy||'reject';
    renderAliases();renderLogs();await loadHealth();
  }
}
function renderAliases(){
  const rows=(state.aliases||[]).map(a=>'<tr><td><strong>'+esc(a.name)+'@'+esc(state.domain)+'</strong><br><span class="hint">'+esc(a.note||'')+'</span></td><td>'+esc(a.target)+'</td><td><span class="badge">'+(a.enabled?'启用':'停用')+'</span></td><td><button class="secondary" onclick="toggleAlias(\\''+esc(a.name)+'\\')">'+(a.enabled?'停用':'启用')+'</button> <button class="danger" onclick="deleteAlias(\\''+esc(a.name)+'\\')">删除</button></td></tr>').join('');
  $('aliases').innerHTML=rows?'<table><thead><tr><th>邮箱</th><th>转发到</th><th>状态</th><th>操作</th></tr></thead><tbody>'+rows+'</tbody></table>':'<p class="hint">还没有别名。先在上面添加一个。</p>';
}
function renderLogs(){
  const rows=(state.logs||[]).map(l=>'<tr><td>'+esc(new Date(l.time).toLocaleString())+'</td><td>'+esc(l.to)+'</td><td>'+esc(l.from)+'</td><td class="'+(l.ok?'okText':'badText')+'">'+esc(l.result)+'</td></tr>').join('');
  $('logs').innerHTML=rows?'<table><thead><tr><th>时间</th><th>收件别名</th><th>发件人</th><th>结果</th></tr></thead><tbody>'+rows+'</tbody></table>':'<p class="hint">还没有转发记录。</p>';
}
async function loadHealth(){
  $('health').innerHTML='<p class="hint">正在检测邮箱设置…</p>';
  try{
    const h=await api('/api/health');
    $('health').innerHTML='<table><tbody>'+h.checks.map(c=>'<tr><td>'+esc(c.label)+'<br><span class="hint">'+esc(c.hint)+'</span></td><td class="'+(c.ok?'okText':'badText')+'">'+(c.ok?'正常':'异常')+'</td></tr>').join('')+'</tbody></table>'+(h.ok?'<p class="okText">邮箱设置完整，可以正常收信转发。</p>':'<p class="badText">检测到邮箱设置异常。点“自动修复”，面板会补齐缺失设置。</p>');
  }catch(e){$('health').innerHTML='<p class="badText">'+esc(e.message)+'</p>'}
}
window.toggleAlias=async name=>{try{await api('/api/aliases/toggle',{method:'POST',body:JSON.stringify({name})});await load()}catch(e){showMsg(e.message,false)}};
window.deleteAlias=async name=>{if(!confirm('确定删除 '+name+'@'+state.domain+' 吗？'))return;try{await api('/api/aliases/delete',{method:'POST',body:JSON.stringify({name})});showMsg('别名已删除');await load()}catch(e){showMsg(e.message,false)}};
$('authBtn').onclick=async()=>{
  try{
    if(!state.hasPassword){
      if($('password').value!==$('password2').value)throw new Error('两次输入的密码不一致');
      await api('/api/setup-password',{method:'POST',body:JSON.stringify({password:$('password').value})});
    }else{
      await api('/api/login',{method:'POST',body:JSON.stringify({password:$('password').value})});
    }
    $('password').value='';$('password2').value='';await load();
  }catch(e){showMsg(e.message,false)}
};
$('logoutBtn').onclick=async()=>{await api('/api/logout',{method:'POST',body:'{}'});await load()};
$('loadZonesBtn').onclick=async()=>{
  try{
    $('loadZonesBtn').disabled=true;$('loadZonesBtn').textContent='正在读取域名…';
    const r=await api('/api/zones',{method:'POST',body:JSON.stringify({token:$('cfToken').value})});
    if(!r.zones.length)throw new Error('没有读到可用域名。请确认域名已托管到 Cloudflare，且 Token 的区域资源包含该域名。');
    $('domain').innerHTML=r.zones.map(z=>'<option value="'+esc(z.name)+'">'+esc(z.name)+(z.accountName?'（'+esc(z.accountName)+'）':'')+'</option>').join('');
    showMsg('已读取 '+r.zones.length+' 个域名，请选择要使用的域名。');
  }catch(e){showMsg(e.message,false)}finally{$('loadZonesBtn').disabled=false;$('loadZonesBtn').textContent='读取我的域名列表'}
};
$('setupBtn').onclick=async()=>{
  try{
    $('setupBtn').disabled=true;$('setupBtn').textContent='正在自动配置…';
    const r=await api('/api/setup',{method:'POST',body:JSON.stringify({domain:$('domain').value,defaultTarget:$('defaultTarget').value,token:$('cfToken').value,workerName:$('workerName').value})});
    showMsg(r.message);await load();
  }catch(e){showMsg(e.message,false)}finally{$('setupBtn').disabled=false;$('setupBtn').textContent='自动配置邮箱'}
};
$('addAliasBtn').onclick=async()=>{
  try{
    const r=await api('/api/aliases',{method:'POST',body:JSON.stringify({name:$('aliasName').value,target:$('aliasTarget').value,note:$('aliasNote').value})});
    showMsg(r.message);$('aliasName').value='';$('aliasNote').value='';await load();
  }catch(e){showMsg(e.message,false)}
};
$('healthBtn').onclick=loadHealth;
$('repairBtn').onclick=async()=>{try{const r=await api('/api/repair',{method:'POST',body:'{}'});showMsg(r.message);await load()}catch(e){showMsg(e.message,false)}};
$('saveSettingsBtn').onclick=async()=>{try{await api('/api/settings',{method:'POST',body:JSON.stringify({catchAllPolicy:$('catchAllPolicy').value})});showMsg('设置已保存');await load()}catch(e){showMsg(e.message,false)}};
load().catch(e=>showMsg(e.message,false));
</script>
</body>
</html>`;
