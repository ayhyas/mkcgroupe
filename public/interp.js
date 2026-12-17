class PyErr extends Error{constructor(ln,m){super(m);this.ln=ln}}
const E_=(ln,m)=>new PyErr(ln,m),KW=new Set(['if','elif','else','while','for','def','return','break','pass','in','and','or','not','True','False','None']);
function lex(src){const L=[];src.split('\n').forEach((raw,n)=>{const s=raw.replace(/#.*$/,'').trimEnd();if(!s.trim())return;const ind=s.match(/^ */)[0].length,re=/\s*(?:(\d+\.?\d*)|([A-Za-z_]\w*)|("[^"]*"|'[^']*')|(==|!=|<=|>=|\/\/|\+=|-=|\*=|[-+*\/%<>=(),:\[\]]))/y,tk=[];let p=ind,m;
 while(p<s.length){re.lastIndex=p;m=re.exec(s);if(!m)throw E_(n+1,'unexpected character');p=re.lastIndex;tk.push(m[1]!==undefined?{t:'n',v:+m[1]}:m[2]?{t:'i',v:m[2]}:m[3]?{t:'s',v:m[3].slice(1,-1)}:{t:'o',v:m[4]})}
 L.push({ind,tk,ln:n+1})});return L}
function parse(L){let p=0,tk,i,ln;
 const pk=()=>tk[i],nx=()=>tk[i++],ok=v=>pk()&&pk().t=='o'&&pk().v==v,kw=v=>pk()&&pk().t=='i'&&pk().v==v,need=v=>{if(!ok(v))throw E_(ln,'expected "'+v+'"');i++};
 const or=()=>{let a=and();while(kw('or')){i++;a={k:'lg',o:'or',a,b:and()}}return a},and=()=>{let a=nt();while(kw('and')){i++;a={k:'lg',o:'and',a,b:nt()}}return a},
 nt=()=>{if(kw('not')){i++;return{k:'not',a:nt()}}return cmp()},
 cmp=()=>{let a=add();while(pk()&&pk().t=='o'&&['==','!=','<','>','<=','>='].includes(pk().v)){const o=nx().v;a={k:'bin',o,a,b:add()}}return a},
 add=()=>{let a=mul();while(ok('+')||ok('-')){const o=nx().v;a={k:'bin',o,a,b:mul()}}return a},
 mul=()=>{let a=un();while(ok('*')||ok('/')||ok('//')||ok('%')){const o=nx().v;a={k:'bin',o,a,b:un()}}return a},
 un=()=>{if(ok('-')){i++;return{k:'neg',a:un()}}return post()},
 post=()=>{let a=atom();for(;;){if(ok('(')){i++;const args=[];while(!ok(')')){args.push(or());if(ok(','))i++;else break}need(')');a={k:'call',f:a,args}}else if(ok('[')){i++;const x=or();need(']');a={k:'idx',a,x}}else return a}},
 atom=()=>{const t=nx();if(!t)throw E_(ln,'line ended too early');if(t.t=='n'||t.t=='s')return{k:'lit',v:t.v};
  if(t.t=='i'){if(t.v=='True')return{k:'lit',v:true};if(t.v=='False')return{k:'lit',v:false};if(t.v=='None')return{k:'lit',v:null};if(KW.has(t.v))throw E_(ln,'unexpected "'+t.v+'"');return{k:'name',v:t.v}}
  if(t.v=='('){const e=or();need(')');return e}
  if(t.v=='['){const a=[];while(!ok(']')){a.push(or());if(ok(','))i++;else break}need(']');return{k:'list',a}}
  throw E_(ln,'unexpected "'+t.v+'"')};
 const body=h=>{if(p>=L.length||L[p].ind<=h)throw E_(ln,'expected an indented block (4 spaces)');return block()};
 const block=()=>{const d=L[p].ind,o=[];while(p<L.length&&L[p].ind==d)o.push(stmt());if(p<L.length&&L[p].ind>d)throw E_(L[p].ln,'unexpected indent');return o};
 const done=()=>{if(i<tk.length)throw E_(ln,'invalid syntax')};
 function stmt(){const l=L[p++];tk=l.tk;i=0;ln=l.ln;const n=st(l);n.ln=l.ln;return n}
 function st(l){const f=pk(),k=f.t=='i'?f.v:'';
  if(k=='if'){i++;const c=[],cd=or();need(':');done();c.push([cd,body(l.ind)]);let e=null;
   while(p<L.length&&L[p].ind==l.ind&&L[p].tk[0].t=='i'&&(L[p].tk[0].v=='elif'||L[p].tk[0].v=='else')){const m=L[p++];tk=m.tk;i=1;ln=m.ln;if(m.tk[0].v=='elif'){const cc=or();need(':');done();c.push([cc,body(l.ind)])}else{need(':');done();e=body(l.ind);break}}
   return{k:'if',c,e}}
  if(k=='while'){i++;const c=or();need(':');done();return{k:'while',c,b:body(l.ind)}}
  if(k=='for'){i++;const v=nx();if(!v||v.t!='i')throw E_(ln,'expected a variable name');if(!kw('in'))throw E_(ln,'expected "in"');i++;const it=or();need(':');done();return{k:'for',v:v.v,it,b:body(l.ind)}}
  if(k=='def'){i++;const nm=nx();need('(');const ps=[];while(!ok(')')){ps.push(nx().v);if(ok(','))i++;else break}need(')');need(':');done();return{k:'def',n:nm.v,ps,b:body(l.ind)}}
  if(k=='return'){i++;const v=i<tk.length?or():{k:'lit',v:null};done();return{k:'ret',v}}
  if(k=='break'||k=='pass'){i++;done();return{k:k}}
  const a=or();if(['=','+=','-=','*='].some(ok)){const o=nx().v;if(a.k!='name'&&a.k!='idx')throw E_(ln,'cannot assign here');const v=or();done();return{k:'set',t:a,o,v}}
  done();return{k:'expr',e:a}}
 const out=[];while(p<L.length){if(L[p].ind!=0)throw E_(L[p].ln,'unexpected indent');out.push(stmt())}return out}

let STEPS=0,CUR=0,DEPTH=0;const BRK={};
function op(o,a,b){switch(o){case'+':if(Array.isArray(a)&&Array.isArray(b))return a.concat(b);if(typeof a!=typeof b)throw new Error('cannot add '+typeof a+' and '+typeof b+' (try str())');return a+b;case'-':return a-b;case'*':return a*b;case'/':if(b==0)throw new Error('division by zero');return a/b;case'//':return Math.floor(a/b);case'%':return a%b;case'==':return a===b;case'!=':return a!==b;case'<':return a<b;case'>':return a>b;case'<=':return a<=b;case'>=':return a>=b}}
function* blk(S,E){for(const s of S){const r=yield* st(s,E);if(r)return r}}
function* st(s,E){CUR=s.ln;if(++STEPS>20000)throw new Error('Too many steps: is there an infinite loop?');
 switch(s.k){
 case'expr':yield* ev(s.e,E);return;
 case'pass':return;case'break':return BRK;case'ret':return{ret:yield* ev(s.v,E)};
 case'set':{let v=yield* ev(s.v,E);if(s.o!='=')v=op(s.o[0],yield* ev(s.t,E),v);
  if(s.t.k=='name'){if(STATS_NAMES.has(s.t.v))setStat(s.t.v,v);else E.l[s.t.v]=v}else{const a=yield* ev(s.t.a,E),x=yield* ev(s.t.x,E);a[x]=v}return}
 case'if':for(const[c,b]of s.c)if(yield* ev(c,E))return yield* blk(b,E);if(s.e)return yield* blk(s.e,E);return;
 case'while':while(yield* ev(s.c,E)){const r=yield* blk(s.b,E);if(r===BRK)break;if(r)return r}return;
 case'for':{const it=yield* ev(s.it,E);for(const v of(typeof it=='string'?[...it]:it)){E.l[s.v]=v;const r=yield* blk(s.b,E);if(r===BRK)break;if(r)return r}return}
 case'def':E.l[s.n]={def:s};return}}
function look(n,E){const v=n.v;if(STATS_NAMES.has(v))return getStat(v);if(v in E.l)return E.l[v];if(v in E.g)return E.g[v];if(v in API)return API[v];throw new Error('name "'+v+'" is not defined (check spelling)')}
function* ev(n,E){switch(n.k){
 case'lit':return n.v;case'name':return look(n,E);
 case'list':{const o=[];for(const x of n.a)o.push(yield* ev(x,E));return o}
 case'idx':{const a=yield* ev(n.a,E),x=yield* ev(n.x,E);return a[x<0?a.length+x:x]}
 case'neg':return-(yield* ev(n.a,E));case'not':return!(yield* ev(n.a,E));
 case'lg':{const a=yield* ev(n.a,E);return n.o=='or'?(a||(yield* ev(n.b,E))):(a&&(yield* ev(n.b,E)))}
 case'bin':{const a=yield* ev(n.a,E),b=yield* ev(n.b,E);return op(n.o,a,b)}
 case'call':{const f=yield* ev(n.f,E),args=[];for(const a of n.args)args.push(yield* ev(a,E));
  if(typeof f=='function'){let r=f(...args);if(r&&typeof r.next=='function')r=yield* r;return r===undefined?null:r}
  if(f&&f.def){const d=f.def;if(args.length!=d.ps.length)throw new Error(d.n+'() needs '+d.ps.length+' argument(s)');if(++DEPTH>100)throw new Error('Function calls itself too deeply');
   const l={};d.ps.forEach((p,i)=>l[p]=args[i]);const r=yield* blk(d.b,{l,g:E.g});DEPTH--;return r&&r.ret!==undefined?r.ret:null}
  throw new Error('this is not a function')}}}

