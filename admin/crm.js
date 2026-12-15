(() => {
const API="https://nexora-control-api.deniseroxin2017.workers.dev", token=()=>sessionStorage.getItem("nexora_token")||"";
const statuses=["Новая","В работе","Завершена","Отменена"]; let leads=[],employees=[],thread="team",lastSeq=0,timer=null;
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); const seenMessages=new Set();
async function req(path,body){const r=await fetch(API+path,{method:body?"POST":"GET",headers:{Authorization:`Bearer ${token()}`,...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});const d=await r.json();if(r.status===401){sessionStorage.removeItem("nexora_token");location.reload();}if(!r.ok||d.success===false)throw Error(d.error||"Ошибка сервера");return d;}
async function loadBoard(){
const h=document.querySelector("#crmBoard");
if(!h)return;
try{
const results=await Promise.all([req("/api/leads"),req("/api/employees/active")]);
leads=results[0].leads||[];
employees=results[1].employees||[];
h.innerHTML=statuses.map(s=>{
const a=leads.filter(x=>x.status===s);
return `<section class="crm-lane" data-lane="${esc(s)}"><header>${esc(s)} <b>${a.length}</b></header><div class="crm-drop" data-drop="${esc(s)}">${a.map(x=>`<article class="crm-card" draggable="true" data-row="${+x.row}"><small>№${+x.row} · ${esc(x.date)}</small><h3>${esc(x.name)}</h3><p>${esc(x.contact)}</p><p>${esc(x.task)}</p><div class="crm-assignment"><label>Ответственный<select class="crm-assignee" data-row="${+x.row}"><option value="">Не назначен</option>${employees.map(e=>`<option value="${esc(e.id)}" ${String(x.employee_id||"")===String(e.id)?"selected":""}>${esc(e.first_name)} ${esc(e.last_name)}</option>`).join("")}</select></label><button type="button" class="crm-assign" data-row="${+x.row}">Сохранить</button></div></article>`).join("")}</div></section>`;
}).join("");

h.querySelectorAll(".crm-card").forEach(c=>{
c.ondragstart=e=>{
if(e.target.closest("select,button")){e.preventDefault();return;}
e.dataTransfer.setData("text/plain",c.dataset.row);
};
});

h.querySelectorAll(".crm-assign").forEach(button=>{
button.onclick=async()=>{
const row=Number(button.dataset.row);
const select=h.querySelector(`.crm-assignee[data-row="${row}"]`);
if(!select)return;
const employeeId=select.value;
button.disabled=true;
button.textContent="Сохраняем...";
try{
await req("/api/leads/assign",{row,employeeId});
const lead=leads.find(x=>Number(x.row)===row);
if(lead)lead.employee_id=employeeId;
button.textContent="Сохранено";
}catch(error){
button.textContent="Сохранить";
alert(error.message);
}finally{
button.disabled=false;
}
};
});

h.querySelectorAll("[data-drop]").forEach(l=>{
l.ondragover=e=>e.preventDefault();
l.ondrop=async e=>{
e.preventDefault();
const row=+e.dataTransfer.getData("text/plain"),s=l.dataset.drop,x=leads.find(z=>+z.row===row);
if(!x||x.status===s)return;
try{
await req("/api/leads/status",{row,status:s});
await loadBoard();
document.querySelector("#refreshLeads")?.click();
}catch(err){alert(err.message);}
};
});
}catch(e){h.textContent=e.message;}
}
async function loadTeam(){const h=document.querySelector("#teamContent");if(!h)return;try{const es=(await req("/api/team")).employees||[],groups={pending:"Ожидают подтверждения",active:"Активные",blocked:"Заблокированные",rejected:"Отклонённые"};h.innerHTML=Object.entries(groups).map(([s,label])=>{const a=es.filter(e=>e.status===s);return `<section class="crm-group"><h2>${label} · ${a.length}</h2>${a.map(e=>`<article class="crm-person"><div><b>${esc(e.first_name)} ${esc(e.last_name)}</b><p>${esc(e.email)} · ${esc(e.phone||"телефон не указан")}</p><small>${esc(e.position||"Должность не указана")} · ${esc(e.created_at)}</small></div><div>${s==="pending"?`<button data-user="${esc(e.id)}" data-status="active">Подтвердить</button><button data-user="${esc(e.id)}" data-status="rejected">Отклонить</button>`:s==="active"?`<button data-user="${esc(e.id)}" data-status="blocked">Заблокировать</button>`:`<button data-user="${esc(e.id)}" data-status="active">Восстановить доступ</button>`}</div></article>`).join("")||"<p>Нет сотрудников.</p>"}</section>`}).join("");h.querySelectorAll("[data-user]").forEach(b=>b.onclick=async()=>{const s=b.dataset.status;if(!confirm(s==="blocked"?"Заблокировать? Все активные сессии будут отозваны.":"Подтвердить действие?"))return;b.disabled=true;try{await req("/api/employees/status",{userId:b.dataset.user,status:s});await loadTeam()}catch(e){alert(e.message);b.disabled=false}})}catch(e){h.textContent=e.message;}}
async function loadMessages(append=false){
const h=document.querySelector("#chatMessages");
if(!h)return;
const q=new URLSearchParams({thread});
if(append&&lastSeq)q.set("after",String(lastSeq));
const d=await req("/api/chat/messages?"+q);
if(!append){h.innerHTML="";seenMessages.clear();lastSeq=0;}
for(const m of d.messages||[]){
const seq=Number(m.seq)||0;
if(seenMessages.has(m.id))continue;
seenMessages.add(m.id);
const el=document.createElement("article");
el.className="crm-msg"+(m.sender_id==="owner"?" mine":"");
el.innerHTML=`<small>${esc(m.sender_name)} · ${esc(m.created_at)}</small><p>${esc(m.body)}</p>`;
h.append(el);
lastSeq=Math.max(lastSeq,seq);
}
h.scrollTop=h.scrollHeight;
await req("/api/chat/read",{threadId:thread});
}

async function loadChat(){const h=document.querySelector("#ownerChat");if(!h)return;try{const ts=(await req("/api/chat/threads")).threads||[];h.innerHTML=`<aside class="crm-threads">${ts.map(t=>`<button data-thread="${esc(t.id)}" class="${t.id===thread?"active":""}">${esc(t.title)}</button>`).join("")}</aside><section class="crm-window"><div id="chatMessages" class="crm-messages"></div><form id="chatForm"><textarea id="chatText" maxlength="4000" required placeholder="Сообщение..."></textarea><button>Отправить</button></form></section>`;h.querySelectorAll("[data-thread]").forEach(b=>b.onclick=async()=>{thread=b.dataset.thread;lastSeq=0;h.querySelectorAll("[data-thread]").forEach(x=>x.classList.toggle("active",x===b));await loadMessages()});h.querySelector("#chatForm").onsubmit=async e=>{e.preventDefault();const input=h.querySelector("#chatText"),message=input.value.trim();if(!message)return;try{await req("/api/chat/send",{threadId:thread,message});input.value="";await loadMessages(true)}catch(err){alert(err.message)}};await loadMessages();if(timer)clearInterval(timer);timer=setInterval(()=>{if(location.hash==="#chat")loadMessages(true).catch(()=>{})},4500)}catch(e){h.textContent=e.message;}}
async function createLead(){const name=prompt("Имя клиента:");if(name===null)return;const contact=prompt("Контакт:");if(contact===null)return;const platform=prompt("Платформа:","");if(platform===null)return;const task=prompt("Описание задачи:");if(task===null)return;await req("/api/leads/create",{name,contact,platform,task,status:"Новая"});document.querySelector("#refreshLeads")?.click();loadBoard();}
async function editLead(row){const x=(await req("/api/leads")).leads.find(a=>+a.row===row);if(!x)throw Error("Заявка не найдена; обновите список.");const name=prompt("Имя:",x.name);if(name===null)return;const contact=prompt("Контакт:",x.contact);if(contact===null)return;const platform=prompt("Платформа:",x.platform);if(platform===null)return;const task=prompt("Задача:",x.task);if(task===null)return;await req("/api/leads/edit",{row,name,contact,platform,task});document.querySelector("#refreshLeads")?.click();loadBoard();}
async function delLead(row){if(!confirm(`Физически удалить заявку №${row} из Google Sheets? Это нельзя отменить.`))return;await req("/api/leads/delete",{row});document.querySelector("#refreshLeads")?.click();loadBoard();}
function enhance(){const sec=document.querySelector("#page-leads"),bar=sec?.querySelector(".leads-toolbar");if(bar&&!bar.querySelector("#crmCreate")){const b=document.createElement("button");b.id="crmCreate";b.className="leads-refresh";b.textContent="+ Создать заявку";b.onclick=()=>createLead().catch(e=>alert(e.message));bar.append(b);}sec?.querySelectorAll(".lead-card").forEach(c=>{const row=+c.querySelector(".lead-status")?.dataset.row;if(!row||c.querySelector(".crm-actions"))return;const a=document.createElement("div");a.className="crm-actions";a.innerHTML=`<button data-edit="${row}">Изменить</button><button data-delete="${row}">Удалить</button>`;c.append(a)});}
document.addEventListener("click",e=>{const a=e.target.closest("[data-edit]"),b=e.target.closest("[data-delete]");if(a)editLead(+a.dataset.edit).catch(x=>alert(x.message));if(b)delLead(+b.dataset.delete).catch(x=>alert(x.message));});
const mo=new MutationObserver(enhance);document.addEventListener("DOMContentLoaded",()=>{const section=document.querySelector("#page-leads");if(section)mo.observe(section,{childList:true,subtree:true});enhance()});
window.addEventListener("nexora:page",e=>{if(timer&&e.detail!=="chat"){clearInterval(timer);timer=null;}if(e.detail==="board")loadBoard();if(e.detail==="team")loadTeam();if(e.detail==="chat")loadChat();if(e.detail==="leads")setTimeout(enhance,80);});
})();
