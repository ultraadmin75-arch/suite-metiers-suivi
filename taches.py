#!/usr/bin/env python3
"""Réservation des tâches. L'état vit sur la branche « etat » de ce dépôt : le premier envoi gagne.

python3 taches.py liste   [--type fiche] [--statut encours]
python3 taches.py actifs PREFIXE [--minutes 40]   combien d'agents de ce compte (thomas-, ami-) travaillent vraiment
python3 taches.py prendre --agent NOM [--type fiche] [--id crm-02] [--fin]   (--fin : commence par la fin de la liste)
python3 taches.py battre  ID --agent NOM          toutes les 30 min environ, sinon la tâche est libérée au bout de 1 h 30
python3 taches.py finir   ID --agent NOM --note "ce qui est fait et où"
python3 taches.py relire  --agent NOM [--id ID]   prend une tâche finie par un AUTRE agent, pour la contrôler
python3 taches.py avis    ID --agent NOM ok|refaire --note "pourquoi"
python3 taches.py bloquer ID --agent NOM --note "pourquoi" [--attend AUTRE-ID]
python3 taches.py liberer ID --agent NOM
python3 taches.py humains                          applique les validations des humains et affiche leurs post-it à traiter
python3 taches.py nouvelle "texte simple" --agent NOM    un post-it d'information pour les humains
python3 taches.py postit-fait NUMERO --agent NOM --note "ce qui a été fait"
python3 taches.py decision ID valide|refaire --par PRENOM   seulement quand un humain l'a demandé
"""
import argparse,json,os,random,re,subprocess,sys,time,urllib.request
ICI=os.path.dirname(os.path.abspath(__file__));BR=os.environ.get('SUIVI_BRANCHE','etat');PERIME=90*60
CLONE=os.environ.get('SUIVI_CLONE') or os.path.join(ICI,'.etat')
def git(*a,ok=True):
    r=subprocess.run(['git','-C',CLONE,*a],capture_output=True,text=True)
    if ok and r.returncode: sys.exit('git '+a[0]+' : '+r.stderr.strip())
    return r
def preparer():
    if os.path.isdir(os.path.join(CLONE,'.git')): return
    url=subprocess.run(['git','-C',ICI,'remote','get-url','origin'],capture_output=True,text=True).stdout.strip()
    os.makedirs(CLONE,exist_ok=True);git('init','-q');git('remote','add','origin',url)
    git('config','user.name','agent');git('config','user.email','agent@users.noreply.github.com')
def lire():
    r=git('fetch','-q','--depth','1','origin',f'+refs/heads/{BR}:refs/remotes/origin/{BR}',ok=False)
    if r.returncode:
        if "couldn't find remote ref" in r.stderr: sys.exit('La branche « etat » n’existe pas encore. Prévenir l’humain.')
        return None
    git('checkout','-q','-f','--detach',f'origin/{BR}')
    return json.load(open(os.path.join(CLONE,'etat.json')))
D=json.load(open(os.path.join(ICI,'taches.json')));T=D['taches'];PAUSE=D.get('pause',[]);PAR={t['id']:t for t in T}
E={}
def st(i):
    e=E.get(i,{});s=e.get('s','afaire')
    return 'afaire' if s=='encours' and time.time()-e.get('vu',0)>PERIME else s
# Une dépendance est satisfaite une fois relue par un autre agent, ou validée par un humain.
def pret(t): return all(E.get(d,{}).get('s')=='valide' or E.get(d,{}).get('relu') for d in t['dep']+E.get(t['id'],{}).get('attend',[]))
# Post-it et validations : des « issues » GitHub. Seules comptent celles des propriétaires et collaborateurs du dépôt.
def issues():
    url=subprocess.run(['git','-C',ICI,'remote','get-url','origin'],capture_output=True,text=True).stdout
    m=re.search(r'([\w-]+/[\w.-]+?)(\.git)?/?\s*$',url);L=[]
    f=os.environ.get('SUIVI_ISSUES')
    if f: L=json.load(open(f))
    else:
        for n in range(1,11):
            r=urllib.request.Request(f'https://api.github.com/repos/{m[1]}/issues?state=all&per_page=100&page={n}',headers={'User-Agent':'suivi'})
            x=json.load(urllib.request.urlopen(r,timeout=30));L+=x
            if len(x)<100: break
    o=[]
    for x in sorted(L,key=lambda x:x['number']):
        g=re.match(r'\[([a-z0-9-]+)\] (valide|refaire|post-it)$',x['title'].strip(),re.I)
        if g and 'pull_request' not in x and x.get('author_association') in('OWNER','COLLABORATOR','MEMBER') and (g[1] in PAR or g[1]=='general'): o.append(dict(n=x['number'],id=g[1],quoi=g[2].lower(),texte=(x.get('body') or '').strip(),qui=x['user']['login']))
    return o
