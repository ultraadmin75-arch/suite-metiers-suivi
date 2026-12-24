{
// La page lit : taches.json (la liste), etat.json (branche « etat », écrite par les agents) et les issues GitHub (validations et post-it).
const REPO='ultraadmin75-arch/suite-metiers-suivi',LOCAL=location.hostname==='127.0.0.1',PERIME=90*60;
const U=LOCAL?{etat:'test-etat.json',iss:'test-issues.json'}:{etat:`https://raw.githubusercontent.com/${REPO}/etat/etat.json`,iss:`https://api.github.com/repos/${REPO}/issues?state=all&per_page=100`};
const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const svg=p=>`<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${p}"/></svg>`;
const ST={encours:['En cours','M10 2.8a7.2 7.2 0 1 0 0 14.4a7.2 7.2 0 0 0 0-14.4M10 6v4.2l2.6 1.6'],averifier:['En relecture','M2.5 10S5 5 10 5s7.500 5 7.500 5S15 15 10 15 2.500 10 2.500 10zM10 9v2'],bloque:['Bloqué','M10 5v6M10 14.500v.1'],afaire:['À faire','M10 3a7 7 0 1 0 0 14a7 7 0 0 0 0-14'],valide:['Fini','M4 10.500l4.200 4.500L16 5.500']},SK=Object.keys(ST),OJ=['valide','averifier','encours','bloque','afaire'];
const VUES={apps:'Par app',metiers:'Par métier',socle:'Socle'};
let T=[],A=[],PAR=new Map(),OPT=new Map(),E={},I=[],vue='apps',ouvert=null,f='tout',fiche=null,saisie=null,lu=0,panne=false,issOk=true,y0=0;
const mem=(k,v)=>{try{if(v===undefined)return localStorage.getItem('sm.'+k);localStorage.setItem('sm.'+k,v)}catch(_){}};
const norm=t=>String(t).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const now=()=>Date.now()/1000,pl=(n,m)=>`${n} ${m}${n>1?'s':''}`;
// Une décision humaine s'affiche tout de suite, même avant qu'un agent l'ait enregistrée.
const decision=id=>I.filter(x=>x.id===id&&x.quoi!=='post-it'&&x.n>(E._issues?.n||0)).at(-1);
const etat=id=>{const d=decision(id);if(d)return{...(E[id]||{}),s:d.quoi==='valide'?'valide':'afaire',valide_par:d.qui,note:d.quoi==='valide'?E[id]?.note:'À refaire : '+d.texte};const e=E[id]||{};return e.s==='encours'&&now()-(e.vu||0)>PERIME?{...e,s:'afaire',arret:1}:e};
// Fini = relu par un autre agent. Aucune validation humaine n'est attendue.
const stat=id=>{const e=etat(id);return e.s==='averifier'&&e.relu?'valide':ST[e.s]?e.s:'afaire'};
const quand=t=>{if(!t)return'';const m=Math.round((now()-t)/60);if(m<1)return'à l’instant';if(m<60)return`il y a ${m} min`;if(m<1440)return`il y a ${Math.round(m/60)} h`;return new Date(t*1000).toLocaleDateString('fr-FR',{day:'numeric',month:'long'})};
// Une récupération regroupe plusieurs options : chacune compte.
const poids=t=>t.options?.length||1,nb=l=>l.reduce((s,t)=>s+poids(t),0);
const cpt=l=>{const n={};SK.forEach(k=>n[k]=0);l.forEach(t=>n[stat(t.id)]+=poids(t));return n};
const barre=(l,c='mini')=>{const n=cpt(l);return`<span class="${c}" aria-hidden="true">${OJ.map(k=>n[k]?`<i class="${k}" style="flex:${n[k]}"></i>`:'').join('')}</span>`};
const pill=s=>`<span class="pill ${s}">${svg(ST[s][1])}${ST[s][0]}</span>`;
const appNom=id=>A.find(a=>a.id===id)?.nom||'';
const sousTitre=t=>{const e=etat(t.id),s=stat(t.id);return s==='encours'?`${qui(e.par)} · commencé ${quand(e.debut)}`:s==='averifier'?`Fait par ${qui(e.par)}${relit(t.id)?', relecture en cours par '+qui(relit(t.id).par):', attend sa relecture'}`:s==='bloque'?e.note:s==='valide'?`Fait par ${qui(e.par)}${e.relu?', relu par '+qui(e.relu):''}`:e.note||(e.arret?'Interrompu, sera repris':'')};
// Noms d'équipe affichés : les agents gardent leur préfixe technique (thomas-, ami-).
const EQ=[['thomas-','Tryhard'],['ami-','Rania']],qui=n=>{const e=EQ.find(([p])=>String(n||'').startsWith(p));return e?e[1]+' '+n.slice(e[0].length):n||'?'};
const relit=id=>{const r=E[id]?.relit;return r&&now()-r.vu<PERIME?r:null},auTravail=id=>stat(id)==='encours'?E[id].par:relit(id)?.par;
const lien=t=>t.type==='metier'||t.metier?'Métier':t.type==='socle'?'Socle':appNom(t.app);
const ligne=(t,ou)=>`<button data-o="${t.id}"><span>${esc(t.titre)}<small>${esc([ou?lien(t):'',sousTitre(t)].filter(Boolean).join(' · '))}</small></span>${pill(stat(t.id))}</button>`;
// Les groupes : une carte par app ou par métier, avec toutes ses tâches.
const deApp=a=>T.filter(t=>t.app===a.id);
const vraie=i=>PAR.get(i)||OPT.get(i),deMetier=m=>[m,...m.dep.filter(i=>PAR.get(i).metier).map(i=>PAR.get(i)),...m.office.map(vraie)];
const mots=()=>norm($('#q').value.trim()).split(/\s+/).filter(Boolean);
const va=(txt,m)=>m.every(x=>norm(txt).includes(x));
const passe=(l,m,txt)=>l.some(t=>(f==='tout'||stat(t.id)===f)&&(va(txt,m)||va(txt+' '+t.titre,m)));
const carte=(id,nom,desc,l)=>{const n=cpt(l);return`<button class="card" data-g="${id}"><span class="tx"><b>${esc(nom)}</b><p>${esc(desc)}</p><span class="pd">${n.encours?`<span class="pill encours">${n.encours} en cours</span>`:''}${n.averifier?`<span class="pill averifier">${n.averifier} en relecture</span>`:''}${n.bloque?`<span class="pill bloque">${n.bloque} bloqué${n.bloque>1?'s':''}</span>`:''}<span class="nn">${n.valide} sur ${nb(l)} fini${n.valide>1?'s':''}</span></span>${barre(l)}</span></button>`};
const bloc=(t,h,n)=>`<section class="sec"><h2>${esc(t)}<span>${n}</span></h2>${h}</section>`;
const liste=l=>`<div class="live lt" style="margin-top:0;padding-block:6px">${l.map(t=>ligne(t)).join('')}</div>`;
function groupe(){const a=A.find(a=>a.id===ouvert);if(a)return{nom:a.nom,desc:a.desc,l:deApp(a)};const m=PAR.get(ouvert);return m&&{nom:m.titre,desc:m.desc,l:deMetier(m),m}}
function dessine(){if(!T.length)return;const g=ouvert&&groupe(),L=g?g.l:T,n=cpt(L),m=mots();
 $('#retour').hidden=!g;$('#retour').innerHTML=svg('M12.500 4L6.500 10l6 6')+'Retour';
 $('#titre').textContent=g?g.nom:`${pl(n.valide,'tâche')} finie${n.valide>1?'s':''} sur ${nb(L)}`;
 $('#pc').textContent=g?`${g.desc?g.desc.replace(/\.$/,'')+'. ':''}${n.valide} sur ${nb(L)} fini${n.valide>1?'s':''}`:'';
 $('#jauge').innerHTML=OJ.map(k=>n[k]?`<i class="${k}" style="flex:${n[k]}"></i>`:'').join('');
 $('#vues').hidden=!!g;$('#vues').innerHTML=Object.entries(VUES).map(([k,t])=>`<button data-v="${k}" aria-pressed="${k===vue}">${t}</button>`).join('');
 const c=T.filter(t=>auTravail(t.id)).sort((a,b)=>String(auTravail(a.id)).localeCompare(auTravail(b.id),'fr',{numeric:true})),eq=EQ.map(([p,n])=>[n,new Set(c.map(t=>auTravail(t.id)).filter(x=>x.startsWith(p))).size]);
 const pt=I.filter(x=>x.quoi==='post-it'&&!E._postit?.[x.n]).length;
 const etape=(t,l)=>`<div><b>${cpt(l).valide}<i> / ${nb(l)}</i></b><small>${t}</small>${barre(l)}</div>`,ty=k=>T.filter(t=>t.type===k);
 const finis=p=>T.filter(t=>E[t.id]?.fini&&String(E[t.id].par).startsWith(p)).sort((a,b)=>E[b.id].fini-E[a.id].fini);
 const mur=EQ.map(([p,n],k)=>{const m=c.filter(t=>auTravail(t.id).startsWith(p)),l=finis(p);return`<article class="po n${k}"><h2>${n}</h2><p>${m.length?pl(eq[k][1],'agent')+' au travail':'En pause, reprise au prochain passage automatique'}</p>${m.length?`<h3>En ce moment</h3><ul>${m.map(t=>`<li><button data-o="${t.id}">${esc(t.titre.replace('Fiche détaillée : ','Plan de l’app ').replace('Récupérer : ','Récupération de l’app '))}</button>${stat(t.id)==='encours'?'':' (relecture)'}</li>`).join('')}</ul>`:''}${l.length?`<h3>Vient de finir</h3><ul>${l.slice(0,5).map(t=>`<li><button data-o="${t.id}">${esc(t.titre.replace('Fiche détaillée : ','Plan de l’app ').replace('Récupérer : ','Récupération de l’app '))}</button>, ${quand(E[t.id].fini)}</li>`).join('')}</ul><p>${pl(l.length,'tâche')} faite${l.length>1?'s':''} en tout</p>`:''}</article>`}).join('');
 const nv0=(E._nouvelles||[]).slice(-6).reverse();
 $('#live').innerHTML=g?'':`<div class="et">${etape('Plans des apps',ty('fiche').filter(t=>!t.metier))}${etape('Plans des métiers',ty('fiche').filter(t=>t.metier))}${etape('Socle commun',ty('socle'))}${etape('Options récupérées',ty('recup'))}${etape('Options à développer',ty('option'))}${etape('Métiers prêts',ty('metier'))}</div><div class="mur">${mur}${nv0.length?`<article class="po n2"><h2>Nouvelles</h2><ul>${nv0.map(x=>`<li>${esc(x.texte)} <small>${esc(qui(x.par))}, ${quand(x.le)}</small></li>`).join('')}</ul></article>`:''}</div><p class="bas" style="margin-top:14px"><button class="tc" data-o="general">Laisser un mot aux agents (facultatif)${pt?' · '+pl(pt,'mot')+' en attente':''}</button></p>`;
 const V=g?L:vue==='socle'?T.filter(t=>t.type==='socle'||t.app==='socle-technique'):vue==='metiers'?T.filter(t=>t.type==='metier'):T.filter(t=>!t.metier&&t.type!=='metier'&&t.type!=='socle'&&t.app!=='socle-technique'),nv=cpt(V);
 $('#seg').innerHTML=['tout',...SK].map(k=>`<button data-f="${k}" aria-pressed="${f===k}">${k==='tout'?'Tout':ST[k][0]} <span>${k==='tout'?nb(V):nv[k]}</span></button>`).join('');
 let h='';const garde=l=>l.filter(t=>(f==='tout'||stat(t.id)===f)&&va(t.titre+' '+(g?'':lien(t)),m));
 if(g?.m){const r=garde([g.m,...g.l.filter(t=>t.metier)]);if(r.length)h+=bloc('Assemblage du métier',liste(r),'');for(const i of new Set([...g.m.apps,...g.m.office.map(x=>vraie(x).app)])){const l=garde(g.l.filter(t=>t.app===i));if(l.length)h+=bloc(appNom(i),liste(l),l.length)}
  const s=garde(g.m.demande.map(vraie));if(s.length)h+=bloc('Options en plus, à la demande',liste(s),s.length)}
 else if(g){const l=garde(L);if(l.length)h=`<section class="sec">${liste(l)}</section>`}
 else if(vue==='apps'){const d={};A.filter(a=>a.id!=='socle-technique').forEach(a=>{const l=deApp(a);if(passe(l,m,a.nom+' '+a.desc))(d[a.dom]??=[]).push(carte(a.id,a.nom,a.desc,l))});h=Object.entries(d).map(([k,l])=>bloc(k,`<div class="g">${l.join('')}</div>`,pl(l.length,'app'))).join('')}
 else if(vue==='metiers'){const d={};T.filter(t=>t.type==='metier'&&(f==='tout'||stat(t.id)===f)&&va(t.titre+' '+t.desc+' '+t.apps.map(appNom).join(' '),m)).forEach(t=>(d[t.sec]??=[]).push(carte(t.id,t.titre,t.desc,deMetier(t))));h=Object.entries(d).map(([k,l])=>bloc(k,`<div class="g">${l.join('')}</div>`,pl(l.length,'métier'))).join('')}
 else{const a=garde(V.filter(t=>t.type==='socle')),b=garde(V.filter(t=>t.type!=='socle'));if(a.length)h+=bloc('Construire la base commune',liste(a),a.length);if(b.length)h+=bloc('Compléments techniques',liste(b),b.length)}
 $('#main').innerHTML=h||'<p class="vide">Rien ici pour l’instant.</p>';
 $('#etat').textContent=panne?'Pas de connexion au suivi':lu?`À jour ${quand(lu)}${issOk?'':', post-it non lus'}`:'Connexion…';$('#etat').classList.toggle('err',panne)}
const QUOI={valide:['Valider','Un mot si vous voulez (facultatif)'],refaire:['À refaire','Qu’est-ce qui ne va pas ?'],'post-it':['Post-it','Votre remarque pour les agents']};
function ouvre(){const id=fiche,t=PAR.get(id),gen=id==='general',s=gen?'':stat(id),e=gen?{}:etat(id),P=I.filter(x=>x.id===id&&(x.quoi==='post-it'));
 const dep=gen?[]:[...new Set([...t.dep,...(E[id]?.attend||[])])].map(i=>PAR.get(i)).filter(Boolean),manque=dep.filter(d=>stat(d.id)!=='valide');
 const b=saisie?`<div class="form"><textarea id="txt" aria-label="${QUOI[saisie][1]}" placeholder="${QUOI[saisie][1]}"></textarea><a id="env" target="_blank" rel="noopener">Continuer sur GitHub</a><small style="margin:0">GitHub s’ouvre avec votre message déjà écrit. Appuyez sur le bouton vert « Create » pour l’envoyer. Il sera visible publiquement.</small></div>`:'';
 $('#dlg').innerHTML=`<div class="side"><div class="outils"><div style="flex:1"></div><button class="ic" data-x aria-label="Fermer">${svg('M5 5l10 10M15 5L5 15')}</button></div>
 <small>${gen?'Tout le projet':esc(lien(t))}</small><h2 id="dt">${gen?'Un mot pour les agents':esc(t.titre)}</h2>${gen?'':pill(s)}
 ${!gen&&t.desc?`<p>${esc(t.desc)}</p>`:''}${!gen&&sousTitre(t)?`<p>${esc(sousTitre(t))}</p>`:''}${e.note&&['averifier','valide'].includes(s)?`<p><b>Compte rendu de l’agent :</b> ${esc(e.note)}</p>`:''}
 ${s==='afaire'&&manque.length?`<p>Attend encore ${pl(manque.length,'autre')} tâche${manque.length>1?'s':''}, par exemple « ${esc(manque[0].titre)} ».</p>`:''}
 <div class="act"><button class="p" data-q="post-it">Laisser un mot aux agents</button></div>${b}
 ${P.length?`<h3>Post-it</h3>${P.map(x=>{const d=E._postit?.[x.n];return`<div class="pt${d?' fini':''}">${esc(x.texte)}<small>${esc(x.qui)}${d?` · Traité par ${esc(qui(d.par))} : ${esc(d.note)}`:' · En attente'}</small></div>`}).join('')}`:''}</div>`;
 if(saisie){const a=$('#env'),x=$('#txt'),maj=()=>a.href=`https://github.com/${REPO}/issues/new?title=${encodeURIComponent(`[${id}] ${saisie}`)}&body=${encodeURIComponent(x.value)}`;maj();x.oninput=maj;x.focus()}
 if(!$('#dlg').open)$('#dlg').showModal()}
async function json(u){const r=await fetch(u+(u.includes('?')?'&':'?')+'t='+Math.floor(Date.now()/20000),{cache:'no-store'});if(!r.ok)throw Error(r.status);return r.json()}
async function lireEtat(){try{E=await json(U.etat);lu=now();panne=false}catch(_){panne=true}rafraichir()}
async function lireIssues(){try{let L=[];for(let p=1;p<=5;p++){const x=await json(U.iss+(LOCAL?'':'&page='+p));L.push(...x);if(x.length<100)break}
 I=L.map(x=>{const g=/^\[([a-z0-9-]+)\] (valide|refaire|post-it)$/i.exec(x.title.trim());return g&&!x.pull_request&&['OWNER','COLLABORATOR','MEMBER'].includes(x.author_association)?{n:x.number,id:g[1],quoi:g[2].toLowerCase(),texte:(x.body||'').trim(),qui:x.user.login}:null}).filter(Boolean).sort((a,b)=>a.n-b.n);issOk=true}catch(_){issOk=false}rafraichir()}
const rafraichir=()=>{dessine();if($('#dlg').open&&!saisie)ouvre()};
function aller(id){if(!ouvert&&id)y0=scrollY;ouvert=id;f='tout';$('#q').value='';dessine();scrollTo({top:id?0:y0,behavior:'instant'});try{history.replaceState(null,'',id?'#'+id:location.pathname)}catch(_){}}
document.addEventListener('click',v=>{if(v.target===$('#dlg'))return $('#dlg').close();const b=v.target.closest('button');if(!b)return;const d=b.dataset;
 if(b.id==='home'){y0=0;aller(null)}else if(b.id==='retour')aller(null);else if(d.v){vue=d.v;f='tout';mem('vue',vue);dessine()}else if(d.f){f=d.f;dessine()}
 else if(d.g)aller(d.g);else if(d.o){fiche=d.o;saisie=null;ouvre()}else if('x' in d)$('#dlg').close();else if(d.q){saisie=saisie===d.q?null:d.q;ouvre()}});
$('#dlg').addEventListener('close',()=>{saisie=null;lireIssues()});$('#q').addEventListener('input',dessine);
if(VUES[mem('vue')])vue=mem('vue');
json('taches.json').then(d=>{T=d.taches;A=d.apps;T.forEach(t=>PAR.set(t.id,t));T.forEach(t=>(t.options||[]).forEach((i,k)=>OPT.set(i,{id:t.id,titre:t.noms[k],app:t.app,type:'option',libre:1})));const h=location.hash.slice(1);if(A.some(a=>a.id===h)||PAR.get(h)?.type==='metier')ouvert=h;dessine();lireEtat();lireIssues()}).catch(()=>{$('#titre').textContent='La liste n’a pas pu être chargée. Rechargez la page.'});
setInterval(()=>{if(!document.hidden)lireEtat()},30000);setInterval(()=>{if(!document.hidden)lireIssues()},150000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)lireEtat()});
}