ISS=[]
class Refus(Exception): pass
def libre_relecture(i,agent):
    e=E.get(i,{});r=e.get('relit')
    return e.get('s')=='averifier' and not e.get('relu') and e.get('par')!=agent and (not r or r['par']==agent or time.time()-r['vu']>PERIME)
def mien(i,agent,cle=None):
    if i not in PAR: raise Refus('Tâche inconnue : '+i)
    e=E.get(i,{});q=(e.get('relit') or {}) if cle else e
    if q.get('par')!=agent or (not cle and e.get('s')!='encours'): raise Refus(f'{i} n’est pas à vous (réservée par {q.get("par") or "personne"}). Arrêtez ce travail.')
    return e
def agir(a):
    m=int(time.time());c=a.cmd
    if c=='prendre':
        L=[PAR[a.id]] if a.id and a.id in PAR else [] if a.id else sorted((t for t in T if not a.type or t['type']==a.type),key=lambda t:t['rang'],reverse=a.fin)
        L=[t for t in L if st(t['id'])=='afaire' and pret(t)]
        if PAUSE and L: L=[t for t in L if t['type'] not in PAUSE]
        if PAUSE and not L: raise Refus('Rien à prendre : le codage est en pause, voir docs/decisions.md. Prendre des fiches ou des relectures.')
        if not L: raise Refus('Rien à prendre pour l’instant.')
        t=L[0];v=E.get(t['id'],{});e=dict(s='encours',par=a.agent,debut=m,vu=m)
        for k in('attend','note'):
            if v.get(k): e[k]=v[k]
        E[t['id']]=e;return t['id']
    if c=='relire':
        L=[i for i in([a.id] if a.id else PAR) if libre_relecture(i,a.agent)]
        if not L: raise Refus('Rien à relire pour l’instant.')
        i=min(L,key=lambda i:E[i].get('fini',0));E[i]['relit']=dict(par=a.agent,vu=m);return i
    if c=='humains':
        deja=E.get('_issues',{}).get('n',0);h=[x for x in ISS if x['n']>deja and x['quoi']!='post-it' and x['id'] in PAR]
        for x in h:
            if x['quoi']=='valide': E.setdefault(x['id'],{}).update(s='valide',valide_par=x['qui'],valide_le=m)
            else: E[x['id']]=dict(s='afaire',note='À refaire, demandé par '+x['qui']+' : '+x['texte'])
        if h: E['_issues']=dict(n=max(x['n'] for x in h))
        return f'{len(h)} décision(s) appliquée(s)'
    if c=='nouvelle':
        L=E.setdefault('_nouvelles',[]);L.append(dict(par=a.agent,le=m,texte=a.texte[:400]));del L[:-40];return 'nouvelle affichée'
    if c=='postit-fait':
        if not a.note: raise Refus('Il faut --note.')
        E.setdefault('_postit',{})[str(a.numero)]=dict(par=a.agent,le=m,note=a.note);return 'post-it '+str(a.numero)
    i=a.tache
    if c=='battre':
        if i in E and (E[i].get('relit') or {}).get('par')==a.agent: E[i]['relit']['vu']=m
        else: mien(i,a.agent)['vu']=m
    elif c=='finir':
        e=mien(i,a.agent)
        if not a.note: raise Refus('Il faut --note : ce qui est fait, et où.')
        e.update(s='averifier',fini=m,note=a.note);[e.pop(k,None) for k in('relu','relit','relu_le','relu_note')]
    elif c=='avis':
        e=mien(i,a.agent,'relit')
        if e['s']!='averifier': raise Refus('Cette tâche n’est plus à relire.')
        e.pop('relit')
        if a.choix=='ok':
            e['relu']=a.agent;e['relu_le']=m
            if a.note: e['relu_note']=a.note
        else:
            if not a.note: raise Refus('Il faut --note pour dire quoi refaire.')
            E[i]=dict(s='afaire',note='À refaire : '+a.note,attend=e.get('attend',[]))
    elif c=='bloquer':
        e=mien(i,a.agent)
        if a.attend and (a.attend not in PAR or a.attend==i): raise Refus('Tâche attendue inconnue.')
        if not a.note: raise Refus('Il faut --note.')
        if a.attend: E[i]=dict(s='afaire',note=a.note,attend=sorted(set(e.get('attend',[]))|{a.attend}))
        else: E[i]=dict(s='bloque',par=a.agent,note=a.note,fini=m)
    elif c=='liberer':
        if (E.get(i,{}).get('relit') or {}).get('par')==a.agent: E[i].pop('relit')
        else: mien(i,a.agent);E[i]=dict(s='afaire')
    elif c=='decision':
        if i not in PAR: raise Refus('Tâche inconnue.')
        if a.choix=='valide': E.setdefault(i,{}).update(s='valide',valide_par=a.par,valide_le=m)
        else: E[i]=dict(s='afaire',note='À refaire, demandé par '+a.par+(' : '+a.note if a.note else ''))
    return i
def fin(a):
    if a.cmd=='humains':
        for x in ISS:
            if x['quoi']=='post-it' and str(x['n']) not in E.get('_postit',{}): print(f"post-it {x['n']} sur {x['id']}, de {x['qui']} : {x['texte']}")
def main():
    if D.get('consigne') and len(sys.argv)>1 and sys.argv[1] in('prendre','relire','humains','actifs','finir'): print('\n'+D['consigne']+'\n',file=sys.stderr)
    global E
    p=argparse.ArgumentParser(description=__doc__,formatter_class=argparse.RawDescriptionHelpFormatter);S=p.add_subparsers(dest='cmd',required=True)
    def cmd(n,*pos):
        q=S.add_parser(n)
        for x in pos: q.add_argument(x)
        return q
    q=cmd('liste');q.add_argument('--type');q.add_argument('--statut')
    q=cmd('actifs','prefixe');q.add_argument('--minutes',type=int,default=40)
    q=cmd('prendre');q.add_argument('--agent',required=True);q.add_argument('--type',choices=['socle','fiche','recup','option','metier']);q.add_argument('--id');q.add_argument('--fin',action='store_true')
    q=cmd('relire');q.add_argument('--agent',required=True);q.add_argument('--id')
    for n in('battre','finir','liberer','bloquer'):
        q=cmd(n,'tache');q.add_argument('--agent',required=True);q.add_argument('--note',default='')
        if n=='bloquer': q.add_argument('--attend')
    q=cmd('avis','tache');q.add_argument('choix',choices=['ok','refaire']);q.add_argument('--agent',required=True);q.add_argument('--note',default='')
    q=cmd('decision','tache');q.add_argument('choix',choices=['valide','refaire']);q.add_argument('--par',required=True);q.add_argument('--note',default='')
    q=cmd('nouvelle','texte');q.add_argument('--agent',required=True)
    cmd('humains');q=cmd('postit-fait');q.add_argument('numero',type=int);q.add_argument('--agent',required=True);q.add_argument('--note',default='')
    a=p.parse_args();preparer()
    global ISS
    if a.cmd=='humains':
        try: ISS=issues()
        except Exception as x: sys.exit('Impossible de lire les post-it : '+str(x))
    for essai in range(40):
        E=lire()
        if E is None: time.sleep(random.uniform(1,4));continue
        if a.cmd=='actifs':
            # Un agent coupé par une limite garde sa tâche réservée : sans signe récent, il ne compte plus.
            lim=time.time()-a.minutes*60;n=set()
            for i,e in E.items():
                if i not in PAR: continue
                r=e.get('relit') or {}
                if e.get('s')=='encours' and e.get('vu',0)>lim: n.add(e['par'])
                if r.get('vu',0)>lim: n.add(r['par'])
            n={x for x in n if x.startswith(a.prefixe)}
            print(len(n),*sorted(n));return
        if a.cmd=='liste':
            for t in T:
                s=st(t['id'])
                if (not a.type or t['type']==a.type) and (not a.statut or s==a.statut): print(t['id'],s,'prête' if s=='afaire' and pret(t) else '',E.get(t['id'],{}).get('par',''),'|',t['titre'])
            return
        try: i=agir(a)
        except Refus as x: print(x);sys.exit(2)
        json.dump(E,open(os.path.join(CLONE,'etat.json'),'w'),ensure_ascii=False,indent=0,sort_keys=True)
        git('add','etat.json')
        if git('diff','--cached','--quiet',ok=False).returncode==0: print('OK',i);fin(a);return
        git('commit','-q','-m',f'{a.cmd} {i} {getattr(a,"agent",getattr(a,"par",""))}')
        r=git('push','-q','origin',f'HEAD:refs/heads/{BR}',ok=False)
        if r.returncode==0:
            print('OK',i);fin(a)
            if a.cmd in('prendre','relire'): print(json.dumps(dict(PAR[i],etat=E[i]),ensure_ascii=False,indent=1))
            return
        err=r.stderr
        if re.search(r'error: 403|permission.*denied|access denied|have GitHub access',err,re.I): sys.exit('Écriture refusée par GitHub : prévenir l’humain.\n'+err)
        time.sleep(random.uniform(.2,1.5+essai*.2))
    sys.exit('Le dépôt de suivi ne répond pas. Rien n’a été réservé. '+(err if 'err' in dir() else ''))
main()
