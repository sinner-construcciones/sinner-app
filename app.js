
/* La conexión se lee de config.js (window.SINNER_CONFIG). Ahí va SOLO la clave publicable;
   la clave secreta (service_role / sb_secret) nunca va en la app. */
const SUPABASE_URL = (window.SINNER_CONFIG&&window.SINNER_CONFIG.url)||"PEGAR";
const SUPABASE_KEY = (window.SINNER_CONFIG&&window.SINNER_CONFIG.publishableKey)||"PEGAR";
if(/sb_secret_|service_role/.test(SUPABASE_KEY))throw new Error("Clave secreta detectada en config.js: no se usa en la app.");

/* ---------- estado ---------- */
const CAJAS = ["General","Federico","Numa","Lucas","Nico","Tamara"];
const SIN_OBRA = [
  {id:"_empresa", nombre:"Empresa / Galpón"},
  {id:"_oficina", nombre:"Gastos de oficina"},
  {id:"_sueldos", nombre:"Sueldos fijos"},
  {id:"_jornales", nombre:"Sueldos de obra (jornaleros)"},
  {id:"_federico", nombre:"Personal Federico"},
  {id:"_numa", nombre:"Retiros Numa"},
  {id:"_suelo", nombre:"Movimiento de Suelo"},
  {id:"_inmo", nombre:"Desarrollo Inmobiliario"},
  {id:"_mkt", nombre:"Marketing"}
];
const CATEGORIAS = ["Pago recibido","Comisiones bancarias","Materiales","Pagos","Herramientas y equipos","Combustible","Gastos de empresa","Gastos de empleados","Adelantos de empleados","Sueldos","Sueldos fijos","Gastos de oficina","Alquiler oficina","Tarjeta de crédito","A cobrar","Comida empleados","Vivienda empleados","Viáticos","Mantenimiento vehículos","Personal Federico","Retiros Numa","Varios"];
const MOTIVOS = ["Lluvia / clima","Demora del hierro","Falta de material","Falta de personal","Espera de definiciones del cliente","Feriado","Problema de equipo","Otro"];
const DEF_CFG = {cuentas:{Numa:["Mercado Pago"],Federico:["Banco Nación"]},tarjetas:["Bancor Federico"],cotizacion:0, costoJornal:100000, precioJornal:0, listaPrecios:`Concrehaus Nro. 40 (sep 2026) – precios NETOS en U$S sin IVA, camión completo puesto en Córdoba. Ancho útil del panel 1,20 m.
Paneles EPS (U$S/m²): PCE 04 9,07 · PCE 06 10,53 · PCE 08 11,84 · PCE 10 13,17 · PCE 12 14,80 · PCE 14 16,28 · PCE 16 17,90 · PCE 18 19,97
Mallas (U$S/unidad): MPC 15 plana 22,5x123 1,18 · MPC 30 plana 30x123 1,69 · MAC 15 angular 18,5x18,5x123 2,11 · MAC 30 angular 30x30x123 3,06 · MUC 08/12 "U" 2,36 · MUC 14/18 "U" 2,64 · MEC 2401 entera 124x240 9,86`, precios:{hormigon:180000, bombaFija:780000, bombaM3:21000, macrofibra:63000}, rend:{pared:10, revoque:12, platea:16}, cajasDesde:"2026-11-01", saldosIniciales:{Lucas:97469.07}, ultimoRecibo:2};
const S = {movs:[], cierres:[], obras:[], jorn:[], bit:[], pres:[], inv:[], emp:[], liqs:[], cli:[], prov:[], imp:undefined, owner:false, importing:null, auth:"loading", rol:null, perfil:null, authMsg:"", cfg:structuredClone(DEF_CFG), cfgVer:false, loaded:{m:0,o:0,j:0,b:0}, uid:null, filt:{caja:"Todas", mes:hoy().slice(0,7)}, err:null, stale:false};
let db=null, dict=null, dl=true, sb=null;

/* ---------- utilidades ---------- */
function hoy(){const d=new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")}
const $ = s=>document.querySelector(s);
const esc = s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt = n=>"$ "+Math.round(+n||0).toLocaleString("es-AR");
const fmtU = n=>"US$ "+(Math.round((+n||0)*100)/100).toLocaleString("es-AR");
const fdate = s=>{if(!s)return"";const[y,m,d]=s.split("-");return d+"/"+m+"/"+y.slice(2)};
const DIAS=["Dom","Lun","Mar","Mié","Jue","Vie","Sáb"];
const MESES=["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
const dlabel = s=>{const d=new Date(s+"T12:00");return DIAS[d.getDay()]+" "+d.getDate()+" de "+MESES[d.getMonth()]};
const mlabel = s=>{const[y,m]=s.split("-");return MESES[+m-1]+" "+y};
const num = v=>{if(typeof v==="number")return v;const t=String(v||"").trim().replace(/\$/g,"").replace(/\s/g,"");if(!t)return 0;
  const c=t.includes(",")?t.replace(/\./g,"").replace(",","."):(/^\d{1,3}(\.\d{3})+$/.test(t)?t.replace(/\./g,""):t);return parseFloat(c)||0};
const UNIDADES={cons:["🏗️","Sinner Construcciones","sec-inicio"],suelo:["🚜","Sinner Movimiento de Suelo","ms"],inmo:["🏘️","Sinner Desarrollo Inmobiliario","pronto"],mkt:["📣","Sinner Marketing","pronto"]};
const unidadDe=m=>m.obra==="_suelo"?"suelo":m.obra==="_inmo"?"inmo":m.obra==="_mkt"?"mkt":"cons";
const IVAS=[[0,"Sin IVA"],[21,"IVA 21%"],[10.5,"IVA 10,5%"]];
const duenosMS=()=>S.cfg.duenosMaquinas&&S.cfg.duenosMaquinas.length?S.cfg.duenosMaquinas:["Marcelo","Máximo"];
const EST_MS=[["espera","Esperando","p-warn"],["aprobado","Aprobado","p-good"],["rechazado","No aprobado","p-mut"]];
const pillMS=e=>{const x=EST_MS.find(y=>y[0]===(e||"espera"))||EST_MS[0];return `<span class="pill ${x[2]}">${x[1]}</span>`};
const jorObra = j=>j.obra==="_garantia"?(j.obraTexto||"Obra no cargada"):obraNombre(j.obra);
const obraNombre = id=>(S.obras.find(o=>o.id===id)||SIN_OBRA.find(o=>o.id===id)||{nombre:id?"(obra borrada)":"Sin obra"}).nombre;
const obrasActivas = ()=>S.obras.filter(o=>o.estado!=="Terminada");
const sortObras = arr=>[...arr].sort((a,b)=>(a.estado==="Terminada")-(b.estado==="Terminada")||a.nombre.localeCompare(b.nombre));
function toast(t){const e=$("#toast");e.textContent=t;e.style.display="block";clearTimeout(toast.t);toast.t=setTimeout(()=>e.style.display="none",2200)}

/* ---------- cálculos ---------- */
/* pesos y dólares: movimientos con moneda "USD" mueven dólares; "cambio" saca dólares y mete pesos */
const esUsd=m=>m.moneda==="USD";
/* cuentas dentro de la caja (Federico: Banco Nación): el total no cambia al moverla entre cuentas.
   Numa es caja general: efectivo y Mercado Pago juntos en un solo saldo (03/12). Lo ya cargado con "Mercado Pago" queda como dato. */
const CAJAS_GENERALES=["Numa","Federico"]; /* Federico igual que Numa desde 22/12 (Tami): solo pesos y dólares, sin cuentas */
const cuentasDe=c=>CAJAS_GENERALES.includes(c)?[]:((S.cfg.cuentas||DEF_CFG.cuentas)[c]||[]);
function efectoCuentas(m,c){const o={},v=+m.monto||0;const add=(k,x)=>{k=k||"Efectivo";o[k]=(o[k]||0)+x};
  if(m.tipo==="mover"){if(m.caja===c){add(m.cuentaDe,-v);add(m.cuentaA,v)}return o}
  if(esUsd(m)||m.pago==="tarjeta")return o;
  if(m.tipo==="pase"){if(m.caja===c)add(m.cuenta,-v);if(m.cajaDestino===c)add(m.cuentaDest,v);return o}
  if(m.caja!==c)return o;
  if(m.tipo==="cambio"){add(m.cuenta,v);return o}
  add(m.cuenta,m.tipo==="ingreso"?v:-v);return o}
/* "BANCOR", "Bancor" y "bancor " son la misma cuenta: se comparan sin mayúsculas, acentos ni espacios */
const ctaKey=k=>norm(k).replace(/\s+/g,"");
function saldosCuentas(c,hasta){const I=inicioCaja(c);const o={Efectivo:I.ars},nom={efectivo:"Efectivo"};for(const k of cuentasDe(c)){const kk=nom[ctaKey(k)]||(nom[ctaKey(k)]=k);o[kk]=o[kk]||0}
  for(const m of S.movs){const f=m.fecha||"";if(I.desde&&f<I.desde)continue;if(hasta&&f>hasta)continue;for(const [k,x] of Object.entries(efectoCuentas(m,c))){const kk=nom[ctaKey(k)]||(nom[ctaKey(k)]=k);o[kk]=(o[kk]||0)+x}}
  return o}
function efecto(m,c){const v=+m.monto||0,u=+m.usd||0;
  if(m.tipo==="mover")return [0,0];
  if(m.pago==="tarjeta")return [0,0];
  if(m.tipo==="pagoTarjeta")return m.caja===c?[-v,0]:[0,0];
  if(m.tipo==="pase"){const sg=(m.cajaDestino===c?1:0)-(m.caja===c?1:0);return esUsd(m)?[0,sg*u]:[sg*v,0]}
  if(m.caja!==c)return [0,0];
  if(m.tipo==="cambio")return [v,-u];
  const sg=m.tipo==="ingreso"?1:-1;return esUsd(m)?[0,sg*u]:[sg*v,0]}
function inicioCaja(c){const I=(S.cfg.inicioCajas||{})[c];if(I&&I.fecha)return {desde:I.fecha,ars:+I.ars||0,usd:+I.usd||0};
  return {desde:S.cfg.cajasDesde||"",ars:+((S.cfg.saldosIniciales||{})[c])||0,usd:0}}
function saldos(c,hasta){const I=inicioCaja(c);let a=I.ars,u=I.usd;
  for(const m of S.movs){const f=m.fecha||"";if(I.desde&&f<I.desde)continue;if(hasta&&f>hasta)continue;const [x,y]=efecto(m,c);a+=x;u+=y}
  return {ars:a,usd:Math.round(u*100)/100}}
function saldoCaja(c){return saldos(c).ars}
function saldoUsd(c){return saldos(c).usd}
/* valor en pesos de un dólar para los números de obra: el último cambio real (cueva) de esa caja, si no de cualquiera */
function ultimoCambio(caja,fecha){const L=S.movs.filter(m=>m.tipo==="cambio"&&+m.usd&&(!fecha||(m.fecha||"")<=fecha)).sort((a,b)=>(b.fecha||"").localeCompare(a.fecha||"")||(b.creado||0)-(a.creado||0));
  const x=L.find(m=>m.caja===caja)||L[0];return x?{cot:+m2(x.monto/x.usd),fecha:x.fecha,caja:x.caja}:null}
const m2=n=>Math.round(n*100)/100;
/* un gasto en dólares vale, para la obra, lo que dio el último cambio real anterior (si no hay, lo que se guardó al cargarlo) */
function valorPesos(m){if(!esUsd(m))return +m.monto||0;const r=ultimoCambio(m.caja,m.fecha)||ultimoCambio(m.caja);return r?m2((+m.usd||0)*r.cot):(+m.monto||0)}
/* mano de obra por obra, con lo pagado de verdad:
   · semanas con planilla de sueldos: lo que se pagó a cada persona (pagado + adelantos) en la obra que tiene asignada;
     los sueldos fijos con obra (ej. encargado) también van a esa obra; las filas sin obra se reparten según los jornales cargados esa semana
   · movimientos de la obra con categoría Sueldos / Adelantos
   · días sin planilla: jornales × costo del jornal (queda marcado como ESTIMADO) */
const esMovMO=m=>m.tipo==="egreso"&&/^sueldos|adelanto/i.test(m.categoria||"");
const pagoFila=f=>f.pagado!=null&&f.pagado!==""?(+f.pagado||0)+(+f.adelanto||0):(+f.total||0);
function manoObraDet(id){
  const sem=S.liqs.filter(l=>(l.filas||[]).length&&l.desde&&l.hasta);
  const enSem=f=>sem.some(l=>f>=l.desde&&f<=l.hasta);
  const out=[];
  for(const l of sem){const per=[];let sin=0;
    for(const f of l.filas||[]){const v=pagoFila(f);if(!v)continue;
      if(f.obra===id)per.push({nombre:f.nombre+(f.tipo==="fijo"?" (sueldo fijo)":""),monto:v});
      else if(!f.obra&&f.tipo!=="fijo")sin+=v}
    if(sin){const jw=S.jorn.filter(x=>x.fecha>=l.desde&&x.fecha<=l.hasta),tot=jw.reduce((a,x)=>a+(+x.cantidad||0),0),mio=jw.filter(x=>x.obra===id).reduce((a,x)=>a+(+x.cantidad||0),0);
      if(tot&&mio)per.push({nombre:`Sin obra en la planilla, repartido por jornales (${fmtN(mio)} de ${fmtN(tot)})`,monto:sin*mio/tot})}
    if(per.length)out.push({desde:l.desde,hasta:l.hasta,tipo:"real",per,monto:per.reduce((a,x)=>a+x.monto,0)})}
  const est={};for(const x of S.jorn){if(x.obra!==id||enSem(x.fecha||""))continue;const sab=finSemana(x.fecha);
    const e=est[sab]||(est[sab]={desde:addDias(iniSemana(sab),1),hasta:sab,tipo:"estimado",cant:0,monto:0,cu:new Set()});
    e.cant+=+x.cantidad||0;e.monto+=(+x.cantidad||0)*(+x.costoUnit||S.cfg.costoJornal);e.cu.add(Math.round(+x.costoUnit||S.cfg.costoJornal))}
  for(const e of Object.values(est))out.push({...e,per:[{nombre:`${fmtN(e.cant)} jornales × ${[...e.cu].map(fmt).join(" / ")} (sin planilla de sueldos)`,monto:e.monto}]});
  const mv=S.movs.filter(m=>m.obra===id&&esMovMO(m));
  if(mv.length)out.push({desde:"",hasta:"",tipo:"mov",per:mv.map(m=>({nombre:`${fdate(m.fecha)} · ${m.detalle||m.categoria} (caja ${m.caja})`,monto:valorPesos(m)})),monto:mv.reduce((a,m)=>a+valorPesos(m),0)});
  out.sort((a,b)=>(b.hasta||"9").localeCompare(a.hasta||"9"));
  const real=out.filter(x=>x.tipo!=="estimado").reduce((a,x)=>a+x.monto,0),estim=out.filter(x=>x.tipo==="estimado").reduce((a,x)=>a+x.monto,0);
  return {total:real+estim,real,estim,semanas:out}}
function costoManoObra(id){return manoObraDet(id).total}
/* ---------- bitácora de varios días ----------
   Un registro puede cubrir un período: fecha = desde, hasta = último día, dias = los días en que se trabajó.
   Si un día del período tiene además su propio registro, vale el propio. Los domingos solo cuentan si están en dias. */
const bitHasta=b=>b.hasta&&b.hasta>b.fecha?b.hasta:b.fecha;
/* días que no son hábiles en una obra: domingo, y también el sábado si la obra tiene sinSabado (trabaja de lunes a viernes) */
const sinSab=obra=>!!(S.obras.find(o=>o.id===obra)||{}).sinSabado;
const sabLibre=(obra,f)=>dt(f).getDay()===6&&sinSab(obra);
const diaLibre=(obra,f)=>dt(f).getDay()===0||sabLibre(obra,f);
const bitVarios=b=>bitHasta(b)>b.fecha;
const rangoDias=(d,h)=>{const L=[];for(let f=d;f<=h&&L.length<400;f=addDias(f,1))L.push(f);return L};
/* estado de un registro en un día puntual: si / parcial / no, o "" si no lo cubre */
function bitT(b,f){if(!bitVarios(b))return b.fecha===f?b.trabajo:"";
  if(f<b.fecha||f>b.hasta)return "";
  const on=b.dias?b.dias.includes(f):!diaLibre(b.obra,f);
  if(on&&b.trabajo!=="no")return b.trabajo;return diaLibre(b.obra,f)?"":"no"}
const bitEn=(obra,f)=>S.bit.find(b=>b.obra===obra&&!bitVarios(b)&&b.fecha===f)||S.bit.find(b=>b.obra===obra&&bitVarios(b)&&bitT(b,f));
/* {fecha:[{b,t}]} de una obra */
function bitPorDia(obra){const L=S.bit.filter(b=>b.obra===obra&&b.fecha),M={};
  L.filter(b=>!bitVarios(b)).forEach(b=>(M[b.fecha]=M[b.fecha]||[]).push({b,t:b.trabajo}));
  const propios=new Set(Object.keys(M));
  L.filter(bitVarios).forEach(b=>rangoDias(b.fecha,b.hasta).forEach(f=>{const t=!propios.has(f)&&bitT(b,f);if(t)(M[f]=M[f]||[]).push({b,t})}));
  return M}
const bitEst=L=>!L||!L.length?"sin":L.some(x=>x.t==="si")?"si":L.some(x=>x.t==="parcial")?"parcial":"no";
const bitFechaTxt=b=>bitVarios(b)?`${fdate(b.fecha).slice(0,b.fecha.slice(0,4)===b.hasta.slice(0,4)?5:8)} al ${fdate(b.hasta)}`:fdate(b.fecha);
const bitNoTrab=b=>bitVarios(b)&&b.trabajo!=="no"?rangoDias(b.fecha,b.hasta).filter(f=>bitT(b,f)==="no"):[];
function resObra(id){
  const m=S.movs.filter(x=>x.obra===id&&x.tipo!=="pase");
  const cobros=m.filter(x=>x.tipo==="ingreso").reduce((a,x)=>a+valorPesos(x),0);
  const cobrosU=m.filter(x=>x.tipo==="ingreso").reduce((a,x)=>a+(+x.usd||+x.usdRef||0),0);
  const gastos=m.filter(x=>x.tipo==="egreso"&&!esMovMO(x)).reduce((a,x)=>a+valorPesos(x),0);
  const j=S.jorn.filter(x=>x.obra===id);
  const cantJ=j.reduce((a,x)=>a+(+x.cantidad||0),0);
  const costoJ=costoManoObra(id);
  const jg=j.filter(x=>x.garantia),cantG=jg.reduce((a,x)=>a+(+x.cantidad||0),0),costoG=Math.min(costoJ,jg.reduce((a,x)=>a+(+x.cantidad||0)*(+x.costoUnit||S.cfg.costoJornal),0));
  const bt=Object.values(bitPorDia(id)).flatMap(L=>L.some(x=>bitVarios(x.b))?[bitEst(L)]:L.map(x=>x.t));
  return {cobros,cobrosU,gastos,cantJ,costoJ,cantG,costoG,res:cobros-gastos-costoJ,
    trab:bt.filter(t=>t==="si").length,parc:bt.filter(t=>t==="parcial").length,perd:bt.filter(t=>t==="no").length}
}

/* lo cobrado separado: lo que entró en dólares, lo que entró en pesos y el total en pesos con todo sumado (pedido de Tami 29/12) */
function cobroDet(id){const L=S.movs.filter(m=>m.obra===id&&m.tipo==="ingreso"),D=L.filter(m=>+m.usd),P=L.filter(m=>!+m.usd),t=A=>A.reduce((a,m)=>a+valorPesos(m),0);
  const usd=D.reduce((a,m)=>a+(+m.usd),0),usdP=t(D);
  return {n:L.length,nD:D.length,nP:P.length,usd,usdP,cot:usd?Math.round(usdP/usd):0,ars:t(P),ref:P.reduce((a,m)=>a+(+m.usdRef||0),0),sin:P.filter(m=>!+m.usdRef),total:usdP+t(P)}}
const cobroTxt=c=>[c.nD?fmtU(m2(c.usd)):"",c.nP?fmt(c.ars):""].filter(Boolean).join(" + ");
/* dólares de un cobro: los que entraron en dólares o lo que el cliente nos reconoce (usdRef) */
const usdCobro=m=>+m.usd||+m.usdRef||0;
/* saldo del contrato en dólares; los pesos se estiman al blue de hoy */
/* extras: lo que se cotiza aparte de la cotización inicial (en los datos se llaman "adicionales"). ap = aprobados, pe = a confirmar */
function extrasDe(o){const L=o.adicionales||[],sum=(e,m)=>L.filter(a=>a.estado===e&&(a.moneda==="USD"?"USD":"ARS")===m).reduce((x,a)=>x+(+a.monto||0),0);
  const txt=e=>[[sum(e,"USD"),fmtU],[sum(e,"ARS"),fmt]].filter(x=>x[0]).map(([n,f])=>f(n)).join(" + "),nn=e=>L.filter(a=>a.estado===e).length;
  return {nAp:nn("aprobado"),nPe:nn("presupuestado"),ap:txt("aprobado"),pe:txt("presupuestado")}}
/* adicionales aprobados de la obra (suman al contrato) */
function adicDe(o){const L=o.adicionales||[],A=L.filter(a=>a.estado==="aprobado");
  return {L,n:A.length,usd:A.filter(a=>a.moneda==="USD").reduce((s2,a)=>s2+(+a.monto||0),0),ars:A.filter(a=>a.moneda!=="USD").reduce((s2,a)=>s2+(+a.monto||0),0)}}
const esContratoArs=o=>o.contratoMoneda==="ARS";
const sd_pctTxt=(u,c)=>c?(u>c?"cobrado de más: "+fmt(u-c):""):"";
const contratoTxt=o=>(esContratoArs(o)?fmt:fmtU)(+o.contratoUsd||0);
function saldoObra(o,r){const ad=adicDe(o);if(!o.contratoUsd&&!ad.usd&&!ad.ars)return null;const cIni=+o.contratoUsd||0,blue=num(S.cfg.cotizacion);
  if(esContratoArs(o)){/* contrato en pesos: todo cobro de la obra cuenta en pesos */
    const c=cIni+ad.ars,u=r.cobros,falta=Math.max(0,c-u);
    return {ars:true,f:fmt,fo:fmtU,cIni,c,otro:ad.usd,faltaOtro:ad.usd,otroLbl:"dólares",adUsd:ad.usd,adArs:ad.ars,adN:ad.n,u,falta,pct:c?Math.min(100,Math.round(u/c*100)):0,blue:0,faltaArs:0,sinU:[],sinUArs:0,cobradoNota:sd_pctTxt(u,c)}}
  const c=cIni+ad.usd,u=r.cobrosU,falta=Math.max(0,c-u);
  const sinU=S.movs.filter(m=>m.obra===o.id&&m.tipo==="ingreso"&&!usdCobro(m)),sinUArs=sinU.reduce((a,m)=>a+valorPesos(m),0);
  /* los cobros en pesos sin dólares asignados se descuentan de los adicionales en pesos */
  const aplicArs=Math.min(sinUArs,ad.ars),faltaPesos=Math.max(0,ad.ars-sinUArs),sinUResto=sinUArs-aplicArs;
  return {ars:false,f:fmtU,fo:fmt,cIni,c,otro:ad.ars,faltaOtro:faltaPesos,otroLbl:"pesos",adUsd:ad.usd,adArs:ad.ars,adN:ad.n,u,falta,pct:c?Math.min(100,Math.round(u/c*100)):(ad.ars?Math.min(100,Math.round(aplicArs/ad.ars*100)):0),blue,faltaArs:blue?falta*blue:0,sinU:sinUResto>0?sinU:[],sinUArs:sinUResto,aplicArs,faltaPesos,cobradoNota:fmt(r.cobros-sinUResto)}}
const aUsd=n=>{const b=num(S.cfg.cotizacion);return b?"≈ "+fmtU(Math.round(n/b)):""};

/* ---------- navegación ---------- */
const VERSION="29/12 15:12";
const VIEWS=["tarjetas","usd","fede","portada","inicio","cierre","empresa","sueldos","legajo","clientes","cliente","proveedores","proveedor","contactos","archivos","caja","jornales","bitacora","obras","presupuestos","buscar","encargados","proyeccion","agenda","sec-inicio","sec-dinero","sec-obras","sec-personal","sec-empresa","sec-admin","ms","msd","general","pronto","stock","posibles","posible","fijos","planilla","seguridad","informes"];
const VIEWS_ENC=["portada","inicio","caja","cierre","jornales","bitacora","agenda","stock"];
/* "bitacora" = tercerizado: solo carga la bitácora (con fotos) de sus obras y usa la agenda. Para el resto de la app cuenta como encargado */
const esBit=()=>S.rol==="bitacora";
const isEnc=()=>S.rol==="encargado"||esBit();
const VIEWS_BIT=["bitacora","agenda"];
/* Tami (usuario tami) es la única que hace copias, importa archivos, maneja usuarios y cambia los ajustes */
const esCreadora=()=>S.rol==="admin"&&!!S.perfil&&S.perfil.usuario==="tami";
function soloTami(){if(esCreadora())return true;toast("Esto lo maneja solo Tami");return false}
const puedePos=()=>!isEnc()||!!(S.perfil&&S.perfil.ver_posibles);
/* algunos encargados (por ahora Lucas) arman presupuestos: ven los suyos y los de posibles clientes */
const puedePres=()=>!isEnc()||!!(S.perfil&&S.perfil.ver_presupuestos);
function cur(){const h=location.hash.slice(1);if(esBit())return VIEWS_BIT.includes(h)?h:"bitacora";const ok=isEnc()?[...VIEWS_ENC,...(puedeSue()?["planilla"]:[]),...(puedePos()?["posibles","posible"]:[]),...(puedePres()?["presupuestos"]:[])]:VIEWS;return ok.includes(h)?h:"portada"}
document.querySelectorAll("#tabs button").forEach(b=>b.addEventListener("click",()=>{location.hash=b.dataset.v}));
addEventListener("hashchange",render);
$("#blueBtn").addEventListener("click",()=>openCfg());
$("#srchBtn").addEventListener("click",()=>{location.hash="buscar"});

function render(){
  if(S.auth!=="in"){
    document.body.classList.remove("conMenu","obraView");pintarObraBar();    $("#tabs").style.display="none";$("#menuBtn").style.display="none";cerrarMenu();$("#blueBtn").style.display="none";$("#srchBtn").style.display="none";$("#outBtn").style.display=S.auth==="pending"?"":"none";$("#novBtn").style.display="none";
    $("#view").innerHTML=vLogin();bindLogin();return}
  const enc=isEnc();
  document.body.classList.add("conMenu");pintarMenu();
  $("#tabs").style.display="";$("#menuBtn").style.display="";$("#outBtn").style.display="";$("#srchBtn").style.display=enc?"none":"";$("#blueBtn").style.display=enc||!esCreadora()?"none":"";pintarNov();
  document.querySelectorAll("#tabs button").forEach(b=>{b.style.display=esBit()?(VIEWS_BIT.includes(b.dataset.v)?"":"none"):b.dataset.v==="agenda"||(enc&&!VIEWS_ENC.includes(b.dataset.v))?"none":"";if(b.dataset.v==="caja")b.textContent=enc?"Gastos":"Caja"});
  $("#tabs").style.gridTemplateColumns=`repeat(${esBit()?2:enc?4:7},1fr)`;
  if(!enc&&unidadActual()!=="cons")$("#tabs").style.display="none";
  const v=cur();
  document.querySelectorAll("#tabs button").forEach(b=>{if(b.dataset.v===v)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current")});
  $("#blueBtn").textContent = "Ajustes";
  pintarHoy();
  $("#blueBtn").title = S.blue? `Dólar blue automático · compra ${fmt(S.blue.compra)} · venta ${fmt(S.blue.venta)} · actualizado ${S.blue.hora}` : "";
  const el=$("#view");
  let top="";
  if(!db||S.err) top=`<div class="banner">${esc(S.err||"Conectando con la base de datos…")}</div>`;
  else if(S.stale) top=`<div class="banner">Todavía no se pudo traer la información. Revisá la conexión; lo que ves puede estar desactualizado.</div>`;
  const sc=!enc&&!v.startsWith("sec-")?seccionDe(v):null;
  if(sc)top+=`<button class="btn sm" data-secback="${sc}" style="margin-bottom:6px;width:auto;align-self:flex-start;justify-self:start">‹ ${esc(SECC[sc][1])}</button>`;
  el.innerHTML = top + ({informes:vInformes,archivos:vArchivos,tarjetas:vTarjetas,fijos:vFijos,planilla:vPlanilla,usd:vUsd,fede:vFede,cierre:vCierre,portada:vPortada,inicio:enc?vInicioEnc:vInicio,caja:vCaja,jornales:vJornales,bitacora:vBitacora,obras:vObras,presupuestos:vPresupuestos,buscar:vBuscar,"sec-inicio":()=>vSeccion("inicio"),"sec-dinero":()=>vSeccion("dinero"),"sec-obras":()=>vSeccion("obras"),"sec-personal":()=>vSeccion("personal"),"sec-empresa":()=>vSeccion("empresa"),"sec-admin":()=>vSeccion("admin"),ms:vMS,msd:vMSD,general:vGeneral,pronto:vPronto,stock:vStock,seguridad:vSeguridad,encargados:vEncargados,proyeccion:vProyeccion,agenda:vAgenda,empresa:vEmpresa,sueldos:vSueldos,legajo:vLegajo,posibles:vPosibles,posible:vPosible,clientes:vClientes,cliente:vCliente,proveedores:vProveedores,proveedor:vProveedor,contactos:vContactos}[v])();
  bindView(v);pintarObraBar();
  $("main").scrollTop = render.lastV===v? $("main").scrollTop : 0; render.lastV=v;
}

/* ---------- vistas ---------- */
function vInicio(){
  const mes=hoy().slice(0,7), hoyS=hoy();
  const mm=S.movs.filter(m=>(m.fecha||"").startsWith(mes)&&m.tipo!=="pase");
  const ing=mm.filter(m=>m.tipo==="ingreso").reduce((a,m)=>a+(+m.monto||0),0);
  const egr=mm.filter(m=>m.tipo==="egreso").reduce((a,m)=>a+(+m.monto||0),0);
  const jm=S.jorn.filter(j=>(j.fecha||"").startsWith(mes));
  const jc=jm.reduce((a,j)=>a+(+j.cantidad||0),0);
  const act=sortObras(obrasActivas()).filter(o=>o.estado==="En curso");
  const falt=act.filter(o=>!bitEn(o.id,hoyS)&&!sabLibre(o.id,hoyS));
  return importBanner()+`
  <div class="row between"><h2>Hola, ${esc(S.perfil?.nombre||"")}</h2><span class="note">${esc(dlabel(hoyS))}</span></div>
  <div class="row between"><h3>Saldo de cajas</h3><button class="btn sm" data-go="caja">Ver cajas</button></div>
  ${cajasGrid()}
  <p class="note" style="margin:-6px 0 0">Saldos según lo cargado en la app. ${S.cfg.cajasDesde?"Desde el "+esc(fdate(S.cfg.cajasDesde))+", con su saldo inicial.":""}</p>
  <section class="card"><h3 style="margin-bottom:10px">Este mes · ${esc(mlabel(mes))}</h3>
    <div class="grid">
      <div class="stat"><div class="lbl">Entró</div><div class="num pos">${fmt(ing)}</div></div>
      <div class="stat"><div class="lbl">Salió</div><div class="num neg">${fmt(egr)}</div></div>
      <div class="stat"><div class="lbl">Jornales cargados</div><div class="num">${jc}</div></div>
      <div class="stat"><div class="lbl">Costo jornales</div><div class="num">${fmt(jm.reduce((a,j)=>a+(+j.cantidad||0)*(+j.costoUnit||S.cfg.costoJornal),0))}</div></div>
    </div></section>
  <section class="card"><div class="row between" style="margin-bottom:10px"><h3>Bitácora de hoy</h3>${falt.length?`<span class="pill p-warn">Faltan ${falt.length}</span>`:act.length?`<span class="pill p-good">Al día</span>`:""}</div>
    ${act.length?`<div class="list">${act.map(o=>{const b=bitEn(o.id,hoyS);
      return `<button class="item" data-bit-new="${esc(o.id)}"><span class="t">${esc(o.nombre)}</span><span class="s">${esc(o.encargado||"Sin encargado")}</span>
      <span class="m">${b?pillTrab(bitT(b,hoyS)):`<span class="pill ${sabLibre(o.id,hoyS)?`p-mut">Sábado libre`:`p-warn">Falta cargar`}</span>`}</span></button>`}).join("")}</div>`
      :`<div class="empty">No hay obras en curso. Cargalas en Obras.</div>`}
  </section>
  <section class="card"><div class="row between" style="margin-bottom:10px"><h3>Resultado por obra</h3><button class="btn sm" data-go="obras">Ver obras</button></div>
    ${obrasActivas().length?`<div class="tbl"><table><thead><tr><th>Obra</th><th>Cobrado</th><th>Costos</th><th>Resultado</th></tr></thead><tbody>
    ${sortObras(obrasActivas()).map(o=>{const r=resObra(o.id);return `<tr><td>${esc(o.nombre)}</td><td>${fmt(r.cobros)}</td><td>${fmt(r.gastos+r.costoJ)}</td><td class="${r.res<0?"num neg":"num pos"}" style="font-size:14px">${fmt(r.res)}</td></tr>`}).join("")}
    </tbody></table></div>`:`<div class="empty">Sin obras activas.</div>`}
  </section>
  <div class="fab"><button class="btn pri" data-new="mov">+ Movimiento</button></div>`;
}
function pillTrab(t){return t==="si"?`<span class="pill p-good">Se trabajó</span>`:t==="parcial"?`<span class="pill p-warn">Parcial</span>`:`<span class="pill p-bad">No se trabajó</span>`}

/* quién cargó el movimiento (pedido de Tami 23/12). Sale del usuario que lo guardó. La cuenta general de la empresa se usó para las importaciones: cuenta como Tami */
function cargadoPor(m){if(!m||!m._por)return "";
  if(m._por===S.uid&&isEnc())return miNombre()||"vos";
  const u=(S.perfiles||[]).find(x=>x.id===m._por)||(m._por===S.uid?S.perfil:null);
  if(!u)return isEnc()?"Administración":"";
  if(!u.usuario&&/^admin$/i.test(String(u.nombre||"").trim()))return "Tami";
  const n=String(u.nombre||verUsuario(u)||"").trim();return n==="anatapia"?"Ana":n.charAt(0).toUpperCase()+n.slice(1)}
/* estética de las cajas (29/12): tarjeta de cada caja, encabezado oscuro con el saldo y movimientos con ícono */
const pesosSg=n=>{n=Math.round(+n||0);return n<0?"− "+fmt(-n):fmt(n)};
const pesosSgU=n=>+n<0?"− "+fmtU(-n):fmtU(n);
const cajaIni=c=>`<span class="cjIni" aria-hidden="true">${esc(String(c||"?").charAt(0).toUpperCase())}</span>`;
function cajaUltMov(c){let u="";for(const m of S.movs)if((m.caja===c||m.cajaDestino===c)&&(m.fecha||"")>u&&m.fecha<=hoy())u=m.fecha;return u}
function cajasGrid(){return `<div class="cjGrid">${CAJAS.map(c=>{const {ars,usd}=saldos(c),u=cajaUltMov(c);
  return `<button type="button" class="cjCard" data-caja="${esc(c)}"><span class="cjTop">${cajaIni(c)}<b>${esc(c)}</b><span class="cjFl" aria-hidden="true">›</span></span>
    <span class="cjSal ${ars<0?"neg":""}">${pesosSg(ars)}</span>${usd?`<span class="cjUsd ${usd<0?"neg":""}">${pesosSgU(usd)}</span>`:""}
    <span class="cjPie">${u?`Último movimiento: ${u===hoy()?"hoy":esc(fdate(u).slice(0,5))}`:"Sin movimientos"}</span></button>`}).join("")}</div>`}
/* lo que entró y salió en pesos de una caja (sin caja = todas: los pases entre cajas se compensan) */
function flujoCaja(L,c){let ent=0,sal=0;for(const m of L){const x=c?efecto(m,c)[0]:CAJAS.reduce((a,k)=>a+efecto(m,k)[0],0);if(x>0)ent+=x;else sal-=x}return {ent,sal}}
function cajaHero(c,L,per){const {ars,usd}=c?saldos(c):CAJAS.reduce((a,k)=>{const x=saldos(k);return {ars:a.ars+x.ars,usd:a.usd+x.usd}},{ars:0,usd:0}),{ent,sal}=flujoCaja(L,c),ct=c&&cuentasDe(c).length?Object.entries(saldosCuentas(c)):[];
  return `<section class="cjHero"><div class="cjTop">${c?cajaIni(c):""}<span>${c?"Caja "+esc(c):"Total de todas las cajas"}</span></div>
    <div class="cjSaldos"><div class="${ars<0?"neg":""}"><small>En pesos</small><b>${pesosSg(ars)}</b></div>${usd||CAJAS_GENERALES.includes(c)?`<div class="${usd<0?"neg":""}"><small>En dólares</small><b>${pesosSgU(usd)}</b></div>`:""}</div>
    ${ct.length?`<div class="cjCtas">${ct.map(([k,x])=>`<span>${esc(k)} <b>${pesosSg(x)}</b></span>`).join("")}</div>`:""}
    <div class="cjFlujo"><div><small>Entró ${per}</small><b class="pos">${pesosSg(ent)}</b></div><div><small>Salió ${per}</small><b>${pesosSg(sal)}</b></div></div></section>`}
const IC_MOV={ent:'<path d="M12 5v14M6 13l6 6 6-6"/>',sal:'<path d="M12 19V5M6 11l6-6 6 6"/>',pase:'<path d="M4 9h15l-4-4M20 15H5l4 4"/>',tarj:'<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 10.5h18"/>'};
const icMov=k=>`<span class="mvIc ${k}" aria-hidden="true">${k==="cambio"?"US$":`<svg viewBox="0 0 24 24">${IC_MOV[k]}</svg>`}</span>`;
function vCaja(){
  const f=S.filt;
  const meses=[...new Set(S.movs.map(m=>(m.fecha||"").slice(0,7)).filter(Boolean).concat(hoy().slice(0,7)))].sort().reverse();
  let L=S.movs.filter(m=>f.mes==="todo"||(m.fecha||"").startsWith(f.mes));
  const encM=isEnc()?(f.encv||"caja"):null,miC=S.perfil?.caja||"";
  if(encM==="caja")L=L.filter(m=>m.caja===miC||m.cajaDestino===miC);
  else if(encM==="obras"){const ids=new Set(S.obras.map(o=>o.id));L=L.filter(m=>m.tipo==="egreso"&&ids.has(m.obra))}
  else if(f.caja!=="Todas")L=L.filter(m=>m.caja===f.caja||m.cajaDestino===f.caja);
  const Lper=L;
  const nrm=x=>String(x||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
  const qw=nrm(f.cq).split(/\s+/).filter(Boolean);
  if(qw.length)L=L.filter(m=>{const txt=nrm([m.detalle,m.categoria,obraNombre(m.obra),m.caja,m.cajaDestino,m.rubroPersonal,m.proveedor,fdate(m.fecha),m.monto,fmt(m.monto),m.usd?"usd "+m.usd:"","cargado por "+cargadoPor(m)].join(" "));
    return qw.every(w=>txt.includes(w)||txt.replace(/\./g,"").includes(w.replace(/[.$]/g,"")))});
  L=[...L].sort((a,b)=>(b.fecha||"").localeCompare(a.fecha||"")||(b.creado||0)-(a.creado||0));
  let html="",last=null;
  const cSel=encM?(encM==="caja"?miC:""):(f.caja!=="Todas"?f.caja:"");
  for(const m of L){
    if(m.fecha!==last){const d=flujoCaja(L.filter(x=>x.fecha===m.fecha),cSel);
      html+=`${last===null?"":"</div>"}<div class="mvDia"><b>${esc(dlabel(m.fecha))}</b><span>${d.ent?`<i class="pos">+ ${fmt(d.ent)}</i>`:""}${d.sal?`<i>− ${fmt(d.sal)}</i>`:""}</span></div><div class="list">`;last=m.fecha}
    const pase=m.tipo==="pase";
    const cRef=encM?miC:f.caja;
    let sign=m.tipo==="ingreso"?1:-1; if(pase&&cRef!=="Todas")sign=m.cajaDestino===cRef?1:-1;
    const cb=m.tipo==="cambio",mv=m.tipo==="mover";
    const t=mv?`${esc(m.cuentaDe||"Efectivo")} → ${esc(m.cuentaA||"Efectivo")}`:cb?`Cambio US$ ${fmtN(m.usd)} → pesos`:pase?`Pase ${esc(m.caja)} → ${esc(m.cajaDestino)}`:esc(m.detalle||m.categoria||"Movimiento");
    const cj=m.caja===cSel?"":esc(m.caja)+" · ";
    const s=mv?`${cj}movimiento entre cuentas${m.comision?` · comisión ${fmt(m.comision)}`:""}${m.detalle?" · "+esc(m.detalle):""}`:cb?`${cj}a ${fmt(m.cotizacion||m.monto/m.usd)} por dólar${m.detalle?" · "+esc(m.detalle):""}`:pase?esc(m.detalle||"")+(m.comprobante?" · 📎":""):`${cj}${esc(obraNombre(m.obra))}${m.categoria?" · "+esc(m.categoria):""}${m.usd&&!esUsd(m)?" · "+fmtU(m.usd)+(m.cotizacion?" a "+fmt(m.cotizacion):"")+(m.lugarCambio?" ("+esc(m.lugarCambio)+")":""):""}`;
    const ctTxt=!mv&&(m.cuenta&&m.cuenta!=="Efectivo"||m.cuentaDest&&m.cuentaDest!=="Efectivo")?` · ${esc(m.cuenta&&m.cuenta!=="Efectivo"?m.cuenta:"")}${m.cuentaDest&&m.cuentaDest!=="Efectivo"?" → "+esc(m.cuentaDest):""}`:"";
    const tcTxt=m.pago==="tarjeta"?` · 💳 ${esc(m.tarjeta||"Tarjeta")}${+m.cuotas>1?" en "+m.cuotas+" cuotas":""} (no sale de la caja)`:"";
    const montoTxt=mv?`<span class="note">${fmt(m.monto)}</span>`:m.pago==="tarjeta"?`<span class="note">💳 ${fmt(m.monto)}</span>`:cb?`+ ${fmt(m.monto)}<br><span class="note">− ${fmtU(m.usd)}</span>`:esUsd(m)?`${pase&&cRef==="Todas"?"":sign>0?"+ ":"− "}${fmtU(m.usd)}`:`${pase&&cRef==="Todas"?"":sign>0?"+ ":"− "}${fmt(m.monto)}`;
    const ic=mv?"pase":m.pago==="tarjeta"?"tarj":cb?"cambio":pase&&!cSel?"pase":sign>0?"ent":"sal";
    html+=`<button class="item mv" data-edit-mov="${esc(m.id)}">${icMov(ic)}<span class="t">${t}</span><span class="s">${s}${ctTxt}${tcTxt}${cargadoPor(m)?`<br>👤 Cargado por ${esc(cargadoPor(m))}`:""}</span>
      <span class="m" style="color:${cb||pase&&cRef==="Todas"?"var(--muted)":sign>0?"var(--good)":"var(--ink)"}">${montoTxt}</span></button>`;
  }
  if(L.length)html+="</div>";
  const enc=isEnc(),per=f.mes==="todo"?"en total":f.mes===hoy().slice(0,7)?"este mes":"en "+esc(mlabel(f.mes));
  return `<div class="row between"><h2>${enc?"Mis gastos":"Cajas"}</h2>${dl&&!enc?`<button class="btn sm" id="expMov">Descargar CSV</button>`:""}</div>
  ${!enc&&!S.cfg.catsV2&&S.movs.length?`<div class="card row between" style="gap:8px;border-color:var(--gold)"><span><b>Categorías nuevas de gastos</b><br><span class="note" style="margin:0">Pasá los gastos que ya estaban cargados a las categorías nuevas. Antes de hacer nada te muestra qué cambia.</span></span><button class="btn sm pri" id="catMig">Pasar ${cambiosCategorias().length} gastos</button></div>`:""}
  ${enc?`<div class="seg" style="max-width:420px"><button type="button" data-encv="caja" aria-pressed="${encM==="caja"}">Mi caja (${esc(miC||"sin asignar")})</button><button type="button" data-encv="obras" aria-pressed="${encM==="obras"}">Gastos de mis obras</button></div>
  ${encM==="caja"?(miC?cajaHero(miC,Lper,per):""):`<p class="note" style="margin:0">Todos los gastos de tus obras, de cualquier caja. Solo podés corregir lo que cargaste vos.</p>`}`:`
  ${cSel?`<div class="chips">${["Todas",...CAJAS].map(c=>`<button class="chip" aria-pressed="${f.caja===c}" data-caja="${c}">${c==="Todas"?"‹ Todas":c}</button>`).join("")}</div>`:""}
  ${cajaHero(cSel,Lper,per)}${cSel?"":cajasGrid()}`}
  <h3 class="mvTit">Movimientos</h3>
  <div class="mvFil"><input id="cajaQ" type="search" aria-label="Buscar movimientos" value="${esc(f.cq||"")}" placeholder="🔎 Buscar por detalle, obra o monto">
    <select id="mesSel" aria-label="Mes"><option value="todo" ${f.mes==="todo"?"selected":""}>Todos los meses</option>${meses.map(m=>`<option value="${m}" ${f.mes===m?"selected":""}>${esc(mlabel(m))}</option>`).join("")}</select></div>
  ${qw.length?`<p class="note" style="margin:0">${L.length} resultado${L.length===1?"":"s"}${L.length?` · salidas ${fmt(L.filter(m=>m.tipo==="egreso").reduce((a,m)=>a+(+m.monto||0),0))} · entradas ${fmt(L.filter(m=>m.tipo==="ingreso").reduce((a,m)=>a+(+m.monto||0),0))}`:""}. Mirando ${f.mes==="todo"?"todos los meses":esc(mlabel(f.mes))}${f.caja!=="Todas"&&!enc?" de la caja "+esc(f.caja):""}.</p>`:""}
  ${html?`<div class="mvs">${html}</div>`:`<div class="card empty">${qw.length?"Nada coincide con la búsqueda. Probá con otra palabra o elegí “Todos” en Mes.":`No hay movimientos ${f.mes==="todo"?"":"en "+esc(mlabel(f.mes))}.`} ${qw.length?"":"Tocá “+ Movimiento” para cargar el primero."}</div>`}
  <div class="fab">${enc?`<button class="btn" data-new="ing">+ Ingreso</button>`:""}<button class="btn pri" data-new="mov">${enc?"+ Gasto":"+ Movimiento"}</button></div>`;
}

function vJornales(){
  const mes=S.filt.mes==="todo"?hoy().slice(0,7):S.filt.mes;
  const L=S.jorn.filter(j=>(j.fecha||"").startsWith(mes)).sort((a,b)=>b.fecha.localeCompare(a.fecha));
  const por={};for(const j of L){const k=(j.garantia?"🛡️ Garantía · ":"")+jorObra(j);por[k]=(por[k]||0)+(+j.cantidad||0)}
  const G=L.filter(j=>j.garantia),gC=G.reduce((a,j)=>a+(+j.cantidad||0),0),gP=G.reduce((a,j)=>a+(+j.cantidad||0)*(+j.costoUnit||S.cfg.costoJornal),0);
  let html="",last="";
  for(const j of L){if(j.fecha!==last){html+=`<div class="day">${esc(dlabel(j.fecha))}</div>`;last=j.fecha}
    html+=`<button class="item" data-edit-jor="${esc(j.id)}"><span class="t">${j.garantia?"🛡️ Garantía · ":""}${esc(jorObra(j))}</span><span class="s">${esc(j.nota||"")}</span><span class="m">${+j.cantidad} jornal${+j.cantidad===1?"":"es"}</span></button>`}
  const tot=L.reduce((a,j)=>a+(+j.cantidad||0),0);
  return `<h2>Jornales · ${esc(mlabel(mes))}</h2>
  ${isEnc()?`<div class="row" style="gap:8px"><button class="btn pri" id="enc_gasto" style="flex:1">+ Gasto</button><button class="btn" id="enc_pdf" style="flex:1">📄 Subir planilla de sueldos (PDF)</button></div>`:""}
  <p class="note" style="margin:0">Se carga cantidad de jornales por obra y por día.${isEnc()?"":` Costo por jornal: ${fmt(S.cfg.costoJornal)}. Los sueldos fijos van aparte, como movimiento de caja.`}</p>
  <section class="card"><h3 style="margin-bottom:8px">Total del mes por obra</h3>
  ${Object.keys(por).length?`<table><tbody>${Object.entries(por).map(([o,c])=>`<tr><td>${esc(o)}</td><td>${c}</td>${isEnc()?"":`<td>${fmt(c*S.cfg.costoJornal)}</td>`}</tr>`).join("")}</tbody>
  <tfoot><tr><td>Total</td><td>${tot}</td>${isEnc()?"":`<td>${fmt(L.reduce((a,j)=>a+(+j.cantidad||0)*(+j.costoUnit||S.cfg.costoJornal),0))}</td>`}</tr></tfoot></table>`:`<div class="empty">Sin jornales cargados este mes.</div>`}</section>
  ${gC?`<div class="banner">🛡️ Garantías del mes: ${gC} jornal${gC===1?"":"es"}${isEnc()?"":" · "+fmt(gP)}</div>`:""}
  <div class="list">${html}</div>
  <div class="fab"><button class="btn" data-new="jorgar">🛡️ Garantía</button><button class="btn pri" data-new="jor">+ Jornales</button></div>`;
}

const DIAS_L=["Domingo","Lunes","Martes","Miércoles","Jueves","Viernes","Sábado"];
const bitDiaCol=(f,rojo)=>`<span class="bdia"${rojo?' style="color:var(--bad)"':""}><b>${DIAS_L[dt(f).getDay()]}</b><span>${esc(fdate(f))}</span></span>`;
const bitPerCol=b=>`<span class="bdia"><b>${rangoDias(b.fecha,b.hasta).length>7?"Varios días":DIAS_L[dt(b.fecha).getDay()].slice(0,3)+" a "+DIAS_L[dt(b.hasta).getDay()].slice(0,3).toLowerCase()}</b><span>${esc(fdate(b.fecha))}<br>al ${esc(fdate(b.hasta))}</span></span>`;
function encDeObra(id){const o=S.obras.find(x=>x.id===id);if(!o)return "";
  const n=(o.encargados||[]).map(u=>((S.perfiles||[]).find(p=>p.id===u)||{}).nombre).filter(Boolean);return n.length?n.join(", "):(o.encargado||"")}
function bitFilaSin(d){const en=isEnc()?"":encDeObra(d.obra);
  return `<button class="item bsinRow" data-bsin="${esc(d.obra)}|${esc(d.fecha)}">${bitDiaCol(d.fecha,true)}<span style="flex:1;min-width:0"><span class="t">${esc(obraNombre(d.obra))}</span><br><span class="s" style="color:var(--bad)">Sin registrar${en?" · encargado "+esc(en):""}</span></span><span class="pill p-mut">Cargar</span></button>`}
function bitFila(b){const nf=b.fotos&&b.fotos.length?` · 📷 ${b.fotos.length}`:"";
  return `<div class="item bRow">${bitVarios(b)?bitPerCol(b):bitDiaCol(b.fecha)}<button type="button" class="bTxt" data-edit-bit="${esc(b.id)}"><span class="t">${esc(obraNombre(b.obra))}</span><br><span class="s">${b.trabajo!=="si"&&b.motivo?esc(b.motivo)+(b.detalle?" — ":""):""}${esc(b.detalle||"")}${b.jornales?` · ${esc(b.jornales)} en obra`:""}${nf}${bitNoTrab(b).length?`<br>Sin trabajar: ${bitNoTrab(b).map(f=>esc(fdia(f))).join(", ")}`:""}</span></button><span class="bAcc">${pillTrab(b.trabajo)}${isEnc()?`<span class="row" style="gap:4px;flex-wrap:nowrap"><button class="btn sm" data-edit-bit="${esc(b.id)}">✏️ Editar</button><button class="btn sm danger" data-bitdel="${esc(b.id)}">🗑️ Borrar</button></span>`:""}</span></div>`}
function bitDias(obras,desde,hasta){
  /* días lun–sáb (domingo solo si hay registro) por obra, con su estado */
  const out=[];const t=hoy();if(hasta>t)hasta=t;
  for(const o of obras){let d0=desde;const f=fechasObra(o);if(!f.ini)continue;if(f.ini>d0)d0=f.ini;let d1=hasta;if(f.fin&&f.fin<d1)d1=f.fin;
    const reg=bitPorDia(o.id);
    for(let x=new Date(d0+"T12:00");x.toISOString().slice(0,10)<=d1;x.setDate(x.getDate()+1)){const f2=x.toISOString().slice(0,10),L=reg[f2]||[];if(diaLibre(o.id,f2)&&!L.length)continue;
      out.push({obra:o.id,fecha:f2,est:bitEst(L)})}}
  return out}
function vBitacora(){
  const ob=S.filt.bobra||"todas",mes=S.filt.bmes||hoy().slice(0,7),tip=S.filt.btipo||"";
  const termB=sortObras(S.obras).filter(o=>!o.id.startsWith("_")&&o.estado==="Terminada"),verTerm=!!S.filt.bterm||termB.some(o=>o.id===ob);
  const obras=(ob==="todas"?S.obras.filter(o=>!o.id.startsWith("_")&&o.estado!=="Terminada"):S.obras.filter(o=>o.id===ob));
  const [y,m]=mes.split("-").map(Number);const fin=new Date(y,m,0).getDate();
  const D=mes==="todo"?[]:bitDias(obras,mes+"-01",mes+"-"+String(fin).padStart(2,"0"));
  const c={si:0,parcial:0,no:0,sin:0};D.forEach(d=>c[d.est]++);
  const pct=D.length?Math.round((c.si+c.parcial*0.5)/D.length*100):null;
  let L=[...S.bit].sort((a,b)=>bitHasta(b).localeCompare(bitHasta(a)));
  if(ob!=="todas")L=L.filter(b=>b.obra===ob);
  if(mes!=="todo")L=L.filter(b=>(b.fecha||"").slice(0,7)<=mes&&(bitHasta(b)||"").slice(0,7)>=mes);
  if(tip&&tip!=="sin")L=L.filter(b=>b.trabajo===tip||(tip==="no"&&bitNoTrab(b).some(f=>f.startsWith(mes))));
  const meses=[...new Set([hoy().slice(0,7),...S.bit.flatMap(b=>[b.fecha,bitHasta(b)]).map(f=>(f||"").slice(0,7)).filter(Boolean)])].sort().reverse();
  const stat=(k,l,cls)=>`<button class="card stat" data-btipo="${k}" style="cursor:pointer;text-align:left;${tip===k?"outline:2px solid var(--acc);":""}"><div class="lbl">${l}</div><div class="num ${cls}">${c[k]}</div></button>`;
  const faltan=D.filter(d=>d.est==="sin"&&d.fecha<hoy()).sort((a,b)=>b.fecha.localeCompare(a.fecha)),obrasVis=new Set(D.map(d=>d.obra)).size;
  const filas=[...L.slice(0,300).map(b=>({f:bitHasta(b),h:bitFila(b)})),...(tip===""&&mes!=="todo"?faltan.map(d=>({f:d.fecha,h:bitFilaSin(d)})):[])].sort((a,b)=>b.f.localeCompare(a.f)||(a.h.includes("bsinRow")?1:-1));
  return `<div class="row between"><h2>Bitácora de obra</h2>${isEnc()?"":`<button class="btn sm" id="bit_print">🖨️ Imprimir resumen</button>`}</div>
  <div class="chips"><button class="chip" aria-pressed="${ob==="todas"}" data-bobra="todas">Todas</button>${sortObras(S.obras).filter(o=>!o.id.startsWith("_")&&o.estado!=="Terminada").map(o=>`<button class="chip" aria-pressed="${ob===o.id}" data-bobra="${esc(o.id)}">${esc(o.nombre)}</button>`).join("")}</div>
  ${!isEnc()&&termB.length?`<button class="btn sm" aria-pressed="${verTerm}" data-bterm style="align-self:flex-start">🗂️ ${verTerm?"Ocultar":"Ver"} obras terminadas (${termB.length})</button>`:""}
  ${verTerm&&termB.length?`<div class="card" style="display:flex;flex-direction:column;gap:6px;background:var(--bg)"><div class="note" style="margin:0">Archivo de obras terminadas: tocá una para ver su bitácora.</div><div class="chips">${termB.map(o=>`<button class="chip" aria-pressed="${ob===o.id}" data-bobra="${esc(o.id)}">${esc(o.nombre)}</button>`).join("")}</div></div>`:""}
  <label class="f">Mes<select id="bit_mes"><option value="todo" ${mes==="todo"?"selected":""}>Todos los meses</option>${meses.map(x=>`<option value="${x}" ${x===mes?"selected":""}>${esc(mlabel(x))}</option>`).join("")}</select></label>
  ${mes!=="todo"?`<section class="card" style="display:flex;flex-direction:column;gap:8px">
    <div class="row between"><b>${ob==="todas"?"Todas las obras en curso":esc(obraNombre(ob))} · ${esc(mlabel(mes))}</b><b style="font-size:20px;color:${pct===null?"var(--muted)":pct>=80?"var(--good)":pct>=60?"var(--warn)":"var(--bad)"}">${pct===null?"—":pct+"%"}</b></div>
    <div style="height:8px;border-radius:6px;background:var(--line);overflow:hidden"><div style="height:100%;width:${pct||0}%;background:${pct>=80?"var(--good)":pct>=60?"var(--warn)":"var(--bad)"}"></div></div>
    <div class="note" style="margin:0">Trabajado del mes: días trabajados (los parciales cuentan medio) sobre ${D.length} día${D.length===1?"":"s"} hábil${D.length===1?"":"es"} hasta hoy, de lunes a ${ob!=="todas"&&sinSab(ob)?"viernes":"sábado"}${ob==="todas"?", sumando todas las obras"+(obras.some(o=>o.sinSabado)?` (${obras.filter(o=>o.sinSabado).map(o=>esc(o.nombre)).join(", ")}: de lunes a viernes)`:""):""}.</div>
    <div class="grid">${stat("si","Trabajados","pos")}${stat("parcial","Parciales","")}${stat("no","No trabajados","neg")}${stat("sin","Sin registro","")}</div>
    ${tip?`<button class="btn sm" data-btipo="">Ver todos los días ✕</button>`:`<div class="note" style="margin:0">Tocá un número para ver esos días.</div>`}
    </section>`:""}
  ${isEnc()&&soportaPush()&&S.avisos&&S.avisos!=="on"?`<div class="note row" style="gap:8px;align-items:center;margin:0">🔔 Activá los avisos y la app te recuerda a las 16:30 si te falta cargar el día. <button class="btn sm" data-go="agenda">Activar en Agenda</button></div>`:""}
  ${faltan.length?(isEnc()?`<div class="banner">📒 Te falta${faltan.length===1?"":"n"} cargar ${faltan.length} día${faltan.length===1?"":"s"}: ${faltan.slice(0,8).map(d=>esc(fdia(d.fecha))+(obrasVis>1?" ("+esc(obraNombre(d.obra))+")":"")).join(", ")}${faltan.length>8?" y "+(faltan.length-8)+" más":""}. Tocá cada día en rojo para cargarlo, o cargá todos juntos con “Varios días”.</div>`
    :`<div class="card row between" style="gap:8px;border-color:var(--bad);background:var(--bad-soft)"><b style="color:var(--bad)">${faltan.length} día${faltan.length===1?"":"s"} sin registrar ${mes===hoy().slice(0,7)?"este mes":"en "+esc(mlabel(mes))}</b><button class="btn sm pri" id="bit_rec">📲 Avisar a encargados</button></div>`):""}
  ${tip==="sin"?`<div class="list">${D.filter(d=>d.est==="sin").sort((a,b)=>b.fecha.localeCompare(a.fecha)).map(bitFilaSin).join("")||`<div class="empty">No hay días sin registro. ¡Bien!</div>`}</div>`
  :`<div class="list">${filas.map(x=>x.h).join("")||`<div class="empty">No hay registros${tip?" de ese tipo":""} en este período.</div>`}</div>`}
  <div class="fab"><button class="btn pri" data-new="bit">+ Registro</button></div>`;
}

function fechasObra(o){const fs=[...S.movs.filter(m=>m.obra===o.id),...S.jorn.filter(j=>j.obra===o.id),...S.bit.filter(b=>b.obra===o.id).flatMap(b=>[b,{fecha:bitHasta(b)}])].map(x=>x.fecha).filter(Boolean).sort();
  return {ini:o.fechaInicio||fs[0]||"",fin:o.fechaFin||(o.estado==="Terminada"?fs[fs.length-1]||"":"")}}
function vHistorico(){
  const L=S.obras.filter(o=>o.estado==="Terminada").map(o=>({o,r:resObra(o.id),f:fechasObra(o)})).sort((a,b)=>(b.f.fin||"").localeCompare(a.f.fin||""));
  const T=L.reduce((a,x)=>({c:a.c+x.r.cobros,k:a.k+x.r.gastos+x.r.costoJ,res:a.res+x.r.res}),{c:0,k:0,res:0});
  return `${L.length?`<section class="card"><h3 style="margin-bottom:10px">Total obras terminadas (${L.length})</h3><div class="grid">
    <div class="stat"><div class="lbl">Cobrado</div><div class="num">${fmt(T.c)}</div></div><div class="stat"><div class="lbl">Costos</div><div class="num">${fmt(T.k)}</div></div>
    <div class="stat"><div class="lbl">Resultado</div><div class="num ${T.res<0?"neg":"pos"}">${fmt(T.res)}</div></div><div class="stat"><div class="lbl">Margen</div><div class="num">${T.c?Math.round(T.res/T.c*100)+"%":"—"}</div></div></div></section>`:""}
  ${L.map(({o,r,f})=>{const dias=f.ini&&f.fin?Math.round((new Date(f.fin)-new Date(f.ini))/864e5)+1:null;
    return `<button class="card obra-card" data-edit-obra="${esc(o.id)}">
    <div class="row between" style="width:100%"><div><div style="font-family:var(--display);font-weight:700;font-size:17px">${esc(o.nombre)}</div>
    <div class="note">${o.cliente?esc(o.cliente)+" · ":""}${f.ini?esc(fdate(f.ini)):"?"} al ${f.fin?esc(fdate(f.fin)):"?"}${dias?` · ${dias} días`:""}</div></div><span class="pill p-mut">Terminada</span></div>
    <div class="mini" style="width:100%"><div>Cobrado<b>${fmt(r.cobros)}</b></div><div>Costos<b>${fmt(r.gastos+r.costoJ)}</b></div><div>Resultado<b style="color:${r.res<0?"var(--bad)":"var(--good)"}">${fmt(r.res)}</b></div><div>Margen<b>${r.cobros?Math.round(r.res/r.cobros*100)+"%":"—"}</b></div></div>
    <div class="note">${r.cantJ} jornales · ${r.trab} días trabajados · ${r.perd} perdidos${o.contratoUsd?" · Contrato "+contratoTxt(o):""}</div></button>`}).join("")||`<div class="card empty">Todavía no hay obras terminadas. Cuando termines una, entrá a la obra y cambiá el estado a “Terminada”: queda guardada acá con su resultado final.</div>`}`;
}
const pillObra=o=>`<span class="pill ${o.estado==="En curso"||!o.estado?"p-good":o.estado==="Terminada"?"p-mut":"p-warn"}">${esc(o.estado||"En curso")}</span>`;
function vObras(){
  const hist=S.filt.oh==="hist";
  const L=sortObras(S.obras.filter(o=>o.estado!=="Terminada"));
  const nH=S.obras.filter(o=>o.estado==="Terminada").length;
  return `<div class="row between"><h2>Obras</h2>${dl?`<button class="btn sm" id="expRes">Descargar resultados</button>`:""}</div>
  <div class="seg" style="max-width:420px"><button type="button" data-oh="act" aria-pressed="${!hist}">En curso (${L.length})</button><button type="button" data-oh="hist" aria-pressed="${hist}">Histórico (${nH})</button></div>
  ${hist?vHistorico():`<div class="obGrid">${L.map(o=>{const r=resObra(o.id),sd=saldoObra(o,r),g=isAdmin()&&tercDe(o).length?gananciaObra(o,r):null;
   return `<article class="card obCard">
    <button type="button" class="obTop" data-edit-obra="${esc(o.id)}">
      <span class="row between" style="flex-wrap:nowrap;align-items:flex-start;width:100%"><span><b class="obNom">${esc(o.nombre)}</b><span class="note" style="display:block">👷 ${esc(o.encargado||"Sin encargado")}</span></span>${pillObra(o)}</span>
      ${sd?`<span class="obCob"><span class="row between"><span>Cobrado <b>${sd.pct}%</b></span><span class="note">de ${sd.f(sd.c)}${sd.otro?" + "+sd.fo(sd.otro):""}</span></span><span class="barra"><i style="width:${sd.pct}%"></i></span><span class="note">Falta cobrar <b class="neg">${sd.f(Math.round(sd.falta))}${sd.faltaOtro?" + "+sd.fo(sd.faltaOtro):""}</b></span></span>`
        :`<span class="obCob note">Sin cotización cargada</span>`}
      ${(()=>{const x=extrasDe(o);return `<span class="note">➕ Extras: ${x.nAp||x.nPe?[x.nAp?`<b class="pos">${x.ap}</b> (${x.nAp})`:"",x.nPe?`<b style="color:var(--warn)">${x.pe} a confirmar</b> (${x.nPe})`:""].filter(Boolean).join(" · "):"no tiene"}</span>`})()}
      ${(()=>{const c=cobroDet(o.id);return c.nD?`<span class="note">💵 Cobramos <b>${fmtU(m2(c.usd))}</b> en dólares${c.nP?` y <b>${fmt(c.ars)}</b> en pesos`:""}</span>`:""})()}
      <span class="obNums"><span>${cobroDet(o.id).nD?"Total cobrado":"Cobrado"}<b class="pos">${fmt(r.cobros)}</b></span><span>Total gastado<b class="neg">${fmt(r.gastos+r.costoJ)}</b></span><span>Resultado<b class="${r.res<0?"neg":"pos"}">${fmt(r.res)}</b></span></span>
      ${g?`<span class="note">🤝 ${esc(g.tc.map(x=>tercNom(x.t)).join(", "))}${g.queda!=null?` · nos queda <b class="${g.queda<0?"neg":"pos"}">${g.f(g.queda)} (${g.pctQ}%)</b>`:""}</span>`:""}
    </button>
    <div class="obAcc">${[["cobros","💰","Cobros"],["pagos","💸","Pagos"],["bitacora","📒","Bitácora"],["archivos","📁","Archivos"]].map(([k,ic,t])=>`<button type="button" data-edit-obra="${esc(o.id)}" data-tab="${k}"><span aria-hidden="true">${ic}</span>${t}</button>`).join("")}</div>
   </article>`}).join("")}</div>${L.length?`<p class="note" style="margin:0">Resultado = cobrado − compras y gastos − mano de obra. Los cobros en dólares se pasan a pesos con la cotización del día.</p>`:`<div class="card empty">No hay obras en curso.</div>`}`}
  <div class="fab"><button class="btn pri" data-new="obra">+ Obra</button></div>`;
}

/* ---------- barra de arriba: elegir obra y menú de la obra (29/12) ---------- */
const OB_TABS=[["resumen","📊","Resumen"],["cobros","💰","Cobros"],["pagos","💸","Pagos"],["extras","➕","Extras"],["mano","👷","Mano de obra"],["materiales","🧱","Materiales"],["terc","🤝","Tercerizados"],["bitacora","📒","Bitácora"],["archivos","📁","Archivos"]];
const tabsObra=o=>OB_TABS.filter(t=>t[0]!=="materiales"||!(o&&o.soloMO));  /* las obras de solo mano de obra no controlan materiales */
const obTab=()=>tabsObra(S.obras.find(x=>x.id===S.legObra)).some(t=>t[0]===S.legTab)?S.legTab:"resumen";
function irObra(id,tab){S.legObra=id;if(tab)S.legTab=tab;render.lastV=null;if(cur()==="legajo")render();else location.hash="legajo"}
function pintarObraBar(){const el=$("#obraBar");if(!el)return;
  const v=S.auth==="in"?cur():"",ver=S.auth==="in"&&isAdmin()&&unidadActual()==="cons",enObra=v==="legajo";
  document.body.classList.toggle("obraView",ver&&(enObra||v==="obras"));
  el.classList.toggle("on",ver);
  if(!ver){el.innerHTML="";return}
  /* si está abierto el desplegable y llega una actualización, no se cierra ni se pierde lo escrito */
  if(el.querySelector(".obPanel")&&el.dataset.v===v+"|"+(S.legObra||""))return;
  el.dataset.v=v+"|"+(S.legObra||"");
  const o=enObra?S.obras.find(x=>x.id===S.legObra):null,izq=el.querySelector(".obTabs")?.scrollLeft||0;
  el.innerHTML=`<div class="obIn"><button type="button" class="obSel" id="obSel" aria-haspopup="true" aria-expanded="false"><span class="ic" aria-hidden="true">🏗️</span><span class="tx"><small>${o?"Obra":"Obras"}</small><b>${o?esc(o.nombre):"Elegí una obra"}</b></span><span class="fl" aria-hidden="true">▾</span></button>
    ${o?`<nav class="obTabs" aria-label="Menú de la obra">${tabsObra(o).map(([k,ic,t])=>`<button type="button" data-obtab="${k}" ${k===obTab()?'aria-current="page"':""}><span aria-hidden="true">${ic}</span>${t}</button>`).join("")}</nav>`:""}</div>`;
  $("#obSel").onclick=()=>el.querySelector(".obPanel")?cerrarObPanel():abrirObPanel();
  el.querySelectorAll("[data-obtab]").forEach(b=>b.onclick=()=>irObra(S.legObra,b.dataset.obtab));
  const nv=el.querySelector(".obTabs"),ac=nv&&nv.querySelector("[aria-current]");
  if(nv){nv.scrollLeft=izq;const a=ac.offsetLeft-nv.offsetLeft;if(a<nv.scrollLeft||a+ac.offsetWidth>nv.scrollLeft+nv.clientWidth)nv.scrollLeft=a-(nv.clientWidth-ac.offsetWidth)/2}
}
function cerrarObPanel(){const p=$("#obraBar .obPanel");if(!p)return;p.remove();$("#obSel").setAttribute("aria-expanded","false")}
function abrirObPanel(){
  const d=document.createElement("div");d.className="obPanel";
  d.innerHTML=`<input id="obQ" type="search" placeholder="🔎 Buscar obra…" aria-label="Buscar obra" autocomplete="off"><div id="obL"></div>`;
  $("#obraBar .obIn").appendChild(d);$("#obSel").setAttribute("aria-expanded","true");
  const enObra=cur()==="legajo",T=sortObras(S.obras.filter(o=>!o.id.startsWith("_"))),I=new Map(T.map(o=>[o.id,saldoObra(o,resObra(o.id))]));
  const fila=o=>{const sd=I.get(o.id);return `<button type="button" class="obOp" data-ob="${esc(o.id)}" ${enObra&&o.id===S.legObra?'aria-current="true"':""}><span class="n"><b>${esc(o.nombre)}</b><small>${esc(o.encargado||"Sin encargado")}${o.estado&&o.estado!=="En curso"?" · "+esc(o.estado):""}</small></span>${sd?`<span class="p"><b>${sd.pct}%</b><small>cobrado</small></span>`:""}</button>`};
  const pinta=()=>{const q=nrmTxt($("#obQ").value),L=T.filter(o=>!q||nrmTxt(o.nombre+" "+(o.cliente||"")).includes(q)),A=L.filter(o=>o.estado!=="Terminada"),H=L.filter(o=>o.estado==="Terminada");
    $("#obL").innerHTML=(A.length?`<div class="g">En curso y por comenzar</div>${A.map(fila).join("")}`:"")+(H.length?`<div class="g">Terminadas</div>${H.map(fila).join("")}`:"")+(L.length?"":`<div class="empty">No hay ninguna obra con ese nombre.</div>`)+(cur()==="obras"?"":`<button type="button" class="obOp todas" data-ob="">Ver todas las obras ›</button>`);
    d.querySelectorAll("[data-ob]").forEach(b=>b.onclick=()=>{cerrarObPanel();if(b.dataset.ob)irObra(b.dataset.ob,enObra?null:"resumen");else location.hash="obras"})};
  pinta();$("#obQ").oninput=pinta;
  $("#obQ").onkeydown=e=>{if(e.key==="Enter"){const b=d.querySelector("[data-ob]");if(b)b.click()}};
  if(matchMedia("(min-width:900px)").matches)$("#obQ").focus();
}
document.addEventListener("click",e=>{if(!e.target.closest(".obPanel,#obSel"))cerrarObPanel()});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&$("#obraBar .obPanel")){cerrarObPanel();$("#obSel").focus()}});

function vPresupuestosLista(){
  const c=S.cot||(S.cot={pared:"",revoque:"",platea:"",bomba:true,fibra:"",extra:[]});
  const L=[...S.pres].sort((a,b)=>(b.numero||0)-(a.numero||0));
  return `<div class="row between"><h3>Presupuestos guardados</h3><button class="btn sm" data-new="pres">+ Nuevo a mano</button></div>
  ${isAdmin()?`<section class="card" style="border-color:var(--gold)"><div class="row between" style="gap:12px"><div><h3>🎤 Dictar presupuesto</h3><p class="note" style="margin:4px 0 0">Contale qué hay que presupuestar (medidas, materiales, trabajos, cliente) y la IA lo arma con tus precios. Después lo revisás y lo mandás.</p></div>
    <button class="btn pri" id="dictarBtn">Dictar</button></div></section>`:""}
  <div class="list">${L.map(p=>{const t=presTot(p);return `<button class="item" data-edit-pres="${esc(p.id)}"><span class="t">N° ${esc(p.numero)} · ${esc(p.cliente||"Sin cliente")}</span>
    <span class="s">${esc(fdate(p.fecha))}${p.obra?" · "+esc(p.obra):""} · ${presPill(p.estado)}</span><span class="m">${fmt(t.total)}${t.usd?`<br><span class="note">${fmtU(t.usd)}</span>`:""}</span></button>`}).join("")||`<div class="empty">Todavía no hay presupuestos. Tocá “+ Nuevo presupuesto”.</div>`}</div>
  <h3 style="margin-top:8px">Cálculo rápido de mano de obra y hormigón</h3>
  <p class="note" style="margin:0">Cargá los metros y calcula jornales y hormigón con los rendimientos de la empresa. Con “Pasar a un presupuesto” se agregan como ítems.</p>
  <section class="card" style="display:flex;flex-direction:column;gap:10px">
    <div class="two">
      <label class="f">Pared de placa (m²)<input id="c_pared" inputmode="decimal" value="${esc(c.pared)}" placeholder="0"></label>
      <label class="f">Revoque (m²)<input id="c_revoque" inputmode="decimal" value="${esc(c.revoque)}" placeholder="0"></label>
      <label class="f">Hormigón H21 (m³)<input id="c_platea" inputmode="decimal" value="${esc(c.platea)}" placeholder="0"></label>
      <label class="f">Macrofibra (bolsas 4 kg)<input id="c_fibra" inputmode="decimal" value="${esc(c.fibra)}" placeholder="0"></label>
    </div>
    <label class="row" style="font-size:14px;font-weight:600"><input type="checkbox" id="c_bomba" ${c.bomba?"checked":""}> Con bomba para el hormigón</label>
  </section>
  <section class="card" id="cotRes">${cotTabla()}</section>
  <div class="row"><button class="btn" id="toPres">Pasar a un presupuesto</button><button class="btn" id="openCfg2">Precios y rendimientos</button><button class="btn" id="copyCot">Copiar cálculo</button></div>`;
}
function cotCalc(){
  const c=S.cot,p=S.cfg.precios,r=S.cfg.rend,cj=precioJ();
  const pared=num(c.pared),rev=num(c.revoque),m3=num(c.platea),fib=num(c.fibra);
  const rows=[];
  if(pared){const j=Math.ceil(pared/r.pared);rows.push(["Levantar pared de placa",`${pared} m² ÷ ${r.pared} m²/jornal = ${j} jornales`,j*cj,j,pared,"m²"])}
  if(rev){const j=Math.ceil(rev/r.revoque);rows.push(["Revoque",`${rev} m² ÷ ${r.revoque} m²/jornal = ${j} jornales`,j*cj,j,rev,"m²"])}
  if(m3){rows.push(["Hormigón H21",`${m3} m³ × ${fmt(p.hormigon)}`,m3*p.hormigon]);
    if(c.bomba)rows.push(["Bomba",`${fmt(p.bombaFija)} + ${m3} m³ × ${fmt(p.bombaM3)}`,p.bombaFija+m3*p.bombaM3]);
    rows.push(["Llenado de platea",`${r.platea} jornales`,r.platea*cj,r.platea,1,"gl"])}
  if(fib)rows.push(["Macrofibra",`${fib} bolsas × ${fmt(p.macrofibra)}`,fib*p.macrofibra]);
  return rows;
}
const precioJ=()=>num(S.cfg.precioJornal)||num(S.cfg.costoJornal);
function ganInterna(jornales,cobrado){const pj=precioJ(),cj=num(S.cfg.costoJornal);
  if(!jornales||isEnc())return "";if(cobrado==null)cobrado=jornales*pj;
  return `<div class="card" style="background:var(--soft);margin-top:8px"><b>Solo para la empresa</b> <span class="note">(no sale en lo que se manda al cliente)</span>
    <table><tbody><tr><td>${jornales} jornales × lo que nos cuesta ${fmt(cj)}</td><td>${fmt(jornales*cj)}</td></tr><tr><td>Mano de obra cobrada al cliente</td><td>${fmt(cobrado)}</td></tr></tbody>
    <tfoot><tr><td>Ganancia en jornales</td><td>${fmt(cobrado-jornales*cj)}</td></tr></tfoot></table>
    ${num(S.cfg.precioJornal)?"":`<p class="note" style="margin:6px 0 0;color:var(--warn)">Falta cargar el precio del jornal al cliente en “Precios y rendimientos”.</p>`}</div>`}
function cotTabla(){
  const rows=cotCalc(),tot=rows.reduce((a,r)=>a+r[2],0),cot=S.cfg.cotizacion,jt=rows.reduce((a,r)=>a+(r[3]||0),0);
  if(!rows.length)return `<div class="empty">Cargá algún metro arriba para ver el cálculo.</div>`;
  return `<div class="tbl"><table><thead><tr><th>Ítem</th><th>Cálculo</th><th>Subtotal</th></tr></thead><tbody>
  ${rows.map(r=>`<tr><td>${esc(r[0])}</td><td class="note" style="text-align:right">${esc(r[1])}</td><td>${fmt(r[2])}</td></tr>`).join("")}</tbody>
  <tfoot><tr><td>Total al cliente</td><td></td><td>${fmt(tot)}</td></tr>${cot?`<tr><td>En dólar blue</td><td class="note" style="text-align:right">a ${fmt(cot)}</td><td>${fmtU(tot/cot)}</td></tr>`:""}</tfoot></table></div>
  <p class="note" style="margin:8px 0 0">Mano de obra al precio del jornal al cliente; hormigón, bomba y fibra al costo. No incluye materiales de panel.</p>${ganInterna(jt)}`;
}

/* ---------- empresa: gastos e inventario ---------- */
const EMP_IDS=["_empresa","_oficina","_sueldos","_federico","_numa"];
const EST_INV=["Bueno","Regular","Para reparar","Roto","Perdido"];
const ubicNombre=u=>!u||u==="galpon"?"Depósito / Galpón":u==="persona"?"Prestada":obraNombre(u);
const esVeh=i=>i&&i.clase==="vehiculo";
const herrs=()=>S.inv.filter(i=>!esVeh(i));
const vehs=()=>S.inv.filter(esVeh).sort((a,b)=>(a.nombre||"").localeCompare(b.nombre||""));
const RUBROS=[["Materiales",/^materiales$/i],["Mano de obra y subcontratos",/mano de obra/i],["Equipos y servicios de obra",/equipos y servicios/i],["Combustible y traslados",/combustible|gasoil|nafta|vi[aá]tic|peaje/i],["Vehículos",/^veh[ií]culos$|mantenimiento veh/i],
  ["Herramientas",/herramient/i],["Sueldos y jornales",/^sueldos|adelanto|jornales de la semana/i],["Comida de empleados",/comida empleados/i],["Alojamiento de empleados",/vivienda empleados|alojamiento empleados/i],["Gastos de empleados",/gastos de empleados|empleados \(general\)/i],
  ["Impuestos y trámites",/impuestos/i],["Bancos y comisiones",/bancos|comisiones/i],["Oficina y empresa",/oficina|alquiler|gastos de empresa/i],["Retiros",/retiros|personal federico/i]];
function rubroDe(m){const c=m.categoria||"";if(m.obra==="_oficina")return "Oficina y empresa";
  if(/gastos de empleados|empleados \(general\)/i.test(c)){const t=typeof tipoGastoEmp==="function"?tipoGastoEmp(m):null;return t==="vivienda"?"Vivienda de empleados":t==="otros"?"Gastos de empleados (otros)":"Comida de empleados"}
  for(const [n,re] of RUBROS)if(re.test(c))return n;if(/vi[aá]tic|peaje/i.test(m.detalle||""))return "Viáticos y peajes";
  if(/^pagos$/i.test(c))return "Pagos a terceros (máquinas, subcontratos)";if(/tarjeta/i.test(c))return "Tarjeta de crédito";if(/a cobrar/i.test(c))return "A cobrar";return "Varios"}
/* a qué vehículo va un gasto: el elegido, o el que nombra el detalle; si hay dos con el mismo nombre (dos Amarok) va el del responsable de la caja */
function vehDeMov(m){if(m.vehiculo)return m.vehiculo;const det=(m.detalle||"").toLowerCase();if(!det)return null;const V=vehs();
  const full=V.filter(v=>(v.nombre||"").length>2&&det.includes(v.nombre.toLowerCase()));if(full.length===1)return full[0].id;
  const pri=v=>(v.nombre||"").toLowerCase().split(/\s+/)[0];const C=V.filter(v=>pri(v).length>2&&det.includes(pri(v)));
  if(C.length===1)return C[0].id;if(C.length>1){const r=C.find(v=>(v.responsable||"").toLowerCase()===(m.caja||"").toLowerCase());return r?r.id:null}return null}
function movsDeVeh(v){return S.movs.filter(m=>m.tipo==="egreso"&&vehDeMov(m)===v.id)}
function vEmpresa(){
  const tab=S.filt.emp||"resumen";
  const tabs=[["resumen","Resumen"],["jornal","Costo del jornal"],["gastos","Gastos de empresa"],["inv",`Herramientas (${herrs().length})`],["veh",`Vehículos (${vehs().length})`]];
  return `<h2>Empresa</h2>
  <div class="seg" style="max-width:640px">${tabs.map(([k,l])=>`<button type="button" data-emp="${k}" aria-pressed="${tab===k}">${l}</button>`).join("")}</div>
  ${tab==="jornal"?vCostoJornal():tab==="gastos"?vEmpGastos():tab==="inv"?vInventario():tab==="veh"?vVehiculos():vEmpResumen()}`;
}
function selMes(){const f=S.filt;const meses=[...new Set(S.movs.map(m=>(m.fecha||"").slice(0,7)).filter(Boolean).concat(hoy().slice(0,7)))].sort().reverse();
  return `<label class="f" style="flex:1;min-width:160px">Mes<select id="mesSel"><option value="todo" ${f.mes==="todo"?"selected":""}>Todos</option>${meses.map(m=>`<option value="${m}" ${f.mes===m?"selected":""}>${esc(mlabel(m))}</option>`).join("")}</select></label>`}
function vEmpResumen(){
  const mes=S.filt.mes,enMes=m=>mes==="todo"||(m.fecha||"").startsWith(mes);
  const eg=S.movs.filter(m=>m.tipo==="egreso"&&enMes(m)),ing=S.movs.filter(m=>m.tipo==="ingreso"&&enMes(m)&&!/cambio/i.test(m.categoria||""));
  const totE=eg.reduce((a,m)=>a+(+m.monto||0),0),totI=ing.reduce((a,m)=>a+(+m.monto||0),0);
  const jm=S.jorn.filter(j=>mes==="todo"||(j.fecha||"").startsWith(mes)),jc=jm.reduce((a,j)=>a+(+j.cantidad||0),0);
  const porR={};for(const m of eg){const r=rubroDe(m);porR[r]=(porR[r]||0)+(+m.monto||0)}
  const vH=herrs().reduce((a,i)=>a+(+i.valor||0)*(+i.cantidad||1),0),vV=vehs().reduce((a,i)=>a+(+i.valor||0),0);
  const ubic={};for(const i of herrs()){const u=i.ubic||"galpon";ubic[u]=(ubic[u]||0)+(+i.cantidad||1)}
  const veh=vehs().map(v=>({v,t:movsDeVeh(v).filter(enMes).reduce((a,m)=>a+(+m.monto||0),0)}));
  const act=sortObras(obrasActivas()).filter(o=>o.estado==="En curso");
  return `<div class="row between">${selMes()}</div>
  <div class="grid"><div class="card stat"><div class="lbl">Entró</div><div class="num" style="color:var(--good)">${fmt(totI)}</div></div>
    <div class="card stat"><div class="lbl">Salió</div><div class="num neg">${fmt(totE)}</div></div>
    <div class="card stat"><div class="lbl">Jornales</div><div class="num">${jc}</div></div>
    <div class="card stat"><div class="lbl">Capital (herramientas + vehículos)</div><div class="num">${fmt(vH+vV)}</div></div></div>
  <section class="card"><h3 style="margin-bottom:4px">¿En qué se fue la plata?</h3><p class="note" style="margin:0 0 8px">Tocá un rubro para ver cada carga.</p>${Object.keys(porR).length?`<div class="list">${Object.entries(porR).sort((a,b)=>b[1]-a[1]).map(([k,v])=>{const ab=S.filt.rubro===k;const L=ab?eg.filter(m=>rubroDe(m)===k).sort((a,b)=>(b.fecha||"").localeCompare(a.fecha||"")||(+b.monto)-(+a.monto)):[];
    return `<button class="item" data-rubro="${esc(k)}" aria-expanded="${ab}"><span class="t">${ab?"▾":"▸"} ${esc(k)}</span><span class="s">${totE?Math.round(v/totE*100):0}% de lo que salió${ab?` · ${L.length} cargas`:""}</span><span class="m">${fmt(v)}</span></button>
    ${ab?`<div style="margin:0 0 8px 14px;border-left:3px solid var(--gold);padding-left:8px" class="list">${L.map(m=>`<button class="item" data-edit-mov="${esc(m.id)}"><span class="t">${esc(m.detalle||m.categoria)}</span><span class="s">${esc(fdate(m.fecha))} · ${esc(obraNombre(m.obra))} · Caja ${esc(m.caja)}</span><span class="m">${fmt(m.monto)}</span></button>`).join("")}</div>`:""}`}).join("")}</div>`:`<div class="empty">Sin gastos en este período.</div>`}</section>
  <section class="card"><div class="row between" style="margin-bottom:8px"><h3>Vehículos</h3><button class="btn sm" data-emp="veh">Ver</button></div>
    ${veh.length?`<table><tbody>${veh.map(x=>`<tr><td>${esc(x.v.nombre)}${x.v.patente?` <span class="note">${esc(x.v.patente)}</span>`:""}</td><td>${fmt(x.t)}</td></tr>`).join("")}</tbody></table>`:`<div class="empty">Cargá los vehículos en la pestaña Vehículos.</div>`}</section>
  <section class="card"><div class="row between" style="margin-bottom:8px"><h3>Herramientas: dónde están</h3><button class="btn sm" data-emp="inv">Ver</button></div>
    ${Object.keys(ubic).length?`<table><tbody>${Object.entries(ubic).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`<tr><td>${esc(ubicNombre(k))}</td><td>${v} herramientas</td></tr>`).join("")}</tbody></table>`:`<div class="empty">Todavía no hay herramientas cargadas.</div>`}</section>
  <section class="card"><div class="row between" style="margin-bottom:8px"><h3>Obras en curso</h3><button class="btn sm" data-go="obras">Ver</button></div>
    <table><tbody>${act.map(o=>{const r=resObra(o.id);return `<tr><td>${esc(o.nombre)}</td><td>${fmt(r.res)}</td></tr>`}).join("")}</tbody></table>
    <p class="note" style="margin:6px 0 0">Resultado = cobrado − gastos − jornales, desde el inicio de cada obra.</p></section>`;
}
/* costo real del jornal: lo que se paga + lo que cuesta mantener a la gente */
function tipoGastoEmp(m){const c=m.categoria||"",d=(m.detalle||"").toLowerCase();
  if(/comida empleados/i.test(c))return "comida";if(/vivienda empleados|alojamiento empleados/i.test(c))return "vivienda";
  if(/vi[aá]tic/i.test(c))return /comida|almuerzo|cena|bebida/.test(d)?"comida":"viaticos";
  if(/combustible y traslados/i.test(c))return /peaje|uber|taxi|pasaje|remis|colectivo|vi[aá]tic/.test(d)?"viaticos":null;
  if(/gastos de empleados|empleados \(general\)/i.test(c)){if(/aloj|alquiler|vivienda|casa|luz|gas |garrafa|agua|epec|cooperativa/.test(d))return "vivienda";
    if(/farmacia|medic/.test(d))return "otros";return "comida"}
  return null}
function vCostoJornal(){
  const mes=S.filt.mes==="todo"?"todo":S.filt.mes,enMes=x=>mes==="todo"||(x.fecha||"").startsWith(mes);
  const eg=S.movs.filter(m=>m.tipo==="egreso"&&enMes(m));
  const sueldos=eg.filter(m=>m.obra==="_jornales"||/^sueldos$|adelanto|jornales de la semana/i.test(m.categoria||"")&&m.obra!=="_sueldos").reduce((a,m)=>a+(+m.monto||0),0);
  const g={comida:0,vivienda:0,viaticos:0,otros:0},det={comida:[],vivienda:[],viaticos:[],otros:[]};
  for(const m of eg){const t=tipoGastoEmp(m);if(t){g[t]+=+m.monto||0;det[t].push(m)}}
  const jor=S.jorn.filter(enMes).reduce((a,j)=>a+(+j.cantidad||0),0);
  const extra=g.comida+g.vivienda+g.viaticos+g.otros,total=sueldos+extra;
  const pj=jor?total/jor:0,cfg=num(S.cfg.costoJornal),pc=num(S.cfg.precioJornal);
  const fijos=eg.filter(m=>m.obra==="_sueldos").reduce((a,m)=>a+(+m.monto||0),0),ofi=eg.filter(m=>m.obra==="_oficina").reduce((a,m)=>a+(+m.monto||0),0);
  const est=fijos+ofi,pe=jor?est/jor:0;
  const porObra={};for(const m of [...det.comida,...det.vivienda,...det.viaticos,...det.otros]){const k=obraNombre(m.obra);porObra[k]=(porObra[k]||0)+(+m.monto||0)}
  const fila=(t,v)=>`<tr><td>${t}</td><td>${fmt(v)}</td><td class="note" style="text-align:right">${jor?fmt(v/jor)+" /jornal":""}</td></tr>`;
  return `<div class="row between">${selMes()}</div>
  <p class="note" style="margin:0">Todo lo que cuesta la gente de obra además del sueldo: comida, vivienda (alquiler, luz, gas) y viáticos. Sale de lo que ya cargás en las cajas; no hay que cargar nada aparte.</p>
  <section class="card"><table><tbody>${fila("Sueldos y adelantos de jornaleros",sueldos)}${fila("Comida de empleados",g.comida)}${fila("Vivienda (alquiler, luz, gas)",g.vivienda)}${fila("Viáticos y peajes",g.viaticos)}${g.otros?fila("Otros (farmacia, etc.)",g.otros):""}</tbody>
    <tfoot><tr><td>Total</td><td>${fmt(total)}</td><td></td></tr></tfoot></table>
    <p style="margin:10px 0 0">${jor} jornales cargados → <b>costo real por jornal: ${jor?fmt(pj):"—"}</b></p>
    ${jor&&cfg?`<p class="note" style="margin:4px 0 0">En la configuración figura ${fmt(cfg)} como costo del jornal.</p>`:""}</section>
  <section class="card"><h3 style="margin-bottom:6px">Estructura: sueldos fijos y oficina</h3>
    <p class="note" style="margin:0 0 8px">Los sueldos fijos (administración, encargados) y la oficina no son de una obra, pero se pagan gracias a los jornales que se cobran. Repartidos entre los jornales del período:</p>
    <table><tbody>${fila("Sueldos fijos",fijos)}${fila("Oficina",ofi)}</tbody><tfoot><tr><td>Estructura</td><td>${fmt(est)}</td><td class="note" style="text-align:right">${jor?fmt(pe)+" /jornal":""}</td></tr></tfoot></table>
    ${jor?`<p style="margin:10px 0 0">Costo completo por jornal (gente + estructura): <b>${fmt(pj+pe)}</b>${pc?` · precio al cliente ${fmt(pc)} → ganancia neta por jornal <b style="color:${pc-pj-pe<0?"var(--bad)":"var(--good)"}">${fmt(pc-pj-pe)}</b>`:""}</p>`:""}</section>
  ${Object.keys(porObra).length?`<section class="card"><h3 style="margin-bottom:8px">Comida, vivienda y viáticos por obra</h3><table><tbody>${Object.entries(porObra).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`<tr><td>${esc(k)}</td><td>${fmt(v)}</td></tr>`).join("")}</tbody></table></section>`:""}
  ${["comida","vivienda","viaticos"].map(k=>det[k].length?`<section class="card"><h3 style="margin-bottom:8px">${{comida:"Comida",vivienda:"Vivienda",viaticos:"Viáticos"}[k]} · detalle</h3><div class="list">${det[k].sort((a,b)=>(b.fecha||"").localeCompare(a.fecha||"")).map(m=>`<button class="item" data-edit-mov="${esc(m.id)}"><span class="t">${esc(m.detalle||m.categoria)}</span><span class="s">${esc(fdate(m.fecha))} · ${esc(obraNombre(m.obra))} · Caja ${esc(m.caja)}</span><span class="m">${fmt(m.monto)}</span></button>`).join("")}</div></section>`:"").join("")}
  <p class="note" style="margin:0">Para que quede bien separado, al cargar elegí la categoría “Comida empleados” o “Vivienda empleados”. Lo que está como “Gastos de empleados” se reparte solo según el detalle (alojamiento, luz y gas van a vivienda; el resto a comida).</p>`;
}
function vVehiculos(){
  const mes=S.filt.mes,enMes=m=>mes==="todo"||(m.fecha||"").startsWith(mes);
  const V=vehs();
  const mov=S.movs.filter(m=>m.tipo==="egreso"&&enMes(m));
  const comb=mov.filter(m=>rubroDe(m)==="Combustible"),viat=mov.filter(m=>rubroDe(m)==="Viáticos y peajes"),mant=mov.filter(m=>rubroDe(m)==="Mantenimiento de vehículos");
  const sum=a=>a.reduce((x,m)=>x+(+m.monto||0),0);
  const porObra={};for(const m of [...comb,...viat]){const k=obraNombre(m.obra);porObra[k]=(porObra[k]||0)+(+m.monto||0)}
  return `<div class="row between">${selMes()}</div>
  <div class="grid"><div class="card stat"><div class="lbl">Combustible</div><div class="num">${fmt(sum(comb))}</div></div>
    <div class="card stat"><div class="lbl">Viáticos y peajes</div><div class="num">${fmt(sum(viat))}</div></div>
    <div class="card stat"><div class="lbl">Mantenimiento</div><div class="num">${fmt(sum(mant))}</div></div></div>
  <div class="list">${V.map(v=>{const L=movsDeVeh(v).filter(enMes);const c=sum(L.filter(m=>rubroDe(m)==="Combustible")),mt=sum(L.filter(m=>rubroDe(m)!=="Combustible"));
    return `<button class="item" data-edit-veh="${esc(v.id)}"><span class="t">${esc(v.nombre)}${v.patente?" · "+esc(v.patente):""}</span><span class="s">Combustible ${fmt(c)} · Mantenimiento y otros ${fmt(mt)}${v.responsable?" · "+esc(v.responsable):""}</span><span class="m">${fmt(c+mt)}</span></button>`}).join("")||`<div class="empty">Todavía no hay vehículos. Tocá “+ Vehículo”.</div>`}</div>
  ${Object.keys(porObra).length?`<section class="card"><h3 style="margin-bottom:8px">Combustible y viáticos por obra</h3><table><tbody>${Object.entries(porObra).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`<tr><td>${esc(k)}</td><td>${fmt(v)}</td></tr>`).join("")}</tbody></table></section>`:""}
  <p class="note" style="margin:0">Al cargar un gasto de combustible o mantenimiento elegí el vehículo. Si no lo elegís, se lo asigna igual cuando el detalle dice su nombre (ej: “Combustible Amarok”).</p>
  <div class="fab"><button class="btn pri" data-new-veh>+ Vehículo</button></div>`;
}
function openVeh(v){
  const e=!!v;v=v||{nombre:"",clase:"vehiculo"};
  const L=e?movsDeVeh(v).sort((a,b)=>(b.fecha||"").localeCompare(a.fecha||"")):[];
  openSheet(`<form id="fv" style="display:flex;flex-direction:column;gap:12px">${sheetHead(e?v.nombre:"Nuevo vehículo")}
    <div class="two"><label class="f">Nombre<input id="v_nom" value="${esc(v.nombre)}" required placeholder="Ej: Amarok"></label><label class="f">Patente<input id="v_pat" value="${esc(v.patente||"")}"></label>
    <label class="f">Marca, modelo y año<input id="v_mod" value="${esc(v.marca||"")}"></label><label class="f">Quién la usa<input id="v_resp" value="${esc(v.responsable||"")}"></label>
    <label class="f">Valor $<input id="v_val" inputmode="decimal" value="${esc(v.valor||"")}"></label><label class="f">Vence el seguro<input type="date" id="v_seg" value="${esc(v.seguro||"")}"></label>
    <label class="f">Último service (km)<input id="v_km" inputmode="numeric" value="${esc(v.kmService||"")}"></label><label class="f">VTV vence<input type="date" id="v_vtv" value="${esc(v.vtv||"")}"></label></div>
    <label class="f">Notas<textarea id="v_not">${esc(v.notas||"")}</textarea></label>
    ${L.length?`<div><h3 style="margin-bottom:6px">Gastos de este vehículo · ${fmt(L.reduce((a,m)=>a+(+m.monto||0),0))}</h3><div class="list">${L.slice(0,40).map(m=>`<div class="item" style="cursor:default"><span class="t">${esc(m.detalle||m.categoria)}</span><span class="s">${esc(fdate(m.fecha))} · ${esc(m.categoria||"")} · Caja ${esc(m.caja)}</span><span class="m">${fmt(m.monto)}</span></div>`).join("")}</div></div>`:""}
    ${footBtns(e)}</form>`,sh=>{
    wireCommon(sh,"inventario",v.id);
    $("#fv").onsubmit=async ev=>{ev.preventDefault();const n=$("#v_nom").value.trim();if(!n)return toast("Falta el nombre");
      const d={clase:"vehiculo",nombre:n,patente:$("#v_pat").value.trim(),marca:$("#v_mod").value.trim(),responsable:$("#v_resp").value.trim(),valor:num($("#v_val").value),
        seguro:$("#v_seg").value,vtv:$("#v_vtv").value,kmService:num($("#v_km").value)||"",notas:$("#v_not").value.trim(),cantidad:1,estado:"Bueno",ubic:"galpon",creado:v.creado};
      if(await save("inventario",v.id,d)){closeSheet();toast("Guardado")}};
  });
}
function vEmpGastos(){
  const f=S.filt;const mes=f.mes==="todo"?"todo":f.mes;
  const meses=[...new Set(S.movs.map(m=>(m.fecha||"").slice(0,7)).filter(Boolean).concat(hoy().slice(0,7)))].sort().reverse();
  const L=S.movs.filter(m=>m.tipo==="egreso"&&EMP_IDS.includes(m.obra)&&(mes==="todo"||(m.fecha||"").startsWith(mes))).sort((a,b)=>(b.fecha||"").localeCompare(a.fecha||""));
  const tot=L.reduce((a,m)=>a+(+m.monto||0),0);
  const porT={},porC={};for(const m of L){porT[m.obra]=(porT[m.obra]||0)+(+m.monto||0);const c=m.categoria||"Varios";porC[c]=(porC[c]||0)+(+m.monto||0)}
  let html="",last="";for(const m of L){if(m.fecha!==last){html+=`<div class="day">${esc(dlabel(m.fecha))}</div>`;last=m.fecha}
    html+=`<button class="item" data-edit-mov="${esc(m.id)}"><span class="t">${esc(m.detalle||m.categoria)}</span><span class="s">${esc(obraNombre(m.obra))} · ${esc(m.categoria||"")} · Caja ${esc(m.caja)}</span><span class="m">− ${fmt(m.monto)}</span></button>`}
  return `<p class="note" style="margin:0">Gastos que no son de una obra: galpón, herramientas que quedan en la empresa, oficina, sueldos fijos y gastos personales de Federico. Se cargan como un movimiento de caja eligiendo en “Obra” una opción de “Sin obra”.</p>
  <div class="row between"><label class="f" style="flex:1;min-width:160px">Mes<select id="mesSel"><option value="todo" ${mes==="todo"?"selected":""}>Todos</option>${meses.map(m=>`<option value="${m}" ${mes===m?"selected":""}>${esc(mlabel(m))}</option>`).join("")}</select></label>
  <div class="stat card" style="padding:8px 12px"><div class="lbl">Total</div><div class="num neg">${fmt(tot)}</div></div></div>
  ${L.length?`<section class="card"><h3 style="margin-bottom:8px">Por tipo</h3><table><tbody>${Object.entries(porT).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`<tr><td>${esc(obraNombre(k))}</td><td>${fmt(v)}</td></tr>`).join("")}</tbody></table>
  <h3 style="margin:14px 0 8px">Por categoría</h3><table><tbody>${Object.entries(porC).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`<tr><td>${esc(k)}</td><td>${fmt(v)}</td></tr>`).join("")}</tbody></table></section>`:""}
  <div class="list">${html||`<div class="empty">No hay gastos de empresa ${mes==="todo"?"":"en "+esc(mlabel(mes))}.</div>`}</div>
  <div class="fab"><button class="btn pri" data-new-emp>+ Gasto de empresa</button></div>`;
}
function vInventario(){
  const u=S.filt.ubic||"todas";
  const ubics=["galpon",...new Set(herrs().map(i=>i.ubic).filter(x=>x&&x!=="galpon"))];
  let L=herrs().sort((a,b)=>(a.nombre||"").localeCompare(b.nombre||""));if(u!=="todas")L=L.filter(i=>(i.ubic||"galpon")===u);
  const valor=herrs().reduce((a,i)=>a+(+i.valor||0)*(+i.cantidad||1),0);
  const malos=herrs().filter(i=>["Para reparar","Roto","Perdido"].includes(i.estado)).length;
  const linked=new Set(S.inv.map(i=>i.movId).filter(Boolean));
  const pend=S.movs.filter(m=>m.tipo==="egreso"&&/herramient/i.test(m.categoria||"")&&!linked.has(m.id)).sort((a,b)=>(b.fecha||"").localeCompare(a.fecha||"")).slice(0,15);
  return `<div class="grid"><div class="card stat"><div class="lbl">Herramientas</div><div class="num">${herrs().reduce((a,i)=>a+(+i.cantidad||1),0)}</div></div>
    <div class="card stat"><div class="lbl">Valor de compra</div><div class="num">${fmt(valor)}</div></div>
    <div class="card stat"><div class="lbl">A reparar / rotas / perdidas</div><div class="num ${malos?"neg":""}">${malos}</div></div></div>
  <div class="row between"><div class="chips" style="flex:1"><button class="chip" data-ubic="todas" aria-pressed="${u==="todas"}">Todas</button>${ubics.map(x=>`<button class="chip" data-ubic="${esc(x)}" aria-pressed="${u===x}">${esc(ubicNombre(x))}</button>`).join("")}</div>${dl?`<button class="btn sm" id="expInv">Descargar</button>`:""}</div>
  <div class="list">${L.map(i=>`<button class="item" data-edit-inv="${esc(i.id)}"><span class="t">${esc(i.nombre)}${+i.cantidad>1?` ×${+i.cantidad}`:""}</span>
    <span class="s">${esc(ubicNombre(i.ubic))}${i.responsable?" · "+esc(i.responsable):""}${i.marca?" · "+esc(i.marca):""}</span>
    <span class="m"><span class="pill ${i.estado==="Bueno"||!i.estado?"p-good":i.estado==="Regular"?"p-warn":"p-bad"}">${esc(i.estado||"Bueno")}</span></span></button>`).join("")||`<div class="empty">Todavía no hay herramientas cargadas.</div>`}</div>
  ${pend.length?`<section class="card"><h3 style="margin-bottom:6px">Compras de herramientas para inventariar</h3><p class="note" style="margin:0 0 8px">Salen de la caja (categoría Herramientas y equipos). Tocá una para pasarla al inventario.</p>
    <div class="list">${pend.map(m=>`<button class="item" data-inv-from="${esc(m.id)}"><span class="t">${esc(m.detalle||"Herramienta")}</span><span class="s">${esc(fdate(m.fecha))} · ${esc(obraNombre(m.obra))}</span><span class="m">${fmt(m.monto)}</span></button>`).join("")}</div></section>`:""}
  <div class="fab"><button class="btn pri" data-new-inv>+ Herramienta</button></div>`;
}
function openInv(it,preset){
  const e=!!it; it=it||{nombre:"",cantidad:1,estado:"Bueno",ubic:"galpon",fechaCompra:hoy(),...(preset||{})};
  const ubOpts=`<option value="galpon" ${!it.ubic||it.ubic==="galpon"?"selected":""}>Depósito / Galpón</option><option value="persona" ${it.ubic==="persona"?"selected":""}>Prestada a una persona</option><optgroup label="Obras">${sortObras(S.obras).filter(o=>o.estado!=="Terminada"||o.id===it.ubic).map(o=>`<option value="${esc(o.id)}" ${it.ubic===o.id?"selected":""}>${esc(o.nombre)}</option>`).join("")}</optgroup>`;
  const hist=(it.historial||[]).slice().reverse();
  openSheet(`<form id="fi" style="display:flex;flex-direction:column;gap:12px">${sheetHead(e?it.nombre:"Nueva herramienta")}
    <label class="f">Herramienta<input id="i_nom" value="${esc(it.nombre)}" required placeholder="Ej: Soldadora inverter 200A"></label>
    <div class="two"><label class="f">Cantidad<input id="i_cant" inputmode="numeric" value="${esc(it.cantidad||1)}"></label>
    <label class="f">Estado<select id="i_est" data-lista="invEstado">${[...new Set([...lx("invEstado",EST_INV),...(it.estado?[it.estado]:[])])].map(x=>`<option ${it.estado===x?"selected":""}>${esc(x)}</option>`).join("")}${optAdd()}</select></label>
    <label class="f">Dónde está<select id="i_ubic">${ubOpts}</select></label><label class="f">Responsable<input id="i_resp" value="${esc(it.responsable||"")}" placeholder="Quién la tiene"></label>
    <label class="f">Marca / modelo<input id="i_marca" value="${esc(it.marca||"")}"></label><label class="f">N° de serie<input id="i_serie" value="${esc(it.serie||"")}"></label>
    <label class="f">Fecha de compra<input type="date" id="i_fecha" value="${esc(it.fechaCompra||"")}"></label><label class="f">Valor de compra $<input id="i_val" inputmode="decimal" value="${esc(it.valor||"")}"></label></div>
    <label class="f">Notas<textarea id="i_not">${esc(it.notas||"")}</textarea></label>
    ${hist.length?`<div><h3 style="margin-bottom:6px">Movimientos de la herramienta</h3><div class="list">${hist.map(x=>`<div class="item" style="cursor:default"><span class="t">${esc(ubicNombre(x.de))} → ${esc(ubicNombre(x.a))}</span><span class="s">${esc(fdate(x.fecha))}${x.resp?" · "+esc(x.resp):""}</span></div>`).join("")}</div></div>`:""}
    ${footBtns(e)}</form>`,sh=>{
    wireCommon(sh,"inventario",it.id);
    $("#fi").onsubmit=async ev=>{ev.preventDefault();const n=$("#i_nom").value.trim();if(!n)return toast("Falta el nombre");
      const ub=$("#i_ubic").value,resp=$("#i_resp").value.trim();const historial=[...(it.historial||[])];
      if(e&&(it.ubic||"galpon")!==ub)historial.push({fecha:hoy(),de:it.ubic||"galpon",a:ub,resp});
      const d={nombre:n,cantidad:num($("#i_cant").value)||1,estado:$("#i_est").value,ubic:ub,responsable:resp,marca:$("#i_marca").value.trim(),serie:$("#i_serie").value.trim(),
        fechaCompra:$("#i_fecha").value,valor:num($("#i_val").value),notas:$("#i_not").value.trim(),historial,movId:it.movId||"",creado:it.creado};
      if(await save("inventario",it.id,d)){closeSheet();toast(e&&(it.ubic||"galpon")!==ub?"Herramienta movida a "+ubicNombre(ub):"Guardado")}};
  });
}
function exportInv(){
  saveFile(`inventario_herramientas_${hoy()}.csv`,[["Herramienta","Cantidad","Estado","Ubicación","Responsable","Marca/modelo","N° serie","Fecha compra","Valor $","Notas"],
    ...herrs().sort((a,b)=>(a.nombre||"").localeCompare(b.nombre||"")).map(i=>[i.nombre,i.cantidad||1,i.estado||"",ubicNombre(i.ubic),i.responsable||"",i.marca||"",i.serie||"",fdate(i.fechaCompra),Math.round(+i.valor||0),i.notas||""])]);
}

/* ---------- sueldos ---------- */
function semanaDef(){const d=new Date();const a=new Date(d);a.setDate(d.getDate()-((d.getDay()+6)%7));const b=new Date(a);b.setDate(a.getDate()+5);return [isoD(a),isoD(b)]}
const empNombre=id=>(S.emp.find(e=>e.id===id)||{nombre:"(empleado borrado)"}).nombre;
function adelantosDe(empId,desde,hasta){return S.movs.filter(m=>m.empleadoId===empId&&/adelanto/i.test(m.categoria||"")&&m.fecha>=desde&&m.fecha<=hasta)}
function liqAbrir(desde,hasta){
  const saved=S.liqs.find(l=>l.id==="sem-"+desde);
  if(saved){S.liq={desde:saved.desde,hasta:saved.hasta,caja:saved.caja||"Numa",filas:Object.fromEntries((saved.filas||[]).map(f=>[f.empId,{nombre:f.nombre,tipo:f.tipo,dias:f.dias,jornal:f.jornal,fijo:f.fijo,desc:f.desc||"",obra:f.obra||""}])),saved:true,saved_ids:new Set((saved.filas||[]).map(f=>f.empId))}}
  else S.liq={desde,hasta,caja:"Numa",filas:{},saved:false};
}
function liqFilas(){
  const L=S.liq,ids=new Set([...S.emp.filter(e=>e.activo!==false).map(e=>e.id),...Object.keys(L.filas)]);
  return [...ids].map(id=>{const e=S.emp.find(x=>x.id===id)||{id,nombre:(L.filas[id]||{}).nombre||empNombre(id),tipo:(L.filas[id]||{}).tipo||"jornal"};const f=L.filas[id]||{};
    const tipo=e.tipo||"jornal",jornal=f.jornal!=null&&f.jornal!==""?num(f.jornal):num(e.jornal),fijo=f.fijo!=null&&f.fijo!==""?num(f.fijo):num(e.sueldoFijo),dias=num(f.dias),desc=num(f.desc);
    const fuera=L.saved&&!L.saved_ids.has(id)&&!dias; /* planilla guardada: quien no estaba no suma solo */
    const total=fuera?0:tipo==="fijo"?fijo:dias*jornal,adelanto=fuera?0:adelantosDe(id,L.desde,L.hasta).reduce((a,m)=>a+(+m.monto||0),0);
    const obra=f.obra!=null?f.obra:obraHabitual(id,e);
    return {empId:id,nombre:e.nombre,tipo,dias,jornal,fijo,total,adelanto,desc,obra,saldo:total-adelanto-desc}}).sort((a,b)=>(a.tipo==="fijo")-(b.tipo==="fijo")||b.jornal-a.jornal||a.nombre.localeCompare(b.nombre));
}
function obraHabitual(id,e){const ls=[...S.liqs].sort((a,b)=>(b.desde||"").localeCompare(a.desde||""));
  for(const l of ls){const f=(l.filas||[]).find(x=>x.empId===id&&x.obra);if(f)return f.obra}return (e&&e.obra)||""}
function liqObraHtml(F){const por={};let sin=0;for(const f of F){if(f.tipo==="fijo"||!f.total)continue;if(f.obra)por[f.obra]=(por[f.obra]||0)+f.total;else sin+=f.total}
  if(!Object.keys(por).length&&!sin)return "";
  return `<h3 style="margin-bottom:6px">Sueldos de albañiles por obra</h3><table><tbody>${Object.entries(por).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`<tr><td>${esc(obraNombre(k))}</td><td>${fmt(v)}</td></tr>`).join("")}
    ${sin?`<tr><td>Sin obra asignada <span class="note">(se reparte según los jornales cargados)</span></td><td>${fmt(sin)}</td></tr>`:""}</tbody></table>
    <p class="note" style="margin:6px 0 0">Con la planilla guardada, el resultado de cada obra usa estos sueldos reales en vez del costo promedio del jornal.</p>`}
function obraOptsCargo(sel){return `<option value="">Obra…</option>${sortObras(S.obras).filter(o=>o.estado!=="Terminada"||o.id===sel).map(o=>`<option value="${esc(o.id)}" ${sel===o.id?"selected":""}>${esc(o.nombre)}</option>`).join("")}`}
function liqTot(F){const t={total:0,adelanto:0,desc:0,saldo:0,jorTotal:0,jorSaldo:0,fijSaldo:0,dias:0};for(const f of F){t.total+=f.total;t.adelanto+=f.adelanto;t.desc+=f.desc||0;t.saldo+=f.saldo;
  if(f.tipo==="fijo")t.fijSaldo+=f.saldo;else{t.jorTotal+=f.total;t.jorSaldo+=f.saldo;t.dias+=f.dias}}return t}
function vSueldos(){
  const tab=S.filt.sue||"liq";
  const pend=(S.liqsPend||[]).filter(l=>l.estado!=="borrador");
  return `<div class="row between"><h2>Sueldos</h2><button class="btn sm pri" id="lq_pdf">Subir planilla (PDF)</button></div>
  ${pend.length?`<section class="card" style="border-color:var(--warn)"><h3 style="margin-bottom:6px">Planillas recibidas para revisar</h3><div class="list">${pend.map(l=>`<button class="item" data-pend="${esc(l.id)}"><span class="t">Semana ${esc(fdate(l.desde))} al ${esc(fdate(l.hasta))}</span><span class="s">Subida por ${esc(l.subidaPor||"encargado")} · ${(l.filasPdf||[]).length} personas</span><span class="m">${fmt(l.totalPdf||0)}</span></button>`).join("")}</div></section>`:""}
  <div class="seg" style="max-width:520px"><button type="button" data-sue="liq" aria-pressed="${tab==="liq"}">Planilla semanal</button><button type="button" data-sue="emp" aria-pressed="${tab==="emp"}">Empleados (${S.emp.filter(e=>e.activo!==false).length})</button><button type="button" data-sue="hist" aria-pressed="${tab==="hist"}">Historial</button></div>
  ${tab==="liq"?vLiq():tab==="emp"?vEmpleados():vLiqHist()}`;
}
function vLiq(){
  if(!S.liq){const [a,b]=semanaDef();liqAbrir(a,b)}
  const L=S.liq,F=liqFilas(),T=liqTot(F);
  const sav=S.liqs.find(l=>l.id==="sem-"+L.desde);
  const jw=S.jorn.filter(j=>j.fecha>=L.desde&&j.fecha<=L.hasta).reduce((a,j)=>a+(+j.cantidad||0),0);
  return `<div class="two"><label class="f">Desde<input type="date" id="lq_d" value="${esc(L.desde)}"></label><label class="f">Hasta (día de pago)<input type="date" id="lq_h" value="${esc(L.hasta)}"></label></div>
  ${sav?`<div class="row">${sav.pagado?`<span class="pill p-good">Pagada el ${esc(fdate(sav.fechaPago||""))} · ${esc(cajasDe(sav))}</span>`:pagadoDe(sav)>0?`<span class="pill p-warn">Pago parcial ${fmt(pagadoDe(sav))} (${esc(cajasDe(sav))}) · falta ${fmt((+sav.saldo||0)-pagadoDe(sav))}</span>`:`<span class="pill p-warn">Guardada, sin registrar el pago</span>`}</div>`:""}
  ${F.length?`<div class="list" id="lq_rows">${F.map(f=>`<div class="item" style="cursor:default;grid-template-columns:1fr auto auto auto;align-items:center" data-row="${esc(f.empId)}">
    <span><span class="t">${esc(f.nombre)}</span><br><span class="s">${f.tipo==="fijo"?"Sueldo fijo "+fmt(f.fijo):"Jornal "+fmt(f.jornal)}</span>${f.tipo==="fijo"?"":`<br><select data-obr="${esc(f.empId)}" aria-label="Obra de ${esc(f.nombre)}" style="margin-top:4px;padding:4px 6px;font-size:13px;max-width:150px">${obraOptsCargo(f.obra)}</select>`}</span>
    ${f.tipo==="fijo"?`<span></span>`:`<label class="f" style="width:64px">Días<input data-dias="${esc(f.empId)}" inputmode="decimal" value="${f.dias||""}" placeholder="0" style="padding:8px;text-align:center"></label>`}
    <label class="f" style="width:92px" title="Pasajes u otros descuentos">Desc.<input data-desc="${esc(f.empId)}" inputmode="decimal" value="${f.desc||""}" placeholder="0" style="padding:8px;text-align:right"></label>
    <span style="text-align:right;font-variant-numeric:tabular-nums;min-width:118px"><b data-c="saldo">${fmt(f.saldo)}</b><br><span class="note" data-c="det">${fmt(f.total)}${f.adelanto?` − adel. ${fmt(f.adelanto)}`:""}${f.desc?` − desc. ${fmt(f.desc)}`:""}</span></span></div>`).join("")}</div>`
    :`<div class="card empty">No hay empleados cargados. Sumalos en la pestaña Empleados.</div>`}
  <section class="card" id="lq_tot">${liqTotHtml(T,jw)}</section>
  <section class="card" id="lq_obra">${liqObraHtml(F)}</section>
  <div class="row"><button class="btn" data-new-adel>+ Adelanto</button><button class="btn" id="lq_save">Guardar planilla</button><button class="btn pri" id="lq_pay">Registrar pago</button></div>
  <div class="row"><button class="btn sm" id="lq_copy">Copiar planilla</button>${dl?`<button class="btn sm" id="lq_csv">Descargar</button>`:""}</div>
  <p class="note" style="margin:0">Los adelantos se cargan con “+ Adelanto”: salen de la caja en el momento y se descuentan solos en la planilla de esa semana.</p>`;
}
function liqTotHtml(T,jw){const cj=jw&&T.jorTotal?T.jorTotal/jw:0;
  return `<table><tbody><tr><td>Sueldo total</td><td>${fmt(T.total)}</td></tr><tr><td>Adelantos</td><td>− ${fmt(T.adelanto)}</td></tr>${T.desc?`<tr><td>Pasajes y otros descuentos</td><td>− ${fmt(T.desc)}</td></tr>`:""}</tbody>
  <tfoot><tr><td>Saldo a pagar</td><td>${fmt(T.saldo)}</td></tr></tfoot></table>
  <p class="note" style="margin:8px 0 0">${T.dias} días de jornaleros en la planilla · ${jw} jornales cargados en obras esa semana${cj?` · costo real por jornal: <b>${fmt(cj)}</b>`:""}${jw&&T.dias&&Math.abs(jw-T.dias)>0.01?` · <b style="color:var(--warn)">no coinciden los días con los jornales cargados</b>`:""}</p>`}
function vEmpleados(){
  const L=[...S.emp].sort((a,b)=>(a.activo===false)-(b.activo===false)||(a.tipo==="fijo")-(b.tipo==="fijo")||a.nombre.localeCompare(b.nombre));
  return `<div class="list">${L.map(e=>`<button class="item" data-edit-emp="${esc(e.id)}"><span class="t">${esc(e.nombre)}</span><span class="s">${e.tipo==="fijo"?`Sueldo fijo <b>${esc(e.periodo||"semanal")}</b>`:"Por jornal"}${e.notas?" · "+esc(e.notas):""}</span>
    <span class="m">${e.activo===false?`<span class="pill p-mut">Inactivo</span>`:e.tipo==="fijo"?`${fmt(e.sueldoFijo)}<br><span class="note" style="font-weight:400">${({diario:"por día",semanal:"por semana",quincenal:"por quincena",mensual:"por mes"})[e.periodo||"semanal"]}</span>`:fmt(e.jornal)+" /día"}</span></button>`).join("")||`<div class="empty">Sin empleados.</div>`}</div>
  <div class="fab"><button class="btn pri" data-new-emp2>+ Empleado</button></div>`;
}
function vLiqHist(){
  const L=[...S.liqs].sort((a,b)=>(b.desde||"").localeCompare(a.desde||""));
  return `<div class="list">${L.map(l=>`<button class="item" data-open-liq="${esc(l.id)}"><span class="t">Semana ${esc(fdate(l.desde))} al ${esc(fdate(l.hasta))}${plLiqCaja(l)?" · "+esc(plLiqCaja(l)):""}</span>
    <span class="s">${(l.filas||[]).length} personas · adelantos ${fmt(l.adelanto)} · ${l.pagado?"pagada · "+esc(cajasDe(l)):pagadoDe(l)>0?"falta pagar "+fmt((+l.saldo||0)-pagadoDe(l)):"sin pagar"}</span><span class="m">${fmt(l.saldo)}</span></button>`).join("")||`<div class="empty">Todavía no hay planillas guardadas.</div>`}</div>`;
}
async function liqGuardar(extra){
  const L=S.liq,F=liqFilas(),T=liqTot(F),prev=S.liqs.find(l=>l.id==="sem-"+L.desde)||{};
  const d={desde:L.desde,hasta:L.hasta,caja:L.caja,filas:F.filter(f=>f.total||f.adelanto||f.desc),total:T.total,adelanto:T.adelanto,desc:T.desc,saldo:T.saldo,
    pagado:!!prev.pagado,fechaPago:prev.fechaPago||"",movIds:prev.movIds||{},...(prev.pagos?{pagos:prev.pagos,pagadoMonto:prev.pagadoMonto}:{}),creado:prev.creado,...(extra||{})};
  return await save("sueldos","sem-"+L.desde,d);
}
function bindSueldos(){
  const bp=$("#lq_pdf");if(bp)bp.onclick=()=>subirPlanillaPDF(false);
  document.querySelectorAll("[data-pend]").forEach(b=>b.onclick=()=>{const l=(S.liqsPend||[]).find(x=>x.id===b.dataset.pend);if(l&&l.origen==="app")return revisarPlanillaApp(l);if(l)revisarPlanilla({desde:l.desde,hasta:l.hasta,filas:l.filasPdf,notas:l.notas||[],pendId:l.id,subidaPor:l.subidaPor})});
  document.querySelectorAll("[data-sue]").forEach(b=>b.onclick=()=>{S.filt.sue=b.dataset.sue;render()});
  document.querySelectorAll("[data-edit-emp]").forEach(b=>b.onclick=()=>openEmp(S.emp.find(x=>x.id===b.dataset.editEmp)));
  document.querySelectorAll("[data-new-emp2]").forEach(b=>b.onclick=()=>openEmp());
  document.querySelectorAll("[data-open-liq]").forEach(b=>b.onclick=()=>{const l=S.liqs.find(x=>x.id===b.dataset.openLiq);if(!l)return;
    const cj=plLiqCaja(l);if(cj){S.plCajaAdm=cj;S.plSem=[l.desde,l.hasta];S.pl=null;location.hash="planilla";return}
    liqAbrir(l.desde,l.hasta);S.filt.sue="liq";render()});
  document.querySelectorAll("[data-new-adel]").forEach(b=>b.onclick=()=>openAdel());
  if(!$("#lq_d"))return;
  const L=S.liq;
  $("#lq_d").onchange=e=>{const d=e.target.value;if(!d)return;const b=new Date(d+"T12:00");b.setDate(b.getDate()+5);liqAbrir(d,isoD(b));render()};
  $("#lq_h").onchange=e=>{L.hasta=e.target.value||L.hasta;render()};
  document.querySelectorAll("[data-dias],[data-desc]").forEach(i=>i.oninput=()=>{const k=i.dataset.dias!=null?"dias":"desc",id=i.dataset[k];L.filas[id]={...(L.filas[id]||{}),[k]:i.value};
    const F=liqFilas(),f=F.find(x=>x.empId===id),row=document.querySelector(`[data-row="${CSS.escape(id)}"]`);
    row.querySelector('[data-c="saldo"]').textContent=fmt(f.saldo);row.querySelector('[data-c="det"]').textContent=fmt(f.total)+(f.adelanto?` − adel. ${fmt(f.adelanto)}`:"")+(f.desc?` − desc. ${fmt(f.desc)}`:"");
    const jw=S.jorn.filter(j=>j.fecha>=L.desde&&j.fecha<=L.hasta).reduce((a,j)=>a+(+j.cantidad||0),0);$("#lq_tot").innerHTML=liqTotHtml(liqTot(F),jw);$("#lq_obra").innerHTML=liqObraHtml(F)});
  document.querySelectorAll("[data-obr]").forEach(i=>i.onchange=()=>{const id=i.dataset.obr;L.filas[id]={...(L.filas[id]||{}),obra:i.value};$("#lq_obra").innerHTML=liqObraHtml(liqFilas())});
  $("#lq_save").onclick=async()=>{if(await liqGuardar())toast("Planilla guardada")};
  $("#lq_pay").onclick=()=>openPago();
  $("#lq_copy").onclick=async()=>{const F=liqFilas().filter(f=>f.total||f.adelanto),T=liqTot(F);
    const txt=`SINNER · Sueldos semana ${fdate(L.desde)} al ${fdate(L.hasta)}\n\n`+F.map(f=>`${f.nombre}: ${f.tipo==="fijo"?"fijo":f.dias+" días × "+fmt(f.jornal)} = ${fmt(f.total)}${f.adelanto?` − adelanto ${fmt(f.adelanto)}`:""}${f.desc?` − desc. ${fmt(f.desc)}`:""} → ${fmt(f.saldo)}`).join("\n")+`\n\nTOTAL: ${fmt(T.total)} · Adelantos: ${fmt(T.adelanto)}${T.desc?" · Descuentos: "+fmt(T.desc):""} · A PAGAR: ${fmt(T.saldo)}`;
    try{await navigator.clipboard.writeText(txt);toast("Planilla copiada")}catch(e){toast("No se pudo copiar")}};
  const c=$("#lq_csv");if(c)c.onclick=()=>{const F=liqFilas().filter(f=>f.total||f.adelanto),T=liqTot(F);
    saveFile(`sueldos_${L.desde}.csv`,[["Sinner - Planilla de sueldos "+fdate(L.desde)+" al "+fdate(L.hasta)],[],["Empleado","Días","Jornal","Sueldo fijo","Sueldo total","Adelanto","Descuentos","Saldo a pagar"],
      ...F.map(f=>[f.nombre,f.tipo==="fijo"?"":f.dias,f.tipo==="fijo"?"":f.jornal,f.tipo==="fijo"?f.fijo:"",f.total,f.adelanto||"",f.desc||"",f.saldo]),[],["TOTAL GENERAL","","","",T.total,T.adelanto,T.desc,T.saldo]])};
}
function openEmp(e){
  const ed=!!e;e=e||{nombre:"",tipo:"jornal",jornal:"",sueldoFijo:"",activo:true};
  openSheet(`<form id="fe" style="display:flex;flex-direction:column;gap:12px">${sheetHead(ed?e.nombre:"Nuevo empleado")}
    <label class="f">Nombre<input id="e_nom" value="${esc(e.nombre)}" required></label>
    <div class="two"><label class="f">Cobra<select id="e_tipo"><option value="jornal" ${e.tipo!=="fijo"?"selected":""}>Por jornal (día)</option><option value="fijo" ${e.tipo==="fijo"?"selected":""}>Sueldo fijo</option></select></label>
    <label class="f" id="w_jor">Jornal por día $<input id="e_jor" inputmode="decimal" value="${esc(e.jornal||"")}"></label>
    <label class="f" id="w_fij">Sueldo fijo $ (por cada pago)<input id="e_fij" inputmode="decimal" value="${esc(e.sueldoFijo||"")}"></label>
    <label class="f" id="w_per">Se le paga<select id="e_per">${[["diario","Por día trabajado (se suma en la semana)"],["semanal","Todas las semanas (sábado)"],["quincenal","Por quincena (día 15 y fin de mes)"],["mensual","Una vez por mes (fin de mes)"]].map(([k,l])=>`<option value="${k}" ${(e.periodo||"semanal")===k?"selected":""}>${l}</option>`).join("")}</select></label>
    <label class="f">Estado<select id="e_act"><option value="1" ${e.activo!==false?"selected":""}>Activo</option><option value="0" ${e.activo===false?"selected":""}>Ya no trabaja</option></select></label></div>
    <label class="f">Notas<input id="e_not" value="${esc(e.notas||"")}" placeholder="Ej: oficial, ayudante, CUIL…"></label>
    ${footBtns(ed&&!S.liqs.some(l=>(l.filas||[]).some(f=>f.empId===e.id)))}</form>`,sh=>{
    wireCommon(sh,"empleados",e.id);
    const upd=()=>{const f=$("#e_tipo").value==="fijo";$("#w_jor").style.display=f?"none":"";$("#w_fij").style.display=f?"":"none"};$("#e_tipo").onchange=upd;upd();
    $("#fe").onsubmit=async ev=>{ev.preventDefault();const n=$("#e_nom").value.trim();if(!n)return toast("Falta el nombre");
      const {id:_i,_por:_p,por:_q,...ant}=ed?e:{};
      if(await save("empleados",e.id,{...ant,nombre:n,tipo:$("#e_tipo").value,jornal:num($("#e_jor").value),sueldoFijo:num($("#e_fij").value),periodo:$("#e_per").value,activo:$("#e_act").value==="1",notas:$("#e_not").value.trim(),creado:e.creado})){closeSheet();toast("Empleado guardado")}};
  });
}
function openAdel(){
  const act=S.emp.filter(e=>e.activo!==false).sort((a,b)=>a.nombre.localeCompare(b.nombre));
  if(!act.length)return toast("Primero cargá los empleados");
  openSheet(`<form id="fa" style="display:flex;flex-direction:column;gap:12px">${sheetHead("Adelanto de sueldo")}
    <div class="two"><label class="f">Empleado<select id="a_emp">${act.map(e=>`<option value="${esc(e.id)}">${esc(e.nombre)}</option>`).join("")}</select></label>
    <label class="f">Fecha<input type="date" id="a_fecha" value="${hoy()}"></label>
    <label class="f">Monto $<input id="a_monto" inputmode="decimal" required></label>
    <label class="f">Sale de la caja<select id="a_caja">${CAJAS.map(c=>`<option ${c==="Numa"?"selected":""}>${c}</option>`).join("")}</select></label></div>
    <label class="f">Nota<input id="a_nota" placeholder="Opcional"></label>
    ${footBtns(false)}</form>`,sh=>{
    sh.querySelector("[data-close]").onclick=closeSheet;
    $("#fa").onsubmit=async ev=>{ev.preventDefault();const m=num($("#a_monto").value);if(!m)return toast("Falta el monto");const id=$("#a_emp").value;
      if(!confirmarDuplicado({fecha:$("#a_fecha").value,tipo:"egreso",caja:$("#a_caja").value,monto:m},null))return;
      if(await save("movimientos",null,{fecha:$("#a_fecha").value,tipo:"egreso",caja:$("#a_caja").value,obra:"_jornales",categoria:"Adelantos de empleados",monto:m,
        detalle:"Adelanto "+empNombre(id)+($("#a_nota").value.trim()?" – "+$("#a_nota").value.trim():""),empleadoId:id})){closeSheet();toast("Adelanto cargado")}};
  });
}
function pagosDe(l){if(!l)return [];if(Array.isArray(l.pagos))return l.pagos;const m=l.movIds||{},o=[];
  if(m.jor)o.push({tipo:"jor",caja:l.caja,movId:m.jor,fecha:l.fechaPago});if(m.fij)o.push({tipo:"fij",caja:l.caja,movId:m.fij,fecha:l.fechaPago});
  for(const x of o){const mv=S.movs.find(v=>v.id===x.movId);x.monto=mv?+mv.monto||0:0;if(mv)x.caja=mv.caja}return o}
const pagadoDe=l=>pagosDe(l).reduce((a,x)=>a+(+x.monto||0),0);
function cajasDe(l){return [...new Set(pagosDe(l).filter(x=>+x.monto>0).map(x=>x.caja))].join(" + ")||l.caja||""}
function openPago(){
  const L=S.liq,F=liqFilas(),T=liqTot(F),prev=S.liqs.find(l=>l.id==="sem-"+L.desde)||{};
  if(!T.saldo&&!T.total)return toast("La planilla está vacía");
  const jw=S.jorn.filter(j=>j.fecha>=L.desde&&j.fecha<=L.hasta);const jc=jw.reduce((a,j)=>a+(+j.cantidad||0),0);const cj=jc&&T.jorTotal?T.jorTotal/jc:0;
  const viejos=pagosDe(prev);
  let lin=viejos.length?viejos.map(x=>({...x})):[{tipo:"jor",caja:L.caja||"Numa",monto:T.jorSaldo,fecha:L.hasta},{tipo:"fij",caja:L.caja||"Numa",monto:T.fijSaldo,fecha:L.hasta}].filter(x=>x.monto>0);
  const fila=(x,i)=>`<div class="item" style="cursor:default;grid-template-columns:1fr 1fr;gap:8px" data-pl="${i}">
      <label class="f">Caja<select data-k="caja">${CAJAS.map(c=>`<option ${x.caja===c?"selected":""}>${c}</option>`).join("")}</select></label>
      <label class="f">Importe<input data-k="monto" inputmode="decimal" value="${x.monto||""}" placeholder="0"></label>
      <label class="f">Qué se paga<select data-k="tipo"><option value="jor" ${x.tipo!=="fij"?"selected":""}>Jornaleros</option><option value="fij" ${x.tipo==="fij"?"selected":""}>Sueldos fijos</option></select></label>
      <label class="f">Fecha<input type="date" data-k="fecha" value="${esc(x.fecha||L.hasta)}"></label>
      <span class="note">${x.nota?esc(x.nota):""}</span><button type="button" class="btn sm" data-del-pl="${i}" style="justify-self:end">Quitar</button></div>`;
  const leer=()=>{lin=[...document.querySelectorAll("[data-pl]")].map((r,i)=>({...lin[i],caja:r.querySelector('[data-k="caja"]').value,monto:num(r.querySelector('[data-k="monto"]').value),tipo:r.querySelector('[data-k="tipo"]').value,fecha:r.querySelector('[data-k="fecha"]').value}))};
  const resumen=()=>{const pj=lin.filter(x=>x.tipo!=="fij").reduce((a,x)=>a+(+x.monto||0),0),pf=lin.filter(x=>x.tipo==="fij").reduce((a,x)=>a+(+x.monto||0),0),f=T.saldo-pj-pf;
    return `<table><tbody><tr><td>Jornaleros: a pagar ${fmt(T.jorSaldo)}</td><td>cargado ${fmt(pj)}</td></tr><tr><td>Sueldos fijos: a pagar ${fmt(T.fijSaldo)}</td><td>cargado ${fmt(pf)}</td></tr></tbody>
      <tfoot><tr><td>${f>0.5?"Falta pagar":f<-0.5?"Pagado de más":"Completo"}</td><td>${fmt(Math.abs(f))}</td></tr></tfoot></table>`};
  openSheet(`<form id="fpg" style="display:flex;flex-direction:column;gap:12px">${sheetHead("Registrar pago de sueldos")}
    <p style="margin:0">Semana ${esc(fdate(L.desde))} al ${esc(fdate(L.hasta))} · saldo a pagar <b>${fmt(T.saldo)}</b></p>
    <p class="note" style="margin:0">Si el pago salió de varias cajas, cargá una línea por cada caja. Si todavía falta pagar una parte, cargá solo lo pagado y después volvé a entrar.</p>
    <div class="list" id="pg_lin">${lin.map(fila).join("")}</div>
    <div><button type="button" class="btn sm" id="pg_add">+ Otra caja</button></div>
    <section class="card" id="pg_res">${resumen()}</section>
    ${cj?`<label class="row" style="font-size:14px;font-weight:600;flex-wrap:nowrap;align-items:flex-start"><input type="checkbox" id="pg_cj" checked style="margin-top:3px"> Usar ${fmt(cj)} como costo de cada jornal de esa semana (${jc} jornales), así el resultado de las obras usa lo que se pagó de verdad</label>`:""}
    ${viejos.length?`<div class="banner">Esta semana ya tenía pagos cargados: se corrigen los mismos movimientos, no se duplica.</div>`:""}
    <div class="row between"><span></span><button class="btn pri" type="submit">Guardar pago</button></div></form>`,sh=>{
    sh.querySelector("[data-close]").onclick=closeSheet;
    const pintar=()=>{$("#pg_lin").innerHTML=lin.map(fila).join("");bindL()};
    const bindL=()=>{sh.querySelectorAll("[data-pl] input,[data-pl] select").forEach(i=>i.oninput=i.onchange=()=>{leer();$("#pg_res").innerHTML=resumen()});
      sh.querySelectorAll("[data-del-pl]").forEach(b=>b.onclick=()=>{leer();lin.splice(+b.dataset.delPl,1);pintar();$("#pg_res").innerHTML=resumen()})};
    bindL();
    $("#pg_add").onclick=()=>{leer();const pj=lin.filter(x=>x.tipo!=="fij").reduce((a,x)=>a+(+x.monto||0),0),pf=lin.filter(x=>x.tipo==="fij").reduce((a,x)=>a+(+x.monto||0),0);
      const fj=T.jorSaldo-pj,ff=T.fijSaldo-pf;lin.push({tipo:fj>0.5||ff<=0.5?"jor":"fij",caja:"Numa",monto:Math.max(0,fj>0.5?fj:ff),fecha:L.hasta});pintar();$("#pg_res").innerHTML=resumen()};
    $("#fpg").onsubmit=async ev=>{ev.preventDefault();leer();
      if(lin.some(x=>!(x.monto>0)))return toast("Hay una línea sin importe");
      const per=`semana ${fdate(L.desde)} al ${fdate(L.hasta)}`,libres=viejos.map(x=>x.movId).filter(Boolean),out=[];
      try{
        for(const x of lin){const reuse=x.movId&&libres.includes(x.movId)?x.movId:undefined;if(reuse)libres.splice(libres.indexOf(reuse),1);
          const ref=db.collection("movimientos").doc(reuse);const fij=x.tipo==="fij";
          await ref.set({fecha:x.fecha||L.hasta,tipo:"egreso",caja:x.caja,obra:fij?"_sueldos":"_jornales",categoria:fij?"Sueldos fijos":"Sueldos",monto:x.monto,
            detalle:(fij?"Sueldos fijos ":"Sueldos jornaleros ")+per+(x.nota?" – "+x.nota:""),liquidacion:"sem-"+L.desde,creado:Date.now()});
          out.push({tipo:x.tipo,caja:x.caja,monto:x.monto,fecha:x.fecha||L.hasta,movId:ref.id,...(x.nota?{nota:x.nota}:{})})}
        for(const id of libres)await db.collection("movimientos").doc(id).delete();
        if(cj&&$("#pg_cj")&&$("#pg_cj").checked){for(const j of jw){if(Math.abs((+j.costoUnit||0)-cj)>0.5){const {id,_por,...rest}=j;await db.collection("jornales").doc(id).set({...rest,costoUnit:Math.round(cj*100)/100})}}}
        const tot=out.reduce((a,x)=>a+x.monto,0),ult=out.map(x=>x.fecha).sort().pop()||"";
        L.caja=out[0]?out[0].caja:L.caja;
        await liqGuardar({pagos:out,movIds:{},pagado:tot>=T.saldo-0.5,pagadoMonto:tot,fechaPago:ult,caja:[...new Set(out.map(x=>x.caja))].join(" + ")});
        closeSheet();toast(tot>=T.saldo-0.5?"Pago registrado":"Pago parcial registrado: falta "+fmt(T.saldo-tot));
      }catch(e){toast(errMsg(e))}};
  });
}

/* ---------- portada ---------- */
function vPortada(){
  const enc=isEnc(),hoyS=hoy(),logo=($(".logo")||{}).src||"";
  const act=obrasActivas().filter(o=>o.estado==="En curso");
  const falt=act.filter(o=>!bitEn(o.id,hoyS)&&!sabLibre(o.id,hoyS)).length;
  const hora=new Date().getHours(),saludo=hora<13?"Buen día":hora<20?"Buenas tardes":"Buenas noches";
  const nombre=(S.perfil&&S.perfil.nombre)||(typeof SUPABASE_URL==="undefined"?"Tami":"");
  const mesS=hoyS.slice(0,7),jm=S.jorn.filter(j=>(j.fecha||"").startsWith(mesS)).reduce((a,j)=>a+(+j.cantidad||0),0);
  const tiles=(enc?[
    ["inicio","Mi día","Lo que tenés que cargar hoy y tus últimos gastos."],
    ["caja","Mis gastos","Cargá los gastos de tu caja: materiales, combustible, comida."],
    ["jornales","Jornales","Anotá cuántos jornales se trabajaron por obra cada día."],
    ["bitacora","Bitácora","Registrá si se trabajó en la obra y, si no, por qué."],
    ...(puedeSue()?[["planilla","Planilla de sueldos","Cargá los días de cada uno, lo pagado y la plata que recibiste."]]:[]),
    ...(puedePres()?[["presupuestos","Presupuestos","Armá presupuestos con la lista de precios y el cálculo de pared."]]:[])
  ]:[
    ["inicio","Resumen","Saldo de cada caja, lo que entró y salió en el mes y cómo va cada obra."],
    ["caja","Caja","Entradas, salidas y pases entre cajas, con filtro por caja y por mes."],
    ["obras","Obras","Cobrado, gastos, jornales y resultado de cada obra, más el histórico de terminadas."],
    ["jornales","Jornales","Cantidad de jornales por obra y por día, con su costo."],
    ["bitacora","Bitácora","Parte diario de cada obra: si se trabajó y los motivos de demora."],
    ["presupuestos","Presupuestos","Armá presupuestos para clientes y calculá mano de obra y hormigón."],
    ["clientes","Clientes","Ficha de cada cliente: contacto, sus obras, pagos, presupuestos y recibos."],
    ["proveedores","Proveedores","Ficha de cada proveedor: rubro, contacto, compras, deuda y listas de precios."],
    ["sueldos","Sueldos","Planilla semanal: días, jornal de cada uno, adelantos y saldo a pagar."],
    ["empresa","Empresa","Gastos de la empresa (galpón, oficina, sueldos fijos) e inventario de herramientas."],
    ["buscar","Buscar","Encontrá cualquier movimiento por palabra, monto o fecha."]
  ]);
  return (enc?"":importBanner())+agendaAviso()+`
  <section class="hero">
    ${logo?`<img src="${logo}" alt="Sinner Construcciones" class="hero-logo">`:`<div class="hero-name">SINNER</div>`}
    <div class="mision"><span>Calidad</span><i></i><span>Eficiencia</span><i></i><span>Confort</span></div>
  </section>
  <div class="row between"><h2>${saludo}${nombre?", "+esc(nombre):""}</h2><span class="note">${esc(dlabel(hoyS))}</span></div>
  <div class="tiles">${tiles.map(([v,t,s])=>`<button class="tile" data-go="${v}"><b>${t}</b><span>${esc(s)}</span></button>`).join("")}</div>`;
}

/* ---------- buscador ---------- */
const norm=s=>String(s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
const isoD=d=>d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
function rango(k){const d=new Date();
  if(k==="hoy")return [hoy(),hoy()];
  if(k==="ayer"){d.setDate(d.getDate()-1);return [isoD(d),isoD(d)]}
  if(k==="semana"){d.setDate(d.getDate()-((d.getDay()+6)%7));return [isoD(d),hoy()]}
  if(k==="mes")return [hoy().slice(0,8)+"01",hoy()];
  if(k==="mesant"){const a=new Date(d.getFullYear(),d.getMonth()-1,1),b=new Date(d.getFullYear(),d.getMonth(),0);return [isoD(a),isoD(b)]}
  return ["",""]}
function vBuscar(){
  const q=S.q||(S.q={t:"",desde:"",hasta:"",que:"todo"});
  const adm=typeof isAdmin==="function"?isAdmin():true;
  const tipos=[["todo","Todo"],["movs",isEnc&&isEnc()?"Gastos":"Caja"],["jorn","Jornales"],["bit","Bitácora"]].concat(adm&&!(typeof isEnc==="function"&&isEnc())?[["pres","Presup."]]:[]);
  return `<h2>Buscar</h2>
  <label class="f">Qué buscás<input id="q_t" type="search" autocomplete="off" placeholder="Ej: cemento, Lucas, 60000, lluvia, Colegio" value="${esc(q.t)}"></label>
  <div class="chips">${[["hoy","Hoy"],["ayer","Ayer"],["semana","Esta semana"],["mes","Este mes"],["mesant","Mes pasado"],["todo","Cualquier fecha"]].map(([k,l])=>{const [a,b]=rango(k);return `<button class="chip" data-rng="${k}" aria-pressed="${q.desde===a&&q.hasta===b}">${l}</button>`}).join("")}</div>
  <div class="two"><label class="f">Desde<input type="date" id="q_d" value="${esc(q.desde)}"></label><label class="f">Hasta<input type="date" id="q_h" value="${esc(q.hasta)}"></label></div>
  <div class="seg" id="q_que">${tipos.map(([k,l])=>`<button type="button" data-que="${k}" aria-pressed="${q.que===k}">${l}</button>`).join("")}</div>
  <div id="q_res" style="display:flex;flex-direction:column;gap:12px">${buscarRes()}</div>`;
}
function buscarRes(){
  const q=S.q,W=norm(q.t).split(/\s+/).filter(Boolean);
  if(!W.length&&!q.desde&&!q.hasta)return `<div class="card empty">Escribí algo o elegí una fecha para buscar.</div>`;
  const inR=f=>(!q.desde||(f||"")>=q.desde)&&(!q.hasta||(f||"")<=q.hasta);
  const ok=parts=>{const t=norm(parts.join(" "));return W.every(w=>t.includes(w))};
  const out=[],enc=typeof isEnc==="function"&&isEnc();
  if(q.que==="todo"||q.que==="movs")for(const m of S.movs){if(!inR(m.fecha))continue;
    if(ok([m.detalle,m.categoria,m.caja,m.cajaDestino,m.tipo==="pase"?"pase transferencia":m.tipo==="ingreso"?"entrada ingreso cobro":"salida gasto egreso",m.tipo!=="pase"?obraNombre(m.obra):"",Math.round(+m.monto||0),fmt(m.monto)]))out.push({k:"mov",f:m.fecha,x:m})}
  if(q.que==="todo"||q.que==="jorn")for(const j of S.jorn){if(!inR(j.fecha))continue;if(ok([jorObra(j),j.nota,"jornal jornales"+(j.garantia?" garantia garantía":""),j.cantidad]))out.push({k:"jor",f:j.fecha,x:j})}
  if(q.que==="todo"||q.que==="bit")for(const b of S.bit){if((q.desde&&bitHasta(b)<q.desde)||(q.hasta&&b.fecha>q.hasta))continue;
    if(ok([obraNombre(b.obra),b.motivo,b.detalle,"bitacora",b.trabajo==="si"?"se trabajo":b.trabajo==="no"?"no se trabajo":"parcial"]))out.push({k:"bit",f:bitHasta(b),x:b})}
  if((q.que==="todo"||q.que==="pres")&&!enc)for(const p of S.pres){if(!inR(p.fecha))continue;
    if(ok(["presupuesto",p.numero,p.cliente,p.obra,p.estado,(p.items||[]).map(i=>i.d).join(" ")]))out.push({k:"pres",f:p.fecha,x:p})}
  if(q.que==="todo"&&!enc)for(const i of S.inv){if((q.desde||q.hasta)&&!inR(i.fechaCompra))continue;
    if(ok(["herramienta inventario",i.nombre,i.marca,i.serie,i.responsable,i.estado,ubicNombre(i.ubic),i.notas]))out.push({k:"inv",f:i.fechaCompra||"",x:i})}
  if(!out.length)return `<div class="card empty">No encontré nada con esa búsqueda.</div>`;
  out.sort((a,b)=>(b.f||"").localeCompare(a.f||""));
  const ms=out.filter(r=>r.k==="mov"&&r.x.tipo!=="pase").map(r=>r.x);
  const ing=ms.filter(m=>m.tipo==="ingreso").reduce((a,m)=>a+(+m.monto||0),0),egr=ms.filter(m=>m.tipo==="egreso").reduce((a,m)=>a+(+m.monto||0),0);
  const jt=out.filter(r=>r.k==="jor").reduce((a,r)=>a+(+r.x.cantidad||0),0);
  const lim=out.slice(0,300);let html="",last="";
  for(const r of lim){if(r.f!==last){html+=`<div class="day">${r.f?esc(dlabel(r.f)):"Sin fecha"}</div>`;last=r.f}const x=r.x;
    if(r.k==="mov"){const pase=x.tipo==="pase";html+=`<button class="item" data-edit-mov="${esc(x.id)}"><span class="t">${pase?`Pase ${esc(x.caja)} → ${esc(x.cajaDestino)}`:esc(x.detalle||x.categoria||"Movimiento")}</span><span class="s">Caja ${esc(x.caja)}${pase?"":" · "+esc(obraNombre(x.obra))+(x.categoria?" · "+esc(x.categoria):"")}</span><span class="m" style="color:${x.tipo==="ingreso"?"var(--good)":"var(--ink)"}">${pase?"":x.tipo==="ingreso"?"+ ":"− "}${fmt(x.monto)}</span></button>`}
    else if(r.k==="jor")html+=`<button class="item" data-edit-jor="${esc(x.id)}"><span class="t">${x.garantia?"🛡️ Garantía":"Jornales"} · ${esc(jorObra(x))}</span><span class="s">${esc(x.nota||"")}</span><span class="m">${+x.cantidad} jornal${+x.cantidad===1?"":"es"}</span></button>`;
    else if(r.k==="bit")html+=`<button class="item" data-edit-bit="${esc(x.id)}"><span class="t">Bitácora · ${esc(obraNombre(x.obra))}${bitVarios(x)?" · "+esc(bitFechaTxt(x)):""}</span><span class="s">${x.motivo&&x.trabajo!=="si"?esc(x.motivo)+(x.detalle?" — ":""):""}${esc(x.detalle||"")}</span><span class="m">${pillTrab(x.trabajo)}</span></button>`;
    else if(r.k==="inv")html+=`<button class="item" data-edit-inv="${esc(x.id)}"><span class="t">Herramienta · ${esc(x.nombre)}</span><span class="s">${esc(ubicNombre(x.ubic))}${x.responsable?" · "+esc(x.responsable):""}</span><span class="m"><span class="pill p-mut">${esc(x.estado||"Bueno")}</span></span></button>`;
    else html+=`<button class="item" data-edit-pres="${esc(x.id)}"><span class="t">Presupuesto N° ${esc(x.numero)} · ${esc(x.cliente||"Sin cliente")}</span><span class="s">${esc(x.obra||"")} ${presPill(x.estado)}</span><span class="m">${fmt(presTot(x).total)}</span></button>`;
  }
  return `<div class="grid"><div class="card stat"><div class="lbl">Resultados</div><div class="num">${out.length}</div></div>
    ${ms.length?`${enc?"":`<div class="card stat"><div class="lbl">Entradas</div><div class="num pos">${fmt(ing)}</div></div>`}<div class="card stat"><div class="lbl">Salidas</div><div class="num neg">${fmt(egr)}</div></div>`:""}
    ${jt?`<div class="card stat"><div class="lbl">Jornales</div><div class="num">${jt}</div></div>`:""}</div>
    <div class="list">${html}</div>${out.length>300?`<p class="note">Se muestran los 300 más recientes. Acotá la búsqueda para ver el resto.</p>`:""}`;
}
function bindEdits(root){
  root.querySelectorAll("[data-edit-mov]").forEach(b=>b.onclick=()=>openMov(S.movs.find(x=>x.id===b.dataset.editMov)));
  root.querySelectorAll("[data-edit-jor]").forEach(b=>b.onclick=()=>openJor(S.jorn.find(x=>x.id===b.dataset.editJor)));
  root.querySelectorAll("[data-edit-bit]").forEach(b=>b.onclick=()=>openBit(S.bit.find(x=>x.id===b.dataset.editBit)));
  root.querySelectorAll("[data-edit-inv]").forEach(b=>b.onclick=()=>openInv(S.inv.find(x=>x.id===b.dataset.editInv)));
  root.querySelectorAll("[data-edit-pres]").forEach(b=>b.onclick=()=>openPres(S.pres.find(x=>x.id===b.dataset.editPres)));
}
function bindBuscar(){
  const q=S.q,upd=()=>{$("#q_res").innerHTML=buscarRes();bindEdits($("#q_res"))};
  let tm;$("#q_t").oninput=e=>{q.t=e.target.value;clearTimeout(tm);tm=setTimeout(upd,150)};
  $("#q_d").onchange=e=>{q.desde=e.target.value;render()};$("#q_h").onchange=e=>{q.hasta=e.target.value;render()};
  document.querySelectorAll("[data-rng]").forEach(b=>b.onclick=()=>{[q.desde,q.hasta]=rango(b.dataset.rng);render()});
  document.querySelectorAll("[data-que]").forEach(b=>b.onclick=()=>{q.que=b.dataset.que;render()});
  if(!render.qFocused){render.qFocused=1;setTimeout(()=>$("#q_t")&&$("#q_t").focus(),50)}
}

/* ---------- eventos de vistas ---------- */
function bindView(v){
  const V=$("#view");
  if(v==="informes")bindInformes(V);
  if(v==="cierre")bindCierre(V);
  if(v==="presupuestos")bindPrecios(V);
  if(v==="fede")bindFede(V);
  if(v==="usd")bindUsd(V);
  if(v==="tarjetas")bindTarjetas(V);
  if(v==="encargados")bindEncargados(V);
  if(v==="proyeccion")bindProyeccion(V);
  if(v==="fijos")bindFijos(V);
  if(v==="planilla")bindPlanilla(V);
  if(v==="agenda")bindAgenda(V);
  if(v.startsWith("sec-"))bindSeccion(V);
  if(v==="archivos")bindArchivos2(V);
  if(v==="ms"||v==="msd")bindMS(V);
  if(v==="stock")bindStock(V);
  if(v==="general"){const g=V.querySelector("#gen_mes");if(g)g.onchange=()=>{S.filt.genmes=g.value;render()}}
  const bk=V.querySelector("[data-secback]");if(bk)bk.onclick=()=>location.hash="sec-"+bk.dataset.secback;
  const cq=V.querySelector("#cajaQ");if(cq){cq.oninput=()=>{S.filt.cq=cq.value;const pos=cq.selectionStart;render();const n=$("#cajaQ");if(n){n.focus();try{n.setSelectionRange(pos,pos)}catch(e){}}}}
  V.querySelectorAll("[data-go]").forEach(b=>b.onclick=()=>location.hash=b.dataset.go);
  V.querySelectorAll("[data-new]").forEach(b=>b.onclick=()=>({mov:()=>openMov(),ing:()=>openMov(null,{tipo:"ingreso",categoria:"Pago recibido"}),jor:()=>openJor(),jorgar:()=>openJor(null,{garantia:true}),bit:()=>openBit(cur()==="bitacora"&&S.obras.some(o=>o.id===S.filt.bobra)?{obra:S.filt.bobra}:undefined),obra:()=>openObra(),pres:()=>openPres()}[b.dataset.new])());
  V.querySelectorAll("[data-edit-pres]").forEach(b=>b.onclick=()=>openPres(S.pres.find(x=>x.id===b.dataset.editPres)));
  const ib=$("#impBtn");if(ib)ib.onclick=runImport;
  V.querySelectorAll("[data-emp]").forEach(b=>b.onclick=()=>{S.filt.emp=b.dataset.emp;render()});
  V.querySelectorAll("[data-ubic]").forEach(b=>b.onclick=()=>{S.filt.ubic=b.dataset.ubic;render()});
  V.querySelectorAll("[data-edit-inv]").forEach(b=>b.onclick=()=>openInv(S.inv.find(x=>x.id===b.dataset.editInv)));
  V.querySelectorAll("[data-inv-from]").forEach(b=>b.onclick=()=>{const m=S.movs.find(x=>x.id===b.dataset.invFrom);
    openInv(null,{nombre:m.detalle||"Herramienta",valor:Math.round(+m.monto||0),fechaCompra:m.fecha,movId:m.id,ubic:m.obra&&!m.obra.startsWith("_")?m.obra:"galpon"})});
  V.querySelectorAll("[data-new-emp]").forEach(b=>b.onclick=()=>openMov(null,{obra:"_empresa",categoria:"Otros",caja:"Numa"}));
  V.querySelectorAll("[data-new-inv]").forEach(b=>b.onclick=()=>openInv());
  V.querySelectorAll("[data-new-veh]").forEach(b=>b.onclick=()=>openVeh());
  const db_=V.querySelector("#dictarBtn");if(db_)db_.onclick=()=>openDictado();
  V.querySelectorAll("[data-rubro]").forEach(b=>b.onclick=()=>{S.filt.rubro=S.filt.rubro===b.dataset.rubro?null:b.dataset.rubro;render()});
  V.querySelectorAll("[data-edit-veh]").forEach(b=>b.onclick=()=>openVeh(S.inv.find(x=>x.id===b.dataset.editVeh)));
  const ei=$("#expInv");if(ei)ei.onclick=exportInv;
  if(v==="sueldos")bindSueldos();
  if(v==="legajo")bindLegajo();
  if(v==="cliente")bindCliente();
  if(v==="posibles"||v==="posible")bindPosibles(V);
  if(v==="proveedor")bindProveedor();
  if(v==="contactos")bindContactos(V);
  V.querySelectorAll("[data-cli]").forEach(b=>b.onclick=e=>{e.preventDefault();S.cliSel=b.dataset.cli;location.hash="cliente"});
  V.querySelectorAll("[data-prov]").forEach(b=>b.onclick=e=>{e.preventDefault();S.provSel=b.dataset.prov;S.provVolver="proveedores";location.hash="proveedor"});
  V.querySelectorAll("[data-new-cli]").forEach(b=>b.onclick=()=>openCliente());
  V.querySelectorAll("[data-new-prov]").forEach(b=>b.onclick=()=>openProv(null,true));
  V.querySelectorAll("[data-new-con]").forEach(b=>b.onclick=()=>openProv(null,false));
  const ac=$("#autoCli");if(ac)ac.onclick=crearClientesDesdeObras;
  V.querySelectorAll("[data-edit-mov]").forEach(b=>b.onclick=()=>openMov(S.movs.find(x=>x.id===b.dataset.editMov)));
  V.querySelectorAll("[data-edit-jor]").forEach(b=>b.onclick=()=>openJor(S.jorn.find(x=>x.id===b.dataset.editJor)));
  const ep=V.querySelector("#enc_pdf");if(ep)ep.onclick=()=>subirPlanillaPDF(true);
  const eg=V.querySelector("#enc_gasto");if(eg)eg.onclick=()=>openMov(null,{pagoDe:true});
  V.querySelectorAll("[data-edit-bit]").forEach(b=>b.onclick=()=>openBit(S.bit.find(x=>x.id===b.dataset.editBit)));
  V.querySelectorAll("[data-bit-new]").forEach(b=>b.onclick=()=>{const ex=bitEn(b.dataset.bitNew,hoy());openBit(ex||{obra:b.dataset.bitNew})});
  V.querySelectorAll("[data-edit-obra]").forEach(b=>b.onclick=()=>irObra(b.dataset.editObra,b.dataset.tab||"resumen"));
  const oq=V.querySelector("#obraQ");if(oq){const ir=()=>{const t=nrmTxt(oq.value);if(!t)return;const o=S.obras.find(x=>nrmTxt(x.nombre)===t)||(S.obras.filter(x=>nrmTxt(x.nombre).includes(t)).length===1?S.obras.find(x=>nrmTxt(x.nombre).includes(t)):null);if(o){S.legObra=o.id;location.hash="legajo"}};
    oq.onchange=ir;oq.onkeydown=e=>{if(e.key==="Enter")ir()}}
  V.querySelectorAll("[data-caja]").forEach(b=>b.onclick=()=>{S.filt.caja=b.dataset.caja;if(cur()==="caja")render();else location.hash="caja";$("main").scrollTop=0;const ch=$("#view .chips .chip[aria-pressed=true]");if(ch)ch.parentElement.scrollLeft=ch.offsetLeft-ch.parentElement.offsetLeft-60});
  V.querySelectorAll("[data-encv]").forEach(b=>b.onclick=()=>{S.filt.encv=b.dataset.encv;render()});
  V.querySelectorAll("[data-oh]").forEach(b=>b.onclick=()=>{S.filt.oh=b.dataset.oh;render()});
  V.querySelectorAll("[data-bobra]").forEach(b=>b.onclick=()=>{S.filt.bobra=b.dataset.bobra;S.filt.btipo="";render()});
  V.querySelectorAll("[data-bterm]").forEach(b=>b.onclick=()=>{const on=b.getAttribute("aria-pressed")!=="true";S.filt.bterm=on;if(!on&&S.obras.some(o=>o.id===S.filt.bobra&&o.estado==="Terminada"))S.filt.bobra="todas";render()});
  const bpr=V.querySelector("#bit_print");if(bpr)bpr.onclick=openResumenBit;
  const br=V.querySelector("#bit_rec");if(br)br.onclick=openRecordatorios;
  const cmg=V.querySelector("#catMig");if(cmg)cmg.onclick=migrarCategorias;
  if(v==="bitacora"&&isEnc()&&S.avisos===undefined)estadoAvisos();
  V.querySelectorAll("[data-bitdel]").forEach(b=>b.onclick=async ev=>{ev.stopPropagation();if(!b.dataset.sure){b.dataset.sure=1;b.textContent="¿Seguro? Tocá de nuevo";return}
    const r=S.bit.find(x=>x.id===b.dataset.bitdel);
    try{const {data,error}=await sb.from("bitacora").delete().eq("id",b.dataset.bitdel).select("id");if(error)throw error;
      if(!data||!data.length)return toast("No tenés permiso para borrar este registro. Avisale a administración.");
      if(r&&r.fotos&&r.fotos.length)sb.storage.from("legajos").remove(r.fotos).catch(()=>{});
      await cargarTabla("bitacora");safeRender();toast("Registro borrado")}catch(e){toast(errMsg(e))}});
  const bm=V.querySelector("#bit_mes");if(bm)bm.onchange=()=>{S.filt.bmes=bm.value;S.filt.btipo="";render()};
  V.querySelectorAll("[data-btipo]").forEach(b=>b.onclick=()=>{S.filt.btipo=S.filt.btipo===b.dataset.btipo?"":b.dataset.btipo;render()});
  V.querySelectorAll("[data-bsin]").forEach(b=>b.onclick=()=>{const [o,f]=b.dataset.bsin.split("|");openBit({obra:o,fecha:f})});
  const ms=$("#mesSel");if(ms)ms.onchange=()=>{S.filt.mes=ms.value;render()};
  const em=$("#expMov");if(em)em.onclick=exportMovs;
  const er=$("#expRes");if(er)er.onclick=exportRes;
  if(v==="buscar")bindBuscar();
  if(v==="presupuestos"&&$("#c_pared")){
    ["pared","revoque","platea","fibra"].forEach(k=>{const i=$("#c_"+k);i.oninput=()=>{S.cot[k]=i.value;$("#cotRes").innerHTML=cotTabla()}});
    $("#c_bomba").onchange=e=>{S.cot.bomba=e.target.checked;$("#cotRes").innerHTML=cotTabla()};
    $("#openCfg2").onclick=()=>openCfg();
    $("#toPres").onclick=()=>{const rows=cotCalc();if(!rows.length)return toast("Primero cargá algún metro");
      openPres(null,rows.map(r=>r[3]?{d:r[0],cant:r[4],unid:r[5],precio:Math.round(r[2]/r[4]*100)/100,jor:r[3]}:{d:r[0],cant:1,unid:"gl",precio:Math.round(r[2])}))};
    $("#copyCot").onclick=async()=>{const rows=cotCalc();if(!rows.length)return toast("No hay nada para copiar");
      const tot=rows.reduce((a,r)=>a+r[2],0);
      const txt=rows.map(r=>`${r[0]}: ${r[1]} → ${fmt(r[2])}`).join("\n")+`\nTOTAL: ${fmt(tot)}`+(S.cfg.cotizacion?` (${fmtU(tot/S.cfg.cotizacion)} a blue ${fmt(S.cfg.cotizacion)})`:"");
      try{await navigator.clipboard.writeText(txt);toast("Cotización copiada")}catch(e){toast("No se pudo copiar")}};
  }
}

/* ---------- hoja (formularios) ---------- */
function openSheet(html,onReady){const bg=$("#sheetBg");$("#sheet").innerHTML=html;bg.classList.add("open");onReady&&onReady($("#sheet"));
  const f=$("#sheet").querySelector("input,select,textarea");if(f&&matchMedia("(min-width:700px)").matches)f.focus()}
function closeSheet(){$("#sheetBg").classList.remove("open");if(dict&&closeSheet.listening){dict.stop().catch(()=>{})}}
$("#sheetBg").addEventListener("click",e=>{if(e.target.id==="sheetBg")closeSheet()});
addEventListener("keydown",e=>{if(e.key==="Escape")closeSheet()});
function sheetHead(t){return `<div class="row between"><h2 style="font-size:19px">${esc(t)}</h2><button class="btn sm" type="button" data-close>Cerrar</button></div>`}
function obraOpts(sel,extra){const enc=isEnc();return `<optgroup label="Obras">${sortObras(S.obras).filter(o=>!enc||o.estado!=="Terminada"||o.id===sel).map(o=>`<option value="${esc(o.id)}" ${sel===o.id?"selected":""}>${esc(o.nombre)}${o.estado==="Terminada"?" (terminada)":""}</option>`).join("")}</optgroup>`+
  (extra?`<optgroup label="Sin obra">${SIN_OBRA.filter(o=>!enc||o.id==="_empresa").map(o=>`<option value="${o.id}" ${sel===o.id?"selected":""}>${o.nombre}</option>`).join("")}</optgroup>`:"")}
/* ---------- categorías de gastos por destino ---------- */
const DESTINOS=[["obra","🏗️ Una obra"],["empresa","🏢 Empresa"],["oficina","🖇️ Oficina"],["sueldos","👷 Sueldos"],["federico","👤 Federico"],["numa","👤 Numa"],["unidad","🚜 Otra unidad"]];
const CATS_BASE={
  obra:["Materiales","Mano de obra y subcontratos","Equipos y servicios de obra","Herramientas","Combustible y traslados","Comida empleados","Alojamiento empleados","Adelantos de empleados","Otros de obra"],
  empresa:["Alquiler y servicios","Vehículos","Impuestos y trámites","Galpón y herramientas","Empleados (general)","Adelantos de empleados","Bancos y comisiones","Otros"],
  oficina:["Librería y papelería","Limpieza","Computación e impresora","Internet y teléfono","Cafetería","Alquiler y servicios de oficina","Otros de oficina"],
  sueldos:["Jornales de la semana","Sueldos fijos","Adelantos de empleados"],
  federico:["Personal Federico"],numa:["Retiros Numa"]};
CATS_BASE.unidad=CATS_BASE.empresa;
const CATS_ING=["Pago recibido","Reintegro","Varios"];
const UNIDADES_OBRA=["_suelo","_inmo","_mkt"];
function destDe(obra){if(!obra)return "obra";if(obra==="_empresa")return "empresa";if(obra==="_oficina")return "oficina";if(obra==="_sueldos"||obra==="_jornales")return "sueldos";
  if(obra==="_federico")return "federico";if(obra==="_numa")return "numa";if(UNIDADES_OBRA.includes(obra))return "unidad";return "obra"}
const catsDe=dst=>[...CATS_BASE[dst]||[],...(((S.cfg.catsExtra||{})[dst==="unidad"?"empresa":dst])||[])];
/* a qué "obra" va según destino y categoría */
function obraDeDestino(dst,cat,sel){if(dst==="obra"||dst==="unidad")return sel;if(dst==="oficina")return "_oficina";if(dst==="empresa")return cat==="Oficina y limpieza"?"_oficina":cat==="Adelantos de empleados"?"_jornales":"_empresa";
  if(dst==="sueldos")return cat==="Sueldos fijos"?"_sueldos":"_jornales";return "_"+dst}
async function agregarCategoria(dst,nombre){const k=dst==="unidad"?"empresa":dst;nombre=nombre.trim().replace(/\s+/g," ");if(!nombre)return false;
  if(catsDe(dst).some(c=>norm(c)===norm(nombre)))return true;
  const ex={...(S.cfg.catsExtra||{})};ex[k]=[...(ex[k]||[]),nombre];
  const {id:_i,_por:_p,...resto}=S.cfg;try{await db.doc("config/general").set({...resto,catsExtra:ex});S.cfg.catsExtra=ex;return true}catch(e){toast(errMsg(e));return false}}
/* ➕ Agregar otro… en las listas: el select lleva data-lista="clave" y optAdd() al final; lo nuevo queda guardado en config/general */
const OPC_ADD="__agregar";
const optAdd=()=>isEnc()?"":`<option value="${OPC_ADD}">➕ Agregar otro…</option>`;
const lx=(k,base)=>{const ex=((S.cfg.listasExtra||{})[k])||[];return [...base,...ex.filter(x=>!base.some(b=>norm(b)===norm(x)))]};
async function guardarCfg(campos){const {id:_i,_por:_p,...resto}=S.cfg;try{await db.doc("config/general").set({...resto,...campos});Object.assign(S.cfg,campos);return true}catch(e){toast(errMsg(e));return false}}
async function agregarALista(k,nombre){
  if(k.startsWith("cat:"))return agregarCategoria(k.slice(4),nombre);
  if(k.startsWith("cuenta:")){const c=k.slice(7),L=cuentasDe(c);if(ctaKey(nombre)==="efectivo"||L.some(x=>ctaKey(x)===ctaKey(nombre)))return true;
    return guardarCfg({cuentas:{...(S.cfg.cuentas||DEF_CFG.cuentas),[c]:[...L,nombre]}})}
  if(k==="tarjetas"||k==="duenosMaquinas"){const L=k==="tarjetas"?(S.cfg.tarjetas&&S.cfg.tarjetas.length?S.cfg.tarjetas:["Bancor Federico"]):duenosMS();
    return L.some(x=>norm(x)===norm(nombre))||guardarCfg({[k]:[...L,nombre]})}
  const ex={...(S.cfg.listasExtra||{})};if((ex[k]||[]).some(x=>norm(x)===norm(nombre)))return true;
  ex[k]=[...(ex[k]||[]),nombre];return guardarCfg({listasExtra:ex})}
function pedirNombreLista(titulo,ficha){return new Promise(res=>{const bg=document.createElement("div");bg.className="addBg";
  bg.innerHTML=`<form class="addBox"><div style="font-weight:800;font-size:17px">Agregar a “${esc(titulo)}”</div><label class="f">Nombre<input autocomplete="off" required></label>
    <span class="note" style="margin:-4px 0 0">${ficha?"Se crea la ficha con ese nombre. Después le podés completar los datos.":"Va a quedar en la lista para todos la próxima vez."}</span>
    <div class="row" style="justify-content:flex-end;gap:8px"><button type="button" class="btn">Cancelar</button><button class="btn pri">Agregar</button></div></form>`;
  const fin=v=>{bg.remove();res(v)};bg.querySelector("button[type=button]").onclick=()=>fin("");bg.onclick=e=>{if(e.target===bg)fin("")};
  bg.querySelector("form").onsubmit=e=>{e.preventDefault();const t=bg.querySelector("input").value.trim().replace(/\s+/g," ");if(t)fin(t)};
  bg.addEventListener("keydown",e=>{if(e.key==="Escape"){e.stopPropagation();fin("")}});document.body.appendChild(bg);setTimeout(()=>bg.querySelector("input").focus(),30)})}
const TIT_LISTA={prov:"¿A quién se le pagó?",cli:"Clientes"};
document.addEventListener("focusin",ev=>{const s=ev.target;if(s instanceof HTMLSelectElement&&s.dataset.lista&&s.value!==OPC_ADD)s.dataset.prev=s.value},true);
document.addEventListener("change",async ev=>{const s=ev.target;if(!(s instanceof HTMLSelectElement)||!s.dataset.lista)return;
  if(s.value!==OPC_ADD){s.dataset.prev=s.value;return}
  ev.stopImmediatePropagation();const k=s.dataset.lista,prev=s.dataset.prev,ficha=k==="prov"||k==="cli";
  s.value=prev!=null&&[...s.options].some(o=>o.value===prev)?prev:s.options[0].value;
  const lab=s.closest("label");const tit=s.dataset.titulo||TIT_LISTA[k]||(lab?lab.firstChild.textContent.trim():"la lista");
  const t=await pedirNombreLista(tit,ficha);if(!t)return;
  let o=ficha?null:[...s.options].find(x=>x.value!==OPC_ADD&&ctaKey(x.value)===ctaKey(t));
  if(!o){let val=t;if(ficha){val=await save(k==="prov"?"proveedores":"clientes",null,k==="prov"?{nombre:t,esProveedor:false,tipoContacto:"otro"}:{nombre:t});if(!val)return}
    else if(!await agregarALista(k,t))return;
    o=new Option(t,val);s.insertBefore(o,s.querySelector(`option[value="${OPC_ADD}"]`))}
  s.value=o.value;s.dataset.prev=o.value;s.dispatchEvent(new Event("change",{bubbles:true}));toast(`“${t}” agregado a la lista`)},true);

/* pasar los gastos cargados a las categorías nuevas (una sola vez) */
function catNueva(m){const c=m.categoria||"",o=m.obra||"",d=(m.detalle||"").toLowerCase(),dst=destDe(o),enObra=dst==="obra";
  const has=re=>re.test(d);
  if(["Personal Federico","Retiros Numa","Sueldos fijos","Adelantos de empleados","Diferencia de caja","A cobrar","Pago de tarjeta","Pago a dueño de máquinas"].includes(c))return c;
  if(c==="Oficina y limpieza"||CATS_BASE.oficina.includes(c)||CATS_BASE.obra.includes(c)||CATS_BASE.empresa.includes(c)||CATS_BASE.sueldos.includes(c))return c;
  if(c==="Sueldos")return o==="_sueldos"?"Sueldos fijos":"Jornales de la semana";
  if(/^comisiones/i.test(c))return "Bancos y comisiones";
  if(c==="Materiales")return enObra?"Materiales":"Galpón y herramientas";
  if(c==="Herramientas y equipos")return enObra?"Herramientas":"Galpón y herramientas";
  if(c==="Combustible")return enObra?"Combustible y traslados":"Vehículos";
  if(c==="Mantenimiento vehículos")return enObra?"Otros de obra":"Vehículos";
  if(c==="Comida empleados")return enObra?"Comida empleados":"Empleados (general)";
  if(c==="Vivienda empleados")return enObra?"Alojamiento empleados":"Empleados (general)";
  if(c==="Gastos de oficina")return has(/alquiler/)?"Alquiler y servicios":"Oficina y limpieza";
  if(c==="Alquiler oficina")return "Alquiler y servicios";
  if(c==="Viáticos"){if(enObra)return has(/bebida|cena|almuerzo|comida/)?"Comida empleados":"Combustible y traslados";return has(/pasaje/)?"Empleados (general)":"Otros"}
  if(c==="Gastos de empleados"){if(!enObra)return "Empleados (general)";
    if(has(/aloj|alquiler|vivienda|casa|luz|gas |garrafa|agua|calef|anafe/))return "Alojamiento empleados";
    if(has(/mameluc|ropa|farmac|medic|enfermer|guardia/))return "Otros de obra";return "Comida empleados"}
  if(c==="Pagos"){if(!enObra){if(has(/tarjeta/))return "Pago de tarjeta";if(has(/abogad|arca|afip|impuest|rentas/))return "Impuestos y trámites";return "A revisar"}
    if(has(/retro|batea|contain|compactad|alquil|pala|m[aá]quina/))return "Equipos y servicios de obra";if(has(/plano/))return "Otros de obra";return "Mano de obra y subcontratos"}
  if(c==="Gastos de empresa"){if(enObra){if(has(/ba[ñn]o|obrador|contain|contenedor|batea|compactad|alquil|pala|sampi|descarga|revocador|retro|escombro/))return "Equipos y servicios de obra";
      if(has(/peaje|vi[aá]tic|uber|taxi/))return has(/comida/)?"Comida empleados":"Combustible y traslados";return "Otros de obra"}
    if(has(/alquiler|hosting|dominio|luz|internet|telef/))return "Alquiler y servicios";if(has(/arca|afip|gestor|multa|rentas|impuest|abogad/))return "Impuestos y trámites";
    if(has(/seguro|patente|estacionam|veh|hilux|amarok/))return "Vehículos";if(has(/limpieza|librer|insumo/))return "Oficina y limpieza";return "Otros"}
  if(c==="Varios"){if(has(/diferencia de caja/))return "Diferencia de caja";if(has(/confirmar/))return "A revisar";return enObra?"Otros de obra":"Otros"}
  if(c==="Tarjeta de crédito")return "Pago de tarjeta";
  if(!c)return enObra?"Otros de obra":"Otros";
  return c}
function cambiosCategorias(){return S.movs.filter(m=>m.tipo==="egreso").map(m=>({m,n:catNueva(m)})).filter(x=>x.n!==(x.m.categoria||""))}
async function migrarCategorias(){const L=cambiosCategorias();
  const cnt={};L.forEach(x=>{const k=(x.m.categoria||"(sin)")+" → "+x.n;cnt[k]=(cnt[k]||0)+1});
  const rev=L.filter(x=>x.n==="A revisar").length;
  if(!L.length){await marcarCatsV2();return toast("Ya estaba todo en las categorías nuevas")}
  if(!confirm(`Se van a pasar ${L.length} gastos a las categorías nuevas:\n\n`+Object.entries(cnt).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`• ${k}: ${v}`).join("\n")+(rev?`\n\n${rev} quedan como "A revisar" para que elijas vos.`:"")+"\n\n¿Seguimos?"))return;
  busy(`Actualizando 0 de ${L.length}…`);
  try{const rows=L.map(({m,n})=>{const {id,_por,...r}=m;return {id,data:{...r,categoria:n},actualizado:new Date().toISOString()}});
    for(let i=0;i<rows.length;i+=200){const {error}=await sb.from("movimientos").upsert(rows.slice(i,i+200));if(error)throw error;busyMsg(`Actualizando ${Math.min(i+200,rows.length)} de ${rows.length}…`)}
    await marcarCatsV2();await cargarTabla("movimientos");busyEnd(true,"Listo");toast(`${L.length} gastos actualizados`+(rev?` · ${rev} para revisar`:""));render()}
  catch(e){busyEnd(false,"No se pudo");toast(errMsg(e))}}
async function marcarCatsV2(){const {id:_i,_por:_p,...resto}=S.cfg;await db.doc("config/general").set({...resto,catsV2:true});S.cfg.catsV2=true}
function footBtns(edit){return `<div class="row between" style="margin-top:4px">${edit?`<button class="btn danger" type="button" data-del>Borrar</button>`:"<span></span>"}<button class="btn pri" type="submit">Guardar</button></div>`}
function wireCommon(sh,coll,id,after){
  sh.querySelector("[data-close]").onclick=closeSheet;
  const d=sh.querySelector("[data-del]");
  if(d)d.onclick=async()=>{if(!d.dataset.sure){d.dataset.sure=1;d.textContent="Tocá de nuevo para borrar";return}
    try{const stk=coll==="movimientos"&&!isEnc()?stkDeMov(id):[];await db.collection(coll).doc(id).delete();for(const x of stk)await db.collection("stock").doc(x.id).delete();closeSheet();toast("Borrado")}catch(e){toast(errMsg(e))}};
}
function errMsg(e){return e&&e.code==="quota_exceeded"?"La base de datos está llena: hay que borrar registros viejos.":e&&e.code==="invalid_argument"?"No tenés permiso para guardar en esta app.":"No se pudo guardar. Probá de nuevo."}
/* ---------- aviso "Cargando…": tapa la pantalla para que no se toque dos veces ---------- */
let _busyT=null,_busyOn=false;
function busy(msg){let o=document.getElementById("busyOv");
  if(!o){const st=document.createElement("style");st.textContent=`#busyOv{position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.45);display:none;align-items:center;justify-content:center;padding:24px}#busyOv.on{display:flex}#busyOv .bx{background:var(--surface,#fff);color:var(--ink,#111);border-radius:16px;padding:22px 26px;min-width:220px;max-width:320px;text-align:center;box-shadow:0 10px 40px rgba(0,0,0,.3);display:flex;flex-direction:column;align-items:center;gap:12px;font-size:15px}#busyOv .sp{width:38px;height:38px;border-radius:50%;border:4px solid var(--line,#ddd);border-top-color:var(--accent,#c8102e);animation:bsp .8s linear infinite}#busyOv .ok{font-size:30px;line-height:1}@keyframes bsp{to{transform:rotate(360deg)}}`;document.head.appendChild(st);
    o=document.createElement("div");o.id="busyOv";o.innerHTML='<div class="bx"><div class="sp"></div><div class="ok" style="display:none"></div><b id="busyMsg"></b><small class="muted" id="busySub">No cierres la app</small></div>';document.body.appendChild(o)}
  clearTimeout(_busyT);_busyOn=true;o.className="on";o.querySelector(".sp").style.display="";o.querySelector(".ok").style.display="none";$("#busySub").style.display="";$("#busyMsg").textContent=msg||"Cargando…"}
function busyMsg(m){if(_busyOn&&$("#busyMsg"))$("#busyMsg").textContent=m}
function busyHide(){const o=document.getElementById("busyOv");clearTimeout(_busyT);_busyOn=false;if(o)o.className=""}
function busyEnd(ok,msg){const o=document.getElementById("busyOv");if(!o||!_busyOn)return;
  o.querySelector(".sp").style.display="none";const k=o.querySelector(".ok");k.style.display="";k.textContent=ok===false?"⚠️":"✓";k.style.color=ok===false?"var(--bad,#c00)":"var(--good,#1a7f37)";
  $("#busySub").style.display="none";$("#busyMsg").textContent=msg||(ok===false?"No se pudo":"Listo");clearTimeout(_busyT);_busyT=setTimeout(busyHide,ok===false?2500:1100)}

const _guardando=new Set();
async function save(coll,id,data){
  if(!db){toast("Sin conexión a la base de datos");return false}
  const k=coll+"|"+(id||"nuevo");if(_guardando.has(k))return false;_guardando.add(k);
  const t=setTimeout(()=>busy("Guardando…"),350);
  try{const ref=id?db.collection(coll).doc(id):db.collection(coll).doc();
    await ref.set({...data,creado:data.creado||Date.now(),por:S.uid||null});clearTimeout(t);busyEnd(true,"Guardado");return ref.id||true}
  catch(e){clearTimeout(t);busyEnd(false,"No se pudo guardar");toast(errMsg(e));return false}
  finally{_guardando.delete(k)}
}

/* movimiento */
function openMov(m,preset){
  if(m&&m.tipo==="pagoTarjeta"){if(confirm(`${m.detalle||"Pago de tarjeta"}: ${fmt(m.monto)} desde la caja ${m.caja}.\n\n¿Querés borrar este pago?`))db.collection("movimientos").doc(m.id).delete().then(()=>toast("Pago borrado")).catch(e=>toast(errMsg(e)));return}
  if(isEnc()&&!S.perfil?.caja)return toast("Tu usuario no tiene caja asignada. Pedile a administración que te la asigne.");
  if(!m&&cartelAdmin(()=>openMov(m,preset)))return;  /* antes de cargar, que mire lo que ya cargó administración */
  const e=!!m; m=m||{fecha:hoy(),tipo:"egreso",caja:isEnc()?S.perfil.caja:(S.filt.caja!=="Todas"?S.filt.caja:"General"),obra:"",categoria:"Materiales",...(preset||{})};
  const legacyUsd=!!m.usd&&!m.moneda&&m.tipo!=="cambio";
  const pasarADolares=legacyUsd&&(m.tipo==="pase"||!(+m.monto));
  const encIngCaja=isEnc()&&m.tipo==="pase"&&m.cajaDestino===S.perfil.caja?m.caja:"";
  /* entrada que es un pase: encargados y cualquier usuario con caja propia eligen de qué caja vino y se descuenta de ahí */
  const miCaja=(S.perfil&&S.perfil.caja)||"",ingDeOn=!!miCaja&&(isEnc()||!e);
  const ING_DE=[...CAJAS.filter(c=>c!==miCaja).map(c=>[c,c==="General"?"De la caja General":c==="Tamara"?"Me la dio Tamara (administración)":"Me la dio "+c]),["","Cobro de una obra u otro"]];
  const st={tipo:encIngCaja?"ingreso":m.tipo,enUsd:legacyUsd&&!pasarADolares,mon:esUsd(m)||pasarADolares?"USD":"ARS",pago:m.pago==="tarjeta"?"tarjeta":"caja"};
  const TARJ=(S.cfg.tarjetas&&S.cfg.tarjetas.length?S.cfg.tarjetas:["Bancor Federico"]);
  openSheet(`<form id="fm" style="display:flex;flex-direction:column;gap:12px">${sheetHead(e?"Editar movimiento":"Nuevo movimiento")}
    ${e&&cargadoPor(m)?`<p class="note" style="margin:0">👤 Cargado por <b>${esc(cargadoPor(m))}</b></p>`:""}
    <div class="seg" id="segTipo">${[["egreso","Salida"],["ingreso","Entrada"],...(isEnc()?[]:[["pase","Pase entre cajas"],["cambio","Cambio US$ → $"],["mover","Entre cuentas"]])].map(([v,l])=>`<button type="button" data-t="${v}" aria-pressed="${st.tipo===v}">${l}</button>`).join("")}</div>
    <div class="seg" id="segPago" style="max-width:340px">${[["caja","Pagado con la caja"],["tarjeta","Con tarjeta de crédito"]].map(([v,l])=>`<button type="button" data-pago="${v}" aria-pressed="${st.pago===v}">${l}</button>`).join("")}</div>
    <div class="two" id="wTarj"><label class="f">Tarjeta<select id="m_tarj" data-lista="tarjetas">${[...new Set([...TARJ,...(m.tarjeta?[m.tarjeta]:[])])].map(t=>`<option ${m.tarjeta===t?"selected":""}>${esc(t)}</option>`).join("")}${optAdd()}</select></label>
      <label class="f">Cuotas<input id="m_cuotas" inputmode="numeric" value="${m.cuotas||1}"></label>
      <label class="f">Primer resumen (mes)<input type="month" id="m_mes1" value="${esc(m.mesPrimerResumen||sigMes(hoy().slice(0,7)))}"></label>
      <p class="note" id="m_cuotaInfo" style="margin:0;align-self:end"></p></div>
    <div class="seg" id="segMon" style="max-width:280px">${[["ARS","En pesos"],["USD","En dólares"]].map(([v,l])=>`<button type="button" data-mon="${v}" aria-pressed="${st.mon===v}">${l}</button>`).join("")}</div>
    <div class="two"><label class="f">Fecha<input type="date" id="m_fecha" value="${esc(m.fecha)}" required></label>
      <label class="f"><span id="lblCaja">Caja</span><select id="m_caja" ${isEnc()?"disabled":""}>${(CAJAS.includes(m.caja)?CAJAS:[m.caja,...CAJAS]).map(c=>`<option ${m.caja===c?"selected":""}>${esc(c)}</option>`).join("")}</select></label></div>
    ${ingDeOn?`<label class="f" id="wIngDe">¿De dónde vino la plata?<select id="m_ingDe">${ING_DE.map(([v,l])=>`<option value="${esc(v)}" ${(e?encIngCaja:"Numa")===v?"selected":""}>${esc(l)}</option>`).join("")}</select><span class="note" id="m_ingDeInfo" style="font-weight:400"></span></label>
    <div class="f" id="wComp" style="display:none;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:var(--muted)">📎 Comprobante del pase (obligatorio)
      <label class="btn sm" style="cursor:pointer;align-self:flex-start">📷 Sacar foto o subir archivo<input type="file" id="m_comp" accept="image/*,application/pdf" style="display:none"></label>
      <span class="note" id="m_compInfo" style="font-weight:400;margin:0">${m.comprobante?"Ya tiene comprobante. Si subís otro, se reemplaza.":"Foto de la transferencia o del recibo de la plata."}</span></div>`:""}
    ${e&&m.comprobante?`<button type="button" class="btn" id="m_compVer">📎 Ver comprobante</button>`:""}
    ${isEnc()&&!e&&m.pagoDe?`<label class="f" id="wPagoDe">¿Con qué plata lo pagaste?<select id="m_pagoDe"><option value="">De mi caja (${esc(S.perfil.caja)})</option><option value="Numa">Me la dio Numa</option><option value="Federico">Me la dio Federico</option></select></label>`:""}
    <div class="two" id="wCuenta"><label class="f"><span id="lblCuenta">Cuenta</span><select id="m_cuenta"></select></label><label class="f" id="wCuentaA"><span id="lblCuentaA">A la cuenta</span><select id="m_cuentaA"></select></label>
      <label class="f" id="wComi">Comisión que cobraron<input id="m_comi" inputmode="decimal" placeholder="Ej: 60000 o 3%" value="${esc(m.comision||"")}"></label></div>
    <label class="f" id="wDest">A la caja<select id="m_dest">${CAJAS.map(c=>`<option ${m.cajaDestino===c?"selected":""}>${c}</option>`).join("")}</select></label>
    <label class="row" id="wUsd" style="font-size:14px;font-weight:600;${legacyUsd?"":"display:none"}"><input type="checkbox" id="m_enusd" ${st.enUsd?"checked":""}> Es en dólares (cambiados a pesos)</label>
    <label class="f" id="wUsdX"><span id="lblUsdX">Monto en dólares</span><input id="m_usdx" inputmode="decimal" value="${esUsd(m)||m.tipo==="cambio"||legacyUsd?(m.usd||""):""}" placeholder="US$"></label>
    <p class="note" id="m_usdInfo" style="margin:0"></p>
    <div id="wUsdF" style="display:grid;gap:10px">
      <div class="two"><label class="f">Dólares<input id="m_usd" inputmode="decimal" value="${m.usd||""}"></label>
      <label class="f">¿A cuánto nos lo tomaron?<input id="m_cot" inputmode="decimal" value="${m.cotizacion||S.cfg.cotizacion||""}" placeholder="Precio de cada dólar"></label></div>
      <p class="note" id="m_cotInfo" style="margin:0"></p></div>
    <label class="f" id="wMonto"><span id="lblMonto">Monto en pesos</span><input id="m_monto" inputmode="decimal" value="${esUsd(m)?"":(m.monto||"")}" placeholder="0"></label>
    <label class="f" id="wUsdRef">Equivale a US$ <span class="note" id="lblUsdRef">(lo que el cliente descuenta del contrato)</span><input id="m_usdref" inputmode="decimal" value="${m.usdRef||""}" placeholder="US$"></label>
    <div id="wObra" style="display:flex;flex-direction:column;gap:12px">
      <div class="f" id="wDestino" style="display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:var(--muted)">¿Para qué es?<div class="chips" id="segDest" style="margin:0;flex-wrap:wrap"></div></div>
      <label class="f" id="wObraSel"><span id="lblObra">Obra</span><select id="m_obra"><option value="">Elegí…</option>${obraOpts(m.obra,true)}</select></label>
      <label class="f" id="wRubP">Gasto personal de Federico: ¿de qué?<select id="m_rubp" data-lista="rubrosFede">${[...new Set([...lx("rubrosFede",RUBROS_FEDE),...(m.rubroPersonal?[m.rubroPersonal]:[])])].map(r=>`<option ${m.rubroPersonal===r?"selected":""}>${esc(r)}</option>`).join("")}${optAdd()}</select></label>
      <div class="f" id="wCat" style="display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:var(--muted)"><span id="lblCat">¿Qué se pagó?</span>
        <select id="m_cat"><option>${esc(m.categoria||"")}</option></select></div>
      <label class="f" id="wTerc" style="display:none">🤝 ¿Es un pago al tercerizado de la obra?<select id="m_terc"></select></label>
    </div>
    <label class="f" id="wEmp" style="display:none">¿A quién se le dio el adelanto?<select id="m_emp"><option value="">Elegí…</option>${[...S.emp].filter(x=>x.activo!==false||x.id===m.empleadoId).sort((a,b)=>a.nombre.localeCompare(b.nombre)).map(x=>`<option value="${esc(x.id)}" ${m.empleadoId===x.id?"selected":""}>${esc(x.nombre)}</option>`).join("")}</select></label>
    <div class="card" id="wSue" style="display:none;margin:0;flex-direction:column;gap:8px;border-color:var(--accent);background:var(--accent-soft)"></div>
    <label class="f" id="wVeh">Vehículo<select id="m_veh"><option value="">—</option>${vehs().map(v=>`<option value="${esc(v.id)}" ${m.vehiculo===v.id?"selected":""}>${esc(v.nombre)}${v.patente?" · "+esc(v.patente):""}</option>`).join("")}</select></label>
    ${S.prov.length||!isEnc()?`<label class="f" id="wProv">¿A quién se le pagó? <span class="note">(contacto o proveedor, opcional)</span><select id="m_prov" data-lista="prov"><option value="">—</option>${[...S.prov].sort((a,b)=>a.nombre.localeCompare(b.nombre)).map(p=>`<option value="${esc(p.id)}" ${m.proveedorId===p.id?"selected":""}>${esc(p.nombre)}${p.rubro?" · "+esc(p.rubro):""}</option>`).join("")}${optAdd().replace("Agregar otro","Contacto nuevo")}</select></label>`:""}
    ${isEnc()?"":`<div id="wStock" class="card" style="margin:0;display:none;flex-direction:column;gap:6px">${e&&stkDeMov(m.id).length?`<span><b>📦 Ya descontado:</b> ${stkDeMov(m.id).map(x=>`${esc(x.material)} ${cantU(+x.cant,x.unidad)}`).join(" · ")}</span><button type="button" class="btn sm" id="m_stkEd" style="align-self:flex-start">Corregir cantidades</button></div>`:`<label style="display:flex;gap:8px;align-items:center;font-weight:600"><input type="checkbox" id="m_stk"> <span id="m_stkT">📦 Sumar al stock de la obra</span></label><div id="m_stkRows" style="display:none;flex-direction:column;gap:6px"></div><button type="button" class="btn sm" id="m_stkAdd" style="display:none;align-self:flex-start">+ Otro material</button></div>`}`}
    <label class="f">Detalle<input id="m_det" value="${esc(m.detalle||"")}" placeholder="Ej: 20 bolsas de cemento – Corralón"></label>
    ${!e?`<label class="row" id="wRem" style="font-size:14px;font-weight:600;gap:6px"><input type="checkbox" id="m_rem" ${m.conRemito?"checked":""}> 📄 Generar remito de pago al guardar</label>`:""}
    ${e&&m.tipo==="egreso"?`<button type="button" class="btn" id="m_remb">📄 ${m.remitoNro?"Ver remito N° "+String(m.remitoNro).padStart(4,"0"):"Emitir remito de pago"}</button>`:""}
    ${e&&m.tipo==="ingreso"&&!isEnc()?`<button type="button" class="btn" id="m_rec">🧾 ${m.reciboNro?"Ver recibo N° "+String(m.reciboNro).padStart(4,"0"):"Emitir recibo"}</button>`:""}
    ${footBtns(e)}</form>`,sh=>{
    if($("#m_rec"))$("#m_rec").onclick=()=>emitirRecibo(m);
    if($("#m_remb"))$("#m_remb").onclick=()=>emitirRemito(m);
    wireCommon(sh,"movimientos",m.id);
    st.dest=destDe(m.obra);st._k="";
    const pintarDest=()=>{const eg=st.tipo==="egreso",enc=isEnc();
      const D=DESTINOS.filter(([k])=>enc?["obra","empresa"].includes(k):true);if(!D.some(x=>x[0]===st.dest))st.dest="obra";
      $("#wDestino").style.display=eg?"flex":"none";
      $("#segDest").innerHTML=D.map(([k,l])=>`<button type="button" class="chip" data-dest="${k}" aria-pressed="${st.dest===k}">${l}</button>`).join("");
      sh.querySelectorAll("[data-dest]").forEach(b=>b.onclick=()=>{st.dest=b.dataset.dest;upd()});
      const k=st.tipo+"|"+(eg?st.dest:"");if(k===st._k)return;st._k=k;
      const ob=$("#m_obra"),obPrev=ob.value||m.obra||"";
      if(!eg){ob.innerHTML=`<option value="">Elegí…</option>${obraOpts(obPrev,true)}`;$("#wObraSel").style.display="";$("#lblObra").textContent="Obra"}
      else if(st.dest==="obra"){const ok=S.obras.some(o=>o.id===obPrev);ob.innerHTML=`<option value="">Elegí…</option>${obraOpts(ok?obPrev:"",false)}`;$("#wObraSel").style.display="";$("#lblObra").textContent="¿Qué obra?"}
      else if(st.dest==="unidad"){ob.innerHTML=SIN_OBRA.filter(o=>UNIDADES_OBRA.includes(o.id)).map(o=>`<option value="${o.id}" ${o.id===obPrev?"selected":""}>${o.nombre}</option>`).join("");$("#wObraSel").style.display="";$("#lblObra").textContent="¿Qué unidad?"}
      else{$("#wObraSel").style.display="none"}
      const prev=$("#m_cat").value||m.categoria||"";
      let L=eg?catsDe(st.dest):lx("catIng",CATS_ING);
      if(e&&prev&&!L.includes(prev)&&prev===m.categoria&&destDe(m.obra)===(eg?st.dest:destDe(m.obra))&&m.tipo===st.tipo)L=[prev,...L];
      $("#m_cat").innerHTML=L.map(c=>`<option ${c===prev?"selected":""}>${esc(c)}</option>`).join("")+optAdd();$("#m_cat").dataset.lista=eg?"cat:"+st.dest:"catIng";$("#m_cat").dataset.titulo=eg?"¿Qué se pagó?":"Categoría";
      const uno=eg&&(st.dest==="federico"||st.dest==="numa");$("#wCat").style.display=uno?"none":"flex";
      $("#lblCat").textContent=eg?"¿Qué se pagó?":"Categoría";
      setTimeout(()=>$("#m_cat")&&$("#m_cat").dispatchEvent(new Event("change")),0)};
    /* cruce con la planilla de sueldos de la caja: sugiere "es sueldo de…" y lo deja pagado en la planilla */
    st.sue="";
    const sueCruce=()=>{const w=$("#wSue");if(!w)return;const eg=st.tipo==="egreso"&&st.pago!=="tarjeta"&&!e;const P=eg&&$("#m_caja").value==="Lucas"?plDeCaja("Lucas",$("#m_fecha").value):null,L=plPend(P);
      if(!L.length){w.style.display="none";st.sue="";return}
      if(st.dest==="sueldos"){if(st.sue&&!L.some(f=>f.empId===st.sue))st.sue="";
        w.innerHTML=`<label class="f" style="margin:0">👷 ¿A quién le pagaste el sueldo?<select id="m_sue"><option value="">No está en la planilla</option>${L.map(f=>`<option value="${esc(f.empId)}" ${st.sue===f.empId?"selected":""}>${esc(f.nombre)} · le falta cobrar ${fmt(f.pagado)}</option>`).join("")}</select></label>
          <span class="note" style="margin:0">Planilla de la caja ${esc(P.caja)}, semana del ${esc(fdate(P.desde).slice(0,5))}. Al guardar queda <b>pagado en la planilla</b> (no se carga dos veces).</span>`;
        w.style.display="flex";$("#m_sue").onchange=()=>{st.sue=$("#m_sue").value;const f=L.find(x=>x.empId===st.sue);if(f){if(!num($("#m_monto").value))$("#m_monto").value=f.pagado;const c=f.tipo==="fijo"?"Sueldos fijos":"Jornales de la semana";if([...$("#m_cat").options].some(o=>o.value===c))$("#m_cat").value=c}};return}
      st.sue="";const det=nrmTxt($("#m_det").value),mon=num($("#m_monto").value);
      const hit=L.find(f=>{const n=nrmTxt(f.nombre).split(" ")[0];return n.length>2&&(" "+det+" ").includes(" "+n+" ")})||(mon?L.find(f=>Math.abs(+f.pagado-mon)<1):null);
      if(!hit){w.style.display="none";return}
      w.innerHTML=`<span style="font-weight:600">💡 ¿Es el sueldo de ${esc(hit.nombre)}?</span><span class="note" style="margin:0">En la planilla de la caja ${esc(P.caja)} le falta cobrar <b>${fmt(hit.pagado)}</b> esta semana.</span><button type="button" class="btn sm pri" id="m_sueSi" style="align-self:flex-start">Sí, es sueldo</button>`;
      w.style.display="flex";$("#m_sueSi").onclick=()=>{st.dest="sueldos";st.sue=hit.empId;if(!num($("#m_monto").value))$("#m_monto").value=hit.pagado;upd();const c=hit.tipo==="fijo"?"Sueldos fijos":"Jornales de la semana";setTimeout(()=>{if([...$("#m_cat").options].some(o=>o.value===c))$("#m_cat").value=c},5)}};
    $("#m_det").addEventListener("input",()=>{if(st.dest!=="sueldos")sueCruce()});$("#m_monto").addEventListener("change",()=>{if(st.dest!=="sueldos")sueCruce()});$("#m_fecha").addEventListener("change",()=>upd());
    const upd=()=>{pintarDest();sh.querySelectorAll("#segTipo button").forEach(b=>b.setAttribute("aria-pressed",b.dataset.t===st.tipo));
      const tc=st.tipo==="egreso"&&st.pago==="tarjeta"&&!isEnc();if(tc)st.mon="ARS";
      {const mvT=st.tipo==="mover",cj=$("#m_caja").value,dst=$("#m_dest").value,L=["Efectivo",...cuentasDe(cj)],LD=["Efectivo",...cuentasDe(dst)];
       const fill=(sel,opts,val,cj2,propia)=>{opts=opts.filter((o,i)=>opts.findIndex(x=>ctaKey(x)===ctaKey(o))===i);const v0=sel.value!==OPC_ADD&&sel.value;let cur=v0||val||"Efectivo";
         const igual=opts.find(o=>ctaKey(o)===ctaKey(cur));if(igual)cur=igual;else if(cur===val&&propia)opts=[...opts,cur];
         sel.innerHTML=opts.map(o=>`<option ${o===cur?"selected":""}>${esc(o)}</option>`).join("")+optAdd();sel.dataset.lista="cuenta:"+cj2;sel.dataset.titulo="Cuentas de "+cj2};
       fill($("#m_cuenta"),L,mvT?m.cuentaDe:m.cuenta,cj,cj===m.caja);
       const pz=st.tipo==="pase"&&!CAJAS_GENERALES.includes(dst);
       fill($("#m_cuentaA"),mvT?L:LD,mvT?(m.cuentaA||L[1]):m.cuentaDest,mvT?cj:dst,mvT?cj===m.caja:dst===m.cajaDestino);
       const usdX=st.mon==="USD"&&!["cambio","mover"].includes(st.tipo);
       $("#wCuenta").style.display=!isEnc()&&!tc&&!usdX&&(!CAJAS_GENERALES.includes(cj)||pz)?"grid":"none";
       $("#lblCuenta").textContent=mvT?"De la cuenta":st.tipo==="ingreso"||st.tipo==="cambio"?"Entra a la cuenta":"Sale de la cuenta";
       $("#m_cuenta").parentElement.style.display=CAJAS_GENERALES.includes(cj)?"none":"";
       $("#wCuentaA").style.display=mvT||pz?"":"none";$("#lblCuentaA").textContent=mvT?"A la cuenta":"Entra a la cuenta de "+dst;
       $("#wComi").style.display=mvT?"":"none"}
      $("#segPago").style.display=st.tipo==="egreso"&&!isEnc()&&!legacyUsd?"":"none";
      sh.querySelectorAll("#segPago button").forEach(b=>b.setAttribute("aria-pressed",b.dataset.pago===st.pago));
      $("#wTarj").style.display=tc?"grid":"none";$("#lblCaja").parentElement.style.display=tc?"none":"";cuotaInfo();
      const p=st.tipo==="pase",cb=st.tipo==="cambio"||st.tipo==="mover",usd=!cb&&st.mon==="USD";
      sh.querySelectorAll("#segMon button").forEach(b=>b.setAttribute("aria-pressed",b.dataset.mon===st.mon));
      $("#segMon").style.display=cb||tc||isEnc()?"none":"";$("#wUsd").style.display=legacyUsd&&st.mon!=="USD"?"":"none";if(st.mon==="USD")st.enUsd=false;
      $("#wDest").style.display=p?"":"none";if($("#wProv"))$("#wProv").style.display=st.tipo==="egreso"?"":"none";const ingOn=!!$("#m_ingDe")&&st.tipo==="ingreso"&&(isEnc()||$("#m_caja").value===miCaja),ingC=ingOn&&$("#m_ingDe").value;$("#wObra").style.display=p||cb||ingC?"none":"flex";
      if($("#wIngDe")){$("#wIngDe").style.display=ingOn?"":"none";$("#m_ingDeInfo").textContent=ingC?`Entra a tu caja (${miCaja}) y se descuenta solo de la caja ${ingC}.`:"";$("#wComp").style.display=ingC?"flex":"none";if(ingC)$("#wCuenta").style.display="none"}if($("#wPagoDe"))$("#wPagoDe").style.display=st.tipo==="egreso"?"":"none";
      $("#wEmp").style.display=st.tipo==="egreso"&&$("#m_cat").value==="Adelantos de empleados"&&S.emp.length?"":"none";$("#lblCaja").textContent=p?"De la caja":"Caja";
      $("#wUsdF").style.display=st.enUsd&&!cb&&!usd?"grid":"none";$("#wUsdRef").style.display=st.tipo==="ingreso"&&!usd&&!st.enUsd&&!isEnc()&&!ingC?"":"none";$("#m_monto").readOnly=false;
      const soloCambio=st.tipo==="cambio";
      $("#wUsdX").style.display=soloCambio||usd?"":"none";$("#lblUsdX").textContent=soloCambio?"Dólares que cambiaste":"Monto en dólares";
      $("#wMonto").style.display=usd?"none":"";$("#lblMonto").textContent=soloCambio?"Pesos que te dieron":st.tipo==="mover"?"Pesos que pasaste":"Monto en pesos";usdInfo();
      if($("#wRem"))$("#wRem").style.display=st.tipo==="egreso"?"":"none";
      $("#wVeh").style.display=st.tipo==="egreso"&&vehs().length&&/combustible|mantenimiento veh|vi[aá]tic|veh[ií]culo/i.test($("#m_cat").value)?"":"none";
      $("#wRubP").style.display=st.tipo==="egreso"&&st.dest==="federico"?"":"none";sueCruce();
      {const ob=S.obras.find(x=>x.id===$("#m_obra").value),T=st.tipo==="egreso"&&st.dest==="obra"&&!isEnc()?tercDe(ob):[],sel=$("#m_terc"),k=(ob?ob.id:"")+"|"+T.map(t=>t.id).join(",");
       if(sel.dataset.k!==k){const cur=sel.dataset.k==null?(m.terc||""):sel.value;sel.innerHTML=`<option value="">No</option>`+T.map(t=>`<option value="${esc(t.id)}" ${cur===t.id?"selected":""}>Sí, a ${esc(tercNom(t))}${t.trabajo?" ("+esc(t.trabajo)+")":""}</option>`).join("");sel.dataset.k=k}
       $("#wTerc").style.display=T.length?"":"none";const tu=T.length&&(T.find(t=>t.id===sel.value)||{}).moneda==="USD";
       if(tu&&!usd&&!st.enUsd){$("#wUsdRef").style.display="";$("#lblUsdRef").textContent="(lo que se le descuenta de su contrato en dólares)"}
       else if(st.tipo==="egreso")$("#wUsdRef").style.display="none";else $("#lblUsdRef").textContent="(lo que el cliente descuenta del contrato)"}};
    $("#m_obra").addEventListener("change",()=>{if($("#m_obra").value==="_federico")$("#m_cat").value="Personal Federico";upd()});
    sh.querySelectorAll("#segTipo button").forEach(b=>b.onclick=()=>{st.tipo=b.dataset.t;upd()});
    sh.querySelectorAll("#segMon button").forEach(b=>b.onclick=()=>{st.mon=b.dataset.mon;upd()});
    sh.querySelectorAll("#segPago button").forEach(b=>b.onclick=()=>{st.pago=b.dataset.pago;upd()});
    $("#m_caja").addEventListener("change",()=>{$("#m_cuenta").value="";upd()});$("#m_dest").addEventListener("change",upd);
    function cuotaInfo(){const el=$("#m_cuotaInfo");if(!el)return;const n=Math.max(1,parseInt($("#m_cuotas").value)||1),t=num($("#m_monto").value);el.textContent=t?`${n} cuota${n>1?"s":""} de ${fmt(t/n)}`:""}
    $("#m_cuotas").addEventListener("input",cuotaInfo);$("#m_monto").addEventListener("input",cuotaInfo);
    function usdInfo(){const el=$("#m_usdInfo");if(!el)return;const u=num($("#m_usdx").value),pz=num($("#m_monto").value),b=num(S.cfg.cotizacion);
      if(st.tipo==="mover"){el.style.display="none";return}
      if(st.tipo==="cambio"){if(u&&pz){const c=pz/u;el.innerHTML=`Se cambió a <b>${fmt(m2(c))}</b> por dólar.`}else el.textContent="Poné cuántos dólares diste y cuántos pesos te dieron: la app calcula a cuánto se cambió.";el.style.display="";return}
      if(st.mon==="USD"){const r=ultimoCambio($("#m_caja").value,$("#m_fecha").value);el.style.display="";
        el.innerHTML=r?`Sale de los dólares de la caja. Para los números de la obra se toma a ${fmt(r.cot)}, el último cambio real (${esc(fdate(r.fecha))}, caja ${esc(r.caja)})${u?`: ${fmt(u*r.cot)}`:""}.`:`Sale de los dólares de la caja. Todavía no hay ningún cambio cargado: para los números de la obra se toma el blue de hoy hasta que cambien.`;return}
      el.style.display="none"}
    $("#m_usdx").addEventListener("input",usdInfo);$("#m_monto").addEventListener("input",usdInfo);$("#m_caja").addEventListener("change",usdInfo);
    $("#m_cat").addEventListener("change",upd);$("#m_terc").addEventListener("change",upd);
    const comp={f:null};
    if($("#m_comp"))$("#m_comp").onchange=ev=>{const f=ev.target.files[0];if(!f)return;comp.f=f;$("#m_compInfo").textContent="✅ "+f.name};
    if($("#m_compVer"))$("#m_compVer").onclick=()=>abrirFirmado(async()=>(await urlsFotos([m.comprobante]))[m.comprobante]);
    if($("#m_ingDe")){$("#m_ingDe").addEventListener("change",upd);$("#m_caja").addEventListener("change",upd)}
    if(isEnc()&&!["egreso","ingreso"].includes(st.tipo))st.tipo="egreso";
    $("#m_enusd").onchange=ev=>{st.enUsd=ev.target.checked;upd();calc()};
    /* en dólares: se puede poner a cuánto lo tomaron o directamente los pesos que dieron; uno calcula el otro */
    const info=()=>{const u=num($("#m_usd").value),c=num($("#m_cot").value),b=num(S.cfg.cotizacion);
      $("#m_cotInfo").innerHTML=st.enUsd&&u&&c?`Entran <b>${fmt(u*c)}</b> en pesos.`:"Poné los dólares y a cuánto te tomaron cada uno, o directamente los pesos que te dieron en “Monto”."};
    const calc=()=>{if(st.enUsd){const v=num($("#m_usd").value)*num($("#m_cot").value);$("#m_monto").value=v?Math.round(v*100)/100:""}info()};
    const desdePesos=()=>{if(st.enUsd){const u=num($("#m_usd").value),p=num($("#m_monto").value);if(u&&p)$("#m_cot").value=Math.round(p/u*100)/100}info()};
    $("#m_usd").oninput=calc;$("#m_cot").oninput=calc;$("#m_monto").addEventListener("input",desdePesos);upd();info();stockFormInit(m,e);
    $("#fm").onsubmit=async ev=>{ev.preventDefault();
      const usdMode=!["cambio","mover"].includes(st.tipo)&&st.mon==="USD"&&!isEnc(),ux=num($("#m_usdx").value);
      let monto=num($("#m_monto").value);
      if(usdMode){if(!ux)return toast("Falta el monto en dólares");const r=ultimoCambio($("#m_caja").value,$("#m_fecha").value);const cot=r?r.cot:num(S.cfg.cotizacion);monto=m2(ux*(cot||0))}
      else if(st.tipo==="cambio"){if(!ux||!monto)return toast("Completá los dólares y los pesos que te dieron")}
      else if(st.tipo==="mover"){if(!monto)return toast("Falta el monto");if($("#m_cuenta").value===$("#m_cuentaA").value)return toast("Elegí dos cuentas distintas")}
      else if(!monto)return toast("Falta el monto");
      const d={fecha:$("#m_fecha").value,tipo:st.tipo,caja:$("#m_caja").value,monto,detalle:$("#m_det").value.trim(),creado:m.creado};
      for(const k of ["reciboNro","remitoNro","remitosAnt","remitoA","remitoDoc","remitoForma","remitoItems","origen","comprobante"])if(m[k]!=null&&m[k]!=="")d[k]=m[k];
      if(st.tipo==="egreso"&&st.pago==="tarjeta"&&!isEnc()){d.pago="tarjeta";d.tarjeta=$("#m_tarj").value;d.cuotas=Math.max(1,parseInt($("#m_cuotas").value)||1);d.mesPrimerResumen=$("#m_mes1").value||sigMes(d.fecha.slice(0,7));d.caja=duenoTarjeta(d.tarjeta)}
      else if(e&&m.pago==="tarjeta"){d.pago=null;d.tarjeta=null;d.cuotas=null;d.mesPrimerResumen=null}
      if(usdMode){d.moneda="USD";d.usd=ux;const r=ultimoCambio(d.caja,d.fecha);d.cotizacion=r?r.cot:num(S.cfg.cotizacion);d.cotRef=r?"ultimo cambio":"blue"}
      if(st.tipo==="cambio"){d.usd=ux;d.cotizacion=m2(monto/ux);if(num(S.cfg.cotizacion))d.cotizacionBlue=num(S.cfg.cotizacion);d.categoria="Cambio de dólares";d.obra="_empresa"}
      if(e&&st.tipo!=="mover"){if(m.cuenta&&m.caja===d.caja)d.cuenta=m.cuenta;if(m.cuentaDest)d.cuentaDest=m.cuentaDest} /* cajas sin cuentas (Numa, Federico): se guarda lo que ya tenía */
      const conCtas=$("#wCuenta").style.display!=="none";
      if(st.tipo==="mover"){d.cuentaDe=$("#m_cuenta").value;d.cuentaA=$("#m_cuentaA").value;const ct=String($("#m_comi").value||"").trim();
        d.comision=/%$/.test(ct)?m2(monto*num(ct.replace("%",""))/100):num(ct);d.categoria="Movimiento entre cuentas";d.obra="_empresa"}
      else if(conCtas){if($("#m_cuenta").parentElement.style.display!=="none")d.cuenta=$("#m_cuenta").value;if(st.tipo==="pase"&&$("#wCuentaA").style.display!=="none")d.cuentaDest=$("#m_cuentaA").value}
      const ingCaja=$("#wIngDe")&&$("#wIngDe").style.display!=="none"?$("#m_ingDe").value:"";
      if(ingCaja){d.tipo="pase";d.caja=ingCaja;d.cajaDestino=miCaja;d.cargadoPor=(S.perfil&&S.perfil.nombre)||"encargado";delete d.cuenta;if(!d.detalle)d.detalle=(ingCaja==="General"?"Plata de la caja General":"Plata que me dio "+ingCaja);
        if(!comp.f&&!m.comprobante)return toast("Subí el comprobante del pase (foto o PDF)");
        if(comp.f){const pdf=/pdf$/i.test(comp.f.type)||/\.pdf$/i.test(comp.f.name);let bl=comp.f;if(!pdf){try{bl=await achicarFoto(comp.f)}catch(_){return toast("No se pudo leer la foto del comprobante")}}
          const path=`comprobantes/${miCaja}/${Date.now()}_pase_${d.fecha}.${pdf?"pdf":"jpg"}`;toast("Subiendo comprobante…");
          const {error}=await sb.storage.from("legajos").upload(path,bl,{contentType:pdf?"application/pdf":"image/jpeg",upsert:false});
          if(error)return toast("No se pudo subir el comprobante. Probá de nuevo.");d.comprobante=path}
        else d.comprobante=m.comprobante}
      else if(st.tipo==="pase"){d.cajaDestino=$("#m_dest").value;if(d.cajaDestino===d.caja)return toast("Elegí dos cajas distintas")}
      else if(st.tipo==="cambio"||st.tipo==="mover"){}
      else{d.categoria=$("#m_cat").value;
        if(st.tipo==="egreso"){if((st.dest==="obra"||st.dest==="unidad")&&!$("#m_obra").value)return toast("Elegí la obra");d.obra=obraDeDestino(st.dest,d.categoria,$("#m_obra").value)}
        else d.obra=$("#m_obra").value;
        if(!d.obra)return toast("Elegí la obra (o “Sin obra”)");
        if(d.categoria==="Personal Federico"&&d.tipo==="egreso")d.obra="_federico";
        if(d.obra==="_federico"&&d.tipo==="egreso"){d.categoria="Personal Federico";d.rubroPersonal=$("#m_rubp").value}}
      if(usdMode&&legacyUsd){d.cotizacion=d.cotizacion;d.lugarCambio=null;d.cotizacionBlue=null}
      if(st.enUsd&&legacyUsd&&!usdMode){d.usd=num($("#m_usd").value);d.cotizacion=num($("#m_cot").value);
        if(!d.usd||!d.cotizacion)return toast("Completá los dólares y a cuánto los tomaron");
        if(num(S.cfg.cotizacion))d.cotizacionBlue=num(S.cfg.cotizacion)}
      if(st.tipo==="egreso"&&$("#wEmp").style.display!=="none"){const emp=$("#m_emp").value;if(!emp)return toast("Elegí a quién se le dio el adelanto");d.empleadoId=emp;if(!d.detalle)d.detalle="Adelanto "+empNombre(emp);if(isEnc())d.planillaCaja=S.perfil.caja}
      if(st.tipo==="egreso"&&$("#m_prov")&&$("#m_prov").value)d.proveedorId=$("#m_prov").value;
      if(st.tipo==="egreso"&&$("#wTerc").style.display!=="none"&&$("#m_terc").value)d.terc=$("#m_terc").value;
      if(st.tipo==="egreso"&&$("#wVeh").style.display!=="none"&&$("#m_veh").value)d.vehiculo=$("#m_veh").value;
      if($("#wUsdRef").style.display!=="none")d.usdRef=num($("#m_usdref").value)||0;
      for(const k of ["empleadoId","liquidacion","usdRef","presMS","dueno"])if(m[k]!=null&&d[k]==null)d[k]=m[k];
      if(m.tercBruto!=null&&d.terc&&d.terc===m.terc){for(const k of ["tercSem","tercReparo","tercHerr","tercAv"])if(m[k]!=null)d[k]=m[k];d.tercBruto=m2(d.monto+(+m.tercReparo||0)+(+m.tercHerr||0))}
      const rem=st.tipo==="egreso"&&(e?!!(preset&&preset.volverRemito):$("#m_rem")&&$("#m_rem").checked);
      const pd=$("#m_pagoDe");if(pd&&pd.value){d.caja=pd.value;d.cargadoPor=(S.perfil&&S.perfil.nombre)||"encargado";d.detalle=(d.detalle?d.detalle+" ":"")+"(cargado por "+d.cargadoPor+")"}
      const stkRows=!isEnc()&&$("#m_stk")&&$("#m_stk").checked&&d.tipo==="egreso"?[...document.querySelectorAll("#m_stkRows [data-srow]")].map(r=>({material:r.querySelector("[data-k=mat]").value.trim(),cant:num(r.querySelector("[data-k=cant]").value),unidad:r.querySelector("[data-k=uni]").value})).filter(x=>x.material&&x.cant):[];
      const sueP=!e&&st.sue&&d.tipo==="egreso"&&st.dest==="sueldos"?plDeCaja(d.caja,d.fecha):null,sueF=sueP&&sueP.filas.find(f=>f.empId===st.sue&&!f.movId);
      if(sueF){Object.assign(d,{obra:sueF.tipo==="fijo"?"_sueldos":"_jornales",categoria:sueF.tipo==="fijo"?"Sueldos fijos":"Sueldos",empleadoId:sueF.empId,liquidacion:plLiqId(sueP),planilla:sueP.id,planillaCaja:sueP.caja,...(sueF.tipo!=="fijo"&&sueF.obra?{obraTrabajo:sueF.obra}:{})});
        sueF.pagado=monto;sueF.pagadoAuto=false;sueF.paga=d.caja;if(!d.detalle)d.detalle=plDetalle(sueP,sueF)}
      if(!e&&!sueF&&!confirmarDuplicado(d,null))return;
      const nid=await save("movimientos",m.id,d);
      if(nid&&sueF){sueF.movId=typeof nid==="string"?nid:null;sueF.pagadoFecha=d.fecha;plCalc(sueF);await plPersist(sueP,true);if(S.pl&&S.pl.id===sueP.id)S.pl=null}
      if(nid&&e&&!isEnc()&&(d.obra!==m.obra||d.fecha!==m.fecha)&&stkDeMov(m.id).length)try{  /* si cambia de obra, lo descontado se va con el gasto */
        const ob=d.obra&&!d.obra.startsWith("_")?d.obra:"_empresa";for(const {id:sid,_por,...x} of stkDeMov(m.id))await db.collection("stock").doc(sid).set({...x,obra:ob,fecha:d.fecha})}catch(_){toast("El gasto se guardó, pero sus materiales quedaron en la obra anterior")}
      if(nid&&stkRows.length){const mid=typeof nid==="string"?nid:m.id;const ob=d.obra&&!d.obra.startsWith("_")?d.obra:"_empresa";
        try{for(const [i,x] of stkRows.entries())await db.collection("stock").doc("st"+Date.now()+"_"+i).set({obra:ob,material:x.material,unidad:x.unidad,cant:x.cant,tipo:"compra",fecha:d.fecha,movId:mid,nota:d.detalle||"",porNombre:(S.perfil&&S.perfil.nombre)||"",creado:Date.now()});toast("Materiales descontados")}catch(e){toast("El gasto se guardó, pero no se pudo sumar al stock: "+errMsg(e))}}
      if(nid&&d.tipo==="mover"){const cid=m.comisionMovId||"";const ref=db.collection("movimientos").doc(cid||undefined);
        if(d.comision>0){await ref.set({fecha:d.fecha,tipo:"egreso",caja:d.caja,cuenta:d.cuentaDe,monto:d.comision,obra:"_empresa",categoria:"Comisiones bancarias",detalle:`Comisión por pasar ${fmt(d.monto)} de ${d.cuentaDe} a ${d.cuentaA}`,creado:Date.now()});
          const mid=typeof nid==="string"?nid:m.id;if(!cid)await db.collection("movimientos").doc(mid).set({...d,comisionMovId:ref.id})}
        else if(cid)await ref.delete()}
      if(nid){closeSheet();toast(d.tipo==="pase"?`Guardado: entra a ${d.cajaDestino} y sale de ${d.caja}`:"Guardado en la caja "+d.caja);if(rem)setTimeout(()=>emitirRemito({...(e&&m.por?{por:m.por}:{}),...d,id:typeof nid==="string"?nid:m.id},!e),350)}};
  });
}

/* jornales */
function openJor(j,pre={}){
  const e=!!j; j=j||{fecha:hoy(),cantidad:"",obra:pre.garantia?"":(obrasActivas()[0]?.id||""),...pre};
  const optsGar=sel=>`<option value="">Elegí la obra…</option><optgroup label="En curso">${sortObras(S.obras).filter(o=>!o.id.startsWith("_")&&o.estado!=="Terminada").map(o=>`<option value="${esc(o.id)}" ${sel===o.id?"selected":""}>${esc(o.nombre)}</option>`).join("")}</optgroup><optgroup label="Terminadas">${sortObras(S.obras).filter(o=>!o.id.startsWith("_")&&o.estado==="Terminada").map(o=>`<option value="${esc(o.id)}" ${sel===o.id?"selected":""}>${esc(o.nombre)}</option>`).join("")}</optgroup><option value="_garantia" ${sel==="_garantia"?"selected":""}>➕ Otra obra (no está en la lista)</option>`;
  openSheet(`<form id="fj" style="display:flex;flex-direction:column;gap:12px">${sheetHead(e?"Editar jornales":j.garantia?"🛡️ Jornales de garantía":"Cargar jornales")}
    <div class="two"><label class="f">Fecha<input type="date" id="j_fecha" value="${esc(j.fecha)}" required></label>
    <label class="f">Cantidad de jornales<input id="j_cant" inputmode="decimal" value="${esc(j.cantidad)}" required placeholder="0"></label></div>
    <label class="row" style="gap:8px;align-items:center;cursor:pointer"><input type="checkbox" id="j_gar" ${j.garantia?"checked":""} style="width:20px;height:20px"> <span>🛡️ <b>Garantía</b> <span class="note">— arreglo de un trabajo ya hecho</span></span></label>
    <label class="f">Obra<select id="j_obra"></select></label>
    <label class="f" id="w_otra" style="display:none">¿Qué obra es?<input id="j_otra" value="${esc(j.obraTexto||"")}" placeholder="Nombre del cliente u obra"></label>
    <label class="f">Nota<input id="j_nota" value="${esc(j.nota||"")}" placeholder="Opcional"></label>
    ${isEnc()?"":`<p class="note" style="margin:0">Costo: ${fmt(j.costoUnit||S.cfg.costoJornal)} por jornal.</p>`}
    ${footBtns(e)}</form>`,sh=>{
    wireCommon(sh,"jornales",j.id);
    const upd=()=>{const g=$("#j_gar").checked,cur=$("#j_obra").value||j.obra;$("#j_obra").innerHTML=g?optsGar(cur):obraOpts(cur==="_garantia"?"":cur,false);$("#w_otra").style.display=g&&$("#j_obra").value==="_garantia"?"":"none"};
    $("#j_gar").onchange=upd;$("#j_obra").onchange=()=>{$("#w_otra").style.display=$("#j_gar").checked&&$("#j_obra").value==="_garantia"?"":"none"};upd();
    $("#fj").onsubmit=async ev=>{ev.preventDefault();const c=num($("#j_cant").value);if(!c)return toast("Falta la cantidad");
      const gar=$("#j_gar").checked,ob=$("#j_obra").value;
      if(!ob)return toast(gar?"Elegí la obra de la garantía":"Primero cargá una obra");
      const otra=gar&&ob==="_garantia"?$("#j_otra").value.trim():"";if(gar&&ob==="_garantia"&&!otra)return toast("Escribí qué obra es");
      const d={fecha:$("#j_fecha").value,obra:ob,cantidad:c,nota:$("#j_nota").value.trim(),costoUnit:j.costoUnit||S.cfg.costoJornal,creado:j.creado};
      if(gar){d.garantia=true;if(otra)d.obraTexto=otra}
      if(await save("jornales",j.id,d)){closeSheet();toast(gar?"Garantía guardada":"Jornales guardados")}};
  });
}

/* bitácora */
function openBit(b){
  const e=!!(b&&b.id); b=b||{}; b={fecha:hoy(),trabajo:"si",obra:obrasActivas()[0]?.id||"",...b};
  const st={t:b.trabajo,v:bitVarios(b),dia:{}};
  if(st.v&&b.dias)rangoDias(b.fecha,b.hasta).forEach(f=>st.dia[f]=b.dias.includes(f));
  openSheet(`<form id="fb" style="display:flex;flex-direction:column;gap:12px">${sheetHead(e?"Editar registro":"Registro de obra")}
    <div class="seg" id="segV">${[["","Un día"],["1","Varios días"]].map(([v,l])=>`<button type="button" data-v="${v}" aria-pressed="${st.v===!!v}">${l}</button>`).join("")}</div>
    <div class="two"><label class="f"><span id="b_flbl">Fecha</span><input type="date" id="b_fecha" value="${esc(b.fecha)}" required></label>
    <label class="f" id="wHasta">Hasta<input type="date" id="b_hasta" value="${esc(bitHasta(b))}"></label></div>
    <label class="f">Obra<select id="b_obra">${obraOpts(b.obra,false)}</select></label>
    <div class="f" style="display:flex;flex-direction:column;gap:4px;font-size:13px;font-weight:600;color:var(--muted)">¿Se trabajó?
      <div class="seg" id="segT">${[["si","Sí"],["parcial","Parcial"],["no","No"]].map(([v,l])=>`<button type="button" data-t="${v}" aria-pressed="${st.t===v}">${l}</button>`).join("")}</div></div>
    <div class="f" id="wDias" style="display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:var(--muted)">Días trabajados
      <div id="b_dias" class="chips" style="flex-wrap:wrap"></div><span class="note" style="font-weight:400;margin:0">Si algún día no se trabajó, tocalo para sacarlo.</span></div>
    <label class="f" id="wMot">Motivo<select id="b_mot" data-lista="motivos">${[...new Set([...lx("motivos",MOTIVOS),...(b.motivo?[b.motivo]:[])])].map(x=>`<option ${b.motivo===x?"selected":""}>${esc(x)}</option>`).join("")}${optAdd()}</select></label>
    <label class="f">Personas en obra<input id="b_jor" inputmode="numeric" value="${esc(b.jornales||"")}" placeholder="Opcional"></label>
    <label class="f"><span class="row between">Qué se hizo / observaciones ${dict?`<button type="button" class="mic" id="micBtn">Dictar</button>`:""}</span>
      <textarea id="b_det" placeholder="Ej: se terminó el encofrado del aula 3; el hierro llega el lunes">${esc(b.detalle||"")}</textarea></label>
    <div class="f" style="display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:var(--muted)">Fotos del avance
      <div id="b_fotos" style="display:flex;flex-wrap:wrap;gap:6px"></div>
      <label class="btn sm" style="cursor:pointer;align-self:flex-start">📷 Agregar fotos<input type="file" id="b_fin" accept="image/*" multiple style="display:none"></label></div>
    <div class="banner" id="b_ya" style="display:none"></div>
    ${footBtns(e)}</form>`,sh=>{
    wireCommon(sh,"bitacora",b.id);
    const ft={guardadas:[...(b.fotos||[])],nuevas:[],quitar:[]};
    const pintar=async()=>{const box=$("#b_fotos");if(!box)return;
      const urls=await urlsFotos(ft.guardadas);
      box.innerHTML=[...ft.guardadas.map((p,i)=>`<span style="position:relative"><img src="${esc(urls[p]||"")}" data-ver="${esc(urls[p]||"")}" style="width:72px;height:72px;object-fit:cover;border-radius:8px;background:var(--line)"><button type="button" data-qg="${i}" style="position:absolute;top:-6px;right:-6px;border-radius:50%;width:22px;height:22px;border:0;background:#000;color:#fff">×</button></span>`),
        ...ft.nuevas.map((n,i)=>`<span style="position:relative"><img src="${n.url}" style="width:72px;height:72px;object-fit:cover;border-radius:8px;opacity:.8"><button type="button" data-qn="${i}" style="position:absolute;top:-6px;right:-6px;border-radius:50%;width:22px;height:22px;border:0;background:#000;color:#fff">×</button></span>`)].join("")||`<span class="note" style="font-weight:400">Sin fotos</span>`;
      box.querySelectorAll("[data-qg]").forEach(x=>x.onclick=()=>{ft.quitar.push(ft.guardadas.splice(+x.dataset.qg,1)[0]);pintar()});
      box.querySelectorAll("[data-qn]").forEach(x=>x.onclick=()=>{ft.nuevas.splice(+x.dataset.qn,1);pintar()});
      box.querySelectorAll("[data-ver]").forEach(x=>x.onclick=()=>{if(x.dataset.ver)window.open(x.dataset.ver,"_blank")})};
    pintar();
    $("#b_fin").onchange=async ev=>{const fs=[...ev.target.files];ev.target.value="";for(const f of fs){try{const bl=await achicarFoto(f);ft.nuevas.push({blob:bl,url:URL.createObjectURL(bl)})}catch(_){toast("Una foto no se pudo leer")}}pintar()};
    const diaOn=f=>st.dia[f]??!diaLibre($("#b_obra").value,f);
    const upd=()=>{sh.querySelectorAll("#segT button").forEach(x=>x.setAttribute("aria-pressed",x.dataset.t===st.t));$("#wMot").style.display=st.t==="si"?"none":"";
      const d=$("#b_fecha").value,h=$("#b_hasta").value,R=st.v&&d&&h&&h>=d?rangoDias(d,h):[];
      sh.querySelectorAll("#segV button").forEach(x=>x.setAttribute("aria-pressed",!!x.dataset.v===st.v));
      $("#b_flbl").textContent=st.v?"Desde":"Fecha";$("#wHasta").style.display=st.v?"":"none";
      $("#wDias").style.display=R.length>1&&R.length<=62&&st.t!=="no"?"":"none";
      $("#b_dias").innerHTML=R.length<=62?R.map(f=>`<button type="button" class="chip" data-dia="${f}" aria-pressed="${diaOn(f)}">${esc(fdia(f))}</button>`).join(""):"";
      const o=$("#b_obra").value,otros=S.bit.filter(x=>x.obra===o&&x.id!==b.id),ya=$("#b_ya");let t="";
      if(st.v){const P=R.filter(f=>otros.some(x=>!bitVarios(x)&&x.fecha===f)),V=otros.filter(x=>bitVarios(x)&&R.length&&x.fecha<=h&&x.hasta>=d);
        if(P.length)t=`Ya ti${P.length===1?"ene":"enen"} su propio registro: ${P.map(fdia).join(", ")}. Queda${P.length===1?"":"n"} como está${P.length===1?"":"n"} y el reporte completa los demás días.`;
        if(V.length)t+=`${t?" ":""}Ya hay un reporte del ${V.map(bitFechaTxt).join(" y del ")} que se superpone.`}
      else if(!e&&d){const x=otros.find(x=>bitT(x,d));if(x)t=bitVarios(x)?`Ese día ya está incluido en el reporte del ${bitFechaTxt(x)}. Si lo cargás, para ese día vale este registro.`:"Ya hay un registro de esta obra para ese día."}
      ya.textContent=t;ya.style.display=t?"":"none"};
    $("#b_dias").onclick=ev=>{const x=ev.target.closest("[data-dia]");if(x){st.dia[x.dataset.dia]=!diaOn(x.dataset.dia);upd()}};
    ["#b_fecha","#b_hasta","#b_obra"].forEach(q=>$(q).addEventListener("change",upd));
    /* al pasar a "Varios días" se proponen los días seguidos sin registro alrededor de la fecha (hasta una semana para cada lado) */
    sh.querySelectorAll("#segV button").forEach(x=>x.onclick=()=>{const v=!!x.dataset.v;if(v===st.v)return;st.v=v;
      const f=$("#b_fecha").value||hoy(),o=$("#b_obra").value,libre=g=>!S.bit.some(y=>y.id!==b.id&&y.obra===o&&bitT(y,g));
      if(v&&$("#b_hasta").value<=f){let d=f,h=f;
        for(let i=0;i<6&&libre(addDias(d,-1));i++)d=addDias(d,-1);
        for(let i=0;i<6&&h<hoy()&&libre(addDias(h,1));i++)h=addDias(h,1);
        while(d<f&&diaLibre(o,d))d=addDias(d,1);
        $("#b_fecha").value=d;$("#b_hasta").value=h}
      else if(!v&&!e){$("#b_fecha").value=$("#b_hasta").value||f;$("#b_hasta").value=$("#b_fecha").value}
      upd()});
    sh.querySelectorAll("#segT button").forEach(x=>x.onclick=()=>{st.t=x.dataset.t;upd()});upd();
    const mic=$("#micBtn");
    if(mic){const ta=$("#b_det");let base="";
      dict.onPartial(({text})=>{if(closeSheet.listening)ta.value=(base?base+" ":"")+text});
      dict.onFinal(({text})=>{base=(base?base+" ":"")+text;ta.value=base});
      dict.onState(({state})=>{closeSheet.listening=state==="listening";mic.classList.toggle("on",closeSheet.listening);mic.textContent=closeSheet.listening?"Detener":"Dictar"});
      mic.onclick=()=>{if(closeSheet.listening){dict.stop().catch(()=>{});return}base=ta.value.trim();
        dict.start().catch(err=>{if(err&&err.code==="not_granted"){mic.remove()}toast("No se pudo usar el micrófono")})};
    }
    $("#fb").onsubmit=async ev=>{ev.preventDefault();if(!$("#b_obra").value)return toast("Primero cargá una obra");
      const fd=$("#b_fecha").value,fh=$("#b_hasta").value,per=st.v&&fh!==fd;let dias=null;
      if(st.v){if(!fh||fh<fd)return toast("Revisá las fechas: “Hasta” tiene que ser posterior a “Desde”");
        if(fh>hoy())return toast("“Hasta” no puede ser un día que todavía no llegó");
        if(rangoDias(fd,fh).length>62)return toast("El reporte puede cubrir hasta dos meses");
        if(per&&st.t!=="no"){dias=rangoDias(fd,fh).filter(diaOn);if(!dias.length)return toast("Marcá al menos un día trabajado, o poné que no se trabajó")}}
      const d={fecha:fd,...(per?{hasta:fh}:{}),...(dias?{dias}:{}),obra:$("#b_obra").value,trabajo:st.t,motivo:st.t==="si"?"":$("#b_mot").value,jornales:num($("#b_jor").value)||"",detalle:$("#b_det").value.trim(),creado:b.creado};
      const btn=ev.submitter||$("#fb button[type=submit]");if(btn)btn.disabled=true;
      let fotos=[...ft.guardadas],mal=0;
      if(ft.nuevas.length)busy(`Subiendo foto 1 de ${ft.nuevas.length}…`);
      for(const [i,n] of ft.nuevas.entries()){if(btn)btn.textContent=`Subiendo foto ${i+1} de ${ft.nuevas.length}…`;busyMsg(`Subiendo foto ${i+1} de ${ft.nuevas.length}…`);
        const path=`${d.obra}/fotos/${Date.now()}_Bitacora_${d.fecha}_${i+1}.jpg`;
        const {error}=await sb.storage.from("legajos").upload(path,n.blob,{contentType:"image/jpeg",upsert:false});if(error)mal++;else fotos.push(path)}
      if(ft.quitar.length)sb.storage.from("legajos").remove(ft.quitar).catch(()=>{});
      if(fotos.length||b.fotos)d.fotos=fotos;if(ft.nuevas.length)busyMsg("Guardando…");
      if(await save("bitacora",b.id,d)){busyEnd(true,"Guardado");closeSheet();toast(mal?`Registro guardado, pero ${mal} foto${mal===1?"":"s"} no se pudo subir (avisale a administración)`:"Registro guardado")}
      else if(btn){btn.disabled=false;btn.textContent="Guardar"}};
  });
}

/* obra */
function openObra(o,preset){
  const e=!!o; o=o||{nombre:"",estado:"En curso",...(preset||{})};
  const r=e?resObra(o.id):null;
  openSheet(`<form id="fo" style="display:flex;flex-direction:column;gap:12px">${sheetHead(e?o.nombre:"Nueva obra")}
    ${e?`<div class="grid"><div class="stat"><div class="lbl">Cobrado</div><div class="num">${fmt(r.cobros)}</div></div><div class="stat"><div class="lbl">Gastos + jornales</div><div class="num">${fmt(r.gastos+r.costoJ)}</div></div><div class="stat"><div class="lbl">Resultado</div><div class="num ${r.res<0?"neg":"pos"}">${fmt(r.res)}</div></div></div>`:""}
    <label class="f">Nombre<input id="o_nom" value="${esc(o.nombre)}" required></label>
    <div class="f" style="display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:var(--muted)">Encargados de la obra
      <div id="o_encs" style="display:flex;flex-wrap:wrap;gap:8px"><span class="note" style="font-weight:400">Cargando encargados…</span></div>
      <button type="button" class="btn sm" id="o_encNew" style="align-self:flex-start">+ Nuevo encargado</button>
      <div id="o_encPanel" class="card" style="display:none;flex-direction:column;gap:8px;border-color:var(--gold);font-weight:400"></div></div>
    <div class="two"><label class="f">Estado<select id="o_est">${["En curso","Por comenzar","Terminada"].map(x=>`<option ${o.estado===x?"selected":""}>${x}</option>`).join("")}</select></label>
    <label class="f">¿Qué incluye?<select id="o_solomo"><option value="">Materiales y mano de obra</option><option value="1" ${o.soloMO?"selected":""}>Solo mano de obra</option></select></label></div>
    <div class="two"><label class="f">Fecha de inicio<input type="date" id="o_ini" value="${esc(o.fechaInicio||"")}"></label><label class="f">Fecha de fin<input type="date" id="o_fin" value="${esc(o.fechaFin||"")}"></label></div>
    <div class="two"><label class="f">Cotización inicial (contrato)<span class="row" style="gap:6px"><select id="o_cmon" style="width:90px"><option value="USD" ${!esContratoArs(o)?"selected":""}>US$</option><option value="ARS" ${esContratoArs(o)?"selected":""}>$</option></select><input id="o_usd" inputmode="decimal" value="${o.contratoUsd||""}" placeholder="Sin puntos" style="flex:1"></span></label>
    <label class="f">Cliente<select id="o_cli" data-lista="cli"><option value="">Sin cliente</option>${[...S.cli].filter(c=>!esPosible(c)||c.id===o.clienteId).sort((a,b)=>a.nombre.localeCompare(b.nombre)).map(c=>`<option value="${esc(c.id)}" ${o.clienteId===c.id?"selected":""}>${esc(c.nombre)}</option>`).join("")}${o.cliente&&!S.cli.some(c=>c.id===o.clienteId)?`<option value="txt:${esc(o.cliente)}" selected>${esc(o.cliente)} (sin ficha)</option>`:""}${optAdd().replace("Agregar otro","Cliente nuevo")}</select></label></div>
    <div class="f" style="display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:var(--muted)">Extras <span class="note" style="font-weight:400;margin:0">Trabajos que se cotizan aparte de la cotización inicial. Solo los <b>aprobados</b> suman al total de la obra.</span>
      <div id="o_adic" style="display:flex;flex-direction:column;gap:8px"></div>
      <button type="button" class="btn sm" id="o_adNew" style="align-self:flex-start">+ Agregar extra</button></div>
    <label class="f">Notas<textarea id="o_not">${esc(o.notas||"")}</textarea></label>
    ${e&&(S.movs.some(m=>m.obra===o.id)||S.jorn.some(j=>j.obra===o.id))?`<p class="note" style="margin:0">Esta obra tiene movimientos cargados: en vez de borrarla, pasala a “Terminada”.</p>`:""}
    ${footBtns(e&&!S.movs.some(m=>m.obra===o.id)&&!S.jorn.some(j=>j.obra===o.id)&&!S.bit.some(b=>b.obra===o.id))}</form>`,sh=>{
    wireCommon(sh,"obras",o.id);
    const selEnc=new Set(o.encargados||[]);
    const pintarEnc=async(forzar)=>{const L=(await cargarPerfiles(forzar)).filter(u=>u.rol==="encargado");const box=$("#o_encs");if(!box)return;
      box.innerHTML=L.map(u=>`<label class="chip" style="display:flex;gap:6px;align-items:center;cursor:pointer"><input type="checkbox" data-oenc="${esc(u.id)}" ${selEnc.has(u.id)?"checked":""}> ${esc(u.nombre||verUsuario(u))}${u.caja?` <span class="note" style="font-weight:400">· caja ${esc(u.caja)}</span>`:""}</label>`).join("")||`<span class="note" style="font-weight:400">Todavía no hay encargados. Creá uno con el botón de abajo.</span>`;
      box.querySelectorAll("[data-oenc]").forEach(x=>x.onchange=()=>{x.checked?selEnc.add(x.dataset.oenc):selEnc.delete(x.dataset.oenc)})};
    pintarEnc();
    const adRow=a=>`<div class="card" data-adrow="${esc(a.id)}" style="margin:0;display:flex;flex-direction:column;gap:6px;font-weight:400">
      <div class="row" style="gap:6px"><input data-k="concepto" value="${esc(a.concepto||"")}" placeholder="Trabajo extra (ej: cerramiento de galería)" style="flex:1"><button type="button" class="btn sm" data-adx aria-label="Quitar">✕</button></div>
      <div class="row" style="gap:6px;flex-wrap:wrap"><input type="date" data-k="fecha" value="${esc(a.fecha||hoy())}" style="width:150px"><select data-k="moneda" style="width:80px"><option value="USD" ${a.moneda!=="ARS"?"selected":""}>US$</option><option value="ARS" ${a.moneda==="ARS"?"selected":""}>$</option></select><input data-k="monto" inputmode="decimal" value="${a.monto?esc(String(a.monto)):""}" placeholder="Monto" style="width:120px">
      <select data-k="estado">${EST_AD.map(([k,l])=>`<option value="${k}" ${a.estado===k?"selected":""}>${l}</option>`).join("")}</select></div>
      <input data-k="nota" value="${esc(a.nota||"")}" placeholder="Nota (ej: lo aprobó por WhatsApp el 24/11)"></div>`;
    const AD=$("#o_adic");const bindAd=()=>AD.querySelectorAll("[data-adx]").forEach(x=>x.onclick=()=>{x.closest("[data-adrow]").remove()});
    AD.innerHTML=(o.adicionales||[]).map(adRow).join("");bindAd();
    $("#o_adNew").onclick=()=>{AD.insertAdjacentHTML("beforeend",adRow({id:"ad"+Date.now(),fecha:hoy(),moneda:"USD",estado:"presupuestado"}));bindAd();AD.lastElementChild.querySelector("[data-k=concepto]").focus()};
    const leerAd=()=>[...AD.querySelectorAll("[data-adrow]")].map(r=>{const g=k=>r.querySelector(`[data-k=${k}]`).value;const prev=(o.adicionales||[]).find(x=>x.id===r.dataset.adrow)||{};
      return {id:r.dataset.adrow,concepto:g("concepto").trim(),fecha:g("fecha"),moneda:g("moneda"),monto:num(g("monto"))||0,estado:g("estado"),nota:g("nota").trim(),creado:prev.creado||Date.now()}}).filter(a=>a.concepto||a.monto);
    $("#o_encNew").onclick=()=>{const P=$("#o_encPanel");if(P.style.display==="flex"){P.style.display="none";return}
      P.innerHTML=camposEnc({sinObras:true})+`<div class="row" style="gap:6px"><button type="button" class="btn pri sm" id="ne_ok">Crear encargado</button><button type="button" class="btn sm" id="ne_no">Cancelar</button></div>`;P.style.display="flex";
      prepCamposEnc(P);$("#ne_no").onclick=()=>{P.style.display="none"};
      $("#ne_ok").onclick=async()=>{const nu=await crearEnc(P,{obras:[]});if(nu){selEnc.add(nu.id);pintarEnc(true);nu.inv.obras=e?[o.id]:[];nu.inv.obraNueva=e?"":($("#o_nom").value||"").trim();
        P.innerHTML=`<b>✅ Encargado ${esc(nu.inv.usuario)} creado</b><span class="note" style="margin:0">Mandale el acceso por WhatsApp:</span><div class="row" style="gap:6px;flex-wrap:wrap"><button type="button" class="btn pri sm" id="ne_wa">📲 Enviar invitación por WhatsApp</button><button type="button" class="btn sm" id="ne_cp">Copiar datos</button><button type="button" class="btn sm" id="ne_fin">Listo</button></div>`;
        $("#ne_wa").onclick=()=>abrirWa(textoInvitacion(nu.inv),"");$("#ne_cp").onclick=()=>copiarTxt(textoInvitacion(nu.inv));$("#ne_fin").onclick=()=>{P.style.display="none"}}}};
    $("#fo").onsubmit=async ev=>{ev.preventDefault();const n=$("#o_nom").value.trim();if(!n)return toast("Falta el nombre");
      let fin=$("#o_fin").value;if($("#o_est").value==="Terminada"&&!fin)fin=hoy();
      const adics=leerAd();if(adics.some(a=>!a.monto))return toast("A un extra le falta el monto");
      const nuevosAprob=adics.filter(a=>a.estado==="aprobado"&&((o.adicionales||[]).find(x=>x.id===a.id)||{}).estado!=="aprobado");
      const {id:_oid,_por:_opor,...oPrev}=o;
      if(await save("obras",o.id,{...oPrev,adicionales:adics,...(()=>{const L=(S.perfiles||[]);if(!S.perfiles)return o.encargados?{encargados:o.encargados,encargado:o.encargado||""}:{encargado:o.encargado||""};
        const ids=[...selEnc].filter(id=>L.some(u=>u.id===id));return {encargados:ids,encargado:ids.map(id=>{const u=L.find(x=>x.id===id);return u.nombre||verUsuario(u)}).join(", ")}})(),nombre:n,soloMO:!!$("#o_solomo").value,estado:$("#o_est").value,fechaInicio:$("#o_ini").value,fechaFin:fin,contratoUsd:num($("#o_usd").value)||0,contratoMoneda:$("#o_cmon").value,...(()=>{const v=$("#o_cli").value;if(!v)return {cliente:"",clienteId:""};if(v.startsWith("txt:"))return {cliente:v.slice(4),clienteId:""};const c=S.cli.find(x=>x.id===v);return {cliente:c?c.nombre:"",clienteId:v}})(),notas:$("#o_not").value.trim(),creado:o.creado})){closeSheet();toast($("#o_est").value==="Terminada"&&o.estado!=="Terminada"?"Obra terminada: quedó en el Histórico":"Obra guardada");
        if(e&&nuevosAprob.length&&isAdmin()&&confirm(`Se aprobó ${nuevosAprob.length===1?"un extra":nuevosAprob.length+" extras"}. ¿Querés agendar el cobro en la proyección de pagos?`)){const a=nuevosAprob[0];setTimeout(()=>openItemProy(null,{tipo:"ingreso",obra:o.id,concepto:"Extra: "+a.concepto,rubro:"Pago de cliente",moneda:a.moneda,monto:a.monto,fecha:hoy()}),150)}}};
  });
}

/* configuración */
function openCfg(){if(!soloTami())return;
  const c=S.cfg;
  openSheet(`<form id="fc" style="display:flex;flex-direction:column;gap:12px">${sheetHead("Precios y rendimientos")}
    <div class="two"><label class="f">Dólar blue de hoy <span class="note">(se actualiza solo cada 30 min)</span><input id="k_cot" inputmode="decimal" value="${c.cotizacion||""}"></label>
    <label class="f">Lo que nos cuesta el jornal<input id="k_jor" inputmode="decimal" value="${c.costoJornal}"></label></div>
    <label class="f">Lista de precios que usa la IA para presupuestar <span class="note">(pegá acá las listas de tus proveedores)</span><textarea id="k_lista" rows="5">${esc(c.listaPrecios||"")}</textarea></label>
    <label class="f">Precio del jornal al cliente<input id="k_pj" inputmode="decimal" value="${c.precioJornal||""}" placeholder="Ej: 130000"></label>
    <p class="note" style="margin:0">La ganancia está en la diferencia entre lo que cobramos el jornal y lo que nos cuesta. El cliente solo ve el precio; la diferencia la ves vos.</p>
    <h3>Precios</h3>
    <div class="two"><label class="f">Hormigón H21 por m³<input id="k_h" inputmode="decimal" value="${c.precios.hormigon}"></label>
    <label class="f">Macrofibra bolsa 4 kg<input id="k_f" inputmode="decimal" value="${c.precios.macrofibra}"></label>
    <label class="f">Bomba: instalación<input id="k_bf" inputmode="decimal" value="${c.precios.bombaFija}"></label>
    <label class="f">Bomba: por m³<input id="k_bm" inputmode="decimal" value="${c.precios.bombaM3}"></label></div>
    <h3>Rendimientos</h3>
    <div class="two"><label class="f">Pared: m² por jornal<input id="k_rp" inputmode="decimal" value="${c.rend.pared}"></label>
    <label class="f">Revoque: m² por jornal<input id="k_rr" inputmode="decimal" value="${c.rend.revoque}"></label>
    <label class="f">Llenado de platea (jornales)<input id="k_rl" inputmode="decimal" value="${c.rend.platea}"></label></div>
    <h3>Saldos de las cajas</h3>
    <label class="f">Contar movimientos desde<input type="date" id="k_cd" value="${esc(c.cajasDesde||"")}"></label>
    <div class="two">${CAJAS.map((x,i)=>`<label class="f">Saldo inicial ${esc(x)}<input data-si="${esc(x)}" inputmode="decimal" value="${(c.saldosIniciales||{})[x]||""}" placeholder="0"></label>`).join("")}</div>
    <p class="note" style="margin:0">El saldo de cada caja = saldo inicial + entradas − salidas desde esa fecha. Los movimientos anteriores quedan en el historial y en los resultados de obra.</p>
    <h3>Arranque de cada caja con el efectivo contado</h3>
    <p class="note" style="margin:0">Si una caja tiene fecha acá, su saldo arranca ese día con estos pesos y dólares (lo de antes queda solo como historial). Dejá la fecha vacía para usar lo de arriba.</p>
    ${CAJAS.map(x=>{const I=(c.inicioCajas||{})[x]||{};return `<div class="two" style="grid-template-columns:1.1fr 1fr 1fr"><label class="f">${esc(x)}: desde el<input type="date" data-ini-f="${esc(x)}" value="${esc(I.fecha||"")}"></label><label class="f">Pesos<input data-ini-a="${esc(x)}" inputmode="decimal" value="${I.fecha?(I.ars||0):""}" placeholder="0"></label><label class="f">Dólares<input data-ini-u="${esc(x)}" inputmode="decimal" value="${I.fecha?(I.usd||0):""}" placeholder="0"></label></div>`}).join("")}
    <button type="button" class="btn" id="usersBtn">Usuarios y permisos</button>
    <button type="button" class="btn" id="backupBtn">Descargar copia de seguridad</button>
    <button type="button" class="btn" id="packBtn">Importar archivo de datos (.json)</button>
    <p class="note" style="margin:0">El costo por jornal nuevo se aplica a los jornales que cargues de ahora en más; los ya cargados mantienen su costo.</p>
    ${footBtns(false)}</form>`,sh=>{
    sh.querySelector("[data-close]").onclick=closeSheet;
    $("#usersBtn").onclick=()=>{closeSheet();openUsers()};
    $("#backupBtn").onclick=()=>copiaSeguridad();
    $("#packBtn").onclick=()=>{closeSheet();runPack()};
    $("#fc").onsubmit=async ev=>{ev.preventDefault();if(!db)return toast("Sin conexión");
      const d={cotizacion:num($("#k_cot").value),costoJornal:num($("#k_jor").value)||100000,precioJornal:num($("#k_pj").value),cotizacionFecha:hoy(),
        precios:{hormigon:num($("#k_h").value),macrofibra:num($("#k_f").value),bombaFija:num($("#k_bf").value),bombaM3:num($("#k_bm").value)},
        rend:{pared:num($("#k_rp").value)||10,revoque:num($("#k_rr").value)||12,platea:num($("#k_rl").value)||16},
        inicioCajas:Object.fromEntries(CAJAS.map(x=>{const f=document.querySelector(`[data-ini-f="${x}"]`).value;return [x,f?{fecha:f,ars:num(document.querySelector(`[data-ini-a="${x}"]`).value),usd:num(document.querySelector(`[data-ini-u="${x}"]`).value)}:null]}).filter(([,v])=>v)),
        cajasDesde:$("#k_cd").value||"",saldosIniciales:Object.fromEntries([...document.querySelectorAll("[data-si]")].map(i=>[i.dataset.si,num(i.value)]))};
      d.listaPrecios=$("#k_lista").value.trim();
      const {id:_i,_por:_p,...resto}=S.cfg;
      try{await db.doc("config/general").set({...resto,...d});closeSheet();toast("Guardado")}catch(e){toast(errMsg(e))}};
  });
}

/* ---------- presupuestos ---------- */
const EST_P=["Borrador","Enviado","Aprobado","Rechazado"];
function presPill(e){e=e||"Borrador";return `<span class="pill ${e==="Aprobado"?"p-good":e==="Rechazado"?"p-bad":e==="Enviado"?"p-acc":"p-mut"}">${esc(e)}</span>`}
function presTot(p){const sub=(p.items||[]).reduce((a,i)=>a+num(i.cant)*num(i.precio),0);const gan=0;const neto=sub+gan;const iva=neto*num(p.iva)/100;const total=neto+iva;
  const cot=num(p.cotizacion)||S.cfg.cotizacion;return {sub,gan,neto,iva,total,usd:cot?total/cot:0,cot}}
function openPres(p,extraItems){
  const e=!!(p&&p.id);
  if(p&&!p.id&&p.desdeIA){const ia=p;p=null;openPres.ia=ia}
  const next=S.pres.reduce((a,x)=>Math.max(a,+x.numero||0),0)+1;
  const st=structuredClone(p||{numero:next,fecha:hoy(),cliente:"",obra:"",estado:"Borrador",ganancia:0,iva:0,cotizacion:S.cfg.cotizacion||0,notas:"",items:[]});
  if(openPres.ia){const ia=openPres.ia;openPres.ia=null;st.cliente=ia.cliente||"";st.obra=ia.obra||ia.titulo||"";st.items=ia.items||[];
    st.notas=[ia.nota,(ia.supuestos||[]).filter(Boolean).length?"Supuestos: "+ia.supuestos.filter(Boolean).join("; "):""].filter(Boolean).join("\n");st.dictado=ia.dictado||""}
  if(extraItems)st.items=[...(st.items||[]),...extraItems];
  if(!st.items.length)st.items=[{d:"",cant:1,unid:"u",precio:""}];
  if(isEnc()&&!e)sb.rpc("proximo_numero_presupuesto").then(({data})=>{if(+data){st.numero=+data;const h=$("#sheet h2");if(h&&/Nuevo/.test(h.textContent))h.textContent="Nuevo presupuesto N° "+data}}).catch(()=>{});
  const itemsHtml=()=>st.items.map((it,k)=>`<div class="card" style="padding:10px;display:flex;flex-direction:column;gap:8px;background:var(--soft)">
    <label class="f">Ítem ${k+1}<input data-i="${k}" data-k="d" list="dl_mat" autocomplete="off" value="${esc(it.d)}" placeholder="Escribí y elegí de la lista de precios, o poné lo que quieras"></label>
    <div style="display:grid;grid-template-columns:1fr 1fr 1.6fr auto;gap:8px;align-items:end">
      <label class="f">Cant.<input data-i="${k}" data-k="cant" inputmode="decimal" value="${esc(it.cant)}"></label>
      <label class="f">Unidad<input data-i="${k}" data-k="unid" value="${esc(it.unid)}" placeholder="m², u, gl"></label>
      <label class="f">Precio unit. $<input data-i="${k}" data-k="precio" inputmode="decimal" value="${esc(it.precio)}"></label>
      <button type="button" class="btn sm" data-rm="${k}" aria-label="Quitar ítem ${k+1}">Quitar</button></div></div>`).join("");
  const totHtml=()=>{const t=presTot(st);return `<table><tbody><tr><td>Subtotal</td><td>${fmt(t.sub)}</td></tr>
    ${num(st.iva)?`<tr><td>IVA ${num(st.iva)}%</td><td>${fmt(t.iva)}</td></tr>`:""}</tbody><tfoot><tr><td>Total al cliente</td><td>${fmt(t.total)}</td></tr>${t.usd?`<tr><td>En dólar blue (a ${fmt(t.cot)})</td><td>${fmtU(t.usd)}</td></tr>`:""}</tfoot></table>`+(()=>{let jt=0,cob=0;for(const it of st.items){const j=/jornal/i.test(it.unid||"")?num(it.cant):num(it.jor);if(j){jt+=j;cob+=num(it.cant)*num(it.precio)}}return ganInterna(jt,cob)})()};
  openSheet(`<form id="fp" style="display:flex;flex-direction:column;gap:12px">${sheetHead(e?"Presupuesto N° "+st.numero:"Nuevo presupuesto")}
    <div class="two"><label class="f">Cliente<input id="p_cli" list="dl_cli" value="${esc(st.cliente)}"><datalist id="dl_cli">${S.cli.map(c=>`<option value="${esc(c.nombre)}"></option>`).join("")}</datalist></label><label class="f">Obra / dirección<input id="p_obra" value="${esc(st.obra)}"></label>
    <label class="f">Fecha<input type="date" id="p_fecha" value="${esc(st.fecha)}"></label><label class="f">Estado<select id="p_est">${EST_P.map(x=>`<option ${st.estado===x?"selected":""}>${x}</option>`).join("")}</select></label></div>
    <h3>Ítems</h3><p class="note" style="margin:0">Al escribir el ítem te sugiere materiales de la lista de precios: si elegís uno, completa la unidad y el precio en pesos. Todo se puede cambiar a mano.</p>
    <datalist id="dl_mat">${lista().map(i=>`<option value="${esc(i.nombre)}">${esc([i.rubro,i.proveedor,i.unidad].filter(Boolean).join(" · "))}${+i.precio?" · "+esc(fmt(precioARS(i))):""}</option>`).join("")}</datalist>
    <div id="p_items" style="display:flex;flex-direction:column;gap:8px">${itemsHtml()}</div>
    <button type="button" class="btn" id="p_add">+ Agregar ítem</button>
    <div class="two"><label class="f">IVA %<input id="p_iva" inputmode="decimal" value="${esc(st.iva)}" placeholder="0 o 10,5 o 21"></label>
    <label class="f">Dólar blue<input id="p_cot" inputmode="decimal" value="${esc(st.cotizacion||"")}"></label></div>
    <p class="note" style="margin:0">Para mano de obra poné la unidad “jornales” (o pasala desde el cálculo rápido) y abajo ves tu ganancia interna. El cliente no la ve.</p>
    <div id="p_tot" class="card">${totHtml()}</div>
    <label class="f">Notas / condiciones<textarea id="p_not" placeholder="Ej: validez 7 días, forma de pago 50% anticipo">${esc(st.notas)}</textarea></label>
    <div class="row"><button type="button" class="btn pri" id="p_wa">📲 Mandar por WhatsApp</button><button type="button" class="btn" id="p_copy">Copiar texto</button>${dl?`<button type="button" class="btn" id="p_csv">Descargar CSV</button>`:""}<button type="button" class="btn" id="p_dup">Duplicar</button></div>
    ${footBtns(e)}</form>`,sh=>{
    wireCommon(sh,"presupuestos",st.id);
    const refreshTot=()=>$("#p_tot").innerHTML=totHtml();
    const wireItems=()=>{sh.querySelectorAll("#p_items input").forEach(i=>i.oninput=()=>{const it=st.items[+i.dataset.i];it[i.dataset.k]=i.value;
        if(i.dataset.k==="d"){const m=lista().find(x=>(x.nombre||"").toLowerCase()===i.value.trim().toLowerCase());
          if(m){it.unid=m.unidad||it.unid;if(+m.precio)it.precio=Math.round(precioARS(m)*100)/100;
            const box=i.closest(".card");const u=box.querySelector('[data-k="unid"]'),pr=box.querySelector('[data-k="precio"]');if(u)u.value=it.unid;if(pr)pr.value=it.precio}}
        refreshTot()});
      sh.querySelectorAll("[data-rm]").forEach(b=>b.onclick=()=>{st.items.splice(+b.dataset.rm,1);if(!st.items.length)st.items.push({d:"",cant:1,unid:"u",precio:""});$("#p_items").innerHTML=itemsHtml();wireItems();refreshTot()})};
    wireItems();
    $("#p_add").onclick=()=>{st.items.push({d:"",cant:1,unid:"u",precio:""});$("#p_items").innerHTML=itemsHtml();wireItems();sh.querySelector(`[data-i="${st.items.length-1}"][data-k="d"]`).focus()};
    [["p_iva","iva"],["p_cot","cotizacion"]].forEach(([id,k])=>$("#"+id).oninput=ev=>{st[k]=ev.target.value;refreshTot()});
    const collect=()=>{st.cliente=$("#p_cli").value.trim();st.obra=$("#p_obra").value.trim();st.fecha=$("#p_fecha").value;st.estado=$("#p_est").value;st.notas=$("#p_not").value.trim()};
    const txt=()=>{collect();const t=presTot(st);const f=1;
      return `SINNER CONSTRUCCIONES — Presupuesto N° ${st.numero}\nFecha: ${fdate(st.fecha)}\nCliente: ${st.cliente}\n${st.obra?"Obra: "+st.obra+"\n":""}\n`+
      st.items.filter(i=>i.d||num(i.precio)).map(i=>`• ${i.d}: ${num(i.cant)} ${i.unid} × ${fmt(num(i.precio)*f)} = ${fmt(num(i.cant)*num(i.precio)*f)}`).join("\n")+
      `\n\n${num(st.iva)?`Subtotal: ${fmt(t.neto)}\nIVA ${num(st.iva)}%: ${fmt(t.iva)}\n`:""}TOTAL: ${fmt(t.total)}${t.usd?` (${fmtU(t.usd)} a dólar blue ${fmt(t.cot)})`:""}${st.notas?"\n\n"+st.notas:""}`};
    $("#p_wa").onclick=async()=>{const t=txt();if(navigator.share){try{await navigator.share({text:t});return}catch(er){if(er&&er.name==="AbortError")return}}
      window.open("https://wa.me/?text="+encodeURIComponent(t),"_blank","noopener")};
    $("#p_copy").onclick=async()=>{try{await navigator.clipboard.writeText(txt());toast("Presupuesto copiado")}catch(er){toast("No se pudo copiar")}};
    const csv=$("#p_csv");if(csv)csv.onclick=()=>{collect();const t=presTot(st);const f=1;
      saveFile(`presupuesto_${st.numero}_${(st.cliente||"cliente").replace(/[^\w]+/g,"_")}.csv`,[["Sinner Construcciones - Presupuesto N° "+st.numero],["Cliente",st.cliente],["Obra",st.obra],["Fecha",fdate(st.fecha)],[],
        ["Ítem","Cantidad","Unidad","Precio unitario $","Subtotal $"],...st.items.filter(i=>i.d||num(i.precio)).map(i=>[i.d,num(i.cant),i.unid,Math.round(num(i.precio)*f),Math.round(num(i.cant)*num(i.precio)*f)]),
        [],["Subtotal","","","",Math.round(t.neto)],["IVA "+num(st.iva)+"%","","","",Math.round(t.iva)],["TOTAL","","","",Math.round(t.total)],["Total US$ blue","","","",t.usd?Math.round(t.usd):""]])};
    $("#p_dup").onclick=()=>{collect();const c=structuredClone(st);delete c.id;c.numero=next+(e?0:1);c.estado="Borrador";c.fecha=hoy();closeSheet();setTimeout(()=>openPres(c),50)};
    $("#fp").onsubmit=async ev=>{ev.preventDefault();collect();
      const d={numero:+st.numero,fecha:st.fecha,cliente:st.cliente,obra:st.obra,estado:st.estado,ganancia:0,iva:num(st.iva),cotizacion:num(st.cotizacion),notas:st.notas,
        items:st.items.filter(i=>i.d||num(i.precio)).map(i=>({d:i.d,cant:num(i.cant),unid:i.unid,precio:num(i.precio),...(num(i.jor)?{jor:num(i.jor)}:{})})),creado:st.creado};
      if(await save("presupuestos",st.id,d)){closeSheet();toast("Presupuesto guardado")}};
  });
}

/* ---------- pase de datos desde la app anterior ---------- */
function importBanner(){
  if(isAdmin()&&S.importing)return `<div class="card"><b>Pasando los datos…</b><p class="note" style="margin:6px 0 0">${S.importing.n} de ${S.importing.total}. No cierres la página hasta que termine.</p></div>`;
  if(!isAdmin())return "";
  const adm=`<section class="card"><h3 style="margin-bottom:8px">Administración</h3><div class="row">
    <button class="btn sm pri" type="button" data-adm="pagorem">+ Pago con remito</button>
    <button class="btn sm pri" type="button" data-adm="newenc">+ Encargado</button>
    <button class="btn sm pri" type="button" data-adm="newobra">+ Obra</button>
    <button class="btn sm pri" type="button" data-adm="newcli">+ Cliente</button>
    <button class="btn sm pri" type="button" data-adm="newprov">+ Proveedor</button>
    <button class="btn sm pri" type="button" data-adm="newherr">+ Herramienta</button>
    <button class="btn sm" type="button" data-adm="users">Usuarios y contraseñas</button>
    <button class="btn sm" type="button" data-go="sueldos">Sueldos de la semana</button>
    <button class="btn sm" type="button" data-adm="pack">Importar datos (.json)</button>
    <button class="btn sm" type="button" data-adm="cfg">Precios, jornal y saldos</button>
    <button class="btn sm" type="button" data-adm="backup">Copia de seguridad</button>
    <button class="btn sm" type="button" data-go="empresa">Empresa: gastos, herramientas y vehículos</button></div></section>`;
  if(S.imp===undefined||(S.imp&&S.imp.done))return "";
  return `<div class="card" style="border-color:var(--gold);display:flex;flex-direction:column;gap:8px"><b>Datos listos para pasar</b>
    <p class="note" style="margin:0">Obras, movimientos y jornales que estaban en la app de Claude (Colegio Las Tejas, Santa Rosa, Emilia VGB, Villa María Eleven y el resto de las obras). Tocá el botón y elegí el archivo <b>datos.json</b> que te pasó Claude. Se hace una sola vez.</p>
    <div><button class="btn pri" id="impBtn">Pasar datos ahora</button></div></div>`;
}
async function runImport(){
  if(S.importing)return;
  const file=await new Promise(res=>{const i=document.createElement("input");i.type="file";i.style.display="none";document.body.appendChild(i);i.onchange=()=>{res(i.files[0]);i.remove()};i.click()});
  if(!file)return;
  let pack;try{pack=JSON.parse(await file.text());if(!Array.isArray(pack.docs))throw 0}catch(e){return toast("Ese archivo no es datos.json")}
  const by={};for(const x of pack.docs){const[t,id]=x.p.split("/");(by[t]=by[t]||[]).push({id,data:x.d})}
  S.importing={n:0,total};render();
  try{
    for(const [t,rows] of Object.entries(by)){
      for(let i=0;i<rows.length;i+=200){const {error}=await sb.from(t).upsert(rows.slice(i,i+200));if(error)throw error;S.importing.n+=Math.min(200,rows.length-i);render()}
    }
    const {error}=await sb.from("config").upsert({id:"importacion",data:{done:true,version:pack.version,cantidad:pack.docs.length,fin:Date.now()}});if(error)throw error;
    S.importing=null;await cargarTodo();toast("Datos pasados");render();
  }catch(e){S.importing=null;toast("Se cortó el pase. Tocá de nuevo: no se duplica nada.");render()}
}

/* ---------- paquete .zip con archivos para los legajos: carpetas obra/categoria/archivo ---------- */
/* lee el índice del zip y corta cada archivo recién al subirlo, para no llenar la memoria del celular */
async function leerZip(file){
  const cola=Math.min(file.size,65557),b=new DataView(await file.slice(file.size-cola).arrayBuffer());
  let p=-1;for(let i=b.byteLength-22;i>=0;i--)if(b.getUint32(i,true)===0x06054b50){p=i;break}
  if(p<0)throw new Error("no es zip");
  const n=b.getUint16(p+10,true),tam=b.getUint32(p+12,true),ini=b.getUint32(p+16,true),dv=new DataView(await file.slice(ini,ini+tam).arrayBuffer()),td=new TextDecoder(),out=[];
  for(let i=0,q=0;i<n;i++){if(dv.getUint32(q,true)!==0x02014b50)throw new Error("zip dañado");
    const met=dv.getUint16(q+10,true),comp=dv.getUint32(q+20,true),size=dv.getUint32(q+24,true),ln=dv.getUint16(q+28,true),lx2=dv.getUint16(q+30,true),lc=dv.getUint16(q+32,true),off=dv.getUint32(q+42,true);
    out.push({ruta:td.decode(new Uint8Array(dv.buffer,q+46,ln)),met,comp,size,off});q+=46+ln+lx2+lc}
  return out}
const ZIP_TIPOS={pdf:"application/pdf",jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png",heic:"image/heic",doc:"application/msword",docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",xlsx:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",dwg:"image/vnd.dwg"};
async function sacarDeZip(file,e){
  const h=new DataView(await file.slice(e.off,e.off+30).arrayBuffer());if(h.getUint32(0,true)!==0x04034b50)throw new Error("zip dañado");
  const ini=e.off+30+h.getUint16(26,true)+h.getUint16(28,true),type=ZIP_TIPOS[e.nombre.split(".").pop().toLowerCase()]||"application/octet-stream";
  let bl=file.slice(ini,ini+e.comp);
  if(e.met===8)bl=await new Response(bl.stream().pipeThrough(new DecompressionStream("deflate-raw"))).blob();else if(e.met!==0)throw new Error("compresión no soportada");
  if(bl.size!==e.size)throw new Error("archivo incompleto");
  return new Blob([bl],{type})}
async function runArchivosObras(){if(!soloTami())return;
  if(!isAdmin())return toast("Solo administradores");
  const file=await new Promise(res=>{const i=document.createElement("input");i.type="file";i.style.display="none";document.body.appendChild(i);i.onchange=()=>{res(i.files[0]);i.remove()};i.click()});
  if(!file)return;
  busy("Revisando el paquete…");
  const cats=new Map(LEG_CATS),porObra=new Map(),malos=[];let L;
  try{L=await leerZip(file)}catch(_){busyHide();return toast("Ese archivo no es un paquete de archivos de obras")}
  for(const e of L){if(e.ruta.endsWith("/")||/(^|\/)(__MACOSX|\.)/.test(e.ruta))continue;
    const [obra,cat,...r]=e.ruta.split("/");e.nombre=r.join("-");e.obra=obra;e.cat=cat;
    if(!e.nombre||!cats.has(cat)||!S.obras.some(o=>o.id===obra)||e.size>50*1048576){malos.push(e.ruta);continue}
    if(!porObra.has(obra))porObra.set(obra,[]);porObra.get(obra).push(e)}
  if(!porObra.size){busyHide();return toast("El paquete no tiene archivos para las obras de la app")}
  /* lo que ya está (misma categoría, mismo tamaño y mismo tipo) se saltea; si no se puede leer, no se sigue, para no duplicar */
  const ext=n=>n.split(".").pop().toLowerCase();
  try{for(const [obra,A] of porObra)for(const cat of new Set(A.map(e=>e.cat))){
    const {data,error}=await sb.storage.from("legajos").list(`${obra}/${cat}`,{limit:1000});if(error)throw error;
    const ya=new Set((data||[]).filter(f=>f.id).map(f=>(f.metadata?.size||0)+"."+ext(f.name)));
    A.filter(e=>e.cat===cat).forEach(e=>e.ya=ya.has(e.size+"."+ext(e.nombre)))}
  }catch(_){busyHide();return toast("No se pudo ver qué archivos ya están. Probá de nuevo.")}
  busyHide();
  const nuevos=A=>A.filter(e=>!e.ya),txt=A=>LEG_CATS.map(([k,l])=>[l,nuevos(A).filter(e=>e.cat===k).length]).filter(x=>x[1]).map(x=>x[0]+" "+x[1]).join(" · ");
  const arch=n=>`${n} archivo${n===1?"":"s"}`,O=[...porObra];
  openSheet(`<div style="display:flex;flex-direction:column;gap:9px">${sheetHead("🗂️ Archivos de obras")}
    <p class="note" style="margin:0">Revisá qué va a cada obra. Destildá la que no quieras subir.</p>
    ${O.map(([id,A],i)=>{const n=nuevos(A).length,y=A.length-n;return `<div class="card" style="margin:0"><label style="display:flex;gap:10px;align-items:flex-start;cursor:pointer"><input type="checkbox" data-ao="${i}" ${n?"checked":"disabled"} style="width:20px;height:20px;flex:none;margin-top:2px"><span style="min-width:0"><b>${esc(obraNombre(id))}</b> · ${arch(A.length)}${n?`<br><span class="note" style="margin:0">${esc(txt(A))}</span>`:""}${y?`<br><span class="note" style="margin:0;font-weight:700">${y===1?"1 ya está en la app, se saltea":y+" ya están en la app, se saltean"}</span>`:""}</span></label>
      <div data-aolista hidden style="margin-top:8px">${A.map(e=>`<div class="note" style="margin:0 0 4px;overflow-wrap:anywhere">${esc(cats.get(e.cat))}: ${esc(e.nombre)} (${fmtKB(e.size)})${e.ya?" · ya está":""}</div>`).join("")}</div></div>`}).join("")}
    ${malos.length?`<div class="banner">${arch(malos.length)} no se ${malos.length===1?"puede":"pueden"} subir (obra o categoría desconocida, o más de 50 MB): ${esc(malos.slice(0,5).join(", "))}</div>`:""}
    <p class="note" style="margin:0">Solo suma archivos: no borra ni cambia los que ya están. Las fotos las ven también los encargados de la obra; el resto, solo administración.</p>
    <button class="btn pri" type="button" id="ao_ok"></button><button class="btn sm" type="button" id="ao_ver">Ver la lista completa</button></div>`,sh=>{
    sh.querySelector("[data-close]").onclick=closeSheet;
    const eleg=()=>[...sh.querySelectorAll("[data-ao]")].filter(c=>c.checked&&!c.disabled).flatMap(c=>nuevos(O[+c.dataset.ao][1])),ok=$("#ao_ok");
    const pinta=()=>{const n=eleg().length;ok.disabled=!n;ok.textContent=n?`Subir ${arch(n)}`:"No hay archivos nuevos para subir"};pinta();
    sh.querySelectorAll("[data-ao]").forEach(c=>c.onchange=pinta);
    $("#ao_ver").onclick=()=>{const D=[...sh.querySelectorAll("[data-aolista]")],ab=D[0].hidden;D.forEach(d=>d.hidden=!ab);$("#ao_ver").textContent=ab?"Ocultar la lista":"Ver la lista completa"};
    ok.onclick=async()=>{const F=eleg();if(!F.length)return;closeSheet();busy(`Subiendo 1 de ${F.length}…`);let bien=0;const mal=[];
      for(const [i,e] of F.entries()){busyMsg(`Subiendo ${i+1} de ${F.length}…`);
        try{const bl=await sacarDeZip(file,e);const {error}=await sb.storage.from("legajos").upload(`${e.obra}/${e.cat}/${Date.now()}_${safeName(e.nombre)}`,bl,{contentType:bl.type,upsert:false});if(error)throw error;bien++}catch(_){mal.push(obraNombre(e.obra)+": "+e.nombre)}}
      new Set(F.map(e=>e.obra)).forEach(o=>delete S.leg[o]);
      busyEnd(!mal.length,mal.length?`Subidos ${bien} de ${F.length}`:"Listo");
      if(mal.length)alert(`Se subieron ${bien} de ${F.length}. Estos no se pudieron subir:\n${mal.slice(0,20).join("\n")}\n\nVolvé a elegir el mismo paquete: los que ya subieron se saltean.`);
      else toast(`${arch(bien)} en los legajos`);
      safeRender()}})}

async function runPack(){if(!soloTami())return;
  if(!isAdmin())return toast("Solo administradores");
  if(S.importing)return;
  const file=await new Promise(res=>{const i=document.createElement("input");i.type="file";i.style.display="none";document.body.appendChild(i);i.onchange=()=>{res(i.files[0]);i.remove()};i.click()});
  if(!file)return;
  busy("Revisando el archivo…");
  let pack;try{pack=JSON.parse(await file.text());if(!Array.isArray(pack.docs))throw 0}catch(e){busyHide();return toast("Ese archivo no es un paquete de datos")}
  const by={},cnt={};
  for(const x of pack.docs){const[t,id]=String(x.p||"").split("/");
    if(!(t in TABLAS)||(t==="config"&&!(id==="general"&&x.d&&x.d.mezclar===true&&Object.keys(x.d).every(k=>["mezclar","inicioCajas"].includes(k))))||!id||!/^[\w-]{1,80}$/.test(id)||!x.d||typeof x.d!=="object"){busyHide();return toast("El archivo tiene datos no válidos ("+String(x.p).slice(0,40)+")")}
    (by[t]=by[t]||[]).push({id,data:x.d});cnt[t]=(cnt[t]||0)+1}
  /* ajustes que se suman a la configuración sin pisar el resto */
  let cfgMerge=null;if(by.config){const g=by.config.find(r=>r.id==="general"&&r.data.mezclar);if(g){const {mezclar,...x}=g.data;cfgMerge=x}by.config=by.config.filter(r=>!(r.id==="general"&&r.data.mezclar));if(!by.config.length)delete by.config}
  const borrar=[];for(const t of Object.keys(by)){by[t]=by[t].filter(r=>{if(r.data.borrar===true){borrar.push({t,id:r.id,motivo:r.data.motivo||""});return false}return true});if(!by[t].length)delete by[t]}
  /* no pisar lo que ya existe ni duplicar lo que se cargó a mano */
  const kMov=m=>[m.fecha,m.caja,m.tipo,Math.round(+m.monto||0),m.tipo==="pase"?m.cajaDestino:(m.obra||"")].join("|");
  const yaMov=new Map();for(const m of S.movs){const k=kMov(m);yaMov.set(k,(yaMov.get(k)||0)+1)}
  const local={movimientos:S.movs,jornales:S.jorn,bitacora:S.bit,obras:S.obras,empleados:S.emp,sueldos:S.liqs};
  const salteados=[];let total=0;
  for(const t of Object.keys(by)){by[t]=by[t].filter(r=>{
    if(!(+pack.version>=22))return true;
    const L=local[t]||[];if(L.some(x=>x.id===r.id)){if(r.data.actualizar)return true;salteados.push(t+": ya estaba ("+r.id+")");return false}
    if(t==="movimientos"&&r.data.revisarDuplicado){const k=kMov(r.data);if(yaMov.get(k)){yaMov.set(k,yaMov.get(k)-1);salteados.push(`${fdate(r.data.fecha)} ${r.data.caja} ${fmt(r.data.monto)}: ya estaba cargado a mano`);return false}}
    if((t==="jornales"||t==="bitacora")&&L.some(x=>x.id!==r.id&&x.fecha===r.data.fecha&&x.obra===r.data.obra&&(t==="jornales"||bitHasta(x)===bitHasta(r.data)))){salteados.push(`${t} ${fdate(r.data.fecha)} ${obraNombre(r.data.obra)}: ya estaba cargado`);return false}
    return true});total+=by[t].length;if(!by[t].length)delete by[t]}
  const local2={movimientos:S.movs,jornales:S.jorn,bitacora:S.bit,obras:S.obras,empleados:S.emp,sueldos:S.liqs};
  const aBorrar=borrar.filter(b=>(local2[b.t]||[]).some(x=>x.id===b.id));
  const cfgTxt=cfgMerge?.inicioCajas?"Arranque de cajas: "+Object.entries(cfgMerge.inicioCajas).map(([c,v])=>`${c} desde ${fdate(v.fecha)}: ${fmt(v.ars||0)}${v.usd?" + "+fmtU(v.usd):""}`).join(" · "):"";
  if(!total&&!aBorrar.length&&!cfgMerge){busyHide();return alert("Todo lo de este archivo ya estaba cargado. No se agregó nada.\n\n"+salteados.slice(0,25).join("\n"))}
  const res=Object.entries(by).map(([t,L])=>L.length+" "+t).join(", ");
  busyHide();
  if(!confirm(`${cfgTxt?cfgTxt+"\n\n":""}Se van a cargar ${total} registros nuevos${res?" ("+res+")":""}.${aBorrar.length?`\nSe borran ${aBorrar.length} que quedan reemplazados:\n`+aBorrar.map(b=>"• "+b.motivo).join("\n"):""}${salteados.length?`\n\nSe saltean ${salteados.length} porque ya estaban:\n`+salteados.slice(0,15).join("\n")+(salteados.length>15?"\n…":""):""}\n\n¿Seguimos?`))return;
  S.importing={n:0,total};render();busy(`Importando 0 de ${total}…`);
  try{
    if(by.movimientos){const ahora=new Date().toISOString();by.movimientos.forEach(r=>r.actualizado=ahora)}  /* hora de carga, también en los que se corrigen */
    for(const [t,rows] of Object.entries(by)){
      for(let i=0;i<rows.length;i+=200){const {error}=await sb.from(t).upsert(rows.slice(i,i+200));if(error)throw error;S.importing.n+=Math.min(200,rows.length-i);busyMsg(`Importando ${S.importing.n} de ${total}…`);render()}
    }
    if(aBorrar.length)busyMsg("Borrando lo reemplazado…");
    for(const b of aBorrar){const {error}=await sb.from(b.t).delete().eq("id",b.id);if(error)throw error}
    if(cfgMerge){const {id:_i,_por:_p,...resto}=S.cfg;const nx={...resto,...cfgMerge};if(cfgMerge.inicioCajas)nx.inicioCajas={...(resto.inicioCajas||{}),...cfgMerge.inicioCajas};await db.doc("config/general").set(nx)}
    busyMsg("Actualizando la pantalla…");S.importing=null;await cargarTodo();busyEnd(true,`Listo: ${total} registros cargados`);toast("Listo: "+total+" registros cargados");render();
  }catch(e){S.importing=null;busyEnd(false,"Se cortó la carga");toast("Se cortó la carga. Probá de nuevo: no se duplica nada.");render()}
}

/* ---------- exportar ---------- */
const csvCell=v=>{let s=String(v??"");if(typeof v==="string"&&/^[=+\-@\t\r]/.test(s))s="'"+s;return /[";\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s};
async function saveFile(name,rows){
  const txt="﻿"+rows.map(r=>r.map(csvCell).join(";")).join("\n");
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([txt],{type:"text/csv;charset=utf-8"}));a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1000)
}
function exportMovs(){
  const f=S.filt;let L=S.movs.filter(m=>f.mes==="todo"||(m.fecha||"").startsWith(f.mes));
  if(f.caja!=="Todas")L=L.filter(m=>m.caja===f.caja||m.cajaDestino===f.caja);
  L=[...L].sort((a,b)=>(a.fecha||"").localeCompare(b.fecha||""));
  saveFile(`caja_${f.caja}_${f.mes}.csv`,[["Fecha","Tipo","Caja","Caja destino","Obra","Categoría","Detalle","Dólares","Cotización","Pesos","Cargado por"],
    ...L.map(m=>[fdate(m.fecha),m.tipo==="pase"?"Pase":m.tipo==="ingreso"?"Entrada":"Salida",m.caja,m.cajaDestino||"",m.tipo==="pase"?"":obraNombre(m.obra),m.categoria||"",m.detalle||"",m.usd||"",m.cotizacion||"",Math.round(+m.monto||0),cargadoPor(m)])]);
}
function exportRes(){
  saveFile(`resultado_obras_${hoy()}.csv`,[["Obra","Estado","Inicio","Fin","Encargado","Contrato US$","Cobrado $","Gastos $","Jornales","Costo jornales $","Resultado $","Días trabajados","Parciales","Días perdidos"],
    ...sortObras(S.obras).map(o=>{const r=resObra(o.id);const f=fechasObra(o);return [o.nombre,o.estado,fdate(f.ini),fdate(f.fin),o.encargado||"",o.contratoUsd||"",Math.round(r.cobros),Math.round(r.gastos),r.cantJ,Math.round(r.costoJ),Math.round(r.res),r.trab,r.parc,r.perd]})]);
}

/* ---------- encargado: inicio ---------- */
function vInicioEnc(){
  const hoyS=hoy(),nom=(S.perfil?.nombre||"").toLowerCase();
  let mias=sortObras(obrasActivas()).filter(o=>o.estado==="En curso");
  const propias=mias.filter(o=>nom&&(o.encargado||"").toLowerCase().includes(nom));if(propias.length)mias=propias;
  const ult=S.movs.filter(m=>m.caja===S.perfil?.caja||m.cajaDestino===S.perfil?.caja).sort((a,b)=>(b.fecha||"").localeCompare(a.fecha||"")||(b.creado||0)-(a.creado||0)).slice(0,5);
  return `<div class="row between"><h2>Hola, ${esc(S.perfil?.nombre||"")}</h2><span class="note">${esc(dlabel(hoyS))}</span></div>
  <div class="grid"><button class="btn pri" data-new="mov" style="padding:16px">+ Gasto</button><button class="btn pri" data-new="jor" style="padding:16px">+ Jornales</button><button class="btn pri" data-new="bit" style="padding:16px">+ Bitácora</button></div>
  ${S.perfil?.caja?cajaHero(S.perfil.caja,S.movs.filter(m=>(m.fecha||"").startsWith(hoyS.slice(0,7))),"este mes"):""}
  <section class="card"><h3 style="margin-bottom:10px">Bitácora de hoy</h3>
    ${mias.length?`<div class="list">${mias.map(o=>{const b=bitEn(o.id,hoyS);
      return `<button class="item" data-bit-new="${esc(o.id)}"><span class="t">${esc(o.nombre)}</span><span class="s">${b?"Cargada":"Tocá para cargar"}</span><span class="m">${b?pillTrab(bitT(b,hoyS)):`<span class="pill ${sabLibre(o.id,hoyS)?`p-mut">Sábado libre`:`p-warn">Falta cargar`}</span>`}</span></button>`}).join("")}</div>`:`<div class="empty">No hay obras en curso.</div>`}</section>
  <section class="card"><div class="row between" style="margin-bottom:10px"><h3>Últimos movimientos de tu caja</h3><button class="btn sm" data-go="caja">Ver todos</button></div>
    ${ult.length?`<div class="list">${ult.map(m=>`<button class="item" data-edit-mov="${esc(m.id)}"><span class="t">${esc(m.detalle||m.categoria)}</span><span class="s">${esc(fdate(m.fecha))} · ${esc(obraNombre(m.obra))}</span><span class="m">${fmt(m.monto)}</span></button>`).join("")}</div>`:`<div class="empty">Todavía no cargaste gastos.</div>`}</section>`;
}

/* ---------- login ---------- */
const configurado=()=>!SUPABASE_URL.startsWith("PEGAR")&&!SUPABASE_KEY.startsWith("PEGAR");
function vLogin(){
  const box=(inner)=>`<div class="card" style="max-width:400px;width:100%;margin:24px auto;display:flex;flex-direction:column;gap:12px">${inner}</div>`;
  if(!configurado())return box(`<h2>Falta configurar</h2><p class="note" style="margin:0">Pegá la URL y la clave de Supabase al principio del archivo index.html.</p>`);
  if(S.auth==="loading")return box(`<div class="empty">Cargando…</div>`);
  if(S.auth==="pending")return box(`<h2>Usuario sin habilitar</h2><p style="margin:0">Tu usuario (${esc(S.perfil?.email||"")}) todavía no tiene permisos. Pedile a administración que te habilite.</p>`);
  if(S.auth==="recovery")return box(`<form id="fRec" style="display:flex;flex-direction:column;gap:12px"><h2>Nueva contraseña</h2>
    <label class="f">Contraseña nueva<input type="password" id="r_pw" autocomplete="new-password" minlength="8" required></label>
    <label class="f">Repetila<input type="password" id="r_pw2" autocomplete="new-password" minlength="8" required></label>
    ${S.authMsg?`<div class="banner">${esc(S.authMsg)}</div>`:""}<button class="btn pri" type="submit">Guardar contraseña</button></form>`);
  return box(`<form id="fLog" style="display:flex;flex-direction:column;gap:12px"><h2>Ingresar</h2>
    ${(()=>{const rec=recUser();return rec?`<input type="hidden" id="l_mail" value="${esc(rec)}"><div class="row between"><span>Hola, <b>${esc(rec)}</b></span><button class="btn sm" type="button" id="l_other">No soy yo</button></div>`
      :`<label class="f">Usuario o mail<input type="text" id="l_mail" autocomplete="username" autocapitalize="none" placeholder="Ej: Lucas Fissore" required></label>`})()}
    <label class="f">Contraseña<input type="password" id="l_pw" autocomplete="current-password" required></label>
    <label class="row" style="font-size:14px;font-weight:600"><input type="checkbox" id="l_rec" ${recUser()?"checked":""}> Recordar mi usuario en este dispositivo</label>
    ${S.authMsg?`<div class="banner">${esc(S.authMsg)}</div>`:""}
    <button class="btn pri" type="submit">Entrar</button>
    <button class="btn" type="button" id="l_forgot">Olvidé mi contraseña</button></form>`);
}
const recUser=()=>{try{return localStorage.getItem("sinner_usuario")||""}catch(_){return ""}};
const slugUser=s=>norm(s).replace(/\s+/g,"").replace(/[^a-z0-9._-]/g,"");
const aMail=v=>{v=String(v||"").trim();return v.includes("@")?v.toLowerCase():slugUser(v)+"@sinner.app"};
const verUsuario=u=>u.usuario||((u.email||"").endsWith("@sinner.app")?u.email.replace("@sinner.app",""):u.email);
function bindLogin(){
  const f=$("#fLog");
  if(f){f.onsubmit=async e=>{e.preventDefault();S.authMsg="";
      const u=$("#l_mail").value.trim();
      const {error}=await sb.auth.signInWithPassword({email:aMail(u),password:$("#l_pw").value});
      if(error){S.authMsg="Usuario o contraseña incorrectos.";render();return}
      try{if($("#l_rec").checked)localStorage.setItem("sinner_usuario",u);else localStorage.removeItem("sinner_usuario")}catch(_){}};
    const oth=$("#l_other");if(oth)oth.onclick=()=>{try{localStorage.removeItem("sinner_usuario")}catch(_){}S.authMsg="";render()};
    setTimeout(()=>{const pw=$("#l_pw");if(pw&&recUser())pw.focus()},50);
    $("#l_forgot").onclick=async()=>{const m=$("#l_mail").value.trim();if(!m){S.authMsg="Escribí tu mail arriba y tocá de nuevo.";render();return}
      if(!m.includes("@")){S.authMsg="Si entrás con usuario, pedile a administración que te cambie la contraseña.";render();return}
      const {error}=await sb.auth.resetPasswordForEmail(m,{redirectTo:location.origin+location.pathname});
      S.authMsg=error?"No se pudo mandar el mail. Probá en un rato.":"Te mandamos un mail con un link para crear una contraseña nueva.";render()}}
  const r=$("#fRec");
  if(r)r.onsubmit=async e=>{e.preventDefault();const a=$("#r_pw").value,b=$("#r_pw2").value;
    if(a!==b){S.authMsg="Las contraseñas no coinciden.";render();return}
    const {error}=await sb.auth.updateUser({password:a});
    if(error){S.authMsg="No se pudo guardar. Usá al menos 8 caracteres.";render();return}
    S.authMsg="";toast("Contraseña guardada");const {data}=await sb.auth.getSession();iniciar(data.session,true)};
}
$("#outBtn").addEventListener("click",async()=>{await sb.auth.signOut();location.hash="";location.reload()});

/* ---------- usuarios (solo administración) ---------- */
const isAdmin=()=>S.rol==="admin";
const obrasCargo=()=>sortObras(S.obras).filter(o=>o.estado!=="Terminada");
async function asignarObras(uid,ids){
  for(const o of obrasCargo()){const tiene=(o.encargados||[]).includes(uid),quiere=ids.includes(o.id);
    if(tiene===quiere)continue;const {id,_por,...rest}=o;
    const enc=quiere?[...(o.encargados||[]),uid]:(o.encargados||[]).filter(x=>x!==uid);
    await db.collection("obras").doc(id).set({...rest,encargados:enc})}}
async function openUsers(){if(!soloTami())return;
  const {data,error}=await sb.from("perfiles").select("*").order("creado");
  if(error)return toast("No se pudieron leer los usuarios");
  const rolOpts=sel=>[["encargado","Encargado de obra"],["bitacora","Tercerizado (solo bitácora)"],["admin","Administración"],["pendiente","Sin acceso"]].map(([v,l])=>`<option value="${v}" ${sel===v?"selected":""}>${l}</option>`).join("");
  const cajaOpts=sel=>`<option value="">—</option>${CAJAS.map(c=>`<option ${sel===c?"selected":""}>${c}</option>`).join("")}`;
  openSheet(`<div style="display:flex;flex-direction:column;gap:12px">${sheetHead("Usuarios y permisos")}
    <div class="row between" style="gap:8px"><p class="note" style="margin:0"><b>Administración</b> ve y carga todo. <b>Encargado</b> solo carga gastos de su caja, jornales y bitácora. <b>Tercerizado</b> solo carga la bitácora y fotos de sus obras.</p><button type="button" class="btn sm" id="nu_link">🔗 Link de la app</button></div>
    <form id="nu" class="card" style="display:flex;flex-direction:column;gap:8px;border-color:var(--gold)"><h3>Nuevo usuario</h3>
      <div class="two"><label class="f">Nombre y apellido<input id="nu_nom" required placeholder="Ej: Lucas Fissore"></label>
      <label class="f">Usuario para entrar<input id="nu_user" required autocapitalize="none" placeholder="lucasfissore"></label>
      <label class="f">Contraseña<span class="row" style="gap:6px"><input id="nu_pw" required minlength="8" placeholder="Mínimo 8 caracteres" style="flex:1"><button type="button" class="btn sm" data-genpw="nu_pw">Generar</button></span></label>
      <label class="f">Permiso<select id="nu_rol">${rolOpts("encargado")}</select></label>
      <label class="f">Caja (encargados)<select id="nu_caja">${cajaOpts("")}</select></label></div>
      <div id="nu_obw"><span class="note"><b>Obras a cargo</b> (encargados y tercerizados):</span><div class="row" style="margin-top:4px">${obrasCargo().map(o=>`<label class="row" style="font-size:14px;gap:4px"><input type="checkbox" data-nob="${esc(o.id)}"> ${esc(o.nombre)}</label>`).join("")}</div></div>
      <p class="note" style="margin:0">Anotá el usuario y la contraseña en tu lista: la contraseña después no se puede ver, solo cambiar.</p>
      <div><button class="btn pri" type="submit">Crear usuario</button></div></form>
    ${data.map(u=>`<div class="card" style="display:flex;flex-direction:column;gap:8px;background:var(--soft)" data-u="${esc(u.id)}">
      <div class="row between"><b>${esc(u.nombre||verUsuario(u))}</b><span class="note">Entra con: <b>${esc(verUsuario(u))}</b></span></div>
      <div class="two"><label class="f">Nombre<input data-k="nombre" value="${esc(u.nombre||"")}"></label>
      <label class="f">Permiso<select data-k="rol">${rolOpts(u.rol)}</select></label>
      <label class="f">Caja (encargados)<select data-k="caja">${cajaOpts(u.caja)}</select></label>
      <label class="f">Nueva contraseña<input data-k="pw" placeholder="Dejalo vacío si no cambia"></label></div>
      ${u.rol==="encargado"||u.rol==="bitacora"?`<div><span class="note"><b>Obras a cargo</b> (solo ve y carga en estas):</span><div class="row" style="margin-top:4px">${obrasCargo().map(o=>`<label class="row" style="font-size:14px;gap:4px"><input type="checkbox" data-ob="${esc(o.id)}" ${(o.encargados||[]).includes(u.id)?"checked":""}> ${esc(o.nombre)}</label>`).join("")||`<span class="note">No hay obras en curso.</span>`}</div></div>`:""}
      <div class="row between"><button type="button" class="btn sm pri" data-save>Guardar</button>${u.id===S.uid?"":`<button type="button" class="btn sm danger" data-delu>Borrar usuario</button>`}</div></div>`).join("")}</div>`,sh=>{
    sh.querySelector("[data-close]").onclick=closeSheet;
    const nom=$("#nu_nom"),usr=$("#nu_user");let tocado=false;
    usr.oninput=()=>{tocado=true};nom.oninput=()=>{if(!tocado)usr.value=slugUser(nom.value)};
    bindGenPw(sh);
    $("#nu_link").onclick=()=>copiarYCompartir();
    const rolUpd=()=>{$("#nu_obw").style.display=["encargado","bitacora"].includes($("#nu_rol").value)?"":"none";$("#nu_caja").closest("label").style.display=$("#nu_rol").value==="bitacora"?"none":""};$("#nu_rol").onchange=rolUpd;rolUpd();
    if(S.preRol){$("#nu_rol").value=S.preRol;S.preRol=null;rolUpd();setTimeout(()=>nom.focus(),50)}
    $("#nu").onsubmit=async ev=>{ev.preventDefault();const u=slugUser(usr.value);
      if(u.length<3)return toast("El usuario tiene que tener al menos 3 letras");
      if($("#nu_rol").value==="encargado"&&!$("#nu_caja").value&&!confirm0())return;
      const {data:nid,error}=await sb.rpc("admin_crear_usuario",{p_usuario:u,p_password:$("#nu_pw").value,p_nombre:nom.value.trim(),p_rol:$("#nu_rol").value,p_caja:$("#nu_rol").value==="bitacora"?"":$("#nu_caja").value});
      if(error)return toast(error.message.replace(/^.*?:\s*/,"")||"No se pudo crear");
      const obs=[...sh.querySelectorAll("[data-nob]:checked")].map(i=>i.dataset.nob);
      if(nid&&["encargado","bitacora"].includes($("#nu_rol").value))await asignarObras(nid,obs);
      const inv={id:nid,nombre:nom.value.trim(),usuario:u,pw:$("#nu_pw").value,rol:$("#nu_rol").value,obras:obs};
      toast("Usuario "+u+" creado");closeSheet();setTimeout(()=>invitarSheet(inv,()=>setTimeout(openUsers,100)),120)};
    function confirm0(){toast("A un encargado elegile su caja para que pueda cargar gastos");return false}
    sh.querySelectorAll("[data-u]").forEach(card=>{
      const v=k=>card.querySelector(`[data-k="${k}"]`).value,id=card.dataset.u;
      card.querySelector("[data-save]").onclick=async()=>{
        if(id===S.uid&&v("rol")!=="admin")return toast("No te podés sacar el permiso de administración a vos misma");
        const {error}=await sb.from("perfiles").update({nombre:v("nombre").trim(),rol:v("rol"),caja:v("rol")==="bitacora"?null:(v("caja")||null)}).eq("id",id);
        if(error)return toast("No se pudo guardar");
        if(card.querySelector("[data-ob]"))await asignarObras(id,[...card.querySelectorAll("[data-ob]:checked")].map(i=>i.dataset.ob));
        if(v("pw")){const r=await sb.rpc("admin_cambiar_password",{p_id:id,p_password:v("pw")});if(r.error)return toast(r.error.message.replace(/^.*?:\s*/,""));const pwN=v("pw");card.querySelector('[data-k="pw"]').value="";toast("Guardado, con contraseña nueva");
          const uu=data.find(x=>x.id===id)||{};closeSheet();setTimeout(()=>invitarSheet({id,nombre:v("nombre")||uu.nombre,usuario:verUsuario(uu),pw:pwN,rol:v("rol"),cambio:true},()=>setTimeout(openUsers,100)),120);return}
        toast("Guardado")};
      const d=card.querySelector("[data-delu]");
      if(d)d.onclick=async()=>{if(!d.dataset.sure){d.dataset.sure=1;d.textContent="Tocá de nuevo para borrar";return}
        const {error}=await sb.rpc("admin_borrar_usuario",{p_id:id});if(error)return toast(error.message.replace(/^.*?:\s*/,""));toast("Usuario borrado");closeSheet();setTimeout(openUsers,100)};
    });
  });
}

// Abre un archivo privado: la pestaña se abre en el mismo toque (si no, el navegador la bloquea) y, si igual no se pudo, ofrece un botón.
function abrirFirmado(getUrl){const w=window.open("","_blank");Promise.resolve().then(getUrl).catch(()=>null).then(u=>{
  if(!u){if(w)w.close();return toast("No se pudo abrir el archivo. Revisá la conexión y probá de nuevo.")}
  if(w&&!w.closed){try{w.location=u;return}catch(_){}}
  openSheet(`<div style="display:flex;flex-direction:column;gap:10px">${sheetHead("Archivo listo")}<a class="btn pri" href="${esc(u)}" target="_blank" rel="noopener">Abrir archivo</a></div>`,sh=>{sh.querySelector("[data-close]").onclick=closeSheet;sh.querySelector("a").addEventListener("click",()=>setTimeout(closeSheet,300))})})}
/* ---------- Archivos (tipo Drive, solo administración) ---------- */
// Bucket privado "archivos" (SQL 21: solo rol admin). Las carpetas son prefijos; una carpeta vacía guarda un ".carpeta".
// Nombres: Storage solo acepta ASCII, así que lo demás se guarda como !<hex>; y se muestra decodificado.
const AR_B="archivos",AR_DIR=".carpeta";
const arEnc=s=>[...String(s)].map(c=>/[A-Za-z0-9_.()-]/.test(c)?c:"!"+c.codePointAt(0).toString(16)+";").join("");
const arDec=s=>String(s).replace(/!([0-9a-f]+);/g,(_,h)=>String.fromCodePoint(parseInt(h,16)));
function arInfo(name){const m=/^(\d{10,})-([^_]*)_(.+)$/.exec(name);return m?{nombre:arDec(m[3]),quien:arDec(m[2]),ts:+m[1]}:{nombre:arDec(name),quien:"",ts:0}}
const arIcon=n=>{const e=(n.split(".").pop()||"").toLowerCase();return e==="pdf"?"📄":["xls","xlsx","csv","ods"].includes(e)?"📊":["doc","docx","odt","txt","rtf"].includes(e)?"📝":["jpg","jpeg","png","heic","webp","gif"].includes(e)?"🖼️":["dwg","dxf"].includes(e)?"📐":["zip","rar","7z"].includes(e)?"🗜️":"📎"};
const arCarpNom=p=>p?arDec(p.replace(/\/$/,"").split("/").pop()):"Archivos";
S.ar={path:"",dirs:{},cnt:{},all:null,q:""};
async function arList(prefix){
  const out={folders:[],files:[]};let off=0;
  for(;;){const {data,error}=await sb.storage.from(AR_B).list(prefix.replace(/\/$/,""),{limit:1000,offset:off,sortBy:{column:"name",order:"asc"}});
    if(error)throw error;(data||[]).forEach(x=>{if(!x.id)out.folders.push(prefix+x.name+"/");else if(x.name!==AR_DIR&&!x.name.startsWith("."))out.files.push({path:prefix+x.name,name:x.name,size:x.metadata?.size||0,creado:x.created_at||"",...arInfo(x.name)})});
    if(!data||data.length<1000)break;off+=1000}
  out.files.sort((a,b)=>(b.ts||0)-(a.ts||0)||a.nombre.localeCompare(b.nombre));
  out.folders.sort((a,b)=>arCarpNom(a).localeCompare(arCarpNom(b),"es"));return out}
// Links firmados por adelantado: así "Ver" y "Bajar" son enlaces de verdad y abren también desde el iPhone (sin ventanas bloqueadas).
async function arFirmar(files){
  const paths=files.map(f=>f.path);if(!paths.length)return;
  try{const {data}=await sb.storage.from(AR_B).createSignedUrls(paths,3600);(data||[]).forEach(r=>{const f=files.find(x=>x.path===r.path);if(f&&r.signedUrl)f.ver=r.signedUrl})}catch(_){}
  await Promise.all(files.map(async f=>{try{const {data}=await sb.storage.from(AR_B).createSignedUrl(f.path,3600,{download:f.nombre});if(data?.signedUrl)f.bajar=data.signedUrl}catch(_){}}))}
async function arCargar(prefix){
  S.ar.dirs[prefix]={loading:true,folders:[],files:[]};
  try{const d=await arList(prefix);await arFirmar(d.files);S.ar.dirs[prefix]={...d,t:Date.now()};
    await Promise.all(d.folders.map(async f=>{try{const x=await arList(f);S.ar.cnt[f]={a:x.files.length,c:x.folders.length}}catch(_){}}))}
  catch(e){S.ar.dirs[prefix]={error:String(e?.message||e),folders:[],files:[]}}
  if(cur()==="archivos")safeRender()}
function arRecargar(){S.ar.dirs={};S.ar.cnt={};S.ar.all=null;arCargar(S.ar.path)}
async function arWalk(prefix){const d=await arList(prefix),r={folders:[...d.folders],files:[...d.files],marcas:[]};
  const {data}=await sb.storage.from(AR_B).list(prefix.replace(/\/$/,""),{limit:1000});(data||[]).forEach(x=>{if(x.id&&x.name===AR_DIR)r.marcas.push(prefix+x.name)});
  for(const f of d.folders){const s=await arWalk(f);r.folders.push(...s.folders);r.files.push(...s.files);r.marcas.push(...s.marcas)}return r}
function arFileRow(f,conCarpeta){
  const sub=`${fmtKB(f.size)} · ${esc(f.ts?fdate(new Date(f.ts-180*60000).toISOString().slice(0,10)):f.creado?fdate(f.creado.slice(0,10)):"")}${f.quien?" · "+esc(f.quien):""}${conCarpeta?` · 📁 ${esc(f.path.split("/").slice(0,-1).map(arDec).join(" › ")||"Archivos")}`:""}`;
  return `<div class="item" style="cursor:default;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:12px">
    <span style="font-size:26px" aria-hidden="true">${arIcon(f.nombre)}</span>
    <span style="overflow-wrap:anywhere"><span class="t">${esc(f.nombre)}</span><br><span class="s">${sub}</span></span>
    <span style="display:flex;gap:6px">${f.bajar?`<a class="btn sm" href="${esc(f.bajar)}" download="${esc(f.nombre)}">⬇ Bajar</a>`:`<button class="btn sm" type="button" data-arfail>⬇ Bajar</button>`}<button class="btn sm" type="button" data-armas="${esc(f.path)}" aria-label="Más opciones de ${esc(f.nombre)}">⋯</button></span></div>`}
function arFolderRow(p){const c=S.ar.cnt[p],n=arCarpNom(p);
  const sub=c?[c.a?`${c.a} archivo${c.a===1?"":"s"}`:"",c.c?`${c.c} carpeta${c.c===1?"":"s"}`:""].filter(Boolean).join(" · ")||"Vacía":"…";
  return `<div class="item" style="cursor:default;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:8px">
    <button type="button" data-arcd="${esc(p)}" style="display:flex;align-items:center;gap:12px;background:none;border:0;padding:0;text-align:left;cursor:pointer;color:inherit;font:inherit;min-width:0"><span style="font-size:28px" aria-hidden="true">📁</span><span style="overflow-wrap:anywhere"><span class="t">${esc(n)}</span><br><span class="s">${esc(sub)}</span></span></button>
    <span style="display:flex;gap:6px"><button class="btn sm" type="button" data-arcd="${esc(p)}" aria-label="Abrir ${esc(n)}">›</button><button class="btn sm" type="button" data-arfol="${esc(p)}" aria-label="Más opciones de la carpeta ${esc(n)}">⋯</button></span></div>`}
function arBody(){
  const q=norm(S.ar.q.trim());
  if(q.length>=2){if(!S.ar.all)return `<div class="empty">Buscando en todas las carpetas…</div>`;
    const r=S.ar.all.files.filter(f=>norm(f.nombre).includes(q));
    return `<section class="card" style="display:flex;flex-direction:column;gap:8px"><h3 style="margin:0">Resultados (${r.length})</h3>${r.length?`<div class="list">${r.map(f=>arFileRow(f,true)).join("")}</div>`:`<div class="empty">No hay archivos con ese nombre.</div>`}</section>`}
  const D=S.ar.dirs[S.ar.path];
  if(!D||D.loading)return `<div class="card empty">Cargando archivos…</div>`;
  if(D.error)return `<div class="banner">No se pudieron leer los archivos (${esc(D.error)}). Revisá la conexión y tocá ↻ Actualizar.</div>`;
  const raiz=!S.ar.path;
  if(!D.folders.length&&!D.files.length)return `<div class="card empty">${raiz?"Todavía no hay nada. Empezá con “+ Nueva carpeta” o “⬆ Subir archivos”.":"Esta carpeta está vacía. Tocá “⬆ Subir archivos” para agregar."}</div>`;
  return `${D.folders.length?`<section class="card" style="display:flex;flex-direction:column;gap:8px"><h3 style="margin:0">Carpetas</h3><div class="list">${D.folders.map(arFolderRow).join("")}</div></section>`:""}
  ${D.files.length?`<section class="card" style="display:flex;flex-direction:column;gap:8px"><h3 style="margin:0">${raiz?"Archivos sueltos":"Archivos"} (${D.files.length})</h3><div class="list">${D.files.map(f=>arFileRow(f)).join("")}</div></section>`:""}`}
function vArchivos(){
  if(isEnc())return `<div class="card empty">Esta sección es solo para administración.</div>`;
  const p=S.ar.path,D=S.ar.dirs[p];
  if(!D||(!D.loading&&Date.now()-(D.t||0)>50*60000&&!D.error))arCargar(p);
  const partes=p?p.replace(/\/$/,"").split("/"):[];
  const migas=partes.length?`<div class="row" style="gap:4px;flex-wrap:wrap;font-size:14px;color:var(--muted);margin-bottom:2px"><button type="button" class="btn sm" data-arcd="">📁 Archivos</button>${partes.map((x,i)=>` › ${i===partes.length-1?`<b>${esc(arDec(x))}</b>`:`<button type="button" class="btn sm" data-arcd="${esc(partes.slice(0,i+1).join("/")+"/")}">${esc(arDec(x))}</button>`}`).join("")}</div>`:"";
  return `${migas}<div class="row between" style="align-items:center"><h2 style="margin:0">📁 ${esc(arCarpNom(p))}</h2><button type="button" class="btn sm" id="arRef">↻ Actualizar</button></div>
  ${p?"":`<p class="note" style="margin:4px 0 0">Solo lo ven los administradores. Armá carpetas, subí presupuestos o lo que sea y bajalos cuando quieras pasarlos al Drive. Máximo 50 MB por archivo.</p>`}
  <div class="row" style="gap:8px;flex-wrap:wrap;margin:10px 0"><label class="btn pri sm" style="cursor:pointer">⬆ Subir archivos<input type="file" id="arUp" multiple style="display:none"></label><button type="button" class="btn sm" id="arNew">+ Nueva carpeta</button>${p?`<button type="button" class="btn sm" id="arZip">⬇ Bajar toda la carpeta (.zip)</button>`:""}</div>
  <input id="arQ" type="search" placeholder="🔎 Buscar archivo por nombre (en todas las carpetas)" value="${esc(S.ar.q)}" style="width:100%;margin-bottom:10px" autocomplete="off">
  <div id="arBody" style="display:flex;flex-direction:column;gap:10px">${arBody()}</div>`}
function arBindRows(V){
  V.querySelectorAll("[data-arcd]").forEach(b=>b.onclick=()=>{S.ar.path=b.dataset.arcd;S.ar.q="";render()});
  V.querySelectorAll("[data-arfail]").forEach(b=>b.onclick=()=>{toast("No se pudo preparar el archivo. Probá con ↻ Actualizar; si sigue, avisá.");arRecargar()});
  V.querySelectorAll("[data-armas]").forEach(b=>b.onclick=()=>arMenuArchivo(b.dataset.armas));
  V.querySelectorAll("[data-arfol]").forEach(b=>b.onclick=()=>arMenuCarpeta(b.dataset.arfol))}
function arPintarBody(){const B=$("#arBody");if(!B)return;B.innerHTML=arBody();arBindRows(B)}
function bindArchivos2(V){
  arBindRows(V);
  $("#arRef").onclick=arRecargar;
  const q=$("#arQ");q.oninput=()=>{S.ar.q=q.value;clearTimeout(q._t);q._t=setTimeout(async()=>{
    if(norm(S.ar.q.trim()).length>=2&&!S.ar.all){arPintarBody();try{const w=await arWalk("");await arFirmar(w.files);S.ar.all=w}catch(e){S.ar.all={files:[],folders:[]};toast("No se pudo buscar")}}
    arPintarBody()},300)};
  const up=$("#arUp");up.onchange=async()=>{const fs=[...up.files];if(!fs.length)return;let ok=0,bad=[];const quien=arEnc(S.perfil?.nombre||"").replace(/_/g,"!5f;"),p=S.ar.path;
    busy(`Subiendo 1 de ${fs.length}…`);
    for(const [i,f] of fs.entries()){busyMsg(`Subiendo ${i+1} de ${fs.length}…`);
      if(f.size>50*1048576){bad.push(f.name+" (pesa más de 50 MB)");continue}
      const {error}=await sb.storage.from(AR_B).upload(`${p}${Date.now()+i}-${quien}_${arEnc(f.name)}`,f,{contentType:f.type||"application/octet-stream",upsert:false});
      error?bad.push(f.name):ok++}
    busyEnd(!bad.length,bad.length?`Subidos ${ok} de ${fs.length}`:"Listo");
    if(bad.length)arAviso("Algunos archivos no se subieron",`<p>Se subieron ${ok}. Estos no:</p><ul>${bad.map(x=>`<li>${esc(x)}</li>`).join("")}</ul>`);else toast(`${ok} archivo${ok===1?"":"s"} subido${ok===1?"":"s"}`);
    arRecargar()};
  $("#arNew").onclick=()=>arPedirNombre("Nueva carpeta","",async n=>{
    const {error}=await sb.storage.from(AR_B).upload(`${S.ar.path}${arEnc(n)}/${AR_DIR}`,new Blob(["carpeta"],{type:"text/plain"}),{contentType:"text/plain",upsert:true});
    if(error)return toast("No se pudo crear la carpeta");toast("Carpeta creada");arRecargar()});
  const z=$("#arZip");if(z)z.onclick=()=>arZip(S.ar.path)}
function arAviso(t,html){openSheet(`<div style="display:flex;flex-direction:column;gap:10px">${sheetHead(t)}${html}</div>`,sh=>sh.querySelector("[data-close]").onclick=closeSheet)}
function arPedirNombre(t,val,fn){openSheet(`<div style="display:flex;flex-direction:column;gap:10px">${sheetHead(t)}<input id="arNom" value="${esc(val)}" placeholder="Nombre" autocomplete="off"><button class="btn pri" id="arNomOk">Guardar</button></div>`,sh=>{
  sh.querySelector("[data-close]").onclick=closeSheet;const go=()=>{const n=$("#arNom").value.trim().replace(/\//g,"-");if(!n)return toast("Poné un nombre");closeSheet();fn(n)};
  $("#arNomOk").onclick=go;$("#arNom").onkeydown=e=>{if(e.key==="Enter")go()};setTimeout(()=>$("#arNom").focus(),50)})}
function arBuscarFile(path){for(const D of Object.values(S.ar.dirs))for(const f of D.files||[])if(f.path===path)return f;return (S.ar.all?.files||[]).find(f=>f.path===path)}
function arMenuArchivo(path){const f=arBuscarFile(path);if(!f)return;
  openSheet(`<div style="display:flex;flex-direction:column;gap:10px">${sheetHead(f.nombre)}
    ${f.ver?`<a class="btn" href="${esc(f.ver)}" target="_blank" rel="noopener">👁 Ver</a>`:`<button class="btn" data-arfail>👁 Ver</button>`}
    ${f.bajar?`<a class="btn" href="${esc(f.bajar)}" download="${esc(f.nombre)}">⬇ Bajar</a>`:""}
    <button class="btn" id="arRen">✏️ Cambiar nombre</button><button class="btn" id="arMov">📂 Mover a otra carpeta</button><button class="btn danger" id="arDel">🗑 Borrar</button></div>`,sh=>{
    sh.querySelector("[data-close]").onclick=closeSheet;
    const fb=sh.querySelector("[data-arfail]");if(fb)fb.onclick=()=>{closeSheet();toast("No se pudo preparar el archivo. Probá con ↻ Actualizar; si sigue, avisá.");arRecargar()};
    sh.querySelectorAll("a").forEach(a=>a.addEventListener("click",()=>setTimeout(closeSheet,300)));
    $("#arRen").onclick=()=>{const dot=f.nombre.lastIndexOf("."),ext=dot>0?f.nombre.slice(dot):"";arPedirNombre("Cambiar nombre",f.nombre,async n=>{
      if(ext&&!n.toLowerCase().endsWith(ext.toLowerCase()))n+=ext;const dir=path.slice(0,path.lastIndexOf("/")+1),pre=f.name.slice(0,f.name.length-arEnc(f.nombre).length);
      const {error}=await sb.storage.from(AR_B).move(path,dir+(pre||`${Date.now()}-_`)+arEnc(n));toast(error?"No se pudo cambiar el nombre":"Nombre cambiado");arRecargar()})};
    $("#arMov").onclick=async()=>{busy("Buscando carpetas…");let w;try{w=await arWalk("")}catch(e){busyEnd(false,"No se pudo");return}busyHide();
      const dir=path.slice(0,path.lastIndexOf("/")+1),ops=["",...w.folders].filter(x=>x!==dir);
      openSheet(`<div style="display:flex;flex-direction:column;gap:10px">${sheetHead("Mover “"+f.nombre+"”")}<select id="arDest">${ops.map(x=>`<option value="${esc(x)}">📁 ${esc(x?x.replace(/\/$/,"").split("/").map(arDec).join(" › "):"Archivos (afuera de todo)")}</option>`).join("")}</select><button class="btn pri" id="arMovOk">Mover acá</button></div>`,sh2=>{
        sh2.querySelector("[data-close]").onclick=closeSheet;
        $("#arMovOk").onclick=async()=>{const d=$("#arDest").value;closeSheet();const {error}=await sb.storage.from(AR_B).move(path,d+f.name);toast(error?"No se pudo mover":"Archivo movido");arRecargar()}})};
    $("#arDel").onclick=async e=>{const b=e.currentTarget;if(!b.dataset.sure){b.dataset.sure=1;b.textContent="¿Seguro? Tocá de nuevo para borrar";return}
      closeSheet();const {error}=await sb.storage.from(AR_B).remove([path]);toast(error?"No se pudo borrar":"Archivo borrado");arRecargar()}})}
function arMenuCarpeta(p){const n=arCarpNom(p);
  openSheet(`<div style="display:flex;flex-direction:column;gap:10px">${sheetHead("📁 "+n)}
    <button class="btn" id="arFz">⬇ Bajar toda la carpeta (.zip)</button><button class="btn" id="arFr">✏️ Cambiar nombre</button><button class="btn danger" id="arFd">🗑 Borrar carpeta y todo lo que tiene</button></div>`,sh=>{
    sh.querySelector("[data-close]").onclick=closeSheet;
    $("#arFz").onclick=()=>{closeSheet();arZip(p)};
    $("#arFr").onclick=()=>arPedirNombre("Cambiar nombre de carpeta",n,async nn=>{const base=p.slice(0,p.slice(0,-1).lastIndexOf("/")+1),np=base+arEnc(nn)+"/";if(np===p)return;
      busy("Cambiando nombre…");try{const w=await arWalk(p);const todos=[...w.files.map(x=>x.path),...w.marcas];let mal=0;
        for(const [i,x] of todos.entries()){busyMsg(`Moviendo ${i+1} de ${todos.length}…`);const {error}=await sb.storage.from(AR_B).move(x,np+x.slice(p.length));if(error)mal++}
        busyEnd(!mal,mal?`${mal} no se pudieron mover`:"Listo")}catch(e){busyEnd(false,"No se pudo")}
      arRecargar()});
    $("#arFd").onclick=async e=>{const b=e.currentTarget;
      if(!b.dataset.sure){b.disabled=true;try{const w=await arWalk(p);b.dataset.sure=1;b._todos=[...w.files.map(x=>x.path),...w.marcas];b.textContent=`¿Seguro? Se borran ${w.files.length} archivo${w.files.length===1?"":"s"}. Tocá de nuevo`}catch(_){toast("No se pudo leer la carpeta")}b.disabled=false;return}
      closeSheet();busy("Borrando…");let mal=0;const t=b._todos;for(let i=0;i<t.length;i+=100){const {error}=await sb.storage.from(AR_B).remove(t.slice(i,i+100));if(error)mal++}
      busyEnd(!mal,mal?"Algunos no se borraron":"Carpeta borrada");arRecargar()}})}
/* zip sin comprimir (los PDF y fotos ya vienen comprimidos) */
const _crcT=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
function crc32(u){let c=0xFFFFFFFF;for(let i=0;i<u.length;i++)c=_crcT[(c^u[i])&255]^(c>>>8);return (c^0xFFFFFFFF)>>>0}
function zipStore(files){const te=new TextEncoder(),parts=[],cen=[];let off=0;
  for(const f of files){const n=te.encode(f.name),c=crc32(f.data),dt=f.date||new Date(),t=(dt.getHours()<<11)|(dt.getMinutes()<<5)|(dt.getSeconds()>>1),d=((dt.getFullYear()-1980)<<9)|((dt.getMonth()+1)<<5)|dt.getDate();
    const h=new DataView(new ArrayBuffer(30));h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x0800,true);h.setUint16(10,t,true);h.setUint16(12,d,true);h.setUint32(14,c,true);h.setUint32(18,f.data.length,true);h.setUint32(22,f.data.length,true);h.setUint16(26,n.length,true);
    parts.push(h,n,f.data);
    const e=new DataView(new ArrayBuffer(46));e.setUint32(0,0x02014b50,true);e.setUint16(4,20,true);e.setUint16(6,20,true);e.setUint16(8,0x0800,true);e.setUint16(12,t,true);e.setUint16(14,d,true);e.setUint32(16,c,true);e.setUint32(20,f.data.length,true);e.setUint32(24,f.data.length,true);e.setUint16(28,n.length,true);e.setUint32(42,off,true);
    cen.push(e,n);off+=30+n.length+f.data.length}
  const cs=cen.reduce((a,x)=>a+x.byteLength,0),end=new DataView(new ArrayBuffer(22));end.setUint32(0,0x06054b50,true);end.setUint16(8,files.length,true);end.setUint16(10,files.length,true);end.setUint32(12,cs,true);end.setUint32(16,off,true);
  return new Blob([...parts,...cen,end],{type:"application/zip"})}
async function arZip(p){const n=arCarpNom(p);busy("Juntando archivos…");
  try{const w=await arWalk(p);if(!w.files.length){busyEnd(false,"La carpeta está vacía");return}
    const out=[],mal=[],usados=new Set();
    for(const [i,f] of w.files.entries()){busyMsg(`Bajando ${i+1} de ${w.files.length}…`);
      const {data,error}=await sb.storage.from(AR_B).download(f.path);if(error||!data){mal.push(f.nombre);continue}
      let rel=f.path.slice(p.length).split("/").slice(0,-1).map(arDec).concat(f.nombre).join("/");
      if(usados.has(rel)){const k=rel.lastIndexOf(".");let j=2;const nr=x=>k>0?rel.slice(0,k)+` (${x})`+rel.slice(k):rel+` (${x})`;while(usados.has(nr(j)))j++;rel=nr(j)}usados.add(rel);
      out.push({name:rel,data:new Uint8Array(await data.arrayBuffer()),date:f.ts?new Date(f.ts):new Date()})}
    busyHide();if(!out.length)return arAviso("No se pudo armar el .zip","<p>No se pudo bajar ningún archivo. Revisá la conexión y probá de nuevo.</p>");
    const blob=zipStore(out),url=URL.createObjectURL(blob),fn=n.replace(/[\\/:*?"<>|]+/g,"-")+".zip";
    arAviso("✓ .zip listo",`<p>${out.length} archivo${out.length===1?"":"s"} · ${fmtKB(blob.size)}</p>${mal.length?`<div class="banner">No se pudieron bajar: ${mal.map(esc).join(", ")}</div>`:""}<a class="btn pri" href="${url}" download="${esc(fn)}">⬇ Guardar ${esc(fn)}</a><p class="note" style="margin:0">Después lo podés subir así como está a Google Drive.</p>`)}
  catch(e){busyEnd(false,"No se pudo armar el .zip")}}

/* ---------- legajo de obra (archivos) ---------- */
const LEG_CATS=[["presupuestos","Presupuestos"],["planos","Planos"],["contrato","Contrato"],["recibos","Recibos"],["fotos","Fotos"],["facturas","Facturas y comprobantes"],["otros","Otros"]];
const CLI_CATS=[["presupuestos","Presupuestos"],["planos","Planos"],["fotos","Fotos"],["recibos","Recibos"],["contratos","Contratos"],["documentacion","Documentación"],["otros","Otros"]];
const PROV_CATS=[["precios","Listas de precios"],["facturas","Facturas"],["remitos","Remitos"],["otros","Otros"]];
S.leg={};
const safeName=n=>norm(n).replace(/[^a-z0-9._-]+/gi,"_").replace(/_+/g,"_").slice(-120);
const verNombre=n=>n.replace(/^\d{10,}_/,"");
const fmtKB=b=>b>1048576?(b/1048576).toFixed(1)+" MB":Math.max(1,Math.round(b/1024))+" KB";
async function cargarArchivos(key,cats){
  S.leg[key]={loading:true,files:{}};
  try{const res=await Promise.all(cats.map(([c])=>sb.storage.from("legajos").list(`${key}/${c}`,{limit:1000,sortBy:{column:"created_at",order:"desc"}})));
    res.forEach((r,i)=>{if(r.error)throw r.error;S.leg[key].files[cats[i][0]]=(r.data||[]).filter(f=>f.id&&!f.name.startsWith("."))});
    // links firmados por adelantado: "Abrir" pasa a ser un enlace de verdad (en iPhone la ventana que se abría vacía quedaba bloqueada)
    const todos=Object.entries(S.leg[key].files).flatMap(([c,L])=>L.map(f=>({f,p:`${key}/${c}/${f.name}`})));
    if(todos.length){try{const {data}=await sb.storage.from("legajos").createSignedUrls(todos.map(x=>x.p),3600);(data||[]).forEach((r,i)=>{const x=todos.find(t=>t.p===r.path)||todos[i];if(x&&r.signedUrl)x.f.url=r.signedUrl})}catch(_){}}
    S.leg[key].loading=false;S.leg[key].t=Date.now();}catch(e){S.leg[key]={error:true,files:{}}}
  if(["legajo","cliente","proveedor","posible"].includes(cur()))safeRender();
}
const cargarLegajo=id=>cargarArchivos(id,LEG_CATS);
function archivosHtml(key,cats,titulo,donde){
  if(!S.leg[key]||(S.leg[key].t&&Date.now()-S.leg[key].t>50*60000))cargarArchivos(key,cats);
  const L=S.leg[key]||{loading:true,files:{}},cat=S.filt["cat:"+key]||cats[0][0],files=L.files[cat]||[];
  const tot=Object.values(L.files).reduce((a,x)=>a+x.length,0);
  return `<section class="card" style="display:flex;flex-direction:column;gap:10px">
    <div class="row between"><h3>${esc(titulo)} ${L.loading?"":`(${tot})`}</h3>
      <label class="btn pri sm" style="cursor:pointer">+ Subir archivos<input type="file" id="legUp" multiple style="display:none"></label></div>
    <div class="chips">${cats.map(([k,l])=>`<button class="chip" data-legcat="${k}" aria-pressed="${cat===k}">${l}${(L.files[k]||[]).length?` (${L.files[k].length})`:""}</button>`).join("")}</div>
    <div id="legProg"></div>
    ${L.error?`<div class="banner">No se pudieron leer los archivos. Revisá que esté corrido el paso 2 en Supabase.</div>`:L.loading?`<div class="empty">Cargando archivos…</div>`:
      files.length?`<div class="list">${files.map(x=>`<div class="item" style="cursor:default;grid-template-columns:minmax(0,1fr) auto;align-items:center">
        <span style="overflow-wrap:anywhere"><span class="t">${esc(verNombre(x.name))}</span><br><span class="s">${x.metadata?fmtKB(x.metadata.size||0)+" · ":""}${x.created_at?esc(fdate(x.created_at.slice(0,10))):""}</span></span>
        <span style="display:flex;flex-direction:column;gap:4px">${x.url?`<a class="btn sm" href="${esc(x.url)}" target="_blank" rel="noopener">Abrir</a>`:`<button class="btn sm" data-open="${esc(x.name)}">Abrir</button>`}<button class="btn sm danger" data-delf="${esc(x.name)}">Borrar</button></span></div>`).join("")}</div>`
      :`<div class="empty">No hay ${esc(cats.find(c=>c[0]===cat)[1].toLowerCase())} ${esc(donde)}. Tocá “+ Subir archivos” (podés elegir varios juntos).</div>`}
  </section>`;
}
function bindArchivos(key,cats){
  const catNow=()=>S.filt["cat:"+key]||cats[0][0];
  document.querySelectorAll("[data-legcat]").forEach(b=>b.onclick=()=>{S.filt["cat:"+key]=b.dataset.legcat;render()});
  const up=$("#legUp");if(up)up.onchange=async()=>{const fs=[...up.files];if(!fs.length)return;const cat=catNow();let ok=0,bad=0;busy(`Subiendo 1 de ${fs.length}…`);
    for(const [i,f] of fs.entries()){$("#legProg").innerHTML=`<div class="banner">Subiendo ${i+1} de ${fs.length}: ${esc(f.name)}…</div>`;busyMsg(`Subiendo ${i+1} de ${fs.length}…`);
      const {error}=await sb.storage.from("legajos").upload(`${key}/${cat}/${Date.now()}_${safeName(f.name)}`,f,{contentType:f.type||undefined,upsert:false});
      error?bad++:ok++}
    busyEnd(!bad||!!ok,bad?`Subidos ${ok} de ${fs.length}`:"Listo");toast(bad?`Se subieron ${ok}. ${bad} no se pudieron subir (máximo 50 MB cada uno).`:`${ok} archivo${ok===1?"":"s"} subido${ok===1?"":"s"}`);cargarArchivos(key,cats)};
  document.querySelectorAll("[data-open]").forEach(b=>b.onclick=()=>abrirFirmado(async()=>(await sb.storage.from("legajos").createSignedUrl(`${key}/${catNow()}/${b.dataset.open}`,600)).data?.signedUrl));
  document.querySelectorAll("[data-delf]").forEach(b=>b.onclick=async()=>{if(!b.dataset.sure){b.dataset.sure=1;b.textContent="¿Seguro?";return}
    const {error}=await sb.storage.from("legajos").remove([`${key}/${catNow()}/${b.dataset.delf}`]);toast(error?"No se pudo borrar":"Archivo borrado");cargarArchivos(key,cats)});
}
function vLegajo(){
  const o=S.obras.find(x=>x.id===S.legObra);
  if(!o)return `<div class="card empty">Elegí una obra desde Obras.</div>`;
  const r=resObra(o.id),f=fechasObra(o),cl=S.cli.find(c=>c.id===o.clienteId);
  const porF=(a,b)=>(b.fecha||"").localeCompare(a.fecha||"")||(b.creado||0)-(a.creado||0);
  const ING=S.movs.filter(m=>m.obra===o.id&&m.tipo==="ingreso").sort(porF);
  const esTercM=m=>!!m.terc&&tercDe(o).some(t=>t.id===m.terc);
  const EGR=S.movs.filter(m=>m.obra===o.id&&m.tipo==="egreso"&&!esMovMO(m)&&!esTercM(m)).sort(porF);const pagT=S.movs.filter(m=>m.obra===o.id&&m.tipo==="egreso"&&esTercM(m)).reduce((a,m)=>a+valorPesos(m),0);const MO=manoObraDet(o.id);
  const tot=L=>L.reduce((a,m)=>a+valorPesos(m),0);
  const rub={};for(const m of EGR){const k=m.categoria||"Otros";(rub[k]=rub[k]||[]).push(m)}
  const egTot=r.gastos+r.costoJ;
  const linea=m=>{const ing=m.tipo==="ingreso",uR=!m.usd&&+m.usdRef;
    if(ing){const c=ing&&+m.usd,falta=!c&&!uR&&o.contratoUsd&&!esContratoArs(o),vp=valorPesos(m);
      return `<button class="item" data-edit-mov="${esc(m.id)}"><span class="t">${esc(m.detalle||m.categoria||"Cobro")}</span><span class="s">${esc(fdate(m.fecha))} · Caja ${esc(m.caja)} · ${c?"en dólares":"en pesos"}${falta?`<br><span style="color:var(--warn)">⚠ Falta poner a cuántos dólares equivale</span>`:""}</span><span class="m pos">${c?fmtU(m2(c)):fmt(vp)}${c?`<br><span class="note">= ${fmt(vp)}</span>`:uR?`<br><span class="note">= ${fmtU(m2(uR))}</span>`:""}</span></button>`}
    const sub=m.usd?" · "+(esUsd(m)?"pagado en dólares":m.cotizacion?"cambio "+fmt(m.cotizacion):""):uR?" · cambio "+fmt(m2(valorPesos(m)/uR)):"";
    const usdTxt=m.usd?`<br><span class="note">${fmtU(m.usd)}</span>`:"";
    return `<button class="item" data-edit-mov="${esc(m.id)}"><span class="t">${esc(m.detalle||m.categoria||"Movimiento")}</span><span class="s">${esc(fdate(m.fecha))} · Caja ${esc(m.caja)}${esc(sub)}</span><span class="m">${fmt(valorPesos(m))}${usdTxt}</span></button>`};
  const sd=saldoObra(o,r);
  const rubros=Object.entries(rub).sort((a,b)=>tot(b[1])-tot(a[1]));
  const ultB=S.bit.filter(b=>b.obra===o.id).sort((a,b)=>(bitHasta(b)||"").localeCompare(bitHasta(a)||""));
  const tab=obTab();
  const ex=extrasDe(o);
  const cd=cobroDet(o.id);
  const cobradoH=`<section class="card cobD"><h3>Lo que ya cobramos</h3>
    <div class="cobF"><span>💵 En dólares<small>${cd.nD?`${cd.nD} cobro${cd.nD>1?"s":""} · pasados a pesos a ${fmt(cd.cot)}: ${fmt(cd.usdP)}`:"Ningún cobro en dólares"}</small></span><b>${fmtU(m2(cd.usd))}</b></div>
    <div class="cobF"><span>💰 En pesos<small>${cd.nP?`${cd.nP} cobro${cd.nP>1?"s":""}${cd.ref?` · equivalen a ${fmtU(m2(cd.ref))}`:""}`:"Ningún cobro en pesos"}</small></span><b>${fmt(cd.ars)}</b></div>
    <div class="cobF tot"><span>Total cobrado<small>${cd.nD&&cd.nP?"Todo sumado, en pesos: "+fmt(cd.usdP)+" + "+fmt(cd.ars):"En pesos"}</small></span><b class="pos">${fmt(cd.total)}</b></div></section>`;
  const exLin=`<button type="button" class="exLin" data-obgo="extras"><span class="note" style="margin:0">Extras ›</span><span style="text-align:right">${ex.nAp?`<span class="pos">+ ${ex.ap}</span> <span class="note">(${ex.nAp})</span>`:ex.nPe?"":"No tiene"}${ex.nPe?`${ex.nAp?"<br>":""}<span style="color:var(--warn)">${ex.pe} a confirmar</span> <span class="note">(${ex.nPe})</span>`:""}</span></button>`;
  const contratoH=`${sd?`<section class="card" style="border-color:var(--gold);display:flex;flex-direction:column;gap:6px">
      <div class="row between"><b>Total de la obra</b><b style="font-family:var(--display);font-size:20px">${sd.f(sd.c)}${sd.otro?" + "+sd.fo(sd.otro):""}</b></div>
      <div class="row between"><span class="note" style="margin:0">Cotización inicial</span><span>${sd.cIni?sd.f(sd.cIni):"sin cargar"}</span></div>
      ${exLin}
      <div style="height:8px;background:var(--line,#e5e5e5);border-radius:4px;overflow:hidden"><div style="width:${sd.pct}%;height:100%;background:var(--good)"></div></div>
      <div class="row between"><span class="note" style="margin:0">${sd.ars?"Cobrado":"Cobrado, en dólares"} (${sd.pct}%)</span><b class="pos">${sd.f(Math.round(sd.u))}</b></div>
      ${sd.c&&!sd.faltaOtro&&sd.u-sd.c>1?`<div class="row between"><b>Cobrado de más</b><b style="color:var(--warn);font-family:var(--display);font-size:20px">${sd.f(Math.round(sd.u-sd.c))}</b></div>`:`<div class="row between" style="flex-wrap:nowrap;align-items:flex-start"><b>Falta cobrar</b><span style="text-align:right"><b class="neg" style="font-family:var(--display);font-size:20px">${sd.f(Math.round(sd.falta))}</b>${sd.blue?`<br><span class="note">≈ ${fmt(sd.faltaArs)} al blue de hoy (${fmt(sd.blue)})</span>`:""}${sd.faltaOtro?`<br><b class="neg">+ ${sd.fo(sd.faltaOtro)}</b> <span class="note">de extras en ${sd.otroLbl}</span>`:""}</span></div>`}
      ${sd.sinU.length?`<div class="banner row between" style="gap:10px"><span style="flex:1;min-width:200px">Hay ${fmt(sd.sinUArs)} cobrados en pesos que todavía no se descuentan de lo que falta: hay que poner a cuántos dólares equivalen.</span><button type="button" class="btn sm" data-edit-mov="${esc(sd.sinU[0].id)}">Completar</button></div>`:""}</section>`:`<section class="card" style="border-color:var(--gold);display:flex;flex-direction:column;gap:6px">
      <div class="row between"><b>Total de la obra</b><span class="note">sin cotización cargada</span></div>
      ${exLin}
      <div class="row between"><span class="note" style="flex:1;min-width:200px">Cargá la cotización inicial para ver cuánto falta cobrar.</span><button type="button" class="btn sm" data-obcot>Cargar cotización</button></div></section>`}`;
  /* en qué se fue la plata: compras, tercerizados y mano de obra por separado */
  const partesH=`<div class="partes" aria-hidden="true">${[[r.gastos-pagT,"var(--gold)"],[pagT,"var(--ink)"],[r.costoJ,"var(--muted)"]].map(([n,c])=>n>0&&egTot>0?`<i style="width:${n/egTot*100}%;background:${c}"></i>`:"").join("")}</div>
      <div class="partesL">${[["Compras y gastos",r.gastos-pagT,"var(--gold)",tab==="pagos"?"":"pagos"],...(pagT||tercDe(o).length?[["Tercerizados",pagT,"var(--ink)","terc"]]:[]),["Mano de obra",r.costoJ,"var(--muted)","mano"]].map(([l,n,c,k])=>`<${k?`button type="button" data-obgo="${k}"`:"div"}><span><i style="background:${c}"></i>${l}${k?" ›":""}</span><b>${fmt(n)}</b></${k?"button":"div"}>`).join("")}</div>`;
  const kpi=(k,l,v,cls,sub)=>`<button type="button" class="card stat kpi" data-obgo="${k}"><span class="lbl">${l} <span aria-hidden="true">›</span></span><span class="num ${cls}">${v}</span><span class="note">${sub||"&nbsp;"}</span></button>`;
  const bitF=b=>`<button class="item" data-edit-bit="${esc(b.id)}"><span class="t">${esc(bitFechaTxt(b))}</span><span class="s">${b.motivo&&b.trabajo!=="si"?esc(b.motivo)+" — ":""}${esc(b.detalle||"")}</span><span class="m">${pillTrab(b.trabajo)}</span></button>`;
  const cab=(t,acc)=>`<div class="row between"><h2>${t}</h2><div class="row">${acc||""}</div></div>`;
  if(tab==="cobros")return cab("Cobros",`<button class="btn sm" id="legPrint">🖨️ Imprimir</button><button class="btn pri sm" data-obmov="ingreso">+ Cobro</button>`)+
    cobradoH+contratoH+
    `<section class="card"><div class="row between"><h3>Detalle de cobros (${ING.length})</h3></div>
    ${ING.length?`<div class="list" style="margin-top:8px">${ING.map(linea).join("")}</div>`:`<div class="empty">Todavía no hay cobros cargados para esta obra.</div>`}</section>`+
    planObraHtml(o,"ingreso")+"";
  if(tab==="pagos"){const PT=S.movs.filter(m=>m.obra===o.id&&m.tipo==="egreso"&&!esMovMO(m)&&esTercM(m)).sort(porF),TP=[...EGR,...PT].sort(porF),fec=S.filt.pagV==="fecha";
    return cab("Pagos",`<button class="btn pri sm" data-obmov="egreso">+ Pago</button>`)+
    `<section class="card"><div class="lbl note">Total gastado en la obra</div><div class="obTot neg">${fmt(egTot)}</div>
      ${partesH}</section>
    <section class="card"><div class="row between" style="margin-bottom:8px"><h3>Compras y pagos (${TP.length})</h3><div class="seg" style="min-width:210px"><button type="button" data-pagv="rubro" aria-pressed="${!fec}">Por rubro</button><button type="button" data-pagv="fecha" aria-pressed="${fec}">Por fecha</button></div></div>
    ${!TP.length?`<div class="empty">Todavía no hay pagos cargados para esta obra.</div>`:fec?`<div class="list">${TP.map(linea).join("")}</div>`
      :[...rubros,...(PT.length?[["🤝 Tercerizados",PT]]:[])].map(([k,L])=>`<details class="grpd"><summary><span>${esc(k)} <span class="note">(${L.length})</span></span><b>${fmt(tot(L))}</b></summary><div class="list">${L.map(linea).join("")}</div></details>`).join("")}
    <p class="note" style="margin:8px 0 0">Los sueldos de la gente de la obra están en “Mano de obra”.</p></section>`+planObraHtml(o,"egreso")}
  if(tab==="extras")return cab("Extras",`<button class="btn pri sm" id="exNew">+ Extra</button>`)+contratoH.replace(/<button type="button" class="exLin"([^]*?)<\/button>/,(_,x)=>`<div class="exLin"${x.replace("Extras ›","Extras")}</div>`)+adicHtml(o);
  if(tab==="mano")return cab("Mano de obra")+`<section class="card" style="border-color:var(--warn)"><div class="row between"><h3>Mano de obra</h3><b class="neg">${fmt(r.costoJ)}</b></div>
    <p class="note" style="margin:2px 0 4px">Lo pagado de verdad en Sueldos a la gente de esta obra (jornaleros y encargado), semana por semana.${MO.estim?` <b style="color:var(--warn)">Las semanas marcadas ESTIMADO no tienen planilla de sueldos: se calculan con jornales × costo del jornal (${fmt(MO.estim)}).</b>`:""}</p>
    ${MO.semanas.map(w=>`<details class="grpd"><summary><span>${w.tipo==="mov"?"Pagos cargados en caja":`Sáb ${esc(fdate(addDias(finSemana(w.hasta),-7)))} al sáb ${esc(fdate(finSemana(w.hasta)))}`} ${w.tipo==="estimado"?`<span class="pill p-warn">ESTIMADO</span>`:w.tipo==="real"?`<span class="pill p-acc">pagado</span>`:""}</span><b style="white-space:nowrap">${fmt(w.monto)}</b></summary><div class="list">${w.per.map(x=>`<div class="item" style="cursor:default"><span class="t">${esc(x.nombre)}</span><span class="m">${fmt(x.monto)}</span></div>`).join("")}</div></details>`).join("")}
    ${r.cantG?`<details class="grpd"><summary><span>🛡️ De esto, garantías <span class="note">(${r.cantG} jornales)</span></span><b>${fmt(r.costoG)}</b></summary><div class="list">${S.jorn.filter(x=>x.obra===o.id&&x.garantia).sort((a,b)=>b.fecha.localeCompare(a.fecha)).map(x=>`<div class="item" style="cursor:default"><span class="t">${fdate(x.fecha)} · ${+x.cantidad} jornal${+x.cantidad===1?"":"es"}</span><span class="s">${esc(x.nota||"")}</span><span class="m">${fmt((+x.cantidad||0)*(+x.costoUnit||S.cfg.costoJornal))}</span></div>`).join("")}</div></details>`:""}
    ${!MO.semanas.length?`<div class="empty">Todavía no hay mano de obra para esta obra.</div>`:""}</section>`;
  if(tab==="materiales")return matHtml(o);
  if(tab==="terc")return cab("Tercerizados")+tercHtml(o);
  if(tab==="archivos")return cab("Archivos")+archivosHtml(o.id,LEG_CATS,"Archivos de la obra","en esta obra");
  if(tab==="bitacora")return cab("Bitácora",`<button class="btn sm" data-obbit>Ver por mes</button><button class="btn pri sm" data-bit-new="${esc(o.id)}">+ Registro de hoy</button>`)+
    `<div class="grid tres"><div class="card stat"><div class="lbl">Trabajados</div><div class="num pos">${r.trab}</div></div><div class="card stat"><div class="lbl">Parciales</div><div class="num">${r.parc}</div></div><div class="card stat"><div class="lbl">Perdidos</div><div class="num neg">${r.perd}</div></div></div>
    <div class="list">${ultB.slice(0,60).map(bitF).join("")||`<div class="empty">Sin registros de bitácora.</div>`}</div>${ultB.length>60?`<p class="note" style="margin:0">Se ven los últimos 60 registros. Para ver más, tocá “Ver por mes”.</p>`:""}`;
  const ult=[...ING,...S.movs.filter(m=>m.obra===o.id&&m.tipo==="egreso")].sort(porF).slice(0,5);
  return `<section class="card" style="display:flex;flex-direction:column;gap:6px">
    <div class="row between"><h2>${esc(o.nombre)}</h2>${pillObra(o)}</div>
    <div class="note">${o.cliente?`Cliente: ${cl?`<a href="#cliente" data-cli="${esc(cl.id)}">${esc(o.cliente)}</a>`:esc(o.cliente)} · `:""}Encargado: ${esc(o.encargado||"—")}${f.ini?" · Desde "+esc(fdate(f.ini)):""}${f.fin?" al "+esc(fdate(f.fin)):""}</div>
    ${o.notas?`<div class="note">${esc(o.notas)}</div>`:""}
    <div class="row" style="margin-top:4px"><button class="btn pri sm" data-obmov="ingreso">+ Cobro</button><button class="btn pri sm" data-obmov="egreso">+ Pago</button><button class="btn sm" id="legEdit">Editar datos de la obra</button></div></section>
  ${contratoH}
  <div class="kpis">${kpi("cobros","Total cobrado",fmt(r.cobros),"pos",cd.nD?cobroTxt(cd):"")}${kpi("pagos","Total gastado",fmt(egTot),"neg",MO.estim?"incluye "+fmt(MO.estim)+" estimado":aUsd(egTot))}
    <div class="card stat kpi"><span class="lbl">Resultado</span><span class="num ${r.res<0?"neg":"pos"}">${fmt(r.res)}</span><span class="note">${aUsd(r.res)}</span></div></div>
  <section class="card"><div class="row between"><h3>En qué se gastó</h3><b class="neg">${fmt(egTot)}</b></div>${partesH}
    ${rubros.length?`<p class="note" style="margin:10px 0 2px"><b>Compras y gastos por rubro</b></p>${rubros.map(([k,L])=>`<details class="grpd"><summary><span>${esc(k)} <span class="note">(${L.length})</span></span><b>${fmt(tot(L))}</b></summary><div class="list">${L.map(linea).join("")}</div></details>`).join("")}`:""}</section>
  <section class="card"><div class="row between" style="margin-bottom:8px"><h3>Últimos movimientos</h3></div>
    ${ult.length?`<div class="list">${ult.map(m=>linea(m).replace(/<span class="m( pos)?">/,x=>x+(m.tipo==="ingreso"?"+ ":"− "))).join("")}</div>`:`<div class="empty">Todavía no hay movimientos en esta obra.</div>`}</section>
  <section class="card"><div class="row between" style="margin-bottom:8px"><h3>Bitácora reciente</h3><button class="btn sm" data-obgo="bitacora">Ver toda</button></div>
    ${ultB.length?`<div class="list">${ultB.slice(0,3).map(bitF).join("")}</div>`:`<div class="empty">Sin registros de bitácora.</div>`}</section>
  ${stockResumenHtml(o.id)}`;
}
function bindLegajo(){
  const o=S.obras.find(x=>x.id===S.legObra);if(!o)return;
  const e=$("#legEdit");if(e)e.onclick=()=>openObra(o);
  document.querySelectorAll("#view [data-obcot]").forEach(b=>b.onclick=()=>{openObra(o);setTimeout(()=>{const i=$("#o_usd");if(i){i.scrollIntoView({block:"center"});i.focus()}},80)});
  document.querySelectorAll("#view [data-obgo]").forEach(b=>b.onclick=()=>irObra(o.id,b.dataset.obgo));
  document.querySelectorAll("#view [data-pagv]").forEach(b=>b.onclick=()=>{S.filt.pagV=b.dataset.pagv;render()});
  document.querySelectorAll("#view [data-obmov]").forEach(b=>b.onclick=()=>openMov(null,b.dataset.obmov==="ingreso"?{tipo:"ingreso",obra:o.id,categoria:"Pago recibido"}:{tipo:"egreso",obra:o.id}));
  const bb=document.querySelector("#view [data-obbit]");if(bb)bb.onclick=()=>{S.filt.bobra=o.id;S.filt.btipo="";location.hash="bitacora"};
  const pr=$("#legPrint");if(pr)pr.onclick=()=>imprimirHtml(hojaIngresos(o));
  const an=$("#exNew");if(an)an.onclick=()=>openAdic(o);
  document.querySelectorAll("#view [data-adic]").forEach(x=>x.onclick=()=>openAdic(o,(o.adicionales||[]).find(a=>a.id===x.dataset.adic)));
  document.querySelectorAll("[data-pobra]").forEach(x=>x.onclick=()=>openItemProy(null,{tipo:x.dataset.pobra,obra:o.id}));
  document.querySelectorAll("#view [data-ped]").forEach(x=>x.onclick=()=>openItemProy(proy().items.find(i=>i.id===x.dataset.ped)));
  const s=$("#legSrch");if(s)s.onclick=()=>{S.q={t:o.nombre,desde:"",hasta:"",que:"movs"};location.hash="buscar"};
  bindArchivos(o.id,LEG_CATS);bindTerc(o);bindMat(o);
}

/* ---------- clientes ---------- */
const obrasDeCliente=c=>S.obras.filter(o=>o.clienteId===c.id||(!o.clienteId&&o.cliente&&norm(o.cliente)===norm(c.nombre)));
const presDeCliente=c=>S.pres.filter(p=>p.clienteId===c.id||(p.cliente&&norm(p.cliente)===norm(c.nombre)));
function vClientes(){
  const L=[...cliConfirmados()].sort((a,b)=>a.nombre.localeCompare(b.nombre));
  const sinFicha=[...new Set(S.obras.filter(o=>o.cliente&&!o.clienteId&&!S.cli.some(c=>norm(c.nombre)===norm(o.cliente))).map(o=>o.cliente))];
  return `<div class="row between"><h2>Clientes</h2><button class="btn pri sm" data-new-cli>+ Cliente</button></div>
  ${sinFicha.length?`<div class="card" style="display:flex;flex-direction:column;gap:8px;border-color:var(--gold)"><b>${sinFicha.length} cliente${sinFicha.length>1?"s":""} de las obras todavía sin ficha</b><span class="note">${sinFicha.map(esc).join(", ")}</span><div><button class="btn sm" id="autoCli">Crear sus fichas</button></div></div>`:""}
  <div class="list">${L.map(c=>{const ob=obrasDeCliente(c);const cob=ob.reduce((a,o)=>a+resObra(o.id).cobros,0);
    return `<button class="item" data-cli="${esc(c.id)}"><span class="t">${esc(c.nombre)}</span><span class="s">${ob.length} obra${ob.length===1?"":"s"}${c.telefono?" · "+esc(c.telefono):""}</span><span class="m">${fmt(cob)}</span></button>`}).join("")||`<div class="empty">Todavía no hay clientes cargados.</div>`}</div>`;
}
async function crearClientesDesdeObras(){
  const nombres=[...new Set(S.obras.filter(o=>o.cliente&&!o.clienteId&&!S.cli.some(c=>norm(c.nombre)===norm(o.cliente))).map(o=>o.cliente))];
  for(const n of nombres){const ref=db.collection("clientes").doc();await ref.set({nombre:n,creado:Date.now()});
    for(const o of S.obras.filter(x=>x.cliente===n&&!x.clienteId)){const {id,_por,...rest}=o;await db.collection("obras").doc(id).set({...rest,clienteId:ref.id})}}
  toast(nombres.length+" ficha(s) creada(s)");
}
function vCliente(){
  const c=S.cli.find(x=>x.id===S.cliSel);if(!c)return `<div class="card empty">Elegí un cliente desde Clientes.</div>`;
  const ob=obrasDeCliente(c),ids=new Set(ob.map(o=>o.id));
  const pagos=S.movs.filter(m=>m.tipo==="ingreso"&&ids.has(m.obra)).sort((a,b)=>(b.fecha||"").localeCompare(a.fecha||""));
  const cob=pagos.reduce((a,m)=>a+(+m.monto||0),0),cobU=pagos.reduce((a,m)=>a+(+m.usd||+m.usdRef||0),0),contr=ob.filter(o=>!esContratoArs(o)).reduce((a,o)=>a+(+o.contratoUsd||0),0);
  const pr=presDeCliente(c).sort((a,b)=>(b.numero||0)-(a.numero||0));
  return `<div class="row between"><button class="btn sm" data-go="clientes">← Clientes</button><button class="btn sm" id="cliEdit">Editar datos</button></div>
  <section class="card" style="display:flex;flex-direction:column;gap:6px"><h2>${esc(c.nombre)}</h2>
    <div class="note">${[c.cuit&&"CUIT "+c.cuit,c.telefono&&"Tel. "+c.telefono,c.mail,c.direccion].filter(Boolean).map(esc).join(" · ")||"Sin datos de contacto"}</div>
    ${c.notas?`<div class="note">${esc(c.notas)}</div>`:""}
    <div class="mini" style="margin-top:6px"><div>Obras<b>${ob.length}</b></div><div>Pagó<b>${fmt(cob)}</b></div><div>En dólares<b>${fmtU(cobU)}</b></div><div>Falta cobrar<b>${contr?fmtU(Math.max(0,contr-cobU)):"—"}</b></div></div></section>
  <section class="card"><h3 style="margin-bottom:8px">Sus obras</h3>${ob.length?`<div class="list">${ob.map(o=>{const r=resObra(o.id);return `<button class="item" data-edit-obra="${esc(o.id)}"><span class="t">${esc(o.nombre)}</span><span class="s">${esc(o.estado||"")}${o.contratoUsd?" · Contrato "+fmtU(o.contratoUsd):""}</span><span class="m">${fmt(r.cobros)}</span></button>`}).join("")}</div>`:`<div class="empty">No tiene obras asignadas. Asignale la obra desde “Editar datos de la obra”.</div>`}</section>
  <section class="card"><h3 style="margin-bottom:8px">Pagos recibidos (${pagos.length})</h3>${pagos.length?`<div class="list">${pagos.slice(0,30).map(m=>`<button class="item" data-edit-mov="${esc(m.id)}"><span class="t">${esc(m.detalle||"Pago")}</span><span class="s">${esc(fdate(m.fecha))} · ${esc(obraNombre(m.obra))} · Caja ${esc(m.caja)}</span><span class="m" style="color:var(--good)">+ ${fmt(m.monto)}</span></button>`).join("")}</div>`:`<div class="empty">Sin pagos registrados.</div>`}</section>
  <section class="card"><h3 style="margin-bottom:8px">Presupuestos (${pr.length})</h3>${pr.length?`<div class="list">${pr.map(p=>`<button class="item" data-edit-pres="${esc(p.id)}"><span class="t">N° ${esc(p.numero)} · ${esc(p.obra||"")}</span><span class="s">${esc(fdate(p.fecha))} ${presPill(p.estado)}</span><span class="m">${fmt(presTot(p).total)}</span></button>`).join("")}</div>`:`<div class="empty">Sin presupuestos armados en la app.</div>`}</section>
  ${(c.seguimiento||[]).length?`<details class="card"><summary style="cursor:pointer;font-weight:600">Historial de cuando era posible cliente (${c.seguimiento.length})${c.confirmado?" · confirmó el "+esc(fdate(c.confirmado)):""}</summary><div class="list" style="margin-top:8px">${[...c.seguimiento].reverse().map(x=>`<div class="item" style="cursor:default;display:block"><span class="t">${esc(x.t)}</span><br><span class="s">${esc(fdate(x.f))}${x.por?" · "+esc(x.por):""}</span></div>`).join("")}</div></details>`:""}
  ${archivosHtml("clientes/"+c.id,CLI_CATS,"Carpeta del cliente","de este cliente")}`;
}
function bindCliente(){
  const c=S.cli.find(x=>x.id===S.cliSel);if(!c)return;
  $("#cliEdit").onclick=()=>openCliente(c);
  document.querySelectorAll("[data-edit-pres]").forEach(b=>b.onclick=()=>openPres(S.pres.find(x=>x.id===b.dataset.editPres)));
  bindArchivos("clientes/"+c.id,CLI_CATS);
}
function openCliente(c){
  const e=!!c;c=c||{nombre:""};const tieneObras=e&&obrasDeCliente(c).length>0;
  openSheet(`<form id="fcl" style="display:flex;flex-direction:column;gap:12px">${sheetHead(e?c.nombre:"Nuevo cliente")}
    <label class="f">Nombre o razón social<input id="c_nom" value="${esc(c.nombre)}" required></label>
    <div class="two"><label class="f">CUIT / DNI<input id="c_cuit" value="${esc(c.cuit||"")}"></label><label class="f">Teléfono<input id="c_tel" inputmode="tel" value="${esc(c.telefono||"")}"></label>
    <label class="f">Mail<input id="c_mail" type="email" value="${esc(c.mail||"")}"></label><label class="f">Dirección<input id="c_dir" value="${esc(c.direccion||"")}"></label></div>
    <label class="f">Notas<textarea id="c_not">${esc(c.notas||"")}</textarea></label>
    ${tieneObras?`<p class="note" style="margin:0">Tiene obras asignadas, por eso no se puede borrar.</p>`:""}
    ${footBtns(e&&!tieneObras)}</form>`,sh=>{
    wireCommon(sh,"clientes",c.id);
    $("#fcl").onsubmit=async ev=>{ev.preventDefault();const n=$("#c_nom").value.trim();if(!n)return toast("Falta el nombre");
      if(await save("clientes",c.id,{...(({id,_por,...r})=>r)(c),nombre:n,cuit:$("#c_cuit").value.trim(),telefono:$("#c_tel").value.trim(),mail:$("#c_mail").value.trim(),direccion:$("#c_dir").value.trim(),notas:$("#c_not").value.trim(),creado:c.creado})){closeSheet();toast("Cliente guardado")}};
  });
}

/* ---------- posibles clientes (Construcciones y Movimiento de Suelo) ---------- */
/* Son fichas de la tabla clientes con estado "posible" o "perdido". Al confirmarlos pasan a ser clientes
   (se borra el estado) y conservan su carpeta de archivos, su seguimiento y sus presupuestos. */
const POS_ETAPAS=[["nuevo","Nuevo","p-mut"],["enviado","Presupuesto enviado","p-acc"],["negociando","Negociando","p-warn"]];
const POS_CATS=[["presupuestos","Presupuestos"],["planos","Planos"],["fotos","Fotos"],["otros","Otros"]];
const POS_ORIGEN=["Recomendación","Instagram","Facebook","WhatsApp","Cartel de obra","Página web","Cliente anterior","Otro"];
const POS_UN={cons:"🏗️ Construcciones",suelo:"🚜 Movimiento de Suelo"};
const esPosible=c=>c.estado==="posible"||c.estado==="perdido";
const cliConfirmados=()=>S.cli.filter(c=>!esPosible(c));
const posUn=c=>c.unidad==="suelo"?"suelo":"cons";
const pillPos=c=>{if(c.estado==="perdido")return `<span class="pill p-mut">No concretado</span>`;const x=POS_ETAPAS.find(y=>y[0]===(c.etapa||"nuevo"))||POS_ETAPAS[0];return `<span class="pill ${x[2]}">${x[1]}</span>`};
const posUlt=c=>{const s=(c.seguimiento||[]).map(x=>x.f).sort().pop();return s||(c.creado?new Date(c.creado).toISOString().slice(0,10):"")};
const diasDesde=f=>f?Math.round((new Date(hoy()+"T12:00")-new Date(f+"T12:00"))/864e5):null;
const presMSDe=c=>(S.presMS||[]).filter(p=>p.clienteId===c.id||(p.cliente&&norm(p.cliente)===norm(c.nombre)));
function proxTxt(c){if(!c.prox)return "";const d=diasDesde(c.prox);
  if(d>0)return `<span style="color:var(--bad);font-weight:600">Contactar: atrasado ${d} día${d===1?"":"s"}</span>`;
  if(d===0)return `<span style="color:var(--warn);font-weight:600">Contactar hoy</span>`;
  return `<span style="color:var(--warn)">Contactar ${esc(dlabel(c.prox))}</span>`}
async function guardarCli(c,cambios){const {id,_por,...r}=c;
  try{await db.collection("clientes").doc(id).set({...r,...cambios});return true}catch(e){toast(errMsg(e));return false}}
/* próximo contacto → pendiente en la Agenda */
async function posAgenda(c,fecha){
  const ag=c.agId&&(S.agenda||[]).find(a=>a.id===c.agId);
  if(!fecha){if(ag&&!ag.hecho)try{await db.collection("agenda").doc(ag.id).delete()}catch(_){}return ""}
  if(S.sinAgenda)return "";
  const id=ag&&!ag.hecho?ag.id:"ag"+Date.now();
  const base=ag&&!ag.hecho?(({id:_i,_por,...r})=>r)(ag):{hora:"",asignado:isEnc()?S.uid:"",asignadoNombre:isEnc()?miNombre():"",obra:"",rep:"no",creadoPorNombre:miNombre(),creado:Date.now()};
  try{await db.collection("agenda").doc(id).set({...base,texto:`📞 Contactar a ${c.nombre} (posible cliente${posUn(c)==="suelo"?" · Mov. de Suelo":""})`,fecha,detalle:[c.que,c.telefono&&"Tel. "+c.telefono].filter(Boolean).join(" · "),hecho:false})}catch(_){return ""}
  return id}

function vPosibles(){
  const un=S.filt.posU||(unidadActual()==="suelo"?"suelo":"cons"),f=S.filt.posE||"activos",q=norm(S.filt.posQ||"");
  const deUn=S.cli.filter(c=>esPosible(c)&&posUn(c)===un);
  const act=deUn.filter(c=>c.estado==="posible"),perd=deUn.filter(c=>c.estado==="perdido");
  let L=f==="perdidos"?perd:f==="activos"?act:act.filter(c=>(c.etapa||"nuevo")===f);
  if(q)L=L.filter(c=>norm([c.nombre,c.que,c.telefono,c.zona].join(" ")).includes(q));
  L.sort((a,b)=>(a.prox||"9999").localeCompare(b.prox||"9999")||posUlt(b).localeCompare(posUlt(a)));
  const atras=act.filter(c=>c.prox&&c.prox<=hoy()).length;
  return `<div class="row between"><h2>🌱 Posibles clientes</h2><button class="btn pri sm" id="pos_new">+ Posible cliente</button></div>
  <div class="chips">${Object.entries(POS_UN).map(([k,l])=>`<button class="chip" aria-pressed="${un===k}" data-posu="${k}">${l}</button>`).join("")}</div>
  ${atras?`<div class="banner">📞 ${atras} para contactar hoy o atrasado${atras===1?"":"s"}.</div>`:""}
  <div class="chips">${[["activos",`Todos (${act.length})`],...POS_ETAPAS.map(([k,l])=>[k,`${l} (${act.filter(c=>(c.etapa||"nuevo")===k).length})`]),["perdidos",`📁 No concretados (${perd.length})`]].map(([k,l])=>`<button class="chip" aria-pressed="${f===k}" data-pose="${k}">${l}</button>`).join("")}</div>
  ${deUn.length>6?`<input id="pos_q" placeholder="Buscar por nombre, teléfono o qué quiere" value="${esc(S.filt.posQ||"")}">`:""}
  <div class="list">${L.map(c=>{const u=posUlt(c),d=diasDesde(u);
    return `<button class="item" data-pos="${esc(c.id)}"><span class="t">${esc(c.nombre)}</span><span class="s">${[c.que,c.zona,c.telefono].filter(Boolean).map(esc).join(" · ")||"Sin datos"}${c.prox&&c.estado==="posible"?"<br>"+proxTxt(c):u?`<br>Último contacto ${d===0?"hoy":d===1?"ayer":"hace "+d+" días"}`:""}</span><span class="m">${pillPos(c)}${c.estimado?`<br><span class="s">${fmt(c.estimado)}</span>`:""}</span></button>`}).join("")
    ||`<div class="empty">${f==="perdidos"?"No hay posibles clientes no concretados.":"Todavía no hay posibles clientes acá. Tocá “+ Posible cliente” para cargar el primero."}</div>`}</div>`}

function vPosible(){
  const c=S.cli.find(x=>x.id===S.posSel);
  if(!c||!esPosible(c))return `<div class="card empty">Elegí un posible cliente desde la lista.</div><button class="btn sm" data-go="posibles">← Posibles clientes</button>`;
  const un=posUn(c),seg=[...(c.seguimiento||[])].map((x,i)=>({...x,i})).sort((a,b)=>(b.f||"").localeCompare(a.f||"")||b.i-a.i);
  const prC=presDeCliente(c).sort((a,b)=>(b.numero||0)-(a.numero||0)),prM=presMSDe(c).sort((a,b)=>(b.numero||0)-(a.numero||0));
  const perd=c.estado==="perdido";
  return `<div class="row between"><button class="btn sm" data-go="posibles">← Posibles clientes</button><button class="btn sm" id="pos_edit">Editar datos</button></div>
  <section class="card" style="display:flex;flex-direction:column;gap:8px">
    <div class="row between" style="align-items:flex-start;gap:8px"><h2 style="margin:0">${esc(c.nombre)}</h2>${pillPos(c)}</div>
    <div class="note" style="margin:0">${esc(POS_UN[un])}${[c.telefono&&"Tel. "+c.telefono,c.mail,c.zona].filter(Boolean).map(x=>" · "+esc(x)).join("")}</div>
    ${c.que?`<div><b>Qué quiere:</b> ${esc(c.que)}</div>`:""}
    <div class="note" style="margin:0">${[c.origen&&"Vino por: "+c.origen,c.estimado&&"Estimado: "+fmt(c.estimado),c.creado&&"Cargado el "+fdate(new Date(c.creado).toISOString().slice(0,10))].filter(Boolean).map(esc).join(" · ")}</div>
    ${c.telefono?`<div><button class="btn sm" id="pos_wa">📲 Escribirle por WhatsApp</button></div>`:""}
    ${perd?`<div class="banner">📁 No concretado${c.motivo?": "+esc(c.motivo):""}.</div>`:`<div class="chips">${POS_ETAPAS.map(([k,l])=>`<button class="chip" aria-pressed="${(c.etapa||"nuevo")===k}" data-posetapa="${k}">${l}</button>`).join("")}</div>`}
  </section>
  <section class="card" style="display:flex;flex-direction:column;gap:8px"><h3>Seguimiento</h3>
    ${perd?"":`<div class="row" style="gap:6px;flex-wrap:wrap"><input id="pos_segT" placeholder="Ej: le mandé el presupuesto por WhatsApp" style="flex:1 1 220px"><input type="date" id="pos_segF" value="${hoy()}" style="width:auto"><button class="btn sm pri" id="pos_segAdd">Anotar</button></div>
    <div class="row" style="gap:6px;align-items:center;flex-wrap:wrap"><span class="note" style="margin:0">📅 Próximo contacto</span><input type="date" id="pos_prox" value="${esc(c.prox||"")}" style="width:auto">${c.prox?`<button class="btn sm" id="pos_proxNo">Quitar</button>`:""}<span class="note" style="margin:0">${c.prox?"Queda como pendiente en la Agenda.":""}</span></div>`}
    ${seg.length?`<div class="list">${seg.map(x=>`<div class="item" style="cursor:default;grid-template-columns:minmax(0,1fr) auto;align-items:center"><span><span class="t">${esc(x.t)}</span><br><span class="s">${esc(fdate(x.f))}${x.por?" · "+esc(x.por):""}</span></span>${perd?"":`<button class="btn sm" data-possegdel="${x.i}" aria-label="Borrar anotación">✕</button>`}</div>`).join("")}</div>`:`<div class="empty">Todavía no anotaste ningún contacto.</div>`}
  </section>
  ${!puedePres()?"":`<section class="card" style="display:flex;flex-direction:column;gap:8px"><div class="row between"><h3>Presupuestos armados en la app (${prC.length+prM.length})</h3>${perd?"":`<button class="btn sm" id="pos_pres">+ Presupuesto</button>`}</div>
    ${prC.length||prM.length?`<div class="list">${prC.map(p=>`<button class="item" data-edit-pres="${esc(p.id)}"><span class="t">N° ${esc(p.numero)} · ${esc(p.obra||"")}</span><span class="s">${esc(fdate(p.fecha))} ${presPill(p.estado)}</span><span class="m">${fmt(presTot(p).total)}</span></button>`).join("")}${prM.map(p=>`<button class="item" data-posms="${esc(p.id)}"><span class="t">N° ${esc(String(p.numero||""))} · ${esc(p.trabajo||"")}</span><span class="s">${esc(fdate(p.fecha))} ${pillMS(p.estado)}</span><span class="m">${fmt(calcMS(p).total)}</span></button>`).join("")}</div>`
      :`<div class="empty">Los presupuestos que le armes en la app con su nombre aparecen acá. Los que tengas en PDF subilos a la carpeta.</div>`}
  </section>`}
  ${archivosHtml("clientes/"+c.id,POS_CATS,"Carpeta","de este posible cliente")}
  <section class="card" style="display:flex;flex-direction:column;gap:8px">
    ${perd?`<button class="btn" id="pos_react">↩️ Volver a posibles clientes</button>`
    :isEnc()?`<p class="note" style="margin:0">✅ Cuando confirme, avisale a administración para pasarlo a Clientes y armar la obra.</p><button class="btn sm" id="pos_perd" style="align-self:center">No se concretó (pasar a No concretados)</button>`
    :`<h3>¿Confirmó?</h3>
    <button class="btn pri" id="pos_ok">✅ Confirmó: pasar a Clientes</button>
    ${un==="cons"?`<button class="btn" id="pos_obra">🏗️ Confirmó y arranca obra: pasar a Clientes y crear la obra</button>`:`<button class="btn" id="pos_okms">🚜 Confirmó: pasar a Clientes y aprobar su presupuesto</button>`}
    <button class="btn sm" id="pos_perd" style="align-self:center">No se concretó (pasar a No concretados)</button>`}
  </section>`}

function openPosible(c,un){
  const e=!!c;c=c||{nombre:"",estado:"posible",etapa:"nuevo",unidad:un||"cons"};
  openSheet(`<form id="fpos" style="display:flex;flex-direction:column;gap:12px">${sheetHead(e?c.nombre:"Nuevo posible cliente")}
    <label class="f">Nombre<input id="p_nom" value="${esc(c.nombre)}" required placeholder="Persona o empresa"></label>
    <label class="f">Para<select id="p_un">${Object.entries(POS_UN).map(([k,l])=>`<option value="${k}" ${posUn(c)===k?"selected":""}>${l}</option>`).join("")}</select></label>
    <label class="f">Qué quiere<input id="p_que" value="${esc(c.que||"")}" placeholder="Ej: casa de 120 m², quincho, nivelar un lote"></label>
    <div class="two"><label class="f">Teléfono<input id="p_tel" inputmode="tel" value="${esc(c.telefono||"")}"></label><label class="f">Mail<input id="p_mail" type="email" value="${esc(c.mail||"")}"></label>
    <label class="f">Zona o dirección<input id="p_zona" value="${esc(c.zona||"")}" placeholder="Ej: Villa General Belgrano"></label>
    <label class="f">De dónde vino<select id="p_ori" data-lista="posOrigen"><option value="">—</option>${[...new Set([...lx("posOrigen",POS_ORIGEN),...(c.origen?[c.origen]:[])])].map(o=>`<option ${c.origen===o?"selected":""}>${esc(o)}</option>`).join("")}${optAdd()}</select></label>
    <label class="f">Monto estimado (opcional)<input id="p_est" inputmode="decimal" value="${c.estimado?esc(String(c.estimado)):""}" placeholder="En pesos"></label></div>
    <label class="f">Notas<textarea id="p_not" rows="2">${esc(c.notas||"")}</textarea></label>
    ${footBtns(e)}</form>`,sh=>{
    sh.querySelector("[data-close]").onclick=closeSheet;
    const del=sh.querySelector("[data-del]");if(del)del.onclick=async ev=>{const b=ev.currentTarget;if(!b.dataset.sure){b.dataset.sure=1;b.textContent="Tocá de nuevo: se borra la ficha (los archivos de su carpeta quedan guardados)";return}
      try{await posAgenda(c,"");await db.collection("clientes").doc(c.id).delete();closeSheet();toast("Borrado");location.hash="posibles"}catch(err){toast(errMsg(err))}};
    $("#fpos").onsubmit=async ev=>{ev.preventDefault();const n=$("#p_nom").value.trim();if(!n)return toast("Falta el nombre");
      const d={nombre:n,unidad:$("#p_un").value,que:$("#p_que").value.trim(),telefono:$("#p_tel").value.trim(),mail:$("#p_mail").value.trim(),zona:$("#p_zona").value.trim(),origen:$("#p_ori").value,estimado:num($("#p_est").value)||0,notas:$("#p_not").value.trim()};
      if(e){if(await guardarCli(c,d)){closeSheet();toast("Guardado")}return}
      const id=await save("clientes",null,{...d,estado:"posible",etapa:"nuevo",seguimiento:[]});
      if(id){closeSheet();toast("Posible cliente cargado");S.filt.posU=d.unidad;if(typeof id==="string"){S.posSel=id;location.hash="posible"}}};
  })}

function bindPosibles(V){
  V.querySelectorAll("[data-posu]").forEach(b=>b.onclick=()=>{S.filt.posU=b.dataset.posu;render()});
  V.querySelectorAll("[data-pose]").forEach(b=>b.onclick=()=>{S.filt.posE=b.dataset.pose;render()});
  V.querySelectorAll("[data-pos]").forEach(b=>b.onclick=()=>{S.posSel=b.dataset.pos;location.hash="posible"});
  const pn=$("#pos_new");if(pn)pn.onclick=()=>openPosible(null,S.filt.posU||(unidadActual()==="suelo"?"suelo":"cons"));
  const pq=$("#pos_q");if(pq)pq.oninput=()=>{S.filt.posQ=pq.value;const p=pq.selectionStart;render();const n=$("#pos_q");if(n){n.focus();n.setSelectionRange(p,p)}};
  if(cur()!=="posible")return;
  const c=S.cli.find(x=>x.id===S.posSel);if(!c||!esPosible(c))return;
  bindArchivos("clientes/"+c.id,POS_CATS);
  $("#pos_edit").onclick=()=>openPosible(c);
  const wa=$("#pos_wa");if(wa)wa.onclick=()=>abrirWa(`Hola ${c.nombre.split(/\s+/)[0]}! Te escribo de Sinner Construcciones. `,c.telefono);
  V.querySelectorAll("[data-posetapa]").forEach(b=>b.onclick=async()=>{const et=b.dataset.posetapa;if(et===(c.etapa||"nuevo"))return;
    const l=POS_ETAPAS.find(x=>x[0]===et)[1];
    if(await guardarCli(c,{etapa:et,seguimiento:[...(c.seguimiento||[]),{f:hoy(),t:"Pasó a: "+l,por:miNombre()}]}))toast(l)});
  const add=$("#pos_segAdd");if(add){const go=async()=>{const t=$("#pos_segT").value.trim();if(!t)return toast("Escribí qué pasó");
      if(await guardarCli(c,{seguimiento:[...(c.seguimiento||[]),{f:$("#pos_segF").value||hoy(),t,por:miNombre()}]}))toast("Anotado")};
    add.onclick=go;$("#pos_segT").onkeydown=ev=>{if(ev.key==="Enter"){ev.preventDefault();go()}}}
  V.querySelectorAll("[data-possegdel]").forEach(b=>b.onclick=async()=>{if(!b.dataset.sure){b.dataset.sure=1;b.textContent="¿Borrar?";return}
    const s=[...(c.seguimiento||[])];s.splice(+b.dataset.possegdel,1);await guardarCli(c,{seguimiento:s})});
  const px=$("#pos_prox");if(px)px.onchange=async()=>{const f=px.value;busy("Guardando…");const agId=await posAgenda(c,f);
    busyEnd(await guardarCli(c,{prox:f,agId}),"Guardado");toast(f?"📅 Quedó en la Agenda para el "+dlabel(f):"Sin próximo contacto")};
  const pxn=$("#pos_proxNo");if(pxn)pxn.onclick=async()=>{await posAgenda(c,"");await guardarCli(c,{prox:"",agId:""});toast("Sin próximo contacto")};
  V.querySelectorAll("[data-edit-pres]").forEach(b=>b.onclick=()=>openPres(S.pres.find(x=>x.id===b.dataset.editPres)));
  V.querySelectorAll("[data-posms]").forEach(b=>b.onclick=()=>openPresMS((S.presMS||[]).find(x=>x.id===b.dataset.posms)));
  const pp=$("#pos_pres");if(pp)pp.onclick=()=>{
    if(posUn(c)==="suelo"){openPresMS();const i=$("#ms_cli");if(i)i.value=c.nombre;return}
    openPres({numero:S.pres.reduce((a,x)=>Math.max(a,+x.numero||0),0)+1,fecha:hoy(),cliente:c.nombre,clienteId:c.id,obra:c.que||"",estado:"Borrador",ganancia:0,iva:0,cotizacion:S.cfg.cotizacion||0,notas:"",items:[]})};
  /* confirmar: pasa a Clientes (misma ficha, misma carpeta) */
  const confirmar=async(nota)=>{busy("Pasando a Clientes…");await posAgenda(c,"");
    const ok=await guardarCli(c,{estado:"",etapa:"",prox:"",agId:"",confirmado:hoy(),seguimiento:[...(c.seguimiento||[]),{f:hoy(),t:nota,por:miNombre()}]});
    busyEnd(ok,ok?"Ya es cliente":"No se pudo");if(ok){S.cliSel=c.id;location.hash="cliente"}return ok};
  const ok=$("#pos_ok");if(ok)ok.onclick=()=>confirmar("✅ Confirmó: pasó a Clientes");
  const ob=$("#pos_obra");if(ob)ob.onclick=async()=>{if(await confirmar("✅ Confirmó y arrancó obra"))openObra(null,{nombre:c.que?`${c.que} · ${c.nombre}`:c.nombre,cliente:c.nombre,clienteId:c.id,estado:"En curso"})};
  const oms=$("#pos_okms");if(oms)oms.onclick=async()=>{const pend=presMSDe(c).filter(p=>(p.estado||"espera")==="espera");
    if(await confirmar("✅ Confirmó: pasó a Clientes")){for(const p of pend){const {id,_por,...r}=p;await db.collection("presupuestos").doc(id).set({...r,estado:"aprobado",clienteId:c.id})}
      if(pend.length)toast(`Ya es cliente · ${pend.length} presupuesto${pend.length===1?"":"s"} aprobado${pend.length===1?"":"s"}`);else toast("Ya es cliente. No tenía presupuestos esperando: armalo en Movimiento de Suelo.")}};
  const pe=$("#pos_perd");if(pe)pe.onclick=()=>openSheet(`<form id="fperd" style="display:flex;flex-direction:column;gap:12px">${sheetHead("No se concretó")}
      <label class="f">Por qué (opcional)<input id="pd_m" placeholder="Ej: le pareció caro, eligió otra constructora, lo deja para más adelante"></label>
      <p class="note" style="margin:0">Pasa a la carpeta “No concretados” con todo su historial y sus archivos. Si vuelve, lo reactivás desde ahí.</p>
      <div class="row between"><span></span><button class="btn pri" type="submit">Pasar a No concretados</button></div></form>`,sh=>{
      sh.querySelector("[data-close]").onclick=closeSheet;
      $("#fperd").onsubmit=async ev=>{ev.preventDefault();const m=$("#pd_m").value.trim();await posAgenda(c,"");
        if(await guardarCli(c,{estado:"perdido",motivo:m,prox:"",agId:"",seguimiento:[...(c.seguimiento||[]),{f:hoy(),t:"No se concretó"+(m?": "+m:""),por:miNombre()}]})){closeSheet();toast("Pasó a No concretados")}}});
  const re=$("#pos_react");if(re)re.onclick=async()=>{if(await guardarCli(c,{estado:"posible",motivo:"",seguimiento:[...(c.seguimiento||[]),{f:hoy(),t:"Se reactivó",por:miNombre()}]}))toast("De vuelta en posibles clientes")};
}

/* ---------- proveedores ---------- */
const esProv=p=>p.esProveedor!==false;
const pagosProv=p=>S.movs.filter(m=>m.tipo==="egreso"&&m.proveedorId===p.id);
function ctaProv(p){const fac=(p.facturas||[]).reduce((a,f)=>a+(+f.monto||0),0),pag=pagosProv(p).reduce((a,m)=>a+(+m.monto||0),0);return {fac,pag,saldo:fac-pag}}
function vProveedores(){
  const q=norm(S.filt.provQ||"");
  const L=[...S.prov].filter(esProv).filter(p=>!q||norm([p.nombre,p.rubro].join(" ")).includes(q)).sort((a,b)=>a.nombre.localeCompare(b.nombre));
  const deuda=S.prov.filter(esProv).reduce((a,p)=>a+Math.max(0,ctaProv(p).saldo),0);
  return `<div class="row between"><h2>Proveedores</h2><button class="btn pri sm" data-new-prov>+ Proveedor</button></div>
  ${deuda?`<div class="card stat"><div class="lbl">Total que se les debe</div><div class="num neg">${fmt(deuda)}</div></div>`:""}
  <div class="list">${L.map(p=>{const c=ctaProv(p);return `<button class="item" data-prov="${esc(p.id)}"><span class="t">${esc(p.nombre)}</span><span class="s">${esc(p.rubro||"Sin rubro")}${p.telefono?" · "+esc(p.telefono):""}</span>
    <span class="m">${c.saldo>0?`<span class="pill p-bad">Debemos ${fmt(c.saldo)}</span>`:`<span class="pill p-good">Al día</span>`}</span></button>`}).join("")||`<div class="empty">Todavía no hay proveedores cargados. Por ejemplo: el del hierro, el de las placas (Raybeck Liendo), Dick Haus.</div>`}</div>`;
}
function vProveedor(){
  const p=S.prov.find(x=>x.id===S.provSel);if(!p)return `<div class="card empty">Elegí un proveedor desde Proveedores.</div>`;
  const c=ctaProv(p),pv=esProv(p),volver=S.provVolver==="contactos"?["contactos","Contactos"]:["proveedores","Proveedores"];
  if(!pv)return `<div class="row between"><button class="btn sm" data-go="contactos">← Contactos</button><button class="btn sm" id="provEdit">Editar datos</button></div>
  <section class="card" style="display:flex;flex-direction:column;gap:6px"><div class="row between"><h2>${esc(p.nombre)}</h2>${p.tipoContacto==="cliente"?`<span class="pill p-good">Cliente</span>`:""}</div>
    <div class="note">${[p.contacto&&"Contacto: "+p.contacto,p.telefono&&"Tel. "+p.telefono,p.mail,p.cuit&&"CUIT "+p.cuit,p.direccion].filter(Boolean).map(esc).join(" · ")||"Sin datos de contacto"}</div>
    ${p.alias?`<div class="note">Alias / CBU para pagarle: <b>${esc(p.alias)}</b></div>`:""}${p.notas?`<div class="note">${esc(p.notas)}</div>`:""}
    ${contactoBtns(p)}
    <div class="row" style="margin-top:6px"><button class="btn sm pri" id="conAProv">🚚 Pasarlo a Proveedores</button></div></section>
  <section class="card"><h3 style="margin-bottom:8px">Pagos que se le hicieron</h3>
    ${pagosProv(p).length?`<div class="list">${pagosProv(p).sort((a,b)=>(b.fecha||"").localeCompare(a.fecha||"")).map(m=>`<button class="item" data-edit-mov="${esc(m.id)}"><span class="t">${esc(m.detalle||m.categoria||"Pago")}</span><span class="s">${esc(fdate(m.fecha))} · Caja ${esc(m.caja)} · ${esc(obraNombre(m.obra))}</span><span class="m">${fmt(m.monto)}</span></button>`).join("")}</div>`:`<div class="empty">Todavía no hay pagos. Al cargar una salida, elegilo en “¿A quién se le pagó?”.</div>`}</section>`;
  const mov=[...(p.facturas||[]).map(f=>({k:"f",fecha:f.fecha,x:f})),...pagosProv(p).map(m=>({k:"p",fecha:m.fecha,x:m}))].sort((a,b)=>(b.fecha||"").localeCompare(a.fecha||""));
  return `<div class="row between"><button class="btn sm" data-go="${volver[0]}">← ${volver[1]}</button><button class="btn sm" id="provEdit">Editar datos</button></div>
  <section class="card" style="display:flex;flex-direction:column;gap:6px"><div class="row between"><h2>${esc(p.nombre)}</h2>${p.rubro?`<span class="pill p-acc">${esc(p.rubro)}</span>`:""}</div>
    <div class="note">${[p.contacto&&"Contacto: "+p.contacto,p.telefono&&"Tel. "+p.telefono,p.mail,p.cuit&&"CUIT "+p.cuit,p.direccion].filter(Boolean).map(esc).join(" · ")||"Sin datos de contacto"}</div>
    ${p.alias?`<div class="note">Alias / CBU para pagarle: <b>${esc(p.alias)}</b></div>`:""}${p.notas?`<div class="note">${esc(p.notas)}</div>`:""}
    ${contactoBtns(p)}
    <div class="mini" style="margin-top:6px"><div>Facturado<b>${fmt(c.fac)}</b></div><div>Pagado<b>${fmt(c.pag)}</b></div><div>Le debemos<b style="color:${c.saldo>0?"var(--bad)":"var(--good)"}">${fmt(Math.max(0,c.saldo))}</b></div><div>A favor<b>${c.saldo<0?fmt(-c.saldo):"—"}</b></div></div></section>
  <section class="card"><div class="row between" style="margin-bottom:8px"><h3>Cuenta corriente</h3><button class="btn sm pri" id="provFac">+ Factura / deuda</button></div>
    <p class="note" style="margin:0 0 8px">Las facturas que nos hace suman deuda. Los pagos salen de la caja: al cargar una salida elegí este proveedor y se descuenta solo.</p>
    ${mov.length?`<div class="list">${mov.map(r=>r.k==="f"?`<button class="item" data-fac="${esc(r.x.id)}"><span class="t">Factura ${esc(r.x.numero||"")}</span><span class="s">${esc(fdate(r.x.fecha))}${r.x.vence?" · vence "+esc(fdate(r.x.vence)):""}${r.x.obra?" · "+esc(obraNombre(r.x.obra)):""}${r.x.nota?" · "+esc(r.x.nota):""}</span><span class="m" style="color:var(--bad)">+ ${fmt(r.x.monto)}</span></button>`
      :`<button class="item" data-edit-mov="${esc(r.x.id)}"><span class="t">Pago · ${esc(r.x.detalle||r.x.categoria||"")}</span><span class="s">${esc(fdate(r.x.fecha))} · Caja ${esc(r.x.caja)} · ${esc(obraNombre(r.x.obra))}</span><span class="m" style="color:var(--good)">− ${fmt(r.x.monto)}</span></button>`).join("")}</div>`:`<div class="empty">Sin facturas ni pagos cargados.</div>`}</section>
  ${archivosHtml("proveedores/"+p.id,PROV_CATS,"Carpeta del proveedor","de este proveedor")}`;
}
function bindProveedor(){
  const p=S.prov.find(x=>x.id===S.provSel);if(!p)return;
  $("#provEdit").onclick=()=>openProv(p,S.provVolver==="contactos"&&!esProv(p)?false:true);
  const ap=$("#conAProv");if(ap)ap.onclick=async()=>{if(await save("proveedores",p.id,{...provData(p),esProveedor:true}))toast("Ahora también está en Proveedores")};
  const pf=$("#provFac");if(pf)pf.onclick=()=>openFactura(p);
  document.querySelectorAll("[data-fac]").forEach(b=>b.onclick=()=>openFactura(p,(p.facturas||[]).find(f=>f.id===b.dataset.fac)));
  bindArchivos("proveedores/"+p.id,PROV_CATS);
}
const provData=p=>{const {id,_por,...rest}=p;return rest};
function openProv(p,comoProv){
  const e=!!p;p=p||{nombre:"",esProveedor:comoProv!==false};const modoCon=comoProv===false;
  const tipo0=esProv(p)?"proveedor":(p.tipoContacto==="cliente"?"cliente":"otro");
  openSheet(`<form id="fpv" style="display:flex;flex-direction:column;gap:12px">${sheetHead(e?p.nombre:(esProv(p)?"Nuevo proveedor":"Nuevo contacto"))}
    <div class="two"><label class="f">Nombre o razón social<input id="v_nom" value="${esc(p.nombre)}" required></label>
    ${modoCon?"":`<label class="f">Rubro<input id="v_rub" list="dl_rub" value="${esc(p.rubro||"")}" placeholder="Hierro, placas, corralón…"><datalist id="dl_rub">${["Hierro","Placas / paneles","Corralón","Hormigón","Ferretería","Electricidad","Sanitarios","Aberturas","Fletes","Herramientas"].map(x=>`<option value="${x}"></option>`).join("")}</datalist></label>`}
    <label class="f">Persona de contacto<input id="v_con" value="${esc(p.contacto||"")}"></label><label class="f">Teléfono / WhatsApp<input id="v_tel" inputmode="tel" value="${esc(p.telefono||"")}"></label>
    <label class="f">Mail<input id="v_mail" type="email" value="${esc(p.mail||"")}"></label><label class="f">CUIT<input id="v_cuit" value="${esc(p.cuit||"")}"></label>
    <label class="f">Alias o CBU para pagarle<input id="v_alias" value="${esc(p.alias||"")}"></label><label class="f">Dirección<input id="v_dir" value="${esc(p.direccion||"")}"></label></div>
    <label class="f">Notas${modoCon?` <span class="note">(se ve en la lista de contactos)</span>`:""}<textarea id="v_not" placeholder="${modoCon?"Ej: el de las placas del techo":"Ej: entrega en 48 h, cuenta corriente a 30 días"}">${esc(p.notas||"")}</textarea></label>
    ${modoCon?`<div class="f" style="display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:var(--muted)">¿Es cliente o proveedor?<div class="chips" id="v_tipo" style="margin:0">${[["proveedor","🚚 Proveedor"],["cliente","🤝 Cliente"],["otro","Otro"]].map(([k,t])=>`<button type="button" class="chip" data-tipo="${k}" aria-pressed="${tipo0===k}">${t}</button>`).join("")}</div><span class="note" style="font-weight:400;margin:0">Si es proveedor también aparece en Proveedores, con facturas y deuda.</span></div>`
    :`<label class="row" style="font-size:14px;font-weight:600;gap:8px"><input type="checkbox" id="v_esprov" ${esProv(p)?"checked":""}> 🚚 Es proveedor <span class="note" style="font-weight:400">(aparece en Proveedores, con facturas y deuda)</span></label>`}
    ${footBtns(e&&!pagosProv(p).length&&!(p.facturas||[]).length)}</form>`,sh=>{
    wireCommon(sh,"proveedores",p.id);
    let tipo=tipo0;sh.querySelectorAll("[data-tipo]").forEach(b=>b.onclick=()=>{tipo=b.dataset.tipo;sh.querySelectorAll("[data-tipo]").forEach(x=>x.setAttribute("aria-pressed",x===b))});
    $("#fpv").onsubmit=async ev=>{ev.preventDefault();const n=$("#v_nom").value.trim();if(!n)return toast("Falta el nombre");
      const d={...(e?provData(p):{}),nombre:n,rubro:$("#v_rub")?$("#v_rub").value.trim():(p.rubro||""),contacto:$("#v_con").value.trim(),telefono:$("#v_tel").value.trim(),mail:$("#v_mail").value.trim(),cuit:$("#v_cuit").value.trim(),alias:$("#v_alias").value.trim(),direccion:$("#v_dir").value.trim(),notas:$("#v_not").value.trim(),esProveedor:modoCon?tipo==="proveedor":$("#v_esprov").checked,tipoContacto:modoCon?tipo:(p.tipoContacto||""),creado:p.creado};
      if(await save("proveedores",p.id,d)){closeSheet();toast(d.esProveedor?"Proveedor guardado":"Contacto guardado")}};
  });
}
/* ---------- contactos: proveedores + otros contactos (tabla proveedores) + clientes ---------- */
function contactoBtns(p){const t=normTel(p.telefono||"");if(!t)return "";
  return `<div class="row" style="gap:6px;margin-top:4px"><a class="btn sm" style="text-decoration:none;color:inherit" href="tel:${esc(p.telefono.replace(/[^\d+]/g,""))}">📞 Llamar</a><a class="btn sm" style="text-decoration:none;color:inherit" href="https://wa.me/${esc(t)}" target="_blank" rel="noopener">💬 WhatsApp</a></div>`}
function contactosTodos(){
  return [...S.prov.map(p=>({k:esProv(p)?"prov":(p.tipoContacto==="cliente"?"cli":"otro"),ficha:true,id:p.id,nombre:p.nombre||"",rubro:p.rubro||"",nota:(p.notas||"").split("\n")[0],tel:p.telefono||"",per:p.contacto||""})),
    ...cliConfirmados().map(c=>({k:"cli",id:c.id,nombre:c.nombre||"",rubro:"Cliente",tel:c.telefono||"",per:""}))].sort((a,b)=>a.nombre.localeCompare(b.nombre))}
const CON_TIPOS=[["todos","Todos"],["prov","Proveedores"],["otro","Otros contactos"],["cli","Clientes"]];
function vContactos(){
  const f=S.filt.conT||"todos",L=contactosTodos().filter(c=>f==="todos"||c.k===f);
  const tag={prov:`<span class="pill p-acc">Proveedor</span>`,cli:`<span class="pill p-good">Cliente</span>`,otro:""};
  return `<div class="row between"><h2>📇 Contactos</h2><button class="btn pri sm" data-new-con>+ Contacto</button></div>
  <p class="note" style="margin:0 0 8px">Teléfonos de proveedores, clientes y cualquier otro contacto de la empresa. Al cargar un pago podés elegir a quién se le pagó, y si un contacto pasa a ser proveedor lo marcás y aparece en Proveedores.</p>
  <input id="conQ" type="search" placeholder="🔎 Buscar por nombre, nota o teléfono" value="${esc(S.filt.conQ||"")}" style="width:100%;margin-bottom:8px">
  <div class="chips">${CON_TIPOS.map(([k,t])=>`<button class="chip" aria-pressed="${f===k}" data-cont="${k}">${t}</button>`).join("")}</div>
  <div class="list" id="conList">${L.map(c=>`<button class="item" ${c.ficha?`data-con="${esc(c.id)}"`:`data-cli="${esc(c.id)}"`} data-q="${esc(norm([c.nombre,c.rubro,c.nota,c.tel,c.per].join(" ")))}"><span class="t">${esc(c.nombre)}</span><span class="s">${esc([c.nota||(c.k==="prov"?c.rubro:""),c.per,c.tel].filter(Boolean).join(" · ")||"Sin teléfono")}</span><span class="m">${tag[c.k]}</span></button>`).join("")||`<div class="empty">Todavía no hay contactos. Por ejemplo: el de las placas del techo, el de las aberturas.</div>`}</div>`;
}
function bindContactos(V){
  V.querySelectorAll("[data-cont]").forEach(b=>b.onclick=()=>{S.filt.conT=b.dataset.cont;render()});
  V.querySelectorAll("[data-con]").forEach(b=>b.onclick=()=>{S.provSel=b.dataset.con;S.provVolver="contactos";location.hash="proveedor"});
  const q=V.querySelector("#conQ"),f=()=>{const w=norm(q.value).split(/\s+/).filter(Boolean);S.filt.conQ=q.value;V.querySelectorAll("#conList [data-q]").forEach(it=>{it.style.display=w.every(x=>it.dataset.q.includes(x))?"":"none"})};
  if(q){q.oninput=f;f()}
}
function openFactura(p,f){
  const e=!!f;f=f||{fecha:hoy(),numero:"",monto:"",vence:"",obra:"",nota:""};
  openSheet(`<form id="ffa" style="display:flex;flex-direction:column;gap:12px">${sheetHead((e?"Editar factura":"Nueva factura")+" · "+p.nombre)}
    <div class="two"><label class="f">Fecha<input type="date" id="f_fecha" value="${esc(f.fecha)}" required></label><label class="f">N° de factura<input id="f_num" value="${esc(f.numero||"")}"></label>
    <label class="f">Monto $<input id="f_monto" inputmode="decimal" value="${esc(f.monto||"")}" required></label><label class="f">Vence<input type="date" id="f_vence" value="${esc(f.vence||"")}"></label></div>
    <label class="f">Obra (opcional)<select id="f_obra"><option value="">—</option>${obraOpts(f.obra,true)}</select></label>
    <label class="f">Nota<input id="f_nota" value="${esc(f.nota||"")}" placeholder="Ej: 2 tn hierro del 8"></label>
    <div class="row between">${e?`<button class="btn danger" type="button" id="f_del">Borrar</button>`:"<span></span>"}<button class="btn pri" type="submit">Guardar</button></div></form>`,sh=>{
    sh.querySelector("[data-close]").onclick=closeSheet;
    const guardar=async lista=>{if(await save("proveedores",p.id,{...provData(p),facturas:lista})){closeSheet();toast("Cuenta corriente actualizada")}};
    const d=$("#f_del");if(d)d.onclick=()=>{if(!d.dataset.sure){d.dataset.sure=1;d.textContent="Tocá de nuevo para borrar";return}guardar((p.facturas||[]).filter(x=>x.id!==f.id))};
    $("#ffa").onsubmit=ev=>{ev.preventDefault();const monto=num($("#f_monto").value);if(!monto)return toast("Falta el monto");
      const nf={id:f.id||("f"+Date.now().toString(36)),fecha:$("#f_fecha").value,numero:$("#f_num").value.trim(),monto,vence:$("#f_vence").value,obra:$("#f_obra").value,nota:$("#f_nota").value.trim()};
      guardar(e?(p.facturas||[]).map(x=>x.id===f.id?nf:x):[...(p.facturas||[]),nf])};
  });
}

/* ---------- seguridad: cierre de sesión por inactividad ---------- */
const INACTIVIDAD_MIN=120;
let ultimaActividad=Date.now();
["click","keydown","touchstart","scroll"].forEach(ev=>addEventListener(ev,()=>{ultimaActividad=Date.now()},{passive:true}));
setInterval(async()=>{if(S.auth==="in"&&Date.now()-ultimaActividad>INACTIVIDAD_MIN*60000){await sb.auth.signOut();location.hash="";location.reload()}},60000);

/* ---------- copia de seguridad (solo administración) ---------- */
async function copiaSeguridad(){if(!soloTami())return;
  if(!isAdmin())return;
  const out={app:"Sinner Construcciones",fecha:new Date().toISOString(),tablas:{}};
  if(_busyOn)return;busy("Armando la copia de seguridad…");
  try{for(const t of Object.keys(TABLAS)){busyMsg("Descargando "+t+"…");let all=[];for(let from=0;;from+=1000){const {data,error}=await sb.from(t).select("id,data,creado_por,actualizado").range(from,from+999);if(error){if(from===0&&(t==="cierres"||t==="agenda"||t==="stock"||t==="informes")){all=null;break}throw error}all=all.concat(data);if(data.length<1000)break}out.tablas[t]=all}
    const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(out)],{type:"application/json"}));a.download=`sinner_copia_${hoy()}.json`;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1000);
    busyEnd(true,"Copia descargada");toast("Copia descargada. Guardala en un lugar privado.");
  }catch(e){busyEnd(false,"No se pudo armar la copia");toast("No se pudo armar la copia")}
}

/* ---------- conexión a Supabase ---------- */
const TABLAS={movimientos:"movs",cierres:"cierres",obras:"obras",jornales:"jorn",bitacora:"bit",presupuestos:"pres",inventario:"inv",empleados:"emp",sueldos:"liqs",clientes:"cli",proveedores:"prov",agenda:"agenda",stock:"stock",informes:"infs",config:null};
function mapErr(e){const m=(e&&e.message||"")+"";return {code:(e&&e.code==="42501")||/row-level security|permission/i.test(m)?"invalid_argument":"unavailable",message:m}}
async function cargarTabla(t){
  let all=[];for(let from=0;;from+=1000){const {data,error}=await sb.from(t).select("id,data,creado_por"+(t==="movimientos"?",actualizado":"")).range(from,from+999);
    if(error&&t==="cierres"){S.cierres=[];S.sinCierres=true;return}
    if(error&&t==="agenda"){S.agenda=[];S.sinAgenda=true;return}
    if(error&&t==="informes"){S.infs=[];return}  /* sin la tabla los informes se arman igual, sin la marca de lo cargado después */
    if(error&&t==="stock"){S.stock=[];S.sinStock=true;return}  /* la tabla todavía no existe: la app sigue andando */
    if(error)throw error;all=all.concat(data);if(data.length<1000)break}
  if(t==="config"){const pr=all.find(r=>r.id==="proyeccion");S.proy=pr?pr.data:null;const g=all.find(r=>r.id==="general");if(g){const d=g.data;(d.cajasExtra||[]).forEach(c=>{if(c&&!CAJAS.includes(c))CAJAS.push(c)});S.cfg={...DEF_CFG,...d,precios:{...DEF_CFG.precios,...(d.precios||{})},rend:{...DEF_CFG.rend,...(d.rend||{})}};if(S.blue)S.cfg.cotizacion=S.blue.venta}
    const im=all.find(r=>r.id==="importacion");S.imp=im?im.data:null;
    const li=all.find(r=>r.id==="lista");S.lista=li&&Array.isArray(li.data.items)?li.data.items:null}
  else S[TABLAS[t]]=all.map(r=>({...r.data,id:r.id,_por:r.creado_por}));
  if(t==="movimientos")S.movAct=new Map(all.map(r=>[r.id,r.actualizado||""]));  /* hora real de carga, aparte para que no se guarde dentro del movimiento */
  if(t==="obras")S.obras.forEach(o=>{if(typeof o.nombre!=="string"||!o.nombre.trim())o.nombre=o.id;if(!o.estado)o.estado="En curso"});  /* una obra sin nombre no traba la app */
  if(t==="presupuestos"){S.presMS=S.pres.filter(p=>p.unidad==="suelo");S.pres=S.pres.filter(p=>p.unidad!=="suelo")}
  if(t==="sueldos"){S.liqsPend=S.liqs.filter(l=>String(l.id).startsWith("pend-"));S.liqs=S.liqs.filter(l=>!String(l.id).startsWith("pend-"))}
}
async function cargarTodo(){await Promise.all([...Object.keys(TABLAS).map(t=>cargarTabla(t)),isEnc()?null:cargarPerfiles()])}
function safeRender(){if($("#sheetBg").classList.contains("open"))render.dirty=true;else render()}
function hacerDb(){
  return {collection:c=>({doc:id=>{id=id||(crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2));
      return {id,
        set:async d=>{const {error}=await sb.from(c).upsert({id,data:d,actualizado:new Date().toISOString()});if(error)throw mapErr(error);await cargarTabla(c);safeRender()},
        delete:async()=>{const {error}=await sb.from(c).delete().eq("id",id);if(error)throw mapErr(error);await cargarTabla(c);safeRender()}}}}),
    doc(p){const [c,id]=p.split("/");return this.collection(c).doc(id)}};
}
let iniciado=false;
async function iniciar(session,force){
  if(!session){S.auth="out";S.rol=null;render();return}
  if(iniciado&&!force)return;
  S.uid=session.user.id;
  const {data:perfil,error}=await sb.from("perfiles").select("*").eq("id",S.uid).maybeSingle();
  S.perfil=perfil||{email:session.user.email};
  if(error||!perfil||perfil.rol==="pendiente"){S.auth="pending";render();return}
  S.rol=perfil.rol;S.owner=perfil.rol==="admin";db=hacerDb();
  try{await cargarTodo()}catch(e){S.err="No se pudieron traer los datos. Revisá la conexión.";db=null}
  actualizarBlue();actualizarClima();if(!S.blueTimer)S.blueTimer=setInterval(()=>{actualizarBlue();actualizarClima()},30*60*1000);
  iniciado=true;S.auth="in";render();
  let pend=new Set(),tm=null;
  sb.channel("cambios").on("postgres_changes",{event:"*",schema:"public"},p=>{if(!(p.table in TABLAS))return;pend.add(p.table);clearTimeout(tm);
    tm=setTimeout(async()=>{const ts=[...pend];pend.clear();for(const t of ts){try{await cargarTabla(t)}catch(e){}}safeRender();if(ts.includes("movimientos"))cartelAdmin()},400)}).subscribe();
  iniciarNovedades();
  if(!cartelAdmin(cartelAvisos))cartelAvisos();
}
render();
if(configurado()){
  sb=supabase.createClient(SUPABASE_URL,SUPABASE_KEY);
  sb.auth.onAuthStateChange((ev,session)=>{
    if(ev==="PASSWORD_RECOVERY"){S.auth="recovery";render();return}
    if(ev==="SIGNED_OUT"){S.auth="out";render();return}
    if(S.auth==="recovery")return;
    setTimeout(()=>iniciar(session),0);
  });
}
// re-render pendiente al cerrar la hoja
new MutationObserver(()=>{if(!$("#sheetBg").classList.contains("open")&&render.dirty){render.dirty=false;render()}}).observe($("#sheetBg"),{attributes:true,attributeFilter:["class"]});

/* ---------- ojito para ver la contraseña ---------- */
function ponerOjitos(root){
  (root||document).querySelectorAll('input[type="password"]:not([data-ojo])').forEach(inp=>{
    inp.dataset.ojo="1";
    const w=document.createElement("span");w.style.cssText="position:relative;display:block";
    inp.parentNode.insertBefore(w,inp);w.appendChild(inp);inp.style.paddingRight="48px";inp.style.width="100%";inp.style.boxSizing="border-box";
    const b=document.createElement("button");b.type="button";b.setAttribute("aria-label","Mostrar contraseña");
    b.style.cssText="position:absolute;right:6px;top:50%;transform:translateY(-50%);border:0;background:transparent;cursor:pointer;padding:6px;line-height:0;color:var(--muted)";
    const ojo='<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
    const tachado='<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7c2 0 3.8.7 5.2 1.6M22 12s-3.5 7-10 7c-2 0-3.8-.7-5.2-1.6"/><path d="M3 3l18 18"/></svg>';
    b.innerHTML=ojo;
    b.onclick=()=>{const ver=inp.type==="password";inp.type=ver?"text":"password";b.innerHTML=ver?tachado:ojo;b.setAttribute("aria-label",ver?"Ocultar contraseña":"Mostrar contraseña");inp.focus()};
    w.appendChild(b);
  });
}
ponerOjitos();
new MutationObserver(()=>ponerOjitos()).observe(document.body,{childList:true,subtree:true});

document.addEventListener("click",ev=>{const b=ev.target.closest&&ev.target.closest("[data-adm]");if(!b)return;
  const k=b.dataset.adm;
  if(k==="pagorem")openMov(null,{tipo:"egreso",conRemito:true});else if(k==="users")openUsers();else if(k==="newenc")openNuevoEnc({alTerminar:()=>{location.hash="encargados";cargarPerfiles(true)}});else if(k==="newobra")openObra();
  else if(k==="newcli")openCliente();else if(k==="newprov")openProv(null,true);else if(k==="newherr")openInv();
  else if(k==="backup")copiaSeguridad();else if(k==="pack")runPack();else if(k==="files")runArchivosObras();else openCfg()});


/* ---------- recibos digitales (no válidos como factura) ---------- */
function numLetras(n){n=Math.floor(Math.abs(n));if(n===0)return "cero";
  const U=["","uno","dos","tres","cuatro","cinco","seis","siete","ocho","nueve","diez","once","doce","trece","catorce","quince","dieciséis","diecisiete","dieciocho","diecinueve","veinte","veintiuno","veintidós","veintitrés","veinticuatro","veinticinco","veintiséis","veintisiete","veintiocho","veintinueve"];
  const D=["","","","treinta","cuarenta","cincuenta","sesenta","setenta","ochenta","noventa"];
  const C=["","ciento","doscientos","trescientos","cuatrocientos","quinientos","seiscientos","setecientos","ochocientos","novecientos"];
  const cien=x=>{if(x===0)return "";if(x===100)return "cien";const c=Math.floor(x/100),r=x%100;let t=C[c];
    if(r){t+=(t?" ":"")+(r<30?U[r]:D[Math.floor(r/10)]+(r%10?" y "+U[r%10]:""))}return t};
  const mil=x=>{const m=Math.floor(x/1000),r=x%1000;let t=m?(m===1?"mil":cien(m).replace(/veintiuno$/,"veintiún").replace(/uno$/,"un")+" mil"):"";if(r)t+=(t?" ":"")+cien(r);return t};
  const mm=Math.floor(n/1e6),r=n%1e6;let t=mm?(mm===1?"un millón":mil(mm).replace(/veintiuno$/,"veintiún").replace(/uno$/,"un")+" millones"):"";if(r)t+=(t?" ":"")+mil(r);return t}
async function emitirRecibo(m){
  let nro=m.reciboNro;
  if(!nro){nro=Math.max(0,...S.movs.map(x=>+x.reciboNro||0),+(S.cfg.ultimoRecibo||0))+1;
    const {id,_por,...rest}=m;try{await db.collection("movimientos").doc(id).set({...rest,reciboNro:nro});m.reciboNro=nro}catch(e){return toast("No se pudo numerar el recibo")}}
  const o=S.obras.find(x=>x.id===m.obra),cli=(o&&(o.cliente||(S.cli.find(c=>c.id===o.clienteId)||{}).nombre))||"";
  const ent=Math.floor(+m.monto||0),cts=Math.round(((+m.monto||0)-ent)*100);
  const logo=(document.querySelector("img.logo")||{}).src||"";
  const forma=/efectivo/i.test(m.detalle||"")?"Efectivo":/transf/i.test(m.detalle||"")?"Transferencia":"";
  openSheet(`<div style="display:flex;flex-direction:column;gap:12px">${sheetHead("Recibo N° "+String(nro).padStart(4,"0"))}
    <div class="two"><label class="f">Recibí de<input id="r_cli" value="${esc(cli)}"></label><label class="f">Forma de pago<input id="r_for" value="${esc(forma)}" placeholder="Efectivo / Transferencia"></label></div>
    <label class="f">En concepto de<input id="r_con" value="${esc((m.detalle||"")+(o?" – Obra "+o.nombre:""))}"></label>
    <div id="recibo" style="background:#fff;color:#111;border:1px solid #ccc;border-radius:10px;padding:18px;font-size:14px"></div>
    <div class="row"><button class="btn pri" id="r_print">Imprimir / Guardar PDF</button><button class="btn" id="r_copy">Copiar texto</button></div>
    <p class="note" style="margin:0">En el celu: “Imprimir” → “Guardar como PDF” o compartir por WhatsApp. El número queda guardado en el movimiento: si lo volvés a abrir, es el mismo recibo.</p></div>`,sh=>{
    sh.querySelector("[data-close]").onclick=closeSheet;
    const pintar=()=>{const cliV=$("#r_cli").value,con=$("#r_con").value,fo=$("#r_for").value;
      $("#recibo").innerHTML=`<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;border-bottom:2px solid #c9a227;padding-bottom:10px">
        ${logo?`<img src="${logo}" alt="Sinner Construcciones" style="height:54px">`:"<b>Sinner Construcciones</b>"}
        <div style="text-align:right"><div style="font-size:20px;font-weight:800">RECIBO</div><div>N° ${String(nro).padStart(4,"0")}</div><div>Fecha: ${esc(fdate(m.fecha))}</div></div></div>
        <p style="margin:14px 0 6px">Recibí de <b>${esc(cliV||"____________________")}</b></p>
        <p style="margin:6px 0">la suma de <b>pesos ${esc(numLetras(ent))}${cts?" con "+cts+"/100":""}</b> (${fmt(m.monto)})${m.usd?`, equivalente a US$ ${(+m.usd).toLocaleString("es-AR",{maximumFractionDigits:2})}${m.cotizacion?" (cotización $"+(+m.cotizacion).toLocaleString("es-AR")+")":""}`:""}</p>
        <p style="margin:6px 0">en concepto de <b>${esc(con)}</b>.</p>
        ${fo?`<p style="margin:6px 0">Forma de pago: ${esc(fo)}</p>`:""}
        <div style="display:flex;justify-content:flex-end;margin-top:38px"><div style="border-top:1px solid #111;width:220px;text-align:center;padding-top:4px;font-size:12px">Firma y aclaración<br>Sinner Construcciones</div></div>
        <p style="margin:18px 0 0;font-size:11px;color:#555;text-align:center">Documento no válido como factura.</p>`};
    ["r_cli","r_con","r_for"].forEach(i=>$("#"+i).oninput=pintar);pintar();
    $("#r_print").onclick=()=>{const w=document.createElement("div");w.id="printArea";w.innerHTML=$("#recibo").innerHTML;imprimirArea(w)};
    $("#r_copy").onclick=()=>{navigator.clipboard.writeText(`RECIBO N° ${String(nro).padStart(4,"0")} – Sinner Construcciones\nFecha: ${fdate(m.fecha)}\nRecibí de ${$("#r_cli").value} la suma de pesos ${numLetras(ent)} (${fmt(m.monto)})${m.usd?` – US$ ${m.usd}`:""}\nEn concepto de: ${$("#r_con").value}\n${$("#r_for").value?"Forma de pago: "+$("#r_for").value+"\n":""}Documento no válido como factura.`).then(()=>toast("Copiado"))};
  });
}


/* ---------- remito / comprobante de pago: se genera desde el mismo gasto, sin doble carga ---------- */
const proxRemito=()=>Math.max(0,...S.movs.flatMap(x=>[+x.remitoNro||0,...(x.remitosAnt||[]).map(Number)]))+1;
async function emitirRemito(m,recien){
  let nro=m.remitoNro;
  if(!nro){nro=proxRemito();
    const {id,_por,...rest}=m;try{await db.collection("movimientos").doc(id).set({...rest,remitoNro:nro});m.remitoNro=nro}catch(e){return toast("No se pudo numerar el remito")}}
  const prov=(S.prov.find(p=>p.id===m.proveedorId)||{}).nombre||"";
  const logo=(document.querySelector("img.logo")||{}).src||"";
  const N=String(nro).padStart(4,"0"),ant=(m.remitosAnt||[]).length?String(m.remitosAnt[m.remitosAnt.length-1]).padStart(4,"0"):"";
  const ent=Math.floor(+m.monto||0),cts=Math.round(((+m.monto||0)-ent)*100);
  openSheet(`<div style="display:flex;flex-direction:column;gap:12px">${sheetHead("Remito de pago N° "+N)}
    ${recien?`<div class="banner">✅ El gasto ya quedó cargado en la caja <b>${esc(m.caja)}</b>. Este remito es el comprobante para que firme quien cobra.</div>`:""}
    <div class="two"><label class="f">Pagado a<input id="rm_a" value="${esc(m.remitoA||prov)}" placeholder="Nombre de quien cobra"></label><label class="f">DNI / CUIT<input id="rm_doc" value="${esc(m.remitoDoc||"")}"></label></div>
    <label class="f">Forma de pago<input id="rm_for" value="${esc(m.remitoForma||(/transf/i.test(m.detalle||"")?"Transferencia":"Efectivo"))}"></label>
    <label class="f">Detalle (una línea por ítem: cantidad y descripción)<textarea id="rm_it" rows="3" placeholder="Ej: 10 bolsas de cemento">${esc(m.remitoItems||"")}</textarea></label>
    <div id="remito" style="background:#fff;color:#111;border:1px solid #ccc;border-radius:10px;padding:18px;font-size:14px"></div>
    <div class="row"><button class="btn pri" id="rm_print">Imprimir / Guardar PDF</button><button class="btn" id="rm_save">Guardar datos del remito</button></div>
    ${isAdmin()?`<div class="row"><button class="btn" type="button" id="rm_edit">✏️ Modificar monto, fecha, obra o concepto</button><button class="btn" type="button" id="rm_new">+ Remito nuevo de otro pago</button><button class="btn" type="button" id="rm_re">🔄 Rehacer con otro número</button></div>`:""}
    <p class="note" style="margin:0">El monto, la fecha, la obra y la caja salen del gasto: si los modificás, se corrige también el gasto en la caja y el remito mantiene su número.</p></div>`,sh=>{
    sh.querySelector("[data-close]").onclick=closeSheet;
    const pintar=()=>{const it=$("#rm_it").value.split("\n").map(x=>x.trim()).filter(Boolean);
      $("#remito").innerHTML=`<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;border-bottom:2px solid #c9a227;padding-bottom:10px">
        ${logo?`<img src="${logo}" alt="Sinner Construcciones" style="height:54px">`:"<b>Sinner Construcciones</b>"}
        <div style="text-align:right"><div style="font-size:18px;font-weight:800">REMITO DE PAGO</div><div>N° ${N}</div><div>Fecha: ${esc(fdate(m.fecha))}</div>${ant?`<div style="font-size:12px;color:#555">Reemplaza al N° ${ant}</div>`:""}</div></div>
        <table style="width:100%;margin:12px 0;border-collapse:collapse;font-size:13px">
          <tr><td style="padding:3px 0;color:#555;width:38%">Pagado a</td><td><b>${esc($("#rm_a").value||"____________________")}</b>${$("#rm_doc").value?" · "+esc($("#rm_doc").value):""}</td></tr>
          ${m.obra==="_empresa"?"":`<tr><td style="padding:3px 0;color:#555">Obra</td><td>${esc(obraNombre(m.obra))}</td></tr>`}
          <tr><td style="padding:3px 0;color:#555">Concepto</td><td>${esc(m.detalle||m.categoria||"")}</td></tr>
          <tr><td style="padding:3px 0;color:#555">Categoría</td><td>${esc(m.categoria||"")}</td></tr>
          <tr><td style="padding:3px 0;color:#555">Pagado desde</td><td>Caja ${esc(m.caja)} · ${esc($("#rm_for").value)}</td></tr></table>
        ${it.length?`<table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:10px"><thead><tr><th style="text-align:left;border-bottom:1px solid #999;padding:4px 0">Detalle</th></tr></thead><tbody>${it.map(x=>`<tr><td style="border-bottom:1px solid #eee;padding:4px 0">${esc(x)}</td></tr>`).join("")}</tbody></table>`:""}
        <p style="margin:8px 0;font-size:15px">Importe: <b>${fmt(m.monto)}</b></p>
        <p style="margin:0 0 6px;font-size:12px;color:#333">Son pesos ${esc(numLetras(ent))}${cts?" con "+cts+"/100":""}.</p>
        <div style="display:flex;justify-content:space-between;gap:20px;margin-top:40px;font-size:12px">
          <div style="border-top:1px solid #111;flex:1;text-align:center;padding-top:4px">Recibí conforme<br>Firma, aclaración y DNI</div>
          <div style="border-top:1px solid #111;flex:1;text-align:center;padding-top:4px">Entregó<br>Sinner Construcciones</div></div>
        <p style="margin:18px 0 0;font-size:11px;color:#555;text-align:center">Documento no válido como factura.</p>`};
    ["rm_a","rm_doc","rm_for","rm_it"].forEach(i=>$("#"+i).oninput=pintar);pintar();
    const guardar=async()=>{const {id,_por,...rest}=m;const add={remitoA:$("#rm_a").value.trim(),remitoDoc:$("#rm_doc").value.trim(),remitoForma:$("#rm_for").value.trim(),remitoItems:$("#rm_it").value.trim()};
      try{await db.collection("movimientos").doc(id).set({...rest,...add});Object.assign(m,add);return true}catch(e){toast(errMsg(e));return false}};
    $("#rm_save").onclick=async()=>{if(await guardar())toast("Remito guardado")};
    if($("#rm_edit"))$("#rm_edit").onclick=async()=>{if(await guardar())openMov(m,{volverRemito:true})};
    if($("#rm_new"))$("#rm_new").onclick=async()=>{if(await guardar())openMov(null,{tipo:"egreso",conRemito:true})};
    /* mismo pago, número nuevo: no toca el gasto y deja anotado el número anterior */
    if($("#rm_re"))$("#rm_re").onclick=async()=>{const nuevo=proxRemito();
      if(!confirm(`El remito N° ${N} pasa a ser el N° ${String(nuevo).padStart(4,"0")}. El gasto no se carga de nuevo. ¿Seguimos?`))return;
      const prev={remitoNro:m.remitoNro,remitosAnt:m.remitosAnt};
      Object.assign(m,{remitoNro:nuevo,remitosAnt:[...(m.remitosAnt||[]),nro]});
      if(await guardar())emitirRemito(m);else Object.assign(m,prev)};
    $("#rm_print").onclick=()=>{const w=document.createElement("div");w.id="printArea";w.innerHTML=$("#remito").innerHTML;imprimirArea(w);guardar()};
  });
}


/* ---------- dólar blue automático (DolarApi.com, mismos datos públicos que usan los portales) ---------- */
async function actualizarBlue(){
  try{
    const r=await fetch("https://dolarapi.com/v1/dolares/blue",{cache:"no-store"});if(!r.ok)return;
    const j=await r.json();const v=+j.venta,c=+j.compra;if(!(v>0))return;
    const f=j.fechaActualizacion?new Date(j.fechaActualizacion):new Date();
    S.blue={venta:v,compra:c,hora:f.toLocaleString("es-AR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})};
    const antes=num(S.cfg.cotizacion);S.cfg.cotizacion=v;
    if(isAdmin()&&db&&Math.abs(antes-v)>=1){try{const {id,_por,...rest}=S.cfg;await db.collection("config").doc("general").set({...rest,cotizacion:v,cotizacionFecha:new Date().toISOString()})}catch(e){}}
    pintarHoy();render();
  }catch(e){/* sin internet o la página no responde: queda el último valor guardado */}
}
/* clima de la zona (Open-Meteo, gratis y sin clave) */
const ZONA={nombre:"Villa General Belgrano",lat:-31.98,lon:-64.56};
function dondeEstoy(){return new Promise(res=>{
  if(!navigator.geolocation)return res(null);
  navigator.geolocation.getCurrentPosition(p=>res({lat:+p.coords.latitude.toFixed(2),lon:+p.coords.longitude.toFixed(2)}),()=>res(null),{enableHighAccuracy:false,timeout:8000,maximumAge:30*60*1000})})}
async function actualizarClima(){
  try{const pos=await dondeEstoy();const z=pos||ZONA;S.climaAca=!!pos;
    const r=await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${z.lat}&longitude=${z.lon}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=1&timezone=America%2FArgentina%2FCordoba`,{cache:"no-store"});
    if(!r.ok)return;const j=await r.json();
    S.clima={t:Math.round(j.current.temperature_2m),code:j.current.weather_code,max:Math.round(j.daily.temperature_2m_max[0]),min:Math.round(j.daily.temperature_2m_min[0]),lluvia:j.daily.precipitation_probability_max[0]};
    pintarHoy();
  }catch(e){}
}
function climaIcono(c){if(c===0)return "☀️";if(c<=2)return "🌤️";if(c===3)return "☁️";if(c<=48)return "🌫️";if(c<=67||(c>=80&&c<=82))return "🌧️";if(c<=77||c===85||c===86)return "🌨️";if(c>=95)return "⛈️";return "🌥️"}
function pintarHoy(){const el=document.getElementById("hoyBar");if(!el)return;
  if(S.auth!=="in"||(!S.blue&&!S.clima)){el.classList.remove("on");el.innerHTML="";return}
  const b=S.blue,c=S.clima;
  el.innerHTML=(b&&!isEnc()?`<span class="pz"><span class="k">Blue</span> <span>Compra <span class="v">${fmt(b.compra)}</span></span> · <span>Venta <span class="v">${fmt(b.venta)}</span></span></span>`:"")+
    (c?`<span class="pz" title="${S.climaAca?"Donde estás ahora":esc(ZONA.nombre)} · hoy ${c.min}° / ${c.max}°${c.lluvia!=null?" · lluvia "+c.lluvia+"%":""}">${S.climaAca?'<span aria-hidden="true" style="font-size:11px">📍</span>':""}<span aria-hidden="true">${climaIcono(c.code)}</span> <span class="v">${c.t}°</span> <span style="opacity:.75;font-weight:500">${c.min}°/${c.max}°${c.lluvia>=40?" · 💧"+c.lluvia+"%":""}</span></span>`:"");
  el.classList.add("on")}


/* ---------- menú lateral (☰) ---------- */
function menuItems(){
  if(esBit())return [["",[["bitacora","📒","Bitácora"],["agenda","📅","Agenda y avisos"]]]];
  const enc=isEnc();
  if(enc)return [["General",[["portada","🏠","Inicio"],["inicio","📋","Mi día"],["caja","💵","Gastos y mi caja"],["cierre","🔒","Cierre de caja"],["jornales","👷","Jornales"],["bitacora","📒","Bitácora"],["stock","📦","Stock de materiales"],["agenda","📅","Agenda"],...(puedeSue()?[["planilla","🧾","Planilla de sueldos"]]:[]),...(puedePos()?[["posibles","🌱","Posibles clientes"]]:[]),...(puedePres()?[["presupuestos","📐","Presupuestos"]]:[])]]];
  const un=unidadActual();
  if(un==="suelo")return [["",[["ms","🚜","Presupuestos y trabajos"],["posibles","🌱","Posibles clientes"],["msd","👷","Dueños de máquinas"],["agenda","📅","Agenda"],["general","📊","Vista general"],["sec-admin","⚙️","Administración"]]]];
  if(un==="inmo"||un==="mkt")return [["",[["pronto","🕒","En preparación"],["agenda","📅","Agenda"],["general","📊","Vista general"],["sec-admin","⚙️","Administración"]]]];
  return [["",[["sec-inicio","🏠","Inicio"],["informes","📊","Informes"],["agenda","📅","Agenda"],["contactos","📇","Contactos"],["sec-dinero","💵","Dinero"],["planilla","🧾","Planilla de sueldos"],["sec-obras","🏗️","Obras"],["sec-personal","👥","Personal"],["sec-empresa","🏢","Empresa"],["sec-admin","⚙️","Administración"],["archivos","📁","Archivos"],["general","📊","Vista general"]]]];
}
const SECC={
  inicio:["🏠","Inicio",[["portada","🏠","Pantalla de inicio","Lo del día y accesos rápidos"],["inicio","📊","Resumen del mes","Ingresos, gastos y obras"],["buscar","🔎","Buscar","Cualquier movimiento o dato"]]],
  dinero:["💵","Dinero",[["caja","💵","Cajas y movimientos","Saldos de cada caja"],["cierre","🔒","Apertura y cierre","Cierre diario de cajas"],["usd","💲","Dólares y cambios","Pases y cambios"],["tarjetas","💳","Tarjetas de crédito","Compras y cuotas"],["proyeccion","📈","Proyección de pagos","Qué hay que pagar cada semana"],["fede","👤","Caja de Federico","Ingresos y gastos personales"]],[["pagorem","📄","Pago con remito"]]],
  obras:["🏗️","Obras",[["obras","🏗️","Obras","Cobros, pagos, extras y archivos"],["bitacora","📒","Bitácora","Días trabajados y fotos"],["jornales","👷","Jornales","Personas por obra y día"],["presupuestos","📐","Precios y presupuestos","Lista de precios y calculadora"],["posibles","🌱","Posibles clientes","Contactos, presupuestos y carpetas"],["stock","📦","Stock de materiales","Por obra y galpón"],["seguridad","🦺","EPP y otras cosas en obra","Cascos, chalecos y lo que dejamos en cada obra"]],[["newobra","🏗️","Obra"]]],
  personal:["👥","Personal",[["planilla","🧾","Planilla de sueldos","Días, adelantos y botón Pagar"],["sueldos","🧾","Sueldos","Planillas y pagos"],["jornales","👷","Jornales","Personas por obra y día"],["encargados","🦺","Encargados","Accesos y obras a cargo"],["sueldos|emp","🪪","Empleados","Fichas, jornal y sueldo fijo"]],[["newenc","🦺","Encargado"]]],
  empresa:["🏢","Empresa",[["empresa","🏢","Gastos, herramientas y vehículos","Galpón y gastos generales"],["fijos","📌","Gastos fijos","Alquiler, seguros, impuestos y más"],["clientes","🤝","Clientes","Fichas y legajos"],["proveedores","🚚","Proveedores","Compras, facturas y deuda"],["contactos","📇","Contactos","Teléfonos de proveedores, clientes y otros"]],[["newcli","🤝","Cliente"],["newprov","🚚","Proveedor"],["newherr","🛠️","Herramienta"]]],
  admin:["⚙️","Administración",[["@users","👥","Usuarios y contraseñas","Crear, cambiar y compartir accesos"],["@cfg","⚙️","Ajustes","Precios, jornal y saldos"],["@pack","📥","Importar datos","Archivos .json"],["@files","🗂️","Importar archivos de obras","Contratos, planos y más, en un solo paquete"],["@backup","💾","Copia de seguridad","Descargar todo"],["@link","🔗","Link de la app","Compartir por WhatsApp o copiar"]]]};
function seccionDe(v){if(v==="portada"||v==="agenda"||v==="contactos"||v==="informes")return null;for(const [k,[, ,L]] of Object.entries(SECC))if(L.some(x=>x[0].split("|")[0]===v))return k;return null}
function vSeccion(k){let [ic,t,L,N]=SECC[k];if(k==="admin"&&!esCreadora())L=L.filter(x=>x[0]==="@link");if(k==="personal"&&!esCreadora())N=(N||[]).filter(x=>x[0]!=="newenc");
  return `<h2>${ic} ${esc(t)}</h2>
  <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px">${L.map(([v,i,tt,sub])=>`<button class="card" data-secgo="${esc(v)}" style="text-align:left;cursor:pointer;margin:0;display:flex;flex-direction:column;gap:4px"><span style="font-size:24px">${i}</span><b>${esc(tt)}</b><span class="note" style="margin:0">${esc(sub)}</span></button>`).join("")}</div>
  ${N&&N.length?`<div class="row" style="gap:6px;flex-wrap:wrap;margin-top:12px">${N.map(([a,i,tt])=>`<button class="btn pri sm" type="button" data-adm="${a}">+ ${esc(tt)}</button>`).join("")}</div>`:""}`}
function bindSeccion(V){V.querySelectorAll("[data-secgo]").forEach(b=>b.onclick=()=>{const g=b.dataset.secgo;
  if(g.startsWith("@")){if(g==="@link")return compartirLink();const x=document.createElement("button");x.dataset.adm=g.slice(1);x.style.display="none";document.body.appendChild(x);x.click();x.remove();return}
  const [v,sub]=g.split("|");if(v==="sueldos")S.filt.sue=sub||"liq";S.secVolver=cur();location.hash=v})}
function compartirLink(){const url=location.origin+location.pathname;const txt="App de Sinner Construcciones: "+url;
  openSheet(`<div style="display:flex;flex-direction:column;gap:10px">${sheetHead("🔗 Link de la app")}
    <div class="card" style="margin:0;background:var(--soft);word-break:break-all"><b>${esc(url)}</b></div>
    <button class="btn pri" id="lk_wa">📲 Mandar por WhatsApp</button>
    <div class="row" style="gap:6px">${navigator.share?`<button class="btn sm" id="lk_sh">Compartir…</button>`:""}<button class="btn sm" id="lk_cp">Copiar link</button></div>
    <p class="note" style="margin:0">Para crear un usuario con su contraseña y mandarle la invitación completa, usá “Usuarios y contraseñas”.</p></div>`,sh=>{
    sh.querySelector("[data-close]").onclick=closeSheet;
    $("#lk_wa").onclick=()=>abrirWa(txt+"\n\nEntrá con el usuario y la contraseña que te pasé. Para tenerla como app: abrí el link → en iPhone Compartir → \"Agregar a inicio\"; en Android menú ⋮ → \"Agregar a pantalla de inicio\".","");
    $("#lk_cp").onclick=()=>copiarTxt(url);
    const shb=$("#lk_sh");if(shb)shb.onclick=()=>navigator.share({title:"Sinner Construcciones",text:"App de Sinner Construcciones",url}).catch(()=>{})})}
/* ---------- buscador arriba del menú (29/12): busca en toda la app mientras se escribe ---------- */
function menuBuscar(q){const W=norm(q).split(/\s+/).filter(Boolean),G=[];if(!W.length)return "";
  const ok=P=>{const t=norm(P.filter(x=>x!=null).join(" "));return W.every(w=>t.includes(w)||t.replace(/\./g,"").includes(w.replace(/[.$]/g,"")||w))};
  const fila=(at,ic,t,sub,m)=>`<button type="button" class="mqR" ${at}><span class="ic" aria-hidden="true">${ic}</span><span class="n"><b>${esc(t)}</b>${sub?`<small>${esc(sub)}</small>`:""}</span>${m?`<span class="m">${m}</span>`:""}</button>`;
  const add=(t,L,n,f)=>{if(L.length)G.push(`<div class="grp">${t}${L.length>n?` (${L.length})`:""}</div>`+L.slice(0,n).map(f).join(""))};
  const porF=(a,b)=>(b.fecha||"").localeCompare(a.fecha||"")||(b.creado||0)-(a.creado||0),vis=new Set(),sec=[];
  for(const [k,ic,t] of menuItems().flatMap(g=>g[1])){if(k.startsWith("sec-"))continue;vis.add(k);if(ok([t]))sec.push([k,ic,t])}
  if(unidadActual()==="cons")for(const [,,L] of Object.values(SECC))for(const [k,ic,t,sub] of L){if(vis.has(k)||(k[0]==="@"&&k!=="@link"&&!esCreadora()))continue;vis.add(k);if(ok([t,sub]))sec.push([k,ic,t])}
  const ob=[];for(const o of sortObras(S.obras.filter(o=>!o.id.startsWith("_")))){
    if(ok([o.nombre,o.cliente,o.encargado,"obra",...(o.adicionales||[]).map(a=>"extra "+a.concepto),...tercDe(o).map(tercNom)]))ob.push([o,"resumen",""]);
    else for(const [k,,t] of tabsObra(o))if(ok([o.nombre,t])&&!W.every(w=>norm(t).includes(w)))ob.push([o,k,t])}
  add("Obras",ob,6,([o,k,t])=>fila(`data-mqobra="${esc(o.id)}" data-tab="${k}"`,"🏗️",o.nombre+(t?" · "+t:""),[o.encargado,o.estado&&o.estado!=="En curso"?o.estado:""].filter(Boolean).join(" · ")));
  add("Secciones",sec,5,([k,ic,t])=>fila(`data-secgo="${esc(k)}"`,ic,t));
  add("Contactos",contactosTodos().filter(c=>ok([c.nombre,c.rubro,c.nota,c.tel,c.per])),5,c=>fila(c.ficha?`data-mqcon="${esc(c.id)}"`:`data-mqcli="${esc(c.id)}"`,"📇",c.nombre,[c.nota||c.rubro,c.tel].filter(Boolean).join(" · ")));
  add("Empleados",S.emp.filter(x=>ok([x.nombre,"empleado"])),4,x=>fila(`data-mqemp="${esc(x.id)}"`,"👷",x.nombre||""));
  add("Movimientos",S.movs.filter(m=>ok([m.detalle,m.categoria,m.caja,m.cajaDestino,m.tipo==="ingreso"?"entrada ingreso cobro":m.tipo==="egreso"?"salida gasto egreso pago":m.tipo,m.tipo!=="pase"?obraNombre(m.obra):"",Math.round(+m.monto||0)])).sort(porF),6,m=>fila(`data-edit-mov="${esc(m.id)}"`,m.tipo==="ingreso"?"💰":m.tipo==="egreso"?"💸":"🔁",m.tipo==="pase"?`Pase ${m.caja} → ${m.cajaDestino}`:m.detalle||m.categoria||"Movimiento",fdate(m.fecha)+(m.tipo==="pase"||!m.obra?"":" · "+obraNombre(m.obra)),esUsd(m)?fmtU(m.usd):fmt(m.monto)));
  add("Presupuestos",S.pres.filter(x=>ok(["presupuesto",x.numero,x.cliente,x.obra,...(x.items||[]).map(i=>i.d)])).sort(porF),4,x=>fila(`data-edit-pres="${esc(x.id)}"`,"📐",`N° ${x.numero} · ${x.cliente||"Sin cliente"}`,x.obra||""));
  add("Herramientas",S.inv.filter(i=>ok(["herramienta",i.nombre,i.marca,i.serie,i.responsable])),4,i=>fila(`data-edit-inv="${esc(i.id)}"`,"🛠️",i.nombre||"",ubicNombre(i.ubic)));
  add("Bitácora",S.bit.filter(b=>ok([obraNombre(b.obra),b.motivo,b.detalle,"bitacora"])).sort(porF),4,b=>fila(`data-edit-bit="${esc(b.id)}"`,"📒",obraNombre(b.obra),bitFechaTxt(b)+(b.detalle?" · "+b.detalle:"")));
  return (G.join("")||`<div class="empty">No encontré nada con “${esc(q.trim())}”.</div>`)+`<button type="button" class="mqR todas" data-mqall>Buscar por fecha y ver todo ›</button>`}
function pintarMenuRes(){const R=$("#menuRes"),q=(S.menuQ||"").trim();if(!R)return;const D=$("#drawer");
  D.classList.toggle("busca",!!q);R.innerHTML=menuBuscar(q);if(!q)return;
  const ir=f=>()=>{S.menuQ="";const i=$("#menuQ");if(i){i.value="";i.blur()}pintarMenuRes();cerrarMenu();f()};
  bindSeccion(R);R.querySelectorAll("[data-secgo]").forEach(b=>{b.onclick=ir(b.onclick)});
  R.querySelectorAll("[data-mqobra]").forEach(b=>b.onclick=ir(()=>irObra(b.dataset.mqobra,b.dataset.tab)));
  const verFicha=h=>{if(location.hash==="#"+h)render();else location.hash=h};
  R.querySelectorAll("[data-mqcon]").forEach(b=>b.onclick=ir(()=>{S.provSel=b.dataset.mqcon;S.provVolver="contactos";verFicha("proveedor")}));
  R.querySelectorAll("[data-mqcli]").forEach(b=>b.onclick=ir(()=>{S.cliSel=b.dataset.mqcli;verFicha("cliente")}));
  R.querySelectorAll("[data-mqemp]").forEach(b=>b.onclick=()=>{cerrarMenu();openEmp(S.emp.find(x=>x.id===b.dataset.mqemp))});
  bindEdits(R);R.querySelectorAll("[data-edit-mov],[data-edit-bit],[data-edit-inv],[data-edit-pres]").forEach(b=>{const f=b.onclick;b.onclick=()=>{cerrarMenu();f()}});
  R.querySelector("[data-mqall]").onclick=ir(()=>{S.q={t:q,desde:"",hasta:"",que:"todo"};if(cur()==="buscar")render();else location.hash="buscar"})}
function pintarMenu(){
  const d=$("#drawer"),v=cur();
  /* mientras se escribe en el buscador no se rearma el menú: solo se actualizan los resultados */
  if(document.activeElement&&document.activeElement.id==="menuQ"&&(S.menuQ||"").trim()){pintarMenuRes();return}
  d.innerHTML=`<div class="dh"><b>${esc(S.perfil?.nombre||"Menú")}</b><button type="button" class="btn sm" id="menuClose" aria-label="Cerrar menú">✕</button></div>
  ${isEnc()?"":`<div class="mqBox"><input id="menuQ" type="search" placeholder="🔎 Buscar en la app…" aria-label="Buscar en toda la app" autocomplete="off" value="${esc(S.menuQ||"")}"></div><div id="menuRes"></div>`}
  <div class="mItems">${isEnc()?"":`<div style="padding:8px 12px"><select id="unSel" aria-label="Unidad de negocio" style="width:100%;font-weight:700">${Object.entries(UNIDADES).map(([k,[ic,n]])=>`<option value="${k}" ${k===unidadActual()?"selected":""}>${ic} ${esc(n)}</option>`).join("")}</select></div>`}
  ${menuItems().map(([g,its])=>`${g?`<div class="grp">${esc(g)}</div>`:""}${its.map(([k,ic,t])=>`<a href="#${k}" ${k===v||k==="sec-"+seccionDe(v)?'aria-current="page"':""}><span class="ic" aria-hidden="true">${ic}</span>${esc(t)}</a>`).join("")}`).join("")}
  <div class="grp"></div><button type="button" class="it" id="menuOut"><span class="ic" aria-hidden="true">🚪</span>Salir</button><div class="grp" style="text-transform:none">Versión ${VERSION}</div></div>`;
  $("#menuClose").onclick=cerrarMenu;
  const mq=$("#menuQ");if(mq){let tm;mq.oninput=()=>{S.menuQ=mq.value;clearTimeout(tm);tm=setTimeout(pintarMenuRes,120)};
    mq.onkeydown=e=>{if(e.key==="Enter"){clearTimeout(tm);S.menuQ=mq.value;pintarMenuRes();const b=$("#menuRes button");if(b)b.click()}else if(e.key==="Escape"&&mq.value){e.stopPropagation();S.menuQ=mq.value="";pintarMenuRes()}};
    pintarMenuRes()}
  const us=$("#unSel");if(us)us.onchange=()=>{try{localStorage.setItem("sinner_unidad",us.value)}catch(_){}S.unidad=us.value;cerrarMenu();location.hash=UNIDADES[us.value][2];render()};
  d.querySelectorAll("a").forEach(a=>a.onclick=()=>setTimeout(cerrarMenu,0));
  d.querySelectorAll("[data-adm]").forEach(b=>b.addEventListener("click",()=>cerrarMenu()));
  $("#menuOut").onclick=async()=>{await sb.auth.signOut();location.hash="";location.reload()};
}
function abrirMenu(){pintarMenu();const d=$("#drawer");d.hidden=false;$("#drawerBg").hidden=false;requestAnimationFrame(()=>d.classList.add("open"));$("#menuBtn").setAttribute("aria-expanded","true");setTimeout(()=>{const a=d.querySelector('[aria-current="page"]')||d.querySelector("a");a&&a.focus()},60)}
function cerrarMenu(){const d=$("#drawer");if(!d||d.hidden)return;d.classList.remove("open");$("#drawerBg").hidden=true;$("#menuBtn").setAttribute("aria-expanded","false");setTimeout(()=>{d.hidden=true},200)}
$("#menuBtn").addEventListener("click",()=>$("#drawer").hidden?abrirMenu():cerrarMenu());
$("#drawerBg").addEventListener("click",cerrarMenu);
document.addEventListener("keydown",e=>{if(e.key==="Escape")cerrarMenu()});

/* ---------- apertura y cierre de cajas ---------- */
function diaAnterior(f){const d=new Date(f+"T12:00:00");d.setDate(d.getDate()-1);return d.toISOString().slice(0,10)}
function saldoCajaHasta(c,hasta){return saldos(c,hasta).ars}
function movDia(c,f){let ent=0,sal=0,n=0;for(const m of S.movs){if(m.fecha!==f)continue;const [x]=efecto(m,c);
    if(m.caja===c||m.cajaDestino===c)n++;if(x>0)ent+=x;else sal-=x}
  return {ent,sal,n}}
function datosCierre(c,f){const ap=saldoCajaHasta(c,diaAnterior(f)),{ent,sal,n}=movDia(c,f);const ua=saldos(c,diaAnterior(f)).usd,ut=saldos(c,f).usd;
  return {apertura:ap,entradas:ent,salidas:sal,ent,sal,teorico:ap+ent-sal,cant:n,aperturaUsd:ua,teoricoUsd:ut,conUsd:!!(ua||ut)}}
function vCierre(){
  const enc=isEnc(),f=S.filt.cierreF||hoy();
  const cajas=enc?[S.perfil?.caja].filter(Boolean):CAJAS.filter(c=>c!=="General"||S.movs.some(m=>m.caja==="General"||m.cajaDestino==="General"));
  if(S.sinCierres)return `<h2>Apertura y cierre de cajas</h2><div class="banner">Falta un paso en la base de datos: ejecutar en Supabase el archivo <b>7_cierres_de_caja.sql</b>. Hasta entonces, el cierre se puede ver pero no guardar.</div>`+tablaCierre(cajas,f,true);
  const hist=[...S.cierres].filter(x=>!enc||x.caja===S.perfil?.caja).sort((a,b)=>(b.fecha||"").localeCompare(a.fecha||"")||(a.caja||"").localeCompare(b.caja||"")).slice(0,40);
  return `<div class="row between"><h2>Apertura y cierre de cajas</h2></div>
  <div class="row" style="align-items:flex-end;gap:10px"><label class="f">Día<input type="date" id="ci_f" value="${esc(f)}" max="${hoy()}"></label>
    <button class="btn sm" id="ci_hoy">Hoy</button>${enc?"":`<button class="btn sm" id="ci_wsp" style="background:#25D366;color:#fff;border-color:#25D366">Enviar por WhatsApp</button><button class="btn sm" id="ci_wa">Copiar resumen</button>`}</div>
  <p class="note" style="margin:0">Apertura = saldo con el que arrancó la caja ese día. Contá la plata que hay realmente y ponela en “Contado”: la app calcula la diferencia. Si hay diferencia, podés registrarla como ajuste para que el saldo quede igual a la realidad.</p>
  ${tablaCierre(cajas,f,false)}
  ${enc?"":resumenDiaHtml(f)}
  <section class="card"><h3 style="margin-bottom:8px">Últimos cierres</h3>${hist.length?`<div class="list">${hist.map(x=>{const now=datosCierre(x.caja,x.fecha),cambio=Math.abs(now.teorico-(x.ajusteMovId?+x.contado:+x.teorico||0))>=1;
    return `<div class="item" style="cursor:default"><span class="t">${esc(fdate(x.fecha))} · Caja ${esc(x.caja)}</span><span class="s">Teórico ${fmt(x.teorico)} · Contado ${fmt(x.contado)}${x.cerradoPor?" · "+esc(x.cerradoPor):""}${x.nota?" · "+esc(x.nota):""}${cambio?` · <b style="color:var(--bad)">⚠ se cargaron o corrigieron movimientos después del cierre</b>`:""}</span><span class="m" style="color:${Math.abs(+x.diferencia||0)<1?"var(--good)":"var(--bad)"}">${Math.abs(+x.diferencia||0)<1?"OK":(x.diferencia>0?"+ ":"− ")+fmt(Math.abs(x.diferencia))}</span></div>`}).join("")}</div>`:`<div class="empty">Todavía no hay cierres.</div>`}</section>`;
}
function tablaCierre(cajas,f,soloVer){
  return `<div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(260px,1fr))">${cajas.map(c=>{const d=datosCierre(c,f),ya=S.cierres.find(x=>x.caja===c&&x.fecha===f);
    return `<section class="card" data-ci="${esc(c)}" style="display:flex;flex-direction:column;gap:6px">
      <div class="row between"><span class="cjTop">${cajaIni(c)}<b>${esc(c)}</b></span>${ya?`<span class="pill p-good">Cerrada</span>`:`<span class="pill p-warn">Abierta</span>`}</div>
      <table><tbody><tr><td>Apertura</td><td>${fmt(d.apertura)}</td></tr>
        <tr><td>Entradas${d.cant?` <span class="note">(${d.cant} mov.)</span>`:""}</td><td style="color:var(--good)">${d.ent?"+ "+fmt(d.ent):"—"}</td></tr>
        <tr><td>Salidas</td><td>${d.sal?"− "+fmt(d.sal):"—"}</td></tr></tbody>
        </table>
      <div class="cjDebe"><span>Debería haber</span><b class="${d.teorico<0?"neg":""}">${pesosSg(d.teorico)}</b></div>
      <label class="f">Pesos contados (lo que hay de verdad)<input data-cont inputmode="decimal" value="${ya?ya.contado:((S.ciDraft||{})[c+f]||{}).a||""}" placeholder="${Math.round(d.teorico)}" ${soloVer?"disabled":""}></label>
      ${d.conUsd||ya?.contadoUsd!=null&&ya?.teoricoUsd?`<div class="row between note" style="margin:0"><span>Dólares: apertura ${fmtU(d.aperturaUsd)}</span><b>Debería haber ${fmtU(d.teoricoUsd)}</b></div>
      <label class="f">Dólares contados<input data-contu inputmode="decimal" value="${ya&&ya.contadoUsd!=null?ya.contadoUsd:((S.ciDraft||{})[c+f]||{}).u||""}" placeholder="${d.teoricoUsd}" ${soloVer?"disabled":""}></label>
      <span data-difu>${ya&&ya.contadoUsd!=null?difUsdHtml(ya.contadoUsd-d.teoricoUsd):""}</span>`:""}
      <div class="row between"><span data-dif>${ya?difHtml(ya.contado-d.teorico):""}</span>${soloVer?"":`<button class="btn sm ${ya?"":"pri"}" data-cerrar>${ya?"Actualizar cierre":"Cerrar caja"}</button>`}</div>
    </section>`}).join("")}</div>
  ${soloVer||cajas.length<2?"":`<div class="row between"><span class="note">Las cajas sin “Contado” se cierran con lo que debería haber.</span><button class="btn pri" id="ci_todas">Cerrar todas las cajas</button></div>`}`;
}
const difUsdHtml=d=>Math.abs(d)<1?`<span style="color:var(--good)">Dólares OK</span>`:`<b style="color:var(--bad)">Dólares: ${d>0?"+ sobran ":"− faltan "}${fmtU(Math.abs(d))}</b>`;
const difHtml=d=>Math.abs(d)<1?`<span style="color:var(--good)">OK</span>`:`<b style="color:var(--bad)">${d>0?"+ sobra ":"− falta "}${fmt(Math.abs(d))}</b>`;
function resumenDia(f){const mv=S.movs.filter(m=>m.fecha===f);const eg=mv.filter(m=>m.tipo==="egreso"),ing=mv.filter(m=>m.tipo==="ingreso"&&!/cambio/i.test(m.categoria||""));
  const porObra={};for(const m of eg){const k=obraNombre(m.obra);porObra[k]=(porObra[k]||0)+(+m.monto||0)}
  const jor=S.jorn.filter(j=>j.fecha===f),jc=jor.reduce((a,j)=>a+(+j.cantidad||0),0);
  const act=sortObras(obrasActivas()).filter(o=>o.estado==="En curso"),sinBit=act.filter(o=>!bitEn(o.id,f)&&!sabLibre(o.id,f));
  return {eg:eg.reduce((a,m)=>a+(+m.monto||0),0),ing:ing.reduce((a,m)=>a+(+m.monto||0),0),porObra,jor,jc,sinBit}}
function resumenDiaHtml(f){const r=resumenDia(f);
  return `<section class="card"><h3 style="margin-bottom:8px">Resumen del día ${esc(fdate(f))}</h3>
  <div class="grid"><div class="stat"><div class="lbl">Entró</div><div class="num" style="color:var(--good)">${fmt(r.ing)}</div></div><div class="stat"><div class="lbl">Salió</div><div class="num neg">${fmt(r.eg)}</div></div><div class="stat"><div class="lbl">Jornales</div><div class="num">${r.jc}</div></div></div>
  ${Object.keys(r.porObra).length?`<table style="margin-top:8px"><tbody>${Object.entries(r.porObra).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`<tr><td>Gastos ${esc(k)}</td><td>${fmt(v)}</td></tr>`).join("")}</tbody></table>`:""}
  ${r.sinBit.length?`<p class="note" style="margin:8px 0 0">Falta la bitácora de: <b>${r.sinBit.map(o=>esc(o.nombre)).join(", ")}</b></p>`:`<p class="note" style="margin:8px 0 0">Bitácora completa ✅</p>`}</section>`}
function textoResumen(f){const r=resumenDia(f),cajas=CAJAS.filter(c=>c!=="General"||S.movs.some(m=>m.caja==="General"||m.cajaDestino==="General"));
  const dias=["domingo","lunes","martes","miércoles","jueves","viernes","sábado"],dd=new Date(f+"T12:00:00");
  let t=`*Cierre de cajas – ${dias[dd.getDay()]} ${f.slice(8,10)}/${f.slice(5,7)}*\n`;
  for(const c of cajas){const d=datosCierre(c,f),ya=S.cierres.find(x=>x.caja===c&&x.fecha===f);
    const cambios=S.movs.filter(m=>m.fecha===f&&m.tipo==="cambio"&&m.caja===c);
    let line=`${c}: ${fmt(ya?ya.contado:d.teorico)}`;if(d.conUsd||ya?.contadoUsd)line+=` · ${fmtU(ya&&ya.contadoUsd!=null?ya.contadoUsd:d.teoricoUsd)}`;
    if(!ya)line+=" (sin cerrar)";else{const dp=ya.contado-d.teorico,du=ya.contadoUsd!=null?ya.contadoUsd-d.teoricoUsd:0;
      line+=Math.abs(dp)<1&&Math.abs(du)<1?" ✅":` ⚠️${Math.abs(dp)>=1?` ${dp>0?"sobran":"faltan"} ${fmt(Math.abs(dp))}`:""}${Math.abs(du)>=1?` ${du>0?"sobran":"faltan"} ${fmtU(Math.abs(du))}`:""}`}
    if(ya&&(Math.abs(+ya.diferencia||0)>=1||Math.abs(+ya.diferenciaUsd||0)>=1)&&Math.abs(ya.contado-d.teorico)<1)line+=` (se ajustó: ${[Math.abs(+ya.diferencia||0)>=1?`${ya.diferencia>0?"sobraban":"faltaban"} ${fmt(Math.abs(ya.diferencia))}`:"",Math.abs(+ya.diferenciaUsd||0)>=1?`${ya.diferenciaUsd>0?"sobraban":"faltaban"} ${fmtU(Math.abs(ya.diferenciaUsd))}`:""].filter(Boolean).join(" y ")})`;
    if(cambios.length)line+=` (cambió ${cambios.map(m=>`${fmtU(m.usd)} a ${fmt(+m.monto/(+m.usd))}`).join(", ")})`;
    t+=line+"\n"}
  const nMov=S.movs.filter(m=>m.fecha===f).length;
  t+=`\nMovimientos del día: ${nMov} · Entradas ${fmt(r.ing)} · Salidas ${fmt(r.eg)}${r.jc?` · Jornales ${r.jc}`:""}\n`;
  for(const [k,v] of Object.entries(r.porObra))t+=`  - ${k}: ${fmt(v)}\n`;
  if(r.sinBit.length)t+=`\nFalta bitácora: ${r.sinBit.map(o=>o.nombre).join(", ")}\n`;
  return t}
async function guardarCierre(c,f,contadoTxt,preguntar,contUsdTxt){
  const d=datosCierre(c,f),cont=contadoTxt===""?d.teorico:num(contadoTxt),dif=Math.round((cont-d.teorico)*100)/100;
  const contU=contUsdTxt==null||contUsdTxt===""?d.teoricoUsd:num(contUsdTxt),difU=m2(contU-d.teoricoUsd);
  const prev=S.cierres.find(x=>x.caja===c&&x.fecha===f);let ajusteMovId=prev&&prev.ajusteMovId||"";
  if(Math.abs(dif)>=1&&preguntar){
    if(confirm(`Caja ${c}: ${dif>0?"sobran":"faltan"} ${fmt(Math.abs(dif))}.\n\n¿Registro un ajuste "Diferencia de caja" para que el saldo de la app quede igual a lo contado?\n\n(Aceptar = sí, registrar ajuste · Cancelar = cerrar igual sin ajuste)`)){
      const ref=db.collection("movimientos").doc(ajusteMovId||undefined);
      await ref.set({fecha:f,tipo:dif>0?"ingreso":"egreso",caja:c,obra:"_empresa",categoria:"Diferencia de caja",monto:Math.abs(dif),detalle:`Diferencia de caja al cierre del ${fdate(f)} (${dif>0?"sobrante":"faltante"})`,creado:Date.now()});
      ajusteMovId=ref.id}}
  let ajusteUsdId=prev&&prev.ajusteUsdId||"";
  if(Math.abs(difU)>=1&&preguntar){
    if(confirm(`Caja ${c}: ${difU>0?"sobran":"faltan"} ${fmtU(Math.abs(difU))}.\n\n¿Registro un ajuste en dólares para que la app quede igual a lo contado?`)){
      const ref=db.collection("movimientos").doc(ajusteUsdId||undefined),r=ultimoCambio(c,f),cot=r?r.cot:num(S.cfg.cotizacion);
      await ref.set({fecha:f,tipo:difU>0?"ingreso":"egreso",caja:c,obra:"_empresa",categoria:"Diferencia de caja",moneda:"USD",usd:Math.abs(difU),cotizacion:cot,monto:m2(Math.abs(difU)*(cot||0)),detalle:`Diferencia de dólares al cierre del ${fdate(f)} (${difU>0?"sobrante":"faltante"})`,creado:Date.now()});
      ajusteUsdId=ref.id}}
  const ref=db.collection("cierres").doc(`${c}-${f}`.replace(/[^\w-]/g,"_"));
  await ref.set({caja:c,fecha:f,apertura:d.apertura,entradas:d.ent,salidas:d.sal,teorico:d.teorico,contado:cont,diferencia:dif,ajusteMovId,...(d.conUsd||contU?{aperturaUsd:d.aperturaUsd,teoricoUsd:d.teoricoUsd,contadoUsd:contU,diferenciaUsd:difU,ajusteUsdId}:{}),cerradoPor:S.perfil?.nombre||"",creado:prev?.creado||Date.now()});
}
function bindCierre(V){
  const f=S.filt.cierreF||hoy();
  const fi=V.querySelector("#ci_f");if(fi)fi.onchange=()=>{S.filt.cierreF=fi.value||hoy();render()};
  const bh=V.querySelector("#ci_hoy");if(bh)bh.onclick=()=>{S.filt.cierreF=hoy();render()};
  V.querySelectorAll("[data-ci]").forEach(tr=>{const c=tr.dataset.ci,inp=tr.querySelector("[data-cont]"),iu=tr.querySelector("[data-contu]");
    const dr=()=>{S.ciDraft=S.ciDraft||{};S.ciDraft[c+f]={a:inp?inp.value:"",u:iu?iu.value:""}};
    if(inp)inp.oninput=()=>{dr();const d=datosCierre(c,f);tr.querySelector("[data-dif]").innerHTML=inp.value===""?"":difHtml(num(inp.value)-d.teorico)};
    if(iu)iu.oninput=()=>{dr();const d=datosCierre(c,f);tr.querySelector("[data-difu]").innerHTML=iu.value===""?"":difUsdHtml(num(iu.value)-d.teoricoUsd)};
    const b=tr.querySelector("[data-cerrar]");if(b)b.onclick=async()=>{try{await guardarCierre(c,f,inp.value,true,iu?iu.value:null);toast("Caja "+c+" cerrada")}catch(e){toast(errMsg(e))}}});
  const bt=V.querySelector("#ci_todas");if(bt)bt.onclick=async()=>{try{for(const tr of V.querySelectorAll("[data-ci]"))await guardarCierre(tr.dataset.ci,f,tr.querySelector("[data-cont]").value,true,tr.querySelector("[data-contu]")?tr.querySelector("[data-contu]").value:null);toast("Cajas cerradas")}catch(e){toast(errMsg(e))}};
  const bw=V.querySelector("#ci_wa");if(bw)bw.onclick=()=>navigator.clipboard.writeText(textoResumen(f)).then(()=>toast("Resumen copiado: pegalo en WhatsApp"));
  const bz=V.querySelector("#ci_wsp");if(bz)bz.onclick=()=>{const u="https://wa.me/?text="+encodeURIComponent(textoResumen(f));const w=window.open(u,"_blank");if(!w)location.href=u};
}


/* ---------- presupuesto dictado con IA ---------- */
function openDictado(){
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;let rec=null,grabando=false;
  openSheet(`<div style="display:flex;flex-direction:column;gap:12px">${sheetHead("🎤 Dictar presupuesto")}
    <p class="note" style="margin:0">Ejemplo: “Presupuesto para Juan Pérez, casa en Santa Rosa de 8 por 10, paredes de panel de 10 cm de 2,60 de alto, con revoque de los dos lados y platea con bomba.”</p>
    <label class="f">Lo que hay que presupuestar<textarea id="dc_txt" rows="7" placeholder="Tocá el micrófono y hablá, o escribí acá"></textarea></label>
    <div class="row">${SR?`<button type="button" class="btn" id="dc_mic">🎤 Empezar a dictar</button>`:`<span class="note">En este celu usá el micrófono del teclado para dictar.</span>`}
      <button type="button" class="btn pri" id="dc_go">Armar presupuesto</button></div>
    <div id="dc_est" class="note" aria-live="polite"></div></div>`,sh=>{
    sh.querySelector("[data-close]").onclick=()=>{try{rec&&rec.stop()}catch(e){}closeSheet()};
    const txt=$("#dc_txt"),est=$("#dc_est");
    if(SR){const b=$("#dc_mic");let base="";
      b.onclick=()=>{if(grabando){rec.stop();return}
        rec=new SR();rec.lang="es-AR";rec.continuous=true;rec.interimResults=true;base=txt.value?txt.value.trim()+" ":"";
        rec.onresult=ev=>{let fin="",tmp="";for(let i=0;i<ev.results.length;i++){const r=ev.results[i];if(r.isFinal)fin+=r[0].transcript;else tmp+=r[0].transcript}txt.value=base+fin+tmp};
        rec.onend=()=>{grabando=false;b.textContent="🎤 Seguir dictando";est.textContent=""};
        rec.onerror=e=>{est.textContent=e.error==="not-allowed"?"Dale permiso al micrófono en el navegador.":"No se pudo usar el micrófono ("+e.error+").";};
        rec.start();grabando=true;b.textContent="⏹️ Terminar";est.textContent="Escuchando… hablá tranquila."}}
    $("#dc_go").onclick=async()=>{try{rec&&grabando&&rec.stop()}catch(e){}
      const t=txt.value.trim();if(t.length<5)return toast("Contá qué hay que presupuestar");
      const g=$("#dc_go");g.disabled=true;g.textContent="Armando… (unos segundos)";est.textContent="La IA está calculando cantidades y precios.";
      try{let {data,error}=await sb.functions.invoke("presupuesto-ia-",{body:{texto:t}});
        if(error&&(String(error.message||"").includes("Failed to send")||(error.context&&error.context.status===404))){({data,error}=await sb.functions.invoke("presupuesto-ia",{body:{texto:t}}))}
        if(error){let m="";try{m=(await error.context.json()).error}catch(_){}
          throw new Error(m||(String(error.message||"").includes("Failed to send")?"Falta activar la IA en Supabase (función presupuesto-ia).":"La IA no respondió."))}
        if(data&&data.error)throw new Error(data.error);
        closeSheet();
        setTimeout(()=>{openPres({desdeIA:true,...data,dictado:t});
          const q=(data.preguntas||[]).filter(Boolean);if(q.length)setTimeout(()=>toast("Revisá: "+q.join(" · ")),400)},300);
      }catch(e){g.disabled=false;g.textContent="Armar presupuesto";est.textContent="";toast(e.message||"No se pudo armar")}};
  });
}


/* ---------- lista de precios y calculadora de pared ---------- */
const RUBROS_P=["Paneles","Mallas","Cemento y áridos","Hormigón","Hierros","Ferretería","Aberturas","Techos","Instalaciones","Terminaciones","Mano de obra","Otros"];
function listaBase(){const p=S.cfg.precios||{};const U=(id,codigo,nombre,rubro,unidad,precio)=>({id,codigo,nombre,rubro,unidad,precio,moneda:"USD",proveedor:"Concrehaus",act:"2026-09"});
  const A=(id,nombre,rubro,unidad,precio,prov)=>({id,codigo:"",nombre,rubro,unidad,precio:precio||0,moneda:"ARS",proveedor:prov||"",act:""});
  return [U("pce04","PCE 04","Panel EPS 4 cm","Paneles","m²",9.07),U("pce06","PCE 06","Panel EPS 6 cm","Paneles","m²",10.53),U("pce08","PCE 08","Panel EPS 8 cm","Paneles","m²",11.84),U("pce10","PCE 10","Panel EPS 10 cm","Paneles","m²",13.17),
    U("pce12","PCE 12","Panel EPS 12 cm","Paneles","m²",14.80),U("pce14","PCE 14","Panel EPS 14 cm","Paneles","m²",16.28),U("pce16","PCE 16","Panel EPS 16 cm","Paneles","m²",17.90),U("pce18","PCE 18","Panel EPS 18 cm","Paneles","m²",19.97),
    U("mpc15","MPC 15","Malla plana 22,5 x 123","Mallas","u",1.18),U("mpc30","MPC 30","Malla plana 30 x 123","Mallas","u",1.69),U("mac15","MAC 15","Malla angular 18,5 x 18,5 x 123","Mallas","u",2.11),U("mac30","MAC 30","Malla angular 30 x 30 x 123","Mallas","u",3.06),
    U("muc0812","MUC 08/12","Malla U (paneles 8 a 12)","Mallas","u",2.36),U("muc1418","MUC 14/18","Malla U (paneles 14 a 18)","Mallas","u",2.64),U("mec2401","MEC 2401","Malla entera 124 x 240","Mallas","u",9.86),
    A("cemento","Cemento portland bolsa 50 kg","Cemento y áridos","bolsa"),A("arena","Arena gruesa","Cemento y áridos","m³"),A("cal","Cal hidratada bolsa 25 kg","Cemento y áridos","bolsa"),A("hidrofugo","Hidrófugo 10 L","Cemento y áridos","u"),
    A("hormigon","Hormigón H21","Hormigón","m³",p.hormigon),A("macrofibra","Macrofibra bolsa 4 kg","Hormigón","bolsa",p.macrofibra)]}
const lista=()=>S.lista||listaBase();
const precioARS=it=>(+it.precio||0)*(it.moneda==="USD"?(num(S.cfg.cotizacion)||0):1);
async function guardarLista(items){try{await db.doc("config/lista").set({items});S.lista=items;return true}catch(e){toast(errMsg(e));return false}}
function vPresupuestos(){
  const tab=S.filt.ptab||"lista";
  const tabs=[["lista","Lista de precios"],["pared","Calcular pared"],["pres","Presupuestos"]];
  return `<h2>Precios y presupuestos</h2>
  <div class="seg" style="max-width:520px">${tabs.map(([k,l])=>`<button type="button" data-ptab="${k}" aria-pressed="${tab===k}">${l}</button>`).join("")}</div>
  ${tab==="lista"?vLista():tab==="pared"?vPared():vPresupuestosLista()}`}
function vLista(){const L=lista(),f=S.filt;const rub=[...new Set([...lx("rubrosP",RUBROS_P),...L.map(i=>i.rubro).filter(Boolean)])];
  return `<div class="row" style="gap:8px;align-items:flex-end">
    <label class="f" style="flex:2;min-width:180px">Buscar<input id="li_q" type="search" value="${esc(f.liq||"")}" placeholder="Ej: panel 10, cemento, malla"></label>
    <label class="f" style="flex:1;min-width:140px">Rubro<select id="li_r"><option value="">Todos</option>${rub.map(r=>`<option ${f.lir===r?"selected":""}>${esc(r)}</option>`).join("")}</select></label>
    <label class="f" style="flex:1;min-width:140px">Proveedor<select id="li_pv"><option value="">Todos</option>${[...new Set(L.map(i=>i.proveedor).filter(Boolean))].sort((a,b)=>a.localeCompare(b)).map(r=>`<option ${f.lip===r?"selected":""}>${esc(r)}</option>`).join("")}</select></label></div>
  ${isAdmin()?`<div class="row"><button class="btn sm pri" id="li_new">+ Producto</button><button class="btn sm" id="li_paste">Pegar lista de un proveedor</button><button class="btn sm" id="li_csv">Descargar lista</button></div>`:""}
  <p class="note" style="margin:0">Los precios en dólares se pasan a pesos con el blue de hoy (${fmt(S.cfg.cotizacion||0)}). Tocá un producto para editarlo.</p>
  <div class="list" id="li_list">${listaItemsHtml()}</div>`}
function listaFiltrada(){const f=S.filt,q=(f.liq||"").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"").split(/\s+/).filter(Boolean);
  return lista().filter(i=>(!f.lir||i.rubro===f.lir)&&(!f.lip||i.proveedor===f.lip)&&q.every(w=>((i.codigo||"")+" "+(i.nombre||"")+" "+(i.proveedor||"")+" "+(i.rubro||"")).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"").includes(w)))
    .sort((a,b)=>(a.rubro||"").localeCompare(b.rubro||"")||(a.nombre||"").localeCompare(b.nombre||"",undefined,{numeric:true}))}
function listaItemsHtml(){const L=listaFiltrada();
  return L.map(i=>`<button class="item" data-prod="${esc(i.id)}"><span class="t">${i.codigo?`<span class="note">${esc(i.codigo)}</span> `:""}${esc(i.nombre)}</span>
    <span class="s">${esc(i.rubro||"")}${i.proveedor?" · "+esc(i.proveedor):""} · por ${esc(i.unidad||"u")}${i.act?" · act. "+esc(i.act):""}</span>
    <span class="m">${+i.precio?`${precioARS(i)?fmt(precioARS(i)):""}${i.moneda==="USD"?`<br><span class="note">US$ ${(+i.precio).toLocaleString("es-AR")}</span>`:""}`:`<span class="pill p-warn">sin precio</span>`}</span></button>`).join("")||`<div class="empty">No hay productos con esa búsqueda.</div>`}
function openProd(it){if(!isAdmin())return;const e=!!it;it=it||{id:"",codigo:"",nombre:"",rubro:S.filt.lir||"Otros",unidad:"u",precio:"",moneda:"ARS",proveedor:""};
  openSheet(`<form id="fp2" style="display:flex;flex-direction:column;gap:12px">${sheetHead(e?"Editar producto":"Nuevo producto")}
    <label class="f">Nombre<input id="pp_n" required value="${esc(it.nombre)}"></label>
    <div class="two"><label class="f">Código<input id="pp_c" value="${esc(it.codigo||"")}"></label><label class="f">Rubro<select id="pp_r" data-lista="rubrosP">${[...new Set([...lx("rubrosP",RUBROS_P),...(it.rubro?[it.rubro]:[])])].map(r=>`<option ${it.rubro===r?"selected":""}>${esc(r)}</option>`).join("")}${optAdd()}</select></label>
    <label class="f">Unidad<input id="pp_u" value="${esc(it.unidad||"u")}" placeholder="m², u, bolsa, m³…"></label><label class="f">Proveedor<input id="pp_p" value="${esc(it.proveedor||"")}"></label>
    <label class="f">Precio<input id="pp_pr" inputmode="decimal" value="${esc(it.precio||"")}"></label><label class="f">Moneda<select id="pp_m"><option value="ARS" ${it.moneda!=="USD"?"selected":""}>Pesos</option><option value="USD" ${it.moneda==="USD"?"selected":""}>Dólares</option></select></label></div>
    <div class="row between">${e?`<button type="button" class="btn danger" id="pp_del">Borrar</button>`:"<span></span>"}<button class="btn pri" type="submit">Guardar</button></div></form>`,sh=>{
    sh.querySelector("[data-close]").onclick=closeSheet;
    $("#fp2").onsubmit=async ev=>{ev.preventDefault();const L=[...lista()];
      const d={id:it.id||("p"+Date.now().toString(36)),codigo:$("#pp_c").value.trim(),nombre:$("#pp_n").value.trim(),rubro:$("#pp_r").value,unidad:$("#pp_u").value.trim()||"u",precio:num($("#pp_pr").value),moneda:$("#pp_m").value,proveedor:$("#pp_p").value.trim(),act:hoy().slice(0,7)};
      const k=L.findIndex(x=>x.id===d.id);if(k>=0)L[k]=d;else L.push(d);if(await guardarLista(L)){closeSheet();toast("Guardado");render()}};
    if($("#pp_del"))$("#pp_del").onclick=async()=>{if(!confirm("¿Borrar "+it.nombre+"?"))return;if(await guardarLista(lista().filter(x=>x.id!==it.id))){closeSheet();render()}};
  })}
function openPegar(){openSheet(`<div style="display:flex;flex-direction:column;gap:12px">${sheetHead("Pegar lista de un proveedor")}
    <p class="note" style="margin:0">Copiá las filas desde Excel o el PDF del proveedor y pegalas acá. Una fila por producto, columnas en este orden (separadas por tabulación o “;”): <b>Código · Nombre · Unidad · Precio</b>. Si un producto ya existe (mismo código o nombre), se actualiza el precio.</p>
    <div class="two"><label class="f">Proveedor<input id="pg_p"></label><label class="f">Rubro<select id="pg_r" data-lista="rubrosP">${lx("rubrosP",RUBROS_P).map(r=>`<option>${esc(r)}</option>`).join("")}${optAdd()}</select></label>
    <label class="f">Moneda<select id="pg_m"><option value="ARS">Pesos</option><option value="USD">Dólares</option></select></label></div>
    <div class="row" style="gap:8px;align-items:center"><button type="button" class="btn" id="pg_file">📎 Subir archivo (.csv o .txt)</button><span class="note" id="pg_fn"></span></div>
    <p class="note" style="margin:0">El archivo puede traer 3 columnas más: <b>Rubro · Moneda · Proveedor</b>. Si las trae, se usan esas y no las de arriba (así cargás todos los rubros de una vez).</p>
    <textarea id="pg_t" rows="8" placeholder="PCE 10;Panel EPS 10 cm;m²;13,17"></textarea>
    <div id="pg_prev" class="note"></div><button class="btn pri" id="pg_ok">Cargar</button></div>`,sh=>{
    sh.querySelector("[data-close]").onclick=closeSheet;
    const parse=()=>$("#pg_t").value.split(/\r?\n/).map(l=>l.split(/\t|;/).map(x=>x.trim())).filter(c=>c.length>=2&&c.some(Boolean)).map(c=>{
      let [cod,nom,uni,pr,rb,mo,pv]=c;if(c.length===2){nom=c[0];pr=c[1];cod="";uni="u"}if(c.length===3){nom=c[0];uni=c[1];pr=c[2];cod=""}
      const mon=/^(usd|u\$s|us\$|d[oó]lar)/i.test(mo||"")?"USD":/^(ars|\$|peso)/i.test(mo||"")?"ARS":"";
      return {codigo:cod||"",nombre:nom||cod,unidad:uni||"u",precio:num(String(pr||"").replace(/[^\d.,-]/g,"")),rubro:(rb||"").trim(),moneda:mon,proveedor:(pv||"").trim()}}).filter(x=>x.nombre&&!/^(c[oó]digo|nombre)$/i.test(x.codigo||x.nombre));
    const prev=()=>{const r=parse();$("#pg_prev").textContent=r.length?`${r.length} productos detectados. Ej: ${r[0].nombre} – ${r[0].precio}`:""};
    $("#pg_file").onclick=()=>{const i=document.createElement("input");i.type="file";i.accept=".csv,.txt,text/csv,text/plain";
      i.onchange=async()=>{const f=i.files[0];if(!f)return;const b=await f.arrayBuffer();let t=new TextDecoder("utf-8").decode(b);if(t.includes("\ufffd"))t=new TextDecoder("windows-1252").decode(b);
        $("#pg_t").value=t.replace(/^\ufeff/,"");$("#pg_fn").textContent=f.name;prev()};i.click()};
    $("#pg_t").oninput=prev;
    $("#pg_ok").onclick=async()=>{const r=parse();if(!r.length)return toast("No detecté productos");const L=[...lista()],prov=$("#pg_p").value.trim(),rub=$("#pg_r").value,mon=$("#pg_m").value;let n=0,u=0;
      for(const x of r){const k=L.findIndex(i=>(x.codigo&&i.codigo===x.codigo)||(i.nombre||"").toLowerCase()===x.nombre.toLowerCase());
        const d={...(k>=0?L[k]:{id:"p"+Date.now().toString(36)+Math.random().toString(36).slice(2,6),rubro:rub}),...(x.rubro?{rubro:x.rubro}:{}),codigo:x.codigo||(k>=0?L[k].codigo:""),nombre:x.nombre,unidad:x.unidad,precio:x.precio,moneda:x.moneda||mon,proveedor:x.proveedor||prov||(k>=0?L[k].proveedor:""),act:hoy().slice(0,7)};
        if(k>=0){L[k]=d;u++}else{L.push(d);n++}}
      if(await guardarLista(L)){closeSheet();toast(`Listo: ${n} nuevos, ${u} actualizados`);render()}};
  })}
/* calculadora de pared de panel */
function vPared(){const c=S.par||(S.par={largo:"",alto:"2.6",abN:"",abM2:"",esq:"2",caras:"2",esp:"3",panel:"pce10",desp:"5"});const P=lista().filter(i=>i.rubro==="Paneles");
  return `<p class="note" style="margin:0">Poné las medidas y elegí la placa: calcula placas, mallas, cemento, arena y mano de obra con tus precios.</p>
  <section class="card" style="display:flex;flex-direction:column;gap:10px"><div class="two">
    <label class="f">Largo de pared (m)<input data-par="largo" inputmode="decimal" value="${esc(c.largo)}" placeholder="Ej: 20"></label>
    <label class="f">Alto (m)<input data-par="alto" inputmode="decimal" value="${esc(c.alto)}"></label>
    <label class="f">¿Qué placa?<select data-par="panel">${P.map(i=>`<option value="${esc(i.id)}" ${c.panel===i.id?"selected":""}>${esc(i.nombre)}${i.codigo?" ("+esc(i.codigo)+")":""}</option>`).join("")}</select></label>
    <label class="f">Esquinas<input data-par="esq" inputmode="numeric" value="${esc(c.esq)}"></label>
    <label class="f">Aberturas (cantidad)<input data-par="abN" inputmode="numeric" value="${esc(c.abN)}" placeholder="0"></label>
    <label class="f">m² de aberturas en total<input data-par="abM2" inputmode="decimal" value="${esc(c.abM2)}" placeholder="0"></label>
    <label class="f">Caras con revoque<select data-par="caras"><option value="2" ${c.caras==="2"?"selected":""}>Las dos</option><option value="1" ${c.caras==="1"?"selected":""}>Una</option><option value="0" ${c.caras==="0"?"selected":""}>Ninguna</option></select></label>
    <label class="f">Espesor de revoque por cara (cm)<input data-par="esp" inputmode="decimal" value="${esc(c.esp)}"></label>
  </div></section>
  <section class="card" id="par_res">${paredHtml()}</section>
  <div class="row"><button class="btn pri" id="par_pres">Pasar a un presupuesto</button><button class="btn" id="par_copy">Copiar</button></div>`}
function paredCalc(){const c=S.par,L=lista(),by=id=>L.find(i=>i.id===id)||L.find(i=>(i.codigo||"").replace(/\s/g,"").toLowerCase()===String(id).toLowerCase())||null;
  const largo=num(c.largo),alto=num(c.alto),abN=num(c.abN),abM2=num(c.abM2),esq=num(c.esq),caras=+c.caras||0,esp=num(c.esp),desp=num(c.desp)||5;
  if(!largo||!alto)return null;
  const panel=by(c.panel)||L.find(i=>i.rubro==="Paneles");const espP=+(String(panel&&panel.codigo||"").match(/\d+/)||[10])[0];
  const m2=Math.max(0,largo*alto-abM2),m2P=Math.ceil(m2*(1+desp/100)*10)/10,placas=Math.ceil(largo/1.2);
  const piezaAlto=Math.ceil(alto/1.23);
  const perim=abN&&abM2?abN*4*Math.sqrt(abM2/abN):0;
  const vol=m2*caras*esp/100*1.1;
  const rows=[];const add=(prod,d,cant,unid,nota)=>{if(cant>0)rows.push({prod,d,cant:Math.ceil(cant*100)/100,unid,nota,precio:prod?precioARS(prod):0})};
  add(panel,panel?panel.nombre:"Panel EPS",m2P,"m²",`${placas} placas de 1,20 m × ${alto} m · ${fmtN(m2)} m² netos + ${desp}% desperdicio`);
  add(by("mac15"),"Malla angular (esquinas)",esq*2*piezaAlto,"u",`${esq} esquinas × 2 caras × ${piezaAlto} tramos de 1,23 m`);
  add(by("mpc30"),"Malla plana (refuerzo de aberturas)",abN*4*2,"u",`${abN} aberturas × 4 diagonales × 2 caras`);
  add(by(espP>12?"muc1418":"muc0812"),"Malla U (bordes de aberturas)",Math.ceil(perim/1.23),"u",perim?`≈ ${fmtN(perim)} m de bordes`:"");
  if(vol>0){add(by("cemento"),"Cemento portland 50 kg",Math.ceil(vol*(num(S.cfg.mortCem)||8.5)),"bolsa",`${fmtN(vol)} m³ de mortero 1:3 (${caras} cara/s × ${esp} cm, +10%)`);
    add(by("arena"),"Arena gruesa",Math.ceil(vol*(num(S.cfg.mortArena)||1.1)*10)/10,"m³","")}
  const r=S.cfg.rend||{pared:10,revoque:12},jp=Math.ceil(m2/(r.pared||10)*2)/2,jr=caras?Math.ceil(m2*caras/(r.revoque||12)*2)/2:0;
  const mo=[];if(jp)mo.push({d:"Levantar pared de panel",cant:jp,unid:"jornales",precio:precioJ(),jor:jp,nota:`${fmtN(m2)} m² ÷ ${r.pared} m²/jornal`});
  if(jr)mo.push({d:"Revoque",cant:jr,unid:"jornales",precio:precioJ(),jor:jr,nota:`${fmtN(m2*caras)} m² ÷ ${r.revoque} m²/jornal`});
  return {rows,mo,m2}}
const fmtN=n=>(Math.round(n*100)/100).toLocaleString("es-AR");
function paredHtml(){const R=paredCalc();if(!R)return `<div class="empty">Poné el largo y el alto de la pared.</div>`;
  const tm=R.rows.reduce((a,x)=>a+x.cant*x.precio,0),tl=R.mo.reduce((a,x)=>a+x.cant*x.precio,0),falta=R.rows.filter(x=>!x.precio);
  return `<h3 style="margin-bottom:6px">Materiales · ${fmtN(R.m2)} m² de pared</h3><table><tbody>${R.rows.map(x=>`<tr><td>${esc(x.d)}<br><span class="note">${esc(x.nota||"")}</span></td><td style="white-space:nowrap">${fmtN(x.cant)} ${esc(x.unid)}</td><td style="white-space:nowrap">${x.precio?fmt(x.cant*x.precio):`<span class="pill p-warn">sin precio</span>`}</td></tr>`).join("")}</tbody>
    <tfoot><tr><td colspan="2">Materiales</td><td>${fmt(tm)}</td></tr></tfoot></table>
  <h3 style="margin:10px 0 6px">Mano de obra</h3><table><tbody>${R.mo.map(x=>`<tr><td>${esc(x.d)}<br><span class="note">${esc(x.nota)}</span></td><td>${fmtN(x.cant)} jornales</td><td>${fmt(x.cant*x.precio)}</td></tr>`).join("")}</tbody>
    <tfoot><tr><td colspan="2">Total pared</td><td>${fmt(tm+tl)}</td></tr></tfoot></table>
  ${falta.length?`<p class="note" style="margin:8px 0 0;color:var(--warn)">Falta el precio de: ${falta.map(x=>esc(x.d)).join(", ")}. Cargalo en “Lista de precios”.</p>`:""}
  ${ganInterna(R.mo.reduce((a,x)=>a+x.jor,0))}
  <p class="note" style="margin:8px 0 0">Mallas y mortero según criterio general de panel EPS: revisalos con el encargado para cada obra.</p>`}
function bindPrecios(V){
  V.querySelectorAll("[data-ptab]").forEach(b=>b.onclick=()=>{S.filt.ptab=b.dataset.ptab;render()});
  const q=V.querySelector("#li_q");if(q)q.oninput=()=>{S.filt.liq=q.value;$("#li_list").innerHTML=listaItemsHtml();bindProd(V)};
  const r=V.querySelector("#li_r");if(r)r.onchange=()=>{S.filt.lir=r.value;$("#li_list").innerHTML=listaItemsHtml();bindProd(V)};
  const pv=V.querySelector("#li_pv");if(pv)pv.onchange=()=>{S.filt.lip=pv.value;$("#li_list").innerHTML=listaItemsHtml();bindProd(V)};
  bindProd(V);
  const n=V.querySelector("#li_new");if(n)n.onclick=()=>openProd();
  const pg=V.querySelector("#li_paste");if(pg)pg.onclick=()=>openPegar();
  const cs=V.querySelector("#li_csv");if(cs)cs.onclick=()=>saveFile("lista-de-precios.csv",[["Código","Nombre","Rubro","Unidad","Precio","Moneda","Precio en pesos","Proveedor","Actualizado"],...listaFiltrada().map(i=>[i.codigo,i.nombre,i.rubro,i.unidad,i.precio,i.moneda,Math.round(precioARS(i)),i.proveedor,i.act])]);
  V.querySelectorAll("[data-par]").forEach(i=>i.oninput=i.onchange=()=>{S.par[i.dataset.par]=i.value;$("#par_res").innerHTML=paredHtml()});
  const pp=V.querySelector("#par_pres");if(pp)pp.onclick=()=>{const R=paredCalc();if(!R)return toast("Poné el largo y el alto");
    openPres(null,[...R.rows.map(x=>({d:x.d,cant:x.cant,unid:x.unid,precio:Math.round(x.precio*100)/100})),...R.mo.map(x=>({d:x.d,cant:x.cant,unid:"jornales",precio:x.precio,jor:x.jor}))])};
  const pc=V.querySelector("#par_copy");if(pc)pc.onclick=()=>{const R=paredCalc();if(!R)return;
    const t=`Pared ${S.par.largo} m × ${S.par.alto} m (${fmtN(R.m2)} m²)\n`+[...R.rows,...R.mo].map(x=>`• ${x.d}: ${fmtN(x.cant)} ${x.unid}${x.precio?" – "+fmt(x.cant*x.precio):""}`).join("\n");
    navigator.clipboard.writeText(t).then(()=>toast("Copiado"))};
}
function bindProd(V){V.querySelectorAll("[data-prod]").forEach(b=>b.onclick=()=>openProd(lista().find(x=>x.id===b.dataset.prod)))}


/* ---------- caja y gastos personales de Federico ---------- */
const RUBROS_FEDE=["Casa","Familia","Auto particular","Tarjeta personal","Salud","Comida y salidas","Impuestos y servicios","Retiro en efectivo","Otros"];
const esPersonalFede=m=>m.tipo==="egreso"&&(m.obra==="_federico"||m.categoria==="Personal Federico");
function grupoSalida(m){if(esPersonalFede(m))return "Gastos personales";if(m.obra&&m.obra.startsWith("_"))return "Empresa";return "Obras"}
function vFede(){
  if(!isAdmin())return `<div class="empty">Solo administración.</div>`;
  const C="Federico",f=S.filt,mes=f.fmes||hoy().slice(0,7);
  const meses=[...new Set(S.movs.map(m=>(m.fecha||"").slice(0,7)).filter(Boolean).concat(hoy().slice(0,7)))].sort().reverse();
  const desde=S.cfg.cajasDesde||"";const enMes=m=>mes==="todo"?(m.fecha||"")>=desde:(m.fecha||"").startsWith(mes);
  const M=S.movs.filter(enMes);
  const entr=M.filter(m=>(m.tipo==="ingreso"&&m.caja===C)||(m.tipo==="pase"&&m.cajaDestino===C));
  const sal=M.filter(m=>(m.tipo==="egreso"&&m.caja===C&&m.pago!=="tarjeta")||(m.tipo==="pase"&&m.caja===C)||(m.tipo==="pagoTarjeta"&&m.caja===C));
  const pers=M.filter(esPersonalFede);
  const sum=L=>L.reduce((a,m)=>a+(+m.monto||0),0);
  const gE={},gS={},gP={};
  for(const m of entr){const k=m.tipo==="pase"?"Pases desde caja "+m.caja:(m.obra&&!m.obra.startsWith("_")?"Cobros de obras":"Otras entradas");(gE[k]=gE[k]||[]).push(m)}
  for(const m of sal){const k=m.tipo==="pase"?"Pases a otras cajas":grupoSalida(m);(gS[k]=gS[k]||[]).push(m)}
  for(const m of pers){const k=m.rubroPersonal||"Sin clasificar";(gP[k]=gP[k]||[]).push(m)}
  const otrasCajas=pers.filter(m=>m.caja!==C);
  const item=m=>`<button class="item" data-edit-mov="${esc(m.id)}"><span class="t">${esc(m.detalle||m.categoria||"")}</span><span class="s">${esc(fdate(m.fecha))} · ${m.tipo==="pase"?`${esc(m.caja)} → ${esc(m.cajaDestino)}`:esc(obraNombre(m.obra))+(m.rubroPersonal?" · "+esc(m.rubroPersonal):"")} · Caja ${esc(m.caja)}</span><span class="m">${fmt(m.monto)}</span></button>`;
  const grupos=(G,signo)=>Object.entries(G).sort((a,b)=>sum(b[1])-sum(a[1])).map(([k,L])=>`<details class="grpd"><summary><span>${esc(k)} <span class="note">(${L.length})</span></span><b class="${signo}">${fmt(sum(L))}</b></summary><div class="list">${L.sort((a,b)=>(b.fecha||"").localeCompare(a.fecha||"")).map(item).join("")}</div></details>`).join("")||`<div class="empty">Nada en este período.</div>`;
  const te=sum(entr),ts=sum(sal),tp=sum(pers);
  return `<div class="row between"><h2>Caja y gastos de Federico</h2>
    <label class="f" style="min-width:160px">Mes<select id="fdMes"><option value="todo" ${mes==="todo"?"selected":""}>${desde?"Todo desde "+esc(fdate(desde)):"Todos"}</option>${meses.filter(m=>!desde||m>=desde.slice(0,7)).map(m=>`<option value="${m}" ${mes===m?"selected":""}>${esc(mlabel(m))}</option>`).join("")}</select></label></div>
  <div class="grid"><div class="card stat"><div class="lbl">Saldo hoy en su caja</div><div class="num ${saldoCaja(C)<0?"neg":""}">${fmt(saldoCaja(C))}</div></div>
    <div class="card stat"><div class="lbl">Entró ${mes==="todo"?"":"en el mes"}</div><div class="num pos">${fmt(te)}</div></div>
    <div class="card stat"><div class="lbl">Salió ${mes==="todo"?"":"en el mes"}</div><div class="num neg">${fmt(ts)}</div></div>
    <div class="card stat"><div class="lbl">Gastos personales</div><div class="num neg">${fmt(tp)}</div></div></div>
  <section class="card"><h3 style="margin-bottom:6px">Qué entró a la caja de Federico</h3>${grupos(gE,"pos")}</section>
  <section class="card"><h3 style="margin-bottom:6px">En qué salió</h3><p class="note" style="margin:0 0 6px">Obras, empresa, gastos personales y pases a otras cajas. Tocá un grupo para ver cada carga.</p>${grupos(gS,"neg")}</section>
  <section class="card"><h3 style="margin-bottom:6px">Gastos personales de Federico por rubro</h3>
    <p class="note" style="margin:0 0 6px">Cuenta todos sus gastos personales, salgan de su caja o de otra${otrasCajas.length?` (${otrasCajas.length} pagados desde otras cajas: ${fmt(sum(otrasCajas))})`:""}.</p>${grupos(gP,"neg")}</section>
  <div class="fab"><button class="btn pri" id="fdNew">+ Gasto personal de Federico</button></div>`;
}
function bindFede(V){const s=V.querySelector("#fdMes");if(s)s.onchange=()=>{S.filt.fmes=s.value;render()};
  const n=V.querySelector("#fdNew");if(n)n.onclick=()=>openMov(null,{tipo:"egreso",caja:"Federico",obra:"_federico",categoria:"Personal Federico"});
  V.querySelectorAll("[data-edit-mov]").forEach(b=>b.onclick=()=>openMov(S.movs.find(x=>x.id===b.dataset.editMov)))}


/* ---------- dólares: saldos y a cuánto nos tomaron el dólar ---------- */
function vUsd(){
  if(!isAdmin())return `<div class="empty">Solo administración.</div>`;
  const mes=S.filt.umes||"todo";
  const C=S.movs.filter(m=>m.tipo==="cambio"&&+m.usd&&(mes==="todo"||(m.fecha||"").startsWith(mes))).sort((a,b)=>(b.fecha||"").localeCompare(a.fecha||"")||(b.creado||0)-(a.creado||0));
  const meses=[...new Set(S.movs.filter(m=>m.tipo==="cambio").map(m=>(m.fecha||"").slice(0,7)))].sort().reverse();
  const tu=C.reduce((a,m)=>a+(+m.usd||0),0),tp=C.reduce((a,m)=>a+(+m.monto||0),0);
  const conBlue=C.filter(m=>+m.cotizacionBlue),perd=conBlue.reduce((a,m)=>a+(+m.usd)*(+m.cotizacionBlue)-(+m.monto),0);
  const cajasU=CAJAS.map(c=>[c,saldoUsd(c)]).filter(([,u])=>u);
  return `<div class="row between"><h2>Dólares y cambios</h2><button class="btn pri sm" id="usdCambio">+ Cambié dólares</button></div>
  <section class="card"><h3 style="margin-bottom:6px">Dólares en cada caja</h3>
    ${cajasU.length?`<div class="grid">${cajasU.map(([c,u])=>`<div class="stat"><div class="lbl">${esc(c)}</div><div class="num ${u<0?"neg":""}">${fmtU(u)}</div></div>`).join("")}</div>`:`<div class="empty">Ninguna caja tiene dólares. Cargá el arranque en Ajustes → “Arranque de cada caja”.</div>`}
    <p class="note" style="margin:6px 0 0">Total: <b>${fmtU(cajasU.reduce((a,[,u])=>a+u,0))}</b></p></section>
  <section class="card"><div class="row between"><h3>¿A cuánto nos tomaron el dólar?</h3>
    <select id="usdMes" style="max-width:180px"><option value="todo">Todos</option>${meses.map(m=>`<option value="${m}" ${mes===m?"selected":""}>${esc(mlabel(m))}</option>`).join("")}</select></div>
    ${C.length?`<div class="grid" style="margin:8px 0"><div class="stat"><div class="lbl">Cambiados</div><div class="num">${fmtU(tu)}</div></div><div class="stat"><div class="lbl">Recibimos</div><div class="num">${fmt(tp)}</div></div><div class="stat"><div class="lbl">Promedio</div><div class="num">${fmt(tu?tp/tu:0)}</div></div></div>
    <div class="list">${C.map(m=>{const c=+m.monto/(+m.usd),b=+m.cotizacionBlue;return `<button class="item" data-edit-mov="${esc(m.id)}"><span class="t">${esc(fdate(m.fecha))} · Caja ${esc(m.caja)}: ${fmtU(m.usd)} → ${fmt(m.monto)}</span><span class="s">A ${fmt(c)} por dólar${m.detalle?" · "+esc(m.detalle):""}</span><span class="m">${fmt(c)}</span></button>`}).join("")}</div>
`:`<div class="empty">Todavía no hay cambios cargados. Cuando cambien dólares, tocá “+ Cambié dólares”.</div>`}</section>`}
function bindUsd(V){const s=V.querySelector("#usdMes");if(s)s.onchange=()=>{S.filt.umes=s.value;render()};
  const b=V.querySelector("#usdCambio");if(b)b.onclick=()=>openMov(null,{tipo:"cambio",caja:"Numa"})}


/* ---------- tarjetas de crédito: compras en cuotas que no tocan la caja hasta que se paga el resumen ---------- */
function sigMes(ym,k=1){const [y,mm]=ym.split("-").map(Number);const d=new Date(y,mm-1+k,1);return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")}
const duenoTarjeta=t=>CAJAS.find(c=>(t||"").toLowerCase().includes(c.toLowerCase()))||"General";
function cuotasDe(m){const n=Math.max(1,+m.cuotas||1),v=(+m.monto||0)/n,m1=m.mesPrimerResumen||sigMes((m.fecha||hoy()).slice(0,7));return Array.from({length:n},(_,i)=>({mes:sigMes(m1,i),monto:v,n:i+1,de:n,m}))}
function vTarjetas(){
  if(!isAdmin())return `<div class="empty">Solo administración.</div>`;
  const TARJ=S.cfg.tarjetas&&S.cfg.tarjetas.length?S.cfg.tarjetas:["Bancor Federico"];
  const compras=S.movs.filter(m=>m.pago==="tarjeta"),pagos=S.movs.filter(m=>m.tipo==="pagoTarjeta");
  const mesAct=hoy().slice(0,7);
  return `<div class="row between"><h2>Tarjetas de crédito</h2><button class="btn sm" id="tjNueva">+ Tarjeta</button></div>
  <p class="note" style="margin:0">Las compras con tarjeta cuentan como gasto de la obra o la empresa el día de la compra, pero no tocan ninguna caja. La caja baja recién cuando se paga el resumen.</p>
  ${TARJ.map(t=>{const C=compras.filter(m=>m.tarjeta===t),P=pagos.filter(m=>m.tarjeta===t);
    const deuda=C.reduce((a,m)=>a+(+m.monto||0),0)-P.reduce((a,m)=>a+(+m.monto||0),0);
    const porMes={};for(const m of C)for(const q of cuotasDe(m))(porMes[q.mes]=porMes[q.mes]||[]).push(q);
    const pagoMes=mes=>P.filter(x=>x.mesResumen===mes).reduce((a,x)=>a+(+x.monto||0),0);
    const meses=Object.keys(porMes).sort().filter(ms=>ms>=sigMes(mesAct,-2));
    return `<section class="card"><div class="row between"><h3>${esc(t)}</h3><div style="text-align:right"><div class="note">Deuda total</div><b class="${deuda>0?"neg":""}">${fmt(deuda)}</b></div></div>
      <h4 style="margin:10px 0 4px">Cuotas por resumen</h4>
      ${meses.length?meses.map(ms=>{const L=porMes[ms],tot=L.reduce((a,q)=>a+q.monto,0),pg=pagoMes(ms);
        return `<details class="grpd"><summary><span>${esc(mlabel(ms))} <span class="note">(${L.length} cuota${L.length>1?"s":""})</span>${pg?` <span class="pill ${pg+1>=tot?"p-good":"p-warn"}">${pg+1>=tot?"Pagado":"Pagado "+fmt(pg)}</span>`:""}</span><b>${fmt(tot)}</b></summary>
          <div class="list">${L.map(q=>`<button class="item" data-edit-mov="${esc(q.m.id)}"><span class="t">${esc(q.m.detalle||q.m.categoria||"Compra")}</span><span class="s">Cuota ${q.n} de ${q.de} · compra ${esc(fdate(q.m.fecha))} · ${esc(obraNombre(q.m.obra))}</span><span class="m">${fmt(q.monto)}</span></button>`).join("")}</div>
          ${pg+1>=tot?"":`<div class="row" style="margin:6px 0 10px"><button class="btn sm pri" data-pagar="${esc(t)}|${ms}|${Math.round((tot-pg)*100)/100}">Pagar resumen de ${esc(mlabel(ms))}</button></div>`}</details>`}).join(""):`<div class="empty">Sin compras con esta tarjeta todavía.</div>`}
      ${P.length?`<h4 style="margin:10px 0 4px">Pagos de resumen</h4><div class="list">${P.sort((a,b)=>(b.fecha||"").localeCompare(a.fecha||"")).map(x=>`<button class="item" data-edit-mov="${esc(x.id)}"><span class="t">Resumen ${esc(mlabel(x.mesResumen||""))}</span><span class="s">${esc(fdate(x.fecha))} · pagado desde la caja ${esc(x.caja)}</span><span class="m">${fmt(x.monto)}</span></button>`).join("")}</div>`:""}
    </section>`}).join("")}`}
function openPagoTarjeta(t,mes,monto){openSheet(`<form id="fpt" style="display:flex;flex-direction:column;gap:12px">${sheetHead("Pagar resumen "+esc(t))}
    <div class="two"><label class="f">Resumen de<input type="month" id="pt_mes" value="${esc(mes)}"></label><label class="f">Fecha de pago<input type="date" id="pt_f" value="${hoy()}"></label>
    <label class="f">Monto pagado<input id="pt_m" inputmode="decimal" value="${monto}"></label><label class="f">Sale de la caja<select id="pt_c">${CAJAS.map(c=>`<option ${c===duenoTarjeta(t)?"selected":""}>${c}</option>`).join("")}</select></label></div>
    <p class="note" style="margin:0">Baja la plata de esa caja. No se suma como gasto otra vez: el gasto ya se contó el día de cada compra.</p>
    <button class="btn pri" type="submit">Registrar pago</button></form>`,sh=>{sh.querySelector("[data-close]").onclick=closeSheet;
    $("#fpt").onsubmit=async ev=>{ev.preventDefault();const v=num($("#pt_m").value);if(!v)return toast("Falta el monto");
      try{await db.collection("movimientos").doc().set({tipo:"pagoTarjeta",tarjeta:t,mesResumen:$("#pt_mes").value,fecha:$("#pt_f").value,caja:$("#pt_c").value,monto:v,detalle:`Pago resumen ${t} ${mlabel($("#pt_mes").value)}`,categoria:"Pago de tarjeta",obra:"_empresa",creado:Date.now()});closeSheet();toast("Pago registrado")}catch(e){toast(errMsg(e))}}})}
function bindTarjetas(V){V.querySelectorAll("[data-pagar]").forEach(b=>b.onclick=()=>{const [t,ms,mo]=b.dataset.pagar.split("|");openPagoTarjeta(t,ms,mo)});
  V.querySelectorAll("[data-edit-mov]").forEach(b=>b.onclick=()=>{const m=S.movs.find(x=>x.id===b.dataset.editMov);if(m)openMov(m)});
  const n=V.querySelector("#tjNueva");if(n)n.onclick=async()=>{const t=(prompt("Nombre de la tarjeta (por ejemplo: Visa Macro Ana)")||"").trim();if(!t)return;
    const L=[...new Set([...(S.cfg.tarjetas||["Bancor Federico"]),t])];const {id:_i,_por:_p,...resto}=S.cfg;try{await db.doc("config/general").set({...resto,tarjetas:L});toast("Tarjeta agregada")}catch(e){toast(errMsg(e))}}}


/* ---------- planilla de sueldos desde PDF ---------- */
let _pdfjs=null;
function cargarPdfJs(){if(window.pdfjsLib)return Promise.resolve(window.pdfjsLib);if(_pdfjs)return _pdfjs;
  _pdfjs=new Promise((ok,no)=>{const sc=document.createElement("script");sc.src="vendor/pdfjs/pdf.min.js";sc.onload=()=>{window.pdfjsLib.GlobalWorkerOptions.workerSrc="vendor/pdfjs/pdf.worker.min.js";ok(window.pdfjsLib)};sc.onerror=()=>no(new Error("No se pudo cargar el lector de PDF"));document.head.appendChild(sc)});return _pdfjs}
const nrmTxt=x=>String(x||"").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/[^a-z0-9 ]/g," ").replace(/\s+/g," ").trim();
const plata=x=>{const t=String(x||"").trim();if(!t||t==="-"||t==="—")return 0;return +(t.replace(/[^\d]/g,""))||0};
async function leerPlanillaPDF(file){
  const lib=await cargarPdfJs();const pdf=await lib.getDocument({data:await file.arrayBuffer()}).promise;const items=[];
  for(let p=1;p<=pdf.numPages;p++){const pg=await pdf.getPage(p);const tc=await pg.getTextContent();for(const it of tc.items){if(!it.str||!it.str.trim())continue;items.push({p,x:it.transform[4],y:it.transform[5],w:it.width||0,s:it.str.trim()})}}
  if(!items.length)throw new Error("El PDF no tiene texto (¿es una foto o un escaneo?).");
  const lineas=[];for(const it of items.sort((a,b)=>a.p-b.p||b.y-a.y||a.x-b.x)){const L=lineas.find(l=>l.p===it.p&&Math.abs(l.y-it.y)<3);if(L)L.it.push(it);else lineas.push({p:it.p,y:it.y,it:[it]})}
  lineas.forEach(l=>{l.it.sort((a,b)=>a.x-b.x);l.txt=l.it.map(i=>i.s).join(" ")});
  const todo=lineas.map(l=>l.txt).join("\n");
  const anio=(todo.match(/\b(20\d\d)\b/)||[,new Date().getFullYear()])[1];
  let desde="",hasta="";const mm=todo.match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\s*al\s*(?:[a-záéíóúñ]+\s+)?(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?/i);
  if(mm){const y1=mm[3]||mm[6]||anio,y2=mm[6]||anio;desde=`${y1}-${mm[2].padStart(2,"0")}-${mm[1].padStart(2,"0")}`;hasta=`${y2}-${mm[5].padStart(2,"0")}-${mm[4].padStart(2,"0")}`}
  const hi=lineas.findIndex(l=>/empleado/i.test(l.txt)&&/saldo/i.test(l.txt));if(hi<0)throw new Error("No encontré la fila de títulos (Empleado … Saldo a pagar).");
  const H=lineas[hi];const COLS=[["nombre",/empleado|nombre/i],["obra",/^obra/i],["modalidad",/modalidad|tipo/i],["dias",/d[ií]as/i],["jornal",/^jornal/i],["fijo",/fijo/i],["bruto",/bruto/i],["adelanto",/adelanto/i],["pasajes",/pasaje|descuento/i],["saldo",/saldo/i],["firma",/firma/i]];
  const cols=[];for(const it of H.it){const c=COLS.find(([k,re])=>re.test(it.s)&&!cols.some(x=>x.k===k));if(c)cols.push({k:c[0],cx:it.x+it.w/2})}
  const filas=[],notas=[];let enNotas=false;
  for(let i=hi+1;i<lineas.length;i++){const l=lineas[i];
    if(/^total\b/i.test(l.txt)){continue}
    if(/^notas?\b/i.test(l.txt)){enNotas=true;continue}
    if(enNotas||/^[•\-*·]/.test(l.txt)){if(l.txt.replace(/^[•\-*·]\s*/,""))notas.push(l.txt.replace(/^[•\-*·]\s*/,""));continue}
    if(/empleado/i.test(l.txt)&&/saldo/i.test(l.txt))continue;
    const f={};for(const it of l.it){const c=cols.reduce((a,b)=>Math.abs(b.cx-(it.x+it.w/2))<Math.abs(a.cx-(it.x+it.w/2))?b:a);f[c.k]=(f[c.k]?f[c.k]+" ":"")+it.s}
    if(!f.nombre||!(f.saldo||f.bruto))continue;
    filas.push({nombre:f.nombre.trim(),obraTxt:(f.obra||"").trim(),fijoTipo:/fijo/i.test(f.modalidad||""),dias:num(f.dias)||0,jornal:plata(f.jornal),fijo:plata(f.fijo),bruto:plata(f.bruto),adelanto:plata(f.adelanto),pasajes:plata(f.pasajes),saldo:plata(f.saldo)})}
  if(!filas.length)throw new Error("No encontré filas de empleados en el PDF.");
  return {desde,hasta,filas,notas}}
function elegirArchivo(){return new Promise(res=>{const i=document.createElement("input");i.type="file";i.style.display="none";document.body.appendChild(i);i.onchange=()=>{res(i.files[0]);i.remove()};i.click()})}
async function subirPlanillaPDF(comoEnc){
  const f=await elegirArchivo();if(!f)return;toast("Leyendo la planilla…");
  let R;try{R=await leerPlanillaPDF(f)}catch(e){return alert("No pude leer la planilla: "+(e.message||e)+"\n\nTiene que ser un PDF con texto, como el que se arma en la computadora (no una foto).")}
  if(comoEnc)return enviarPlanillaEnc(R);
  revisarPlanilla(R)}
function empPorNombre(n){const t=nrmTxt(n);const L=S.emp||[];
  return L.find(e=>nrmTxt(e.nombre)===t)||L.find(e=>nrmTxt(e.notas).split(" ").includes(t)&&t.length>3)||L.find(e=>t.startsWith(nrmTxt(e.nombre)+" ")||nrmTxt(e.nombre).startsWith(t+" "))||L.find(e=>t.split(" ")[0]===nrmTxt(e.nombre).split(" ")[0]&&t.split(" ").length===1)||null}
function obraPorTexto(t){const n=nrmTxt(t);if(!n)return "";const al=({"v gral belgrano":"emilia","villa gral belgrano":"emilia","villa general belgrano":"emilia","vgb":"emilia"})[n]||(S.cfg.aliasObras||{})[n];if(al&&S.obras.some(o=>o.id===al))return al;
  const O=S.obras.filter(o=>!o.id.startsWith("_"));const o=O.find(o=>nrmTxt(o.nombre)===n)||O.find(o=>nrmTxt(o.nombre).includes(n)||n.includes(nrmTxt(o.nombre).split(" ")[0]+" ")||nrmTxt(o.nombre).split(" ")[0]===n.split(" ")[0]);return o?o.id:""}
function revisarPlanilla(R){
  const filas=R.filas.map(f=>{const e=empPorNombre(f.nombre);return {...f,empId:e?e.id:"",obra:f.fijoTipo?"":obraPorTexto(f.obraTxt)}});
  const tot=filas.reduce((a,f)=>a+f.saldo,0),obrasOpt=S.obras.filter(o=>!o.id.startsWith("_"));
  openSheet(`<div style="display:flex;flex-direction:column;gap:10px">${sheetHead("Revisar planilla de sueldos")}
    ${R.subidaPor?`<p class="note" style="margin:0">Subida por ${esc(R.subidaPor)}.</p>`:""}
    <div class="two"><label class="f">Desde<input type="date" id="pp_d" value="${esc(R.desde)}"></label><label class="f">Hasta (día de pago)<input type="date" id="pp_h" value="${esc(R.hasta)}"></label></div>
    <div class="list">${filas.map((f,i)=>{const e=S.emp.find(x=>x.id===f.empId);const cambioJ=e&&!f.fijoTipo&&f.jornal&&+e.jornal!==f.jornal;
      return `<div class="item" style="cursor:default;display:block">
      <div class="row between"><b>${esc(f.nombre)}</b><b>${fmt(f.saldo)}</b></div>
      <div class="two" style="margin-top:6px"><label class="f">Empleado<select data-pe="${i}"><option value="">${e?"":"⚠ No está: crear empleado nuevo"}</option>${S.emp.filter(x=>x.activo!==false||x.id===f.empId).map(x=>`<option value="${esc(x.id)}" ${x.id===f.empId?"selected":""}>${esc(x.nombre)}</option>`).join("")}</select></label>
      ${f.fijoTipo?`<span class="note" style="align-self:end">Sueldo fijo ${fmt(f.fijo||f.bruto)}</span>`:`<label class="f">Obra ${f.obraTxt?`(“${esc(f.obraTxt)}”)`:"(vacía en el PDF)"}<select data-po="${i}"><option value="">${f.obra?"":"⚠ Elegí la obra"}</option>${obrasOpt.map(o=>`<option value="${esc(o.id)}" ${o.id===f.obra?"selected":""}>${esc(o.nombre)}</option>`).join("")}</select></label>`}</div>
      <p class="note" style="margin:4px 0 0">${f.fijoTipo?"":`${f.dias} días × ${fmt(f.jornal)} = ${fmt(f.bruto)}`}${f.adelanto?` · adelantos − ${fmt(f.adelanto)}`:""}${f.pasajes?` · pasajes − ${fmt(f.pasajes)}`:""}${cambioJ?` · <b style="color:var(--warn)">el jornal cambió: ficha ${fmt(e.jornal)} → planilla ${fmt(f.jornal)} (se actualiza la ficha)</b>`:""}</p></div>`}).join("")}</div>
    <div class="row between"><b>Total a pagar</b><b>${fmt(tot)}</b></div>
    ${R.notas&&R.notas.length?`<section class="card" style="margin:0"><b>Notas de la planilla</b><ul style="margin:6px 0 0 18px;padding:0">${R.notas.map(n=>`<li>${esc(n)}</li>`).join("")}</ul></section>`:""}
    <p class="note" style="margin:0">Se guarda como la planilla de esa semana. Después tocá “Registrar pago” para elegir de qué caja salió.</p>
    <button class="btn pri" id="pp_ok">Guardar planilla</button></div>`,sh=>{
    sh.querySelector("[data-close]").onclick=closeSheet;
    sh.querySelectorAll("[data-pe]").forEach(x=>x.onchange=()=>filas[+x.dataset.pe].empId=x.value);
    sh.querySelectorAll("[data-po]").forEach(x=>x.onchange=()=>filas[+x.dataset.po].obra=x.value);
    $("#pp_ok").onclick=async()=>{const desde=$("#pp_d").value,hasta=$("#pp_h").value;if(!desde||!hasta)return toast("Faltan las fechas de la semana");
      if(filas.some(f=>!f.fijoTipo&&!f.obra)&&!confirm("Hay personas sin obra elegida: su sueldo no se va a repartir en ninguna obra. ¿Guardar igual?"))return;
      try{const alias={...(S.cfg.aliasObras||{})};
        for(const f of filas){
          if(!f.empId){const id=nrmTxt(f.nombre).replace(/ /g,"-")||("emp"+Date.now());await db.collection("empleados").doc(id).set({nombre:f.nombre,tipo:f.fijoTipo?"fijo":"jornal",jornal:f.fijoTipo?0:f.jornal,sueldoFijo:f.fijoTipo?(f.fijo||f.bruto):0,activo:true,notas:"Alta desde planilla "+fdate(desde),creado:Date.now()});f.empId=id}
          else{const e=S.emp.find(x=>x.id===f.empId);if(e&&!f.fijoTipo&&f.jornal&&+e.jornal!==f.jornal){const {id:_i,_por:_p,...r}=e;await db.collection("empleados").doc(e.id).set({...r,jornal:f.jornal,notas:((e.notas||"")+` · Desde ${fdate(desde)} ${fmt(f.jornal)} por día`).replace(/^ · /,"")})}}
          if(f.obraTxt&&f.obra)alias[nrmTxt(f.obraTxt)]=f.obra}
        const F=filas.map(f=>{const e=S.emp.find(x=>x.id===f.empId);return {empId:f.empId,nombre:e?e.nombre:f.nombre,tipo:f.fijoTipo?"fijo":"jornal",obra:f.obra||"",dias:f.dias,jornal:f.fijoTipo?0:f.jornal,fijo:f.fijoTipo?(f.fijo||f.bruto):0,total:f.bruto||f.saldo+f.adelanto+f.pasajes,adelanto:f.adelanto,desc:f.pasajes,saldo:f.saldo}});
        const T=F.reduce((a,f)=>({t:a.t+f.total,ad:a.ad+f.adelanto,de:a.de+f.desc,sa:a.sa+f.saldo}),{t:0,ad:0,de:0,sa:0});
        const prev=S.liqs.find(l=>l.id==="sem-"+desde)||{};
        await db.collection("sueldos").doc("sem-"+desde).set({desde,hasta,caja:prev.caja||"Numa",filas:F,total:T.t,adelanto:T.ad,desc:T.de,saldo:T.sa,pagado:!!prev.pagado,fechaPago:prev.fechaPago||"",movIds:prev.movIds||{},...(prev.pagos?{pagos:prev.pagos,pagadoMonto:prev.pagadoMonto}:{}),nota:(R.notas||[]).join(" · "),origen:R.subidaPor?"PDF de "+R.subidaPor:"PDF",creado:prev.creado||Date.now()});
        if(JSON.stringify(alias)!==JSON.stringify(S.cfg.aliasObras||{})){const {id:_i,_por:_p,...resto}=S.cfg;await db.doc("config/general").set({...resto,aliasObras:alias})}
        if(R.pendId)await db.collection("sueldos").doc(R.pendId).delete();
        closeSheet();toast("Planilla guardada");liqAbrir(desde,hasta);S.filt.sue="liq";location.hash="sueldos";render()
      }catch(e){toast(errMsg(e))}};
  })}
/* ---------- avisos de carga repetida ---------- */
function posiblesDuplicados(d,selfId){const mo=+d.monto||0;if(!mo)return [];const t0=new Date((d.fecha||hoy())+"T12:00").getTime();
  return S.movs.filter(m=>m.id!==selfId&&m.tipo===d.tipo&&m.caja===d.caja&&(d.tipo!=="pase"||m.cajaDestino===d.cajaDestino)&&Math.abs((+m.monto||0)-mo)<1&&Math.abs(new Date((m.fecha||"")+"T12:00").getTime()-t0)<=3*864e5)}
function confirmarDuplicado(d,selfId){const L=posiblesDuplicados(d,selfId);if(!L.length)return true;
  return confirm(`⚠️ Ojo: ya hay ${L.length===1?"un movimiento igual cargado":L.length+" movimientos iguales cargados"}:\n\n${L.slice(0,4).map(m=>`• ${fdate(m.fecha)} · ${m.caja}${m.cajaDestino?" → "+m.cajaDestino:""} · ${fmt(m.monto)} · ${m.detalle||m.categoria||""}`).join("\n")}\n\n¿Es otro distinto y lo querés cargar igual?`)}

/* ---------- planilla de sueldos que arma el encargado (Lucas) ---------- */
const puedeSue=()=>!isEnc()||!!(S.perfil&&S.perfil.ver_sueldos);
const PL_FORMAS=[["efectivo","Efectivo"],["transferencia","Transferencia"]];
function plCaja(){return isEnc()?(S.perfil&&S.perfil.caja)||"Lucas":(S.plCajaAdm||"Lucas")}
/* id de la planilla guardada de la semana: la de Lucas sigue como siempre (sem-fecha); las de otras cajas llevan la caja al final */
function plLiqId(P){return "sem-"+P.desde+(P.caja==="Lucas"?"":"-"+nrmTxt(P.caja).replace(/[^a-z0-9]+/g,""))}
/* caja de una semana cerrada desde la planilla de la app ("" si es de la planilla vieja de Sueldos) */
function plLiqCaja(l){if(!l||!l.desde||!/^Planilla cargada por/.test(l.nota||""))return "";if(l.id==="sem-"+l.desde)return "Lucas";
  const suf=String(l.id||"").slice(("sem-"+l.desde+"-").length);return CAJAS.find(c=>nrmTxt(c).replace(/[^a-z0-9]+/g,"")===suf)||""}
const plPer=P=>`semana ${fdate(P.desde)} al ${fdate(P.hasta)}`;
function plDetalle(P,f){return (f.tipo==="fijo"?`Sueldo ${f.nombre}`:`Jornales ${f.nombre} – ${plGrupo(f)}`)+` – ${plPer(P)}${f.forma==="transferencia"?" (transferencia)":""}${+f.deuda>0&&(+f.pagado||0)>0?` (incluye ${fmt(f.deuda)} adeudado)`:""}`}
/* semana ya cerrada: se arma la planilla como quedó, para verla y poder reabrirla */
function plDesdeLiq(l,caja){const pagos=pagosDe(l),usados=new Set();
  const filas=(l.filas||[]).map(f=>{const e=S.emp.find(x=>x.id===f.empId),o=S.obras.find(x=>x.id===f.obra);
    const mv=S.movs.find(m=>m.empleadoId===f.empId&&m.planilla&&!usados.has(m.id)&&pagos.some(x=>x.movId===m.id));if(mv)usados.add(mv.id);
    const g=plCalc({empId:f.empId,nombre:f.nombre,tipo:f.tipo==="fijo"?"fijo":"jornal",obra:f.obra||"",obraNombre:o?o.nombre:"",dias:+f.dias||0,jornal:+f.jornal||0,fijo:+f.fijo||0,adelanto:+f.adelanto||0,ajuste:-(+f.desc||0),
      forma:f.forma||"efectivo",paga:f.paga||caja,pagado:f.pagado!=null&&f.pagado!==""?+f.pagado:null,pagadoAuto:false,nota:f.nota||"",periodo:(e&&e.periodo)||"semanal",incluir:f.tipo==="fijo"&&f.sinSueldo?false:true,
      deuda:+f.deuda||0,deudaDesde:f.deudaDesde||"",deudaManual:true,noCobra:!!f.noCobra,extra:!e,movId:mv?mv.id:null,pagadoFecha:mv?mv.fecha:null});
    g.pagadoAuto=!g.movId&&Math.abs(g.pagado-g.saldo)<0.5;return g});
  const sob=S.movs.find(m=>m.tipo==="pase"&&m.caja===caja&&m.fecha===l.hasta&&m.detalle==="Sobrante de sueldos "+plPer(l));
  return {id:"pend-"+caja.toLowerCase()+"-"+l.desde,origen:"app",estado:"cerrada",pendiente:true,desde:l.desde,hasta:l.hasta,caja,filas,recibido:[],sobranteDestino:sob?sob.cajaDestino:"",notas:"",
    liqId:l.id,pagadoLiq:pagadoDe(l),sobrantePrev:sob?sob.id:"",pagosPrev:pagos.filter(x=>!usados.has(x.movId)).map(x=>({...x}))}}
function plGrupo(f){if(f.tipo==="fijo")return "Sueldos fijos";const o=S.obras.find(x=>x.id===f.obra);return o?o.nombre:(f.obraNombre||"Sin obra")}
/* adelantos que el encargado cargó en su caja esa semana, repartidos entre los nombrados en el detalle */
function plAdelantos(desde,hasta,caja){const emps=S.emp.filter(e=>e.activo!==false),out={};
  for(const m of S.movs.filter(m=>m.tipo==="egreso"&&(m.caja===caja||m.planillaCaja===caja)&&!m.planilla&&!/^sueldos/i.test(m.categoria||"")&&m.fecha>=desde&&m.fecha<=hasta)){
    const det=" "+nrmTxt(m.detalle)+" ";if(!m.empleadoId&&!/adelanto/.test(det)&&!/adelanto/i.test(m.categoria||""))continue;
    let C=m.empleadoId?emps.filter(e=>e.id===m.empleadoId):emps.filter(e=>det.includes(" "+nrmTxt(e.nombre)+" "));
    C=C.filter(e=>!C.some(o=>o!==e&&nrmTxt(o.nombre).length>nrmTxt(e.nombre).length&&nrmTxt(o.nombre).includes(nrmTxt(e.nombre))));
    if(!C.length)continue;for(const e of C)out[e.id]=(out[e.id]||0)+(+m.monto||0)/C.length}
  return out}
const PL_PER=[["diario","Diario"],["semanal","Semanal"],["quincenal","Quincenal"],["mensual","Mensual"]];
/* ¿le toca cobrar en esta semana? semanal: siempre · quincenal: el 15 y el último día del mes · mensual: el último día del mes */
function plToca(per,desde,hasta){per=per||"semanal";if(per==="semanal"||per==="diario")return true;const fin=addDias(hasta,1);
  for(let d=desde;d<=fin;d=addDias(d,1)){const dd=+d.slice(8,10),ult=mismoDia(d.slice(0,7),31)===d;if(ult||(per==="quincenal"&&dd===15))return true}return false}
function plProxPago(per,desde){if(per==="diario"||per==="semanal")return "";let d=desde;for(let i=0;i<40;i++){const dd=+d.slice(8,10),ult=mismoDia(d.slice(0,7),31)===d;if(ult||(per==="quincenal"&&dd===15))return d;d=addDias(d,1)}return ""}
function plCalc(f){f.total=f.tipo==="fijo"?(f.incluir===false?0:f.periodo==="diario"?Math.round((+f.dias||0)*(+f.fijo||0)):(+f.fijo||0)):Math.round((+f.dias||0)*(+f.jornal||0));f.saldo=f.total-(+f.adelanto||0)+(+f.ajuste||0)+(+f.deuda||0);
  if(f.noCobra&&!f.movId){f.pagado=0;f.pagadoAuto=false}else if(f.pagado==null||f.pagadoAuto)f.pagado=f.saldo;f.dif=(+f.pagado||0)-f.saldo;return f}
/* sueldo adeudado: lo que no se le pagó en la última semana cerrada antes de esta. Se guarda en la ficha del empleado (deudaSueldo) al cerrar cada semana */
function plDeudaPrev(empId,desde){const e=S.emp.find(x=>x.id===empId),d=e&&e.deudaSueldo;if(!d||!(+d.monto>0)||!d.semana||d.semana>=desde)return null;return {monto:Math.round(+d.monto),desde:d.desde||d.semana}}
const plDebe=f=>Math.max(0,Math.round((+f.saldo||0)-(+f.pagado||0)));
function plNueva(desde,hasta){const caja=plCaja(),ad=plAdelantos(desde,hasta,caja),prev=[...(S.liqsPend||[])].filter(l=>l.origen==="app"&&l.caja===caja).sort((a,b)=>(b.desde||"").localeCompare(a.desde||""))[0];
  const filas=S.emp.filter(e=>e.activo!==false).map(e=>{const pf=prev&&(prev.filas||[]).find(x=>x.empId===e.id);
    return plCalc({empId:e.id,nombre:e.nombre,tipo:e.tipo==="fijo"?"fijo":"jornal",obra:(pf&&pf.obra)||e.obraHabitual||"",obraNombre:(pf&&pf.obraNombre)||e.obraHabitualNombre||"",dias:0,jornal:+e.jornal||0,fijo:+e.sueldoFijo||0,
      adelanto:Math.round(ad[e.id]||0),ajuste:0,forma:(pf&&pf.forma)||"efectivo",paga:(pf&&pf.paga)||caja,pagadoAuto:true,nota:"",periodo:e.periodo||"semanal",incluir:e.tipo==="fijo"?plToca(e.periodo,desde,hasta):true})});
  const rec=S.movs.filter(m=>m.tipo==="pase"&&m.cajaDestino===caja&&m.fecha>=desde&&m.fecha<=hasta).map(m=>({de:m.caja,monto:+m.monto,fecha:m.fecha,movId:m.id,detalle:m.detalle||""}));
  return {id:"pend-"+caja.toLowerCase()+"-"+desde,origen:"app",estado:"borrador",pendiente:true,desde,hasta,caja,filas,recibido:rec,sobranteDestino:"",notas:""}}
function plActual(){const [a,b]=S.plSem||semanaDef();if(!S.pl||S.pl.desde!==a){const g=(S.liqsPend||[]).find(l=>l.origen==="app"&&l.desde===a&&l.caja===plCaja());if(g)S.pl=JSON.parse(JSON.stringify(g));else{const lq=!isEnc()&&S.liqs.find(x=>x.id===plLiqId({desde:a,caja:plCaja()}));S.pl=lq&&plLiqCaja(lq)?plDesdeLiq(lq,plCaja()):plNueva(a,b)}S.pl.filas.forEach(plCalc)}
  const P=S.pl;if(P.estado!=="enviada"&&P.estado!=="cerrada"){const ad=plAdelantos(P.desde,P.hasta,P.caja);
    for(const f of P.filas){if(!f.periodo){const e=S.emp.find(x=>x.id===f.empId);f.periodo=(e&&e.periodo)||"semanal"}if(!f.adelantoManual&&!f.movId)f.adelanto=Math.round(ad[f.empId]||0);if(!f.deudaManual&&!f.movId){const dp=plDeudaPrev(f.empId,P.desde);f.deuda=dp?dp.monto:0;f.deudaDesde=dp?dp.desde:""}plCalc(f)}
    const ids=new Set(S.movs.map(m=>m.id));P.recibido=(P.recibido||[]).filter(r=>!r.movId||ids.has(r.movId));
    for(const m of S.movs.filter(m=>m.tipo==="pase"&&m.cajaDestino===P.caja&&m.fecha>=P.desde&&m.fecha<=P.hasta))if(!P.recibido.some(r=>r.movId===m.id))P.recibido.push({de:m.caja,monto:+m.monto,fecha:m.fecha,movId:m.id,detalle:m.detalle||""});
    for(const f of P.filas)if(f.movId&&!ids.has(f.movId)){f.movId=null;f.pagadoFecha=null}
    for(const f of P.filas){const o=f.movId?null:S.movs.find(m=>m.empleadoId===f.empId&&m.planilla&&m.planilla!==P.id&&m.fecha>=P.desde&&m.fecha<=addDias(P.hasta,1)&&/^sueldos/i.test(m.categoria||""));f.pagadoEn=o?o.caja:null}}
  return P}
function plAdelantosLista(P){return S.movs.filter(m=>m.tipo==="egreso"&&(m.caja===P.caja||m.planillaCaja===P.caja)&&!m.planilla&&m.fecha>=P.desde&&m.fecha<=P.hasta&&(m.empleadoId||/adelanto/i.test(m.categoria||"")||/adelanto/i.test(m.detalle||""))).sort((x,y)=>x.fecha.localeCompare(y.fecha))}
function plTot(P){const F=P.filas.filter(f=>(f.tipo!=="fijo"||f.incluir||+f.deuda>0)&&!f.pagadoEn);const s=k=>F.reduce((a,f)=>a+(+f[k]||0),0);
  const mio=F.filter(f=>(f.paga||P.caja)===P.caja),otros=F.filter(f=>(f.paga||P.caja)!==P.caja);
  const pagEf=mio.filter(f=>f.forma!=="transferencia").reduce((a,f)=>a+(+f.pagado||0),0),pagTr=mio.filter(f=>f.forma==="transferencia").reduce((a,f)=>a+(+f.pagado||0),0),pagOtros=otros.reduce((a,f)=>a+(+f.pagado||0),0);
  const yaPag=F.filter(f=>f.movId).reduce((a,f)=>a+(+f.pagado||0),0),aPagar=F.filter(f=>(+f.pagado||0)>0).reduce((a,f)=>a+(+f.pagado||0),0);
  const rec=(P.recibido||[]).reduce((a,r)=>a+(+r.monto||0),0);return {yaPag,aPagar,F,deuda:s("deuda"),debe:F.reduce((a,f)=>a+plDebe(f),0),total:s("total"),adelanto:s("adelanto"),ajuste:s("ajuste"),saldo:s("saldo"),pagado:s("pagado"),dif:s("dif"),pagEf,pagTr,pagOtros,rec,sobra:rec-pagEf-pagTr}}
function vPlanilla(){if(!puedeSue())return `<div class="empty">No tenés acceso a la planilla de sueldos.</div>`;
  const P=plActual(),T=plTot(P),cerrada=P.estado==="cerrada",enviada=P.estado==="enviada"||cerrada;
  const grupos={};for(const f of P.filas){const g=plGrupo(f);(grupos[g]=grupos[g]||[]).push(f)}
  const orden=Object.keys(grupos).sort((a,b)=>(a==="Sueldos fijos")-(b==="Sueldos fijos")||(a==="Sin obra")-(b==="Sin obra")||a.localeCompare(b));
  const perTag=f=>{const per=f.periodo||"semanal",i=P.filas.indexOf(f),at=`role="button" tabindex="0" data-plper="${i}" title="Cambiar cada cuánto cobra" style="font-size:11px;cursor:pointer"`;if(per==="semanal"||per==="diario")return `<span class="pill p-mut" ${at}>${per} ▾</span>`;const px=plProxPago(per,P.desde);return `<span class="pill p-warn" ${at}>${per}${px?" · le toca el "+esc(fdate(px).slice(0,5)):""} ▾</span>`};
  const btnPag=(f,i)=>f.movId?`<button type="button" class="btn sm" data-plpag="${i}" style="background:var(--good-soft);color:var(--good);border-color:var(--good)">✓ Pagado</button>`:(!enviada&&(+f.pagado||0)>0?`<button type="button" class="btn sm" data-plpag="${i}">Pagar</button>`:"");
  const fila=f=>{const i=P.filas.indexOf(f);if(f.pagadoEn)return `<div class="item" style="cursor:default;grid-template-columns:1fr auto;gap:8px;align-items:center;opacity:.6"><span><span class="t">${esc(f.nombre)}</span><br><span class="s">Ya se le pagó esta semana desde la caja ${esc(f.pagadoEn)}</span></span><span class="pill p-good" style="font-size:11px">✓ ${esc(f.pagadoEn)}</span></div>`;const extra=f.extra?` <span class="pill p-warn" style="font-size:11px">solo esta semana</span>`:"";const debeTxt=f.deuda>0?`<br><b style="color:var(--bad)">+ se le debe ${fmt(f.deuda)} de semanas anteriores</b>`:"",borde=f.deuda>0?";border-left:4px solid var(--bad)":"",
    nc=f.noCobra&&!f.movId?`<span class="pill p-bad" style="font-size:11px">⏸ No cobra</span>`:"",ver=f.incluir||f.deuda>0;
  if(f.tipo==="fijo")return `<div class="item" style="cursor:default;grid-template-columns:auto 1fr${f.periodo==="diario"&&f.incluir?" 54px":""} auto;gap:8px;align-items:center${borde}"><input type="checkbox" data-plinc="${i}" ${f.incluir?"checked":""} ${enviada||f.movId?"disabled":""} style="width:20px;height:20px"><button type="button" class="linkish" data-plf="${i}" style="text-align:left;background:none;border:0;padding:0;font:inherit;color:inherit"><span class="t">${esc(f.nombre)}</span> ${perTag(f)}${extra}<br><span class="s">${f.incluir?`${f.periodo==="diario"?fmt(f.fijo)+" por día":"Sueldo fijo"+(f.deuda>0?" "+fmt(f.fijo):"")} · ${f.forma==="transferencia"?"transferencia":"efectivo"}${(f.paga||P.caja)!==P.caja?" · lo paga "+esc(f.paga):""}`:"El sueldo no le toca esta semana"}${f.nota?" · "+esc(f.nota):""}${debeTxt}${plDebe(f)?`<br><b style="color:var(--bad)">${f.noCobra?"No cobra":"Se le paga menos"}: queda debiendo ${fmt(plDebe(f))}${cerrada?"":" (pasa a la semana que viene)"}</b>`:""}</span></button>${f.periodo==="diario"&&f.incluir?`<input data-pld="${i}" inputmode="decimal" value="${f.dias||""}" placeholder="días" aria-label="Días de ${esc(f.nombre)}" ${enviada||f.movId?"disabled":""} style="padding:8px;text-align:center;width:54px">`:""}<span style="display:flex;flex-direction:column;align-items:flex-end;gap:4px"><b data-plsal="${i}">${ver?fmt(f.pagado):"—"}</b>${ver?(nc||btnPag(f,i)):""}</span></div>`;
    return `<div class="item" style="cursor:default;grid-template-columns:1fr 54px auto;gap:8px;align-items:center${borde}"><button type="button" data-plf="${i}" style="text-align:left;background:none;border:0;padding:0;font:inherit;color:inherit"><span class="t">${esc(f.nombre)}</span> ${perTag(f)}${extra}<br><span class="s">${cerrada?`${fmtN(f.dias)} días · `:""}${fmt(f.jornal)}/día${f.adelanto?` · adel. ${fmt(f.adelanto)}`:""}${f.ajuste?` · ajuste ${fmt(f.ajuste)}`:""}${f.forma==="transferencia"?" · 🏦 transf.":""}${(f.paga||P.caja)!==P.caja?" · lo paga "+esc(f.paga):""}${f.dif>0?` · <b style="color:var(--warn)">pagado de más ${fmt(f.dif)}</b>`:""}${f.nota?" · "+esc(f.nota):""}${debeTxt}${plDebe(f)?`<br><b style="color:var(--bad)">${f.noCobra?"No cobra":"Se le paga menos"}: queda debiendo ${fmt(plDebe(f))}${cerrada?"":" (pasa a la semana que viene)"}</b>`:""}</span></button>
      <input data-pld="${i}" inputmode="decimal" value="${f.dias||""}" placeholder="0" aria-label="Días de ${esc(f.nombre)}" ${enviada||f.movId?"disabled":""} style="padding:8px;text-align:center"><span style="display:flex;flex-direction:column;align-items:flex-end;gap:4px"><b style="min-width:90px;text-align:right" data-plsal="${i}">${fmt(f.pagado)}</b><span data-plbtn="${i}">${nc||btnPag(f,i)}</span></span></div>`};
  const adL=plAdelantosLista(P),DEU=P.filas.filter(f=>f.deuda>0&&!f.pagadoEn);
  const deuHtml=DEU.length?`<section class="card" style="border-color:var(--bad);background:var(--bad-soft)"><h3 style="margin-bottom:6px;color:var(--bad)">💸 Sueldos que se deben</h3>
    <table><tbody>${DEU.map(f=>`<tr><td>${esc(f.nombre)}${f.deudaDesde?` <span class="note">· desde semana ${esc(fdate(f.deudaDesde).slice(0,5))}</span>`:""}</td><td style="white-space:nowrap"><b>${fmt(f.deuda)}</b></td></tr>`).join("")}</tbody>${DEU.length>1?`<tfoot><tr><td>Total adeudado</td><td style="white-space:nowrap">${fmt(T.deuda)}</td></tr></tfoot>`:""}</table>
    <p class="note" style="margin:6px 0 0">${cerrada?"Era lo que se debía de antes y se sumó a esta semana.":"Se suma solo a la planilla de esta semana. Si se paga, desaparece; si no, se sigue acumulando."}</p></section>`:"";
  return `<div class="row between" style="flex-wrap:wrap;gap:8px"><h2 style="margin:0">🧾 Planilla de sueldos</h2>${cerrada?`<span class="pill p-good">Cerrada</span>`:enviada?`<span class="pill p-good">Enviada a administración</span>`:P.reabierta?`<span class="pill p-warn">Reabierta para corregir</span>`:`<span class="pill p-mut">Borrador</span>`}</div>
  ${isEnc()?"":`<div class="f" style="display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:var(--muted)">¿De qué caja salen los sueldos?<div class="chips" style="margin:0;flex-wrap:wrap">${CAJAS.map(c=>`<button type="button" class="chip" data-plcaja="${esc(c)}" aria-pressed="${P.caja===c}">${esc(c)}</button>`).join("")}</div></div>`}
  <div class="two"><label class="f">Desde (lunes)<input type="date" id="pl_d" value="${esc(P.desde)}"></label><label class="f">Hasta (día de pago)<input type="date" id="pl_h" value="${esc(P.hasta)}"></label></div>
  <p class="note" style="margin:0">Poné los días de cada uno y tocá <b>Pagar</b> cuando le pagues: se descuenta en el momento de la caja que paga. Tocá el nombre para cambiar jornal, ajuste, forma de pago, cada cuánto cobra o una nota. Los adelantos se descuentan solos.</p>
  ${cerrada?`<section class="card row between" style="flex-wrap:wrap;gap:8px;border-color:var(--good)"><span class="pill p-good" style="font-size:13px">✓ Semana cerrada · pagado ${fmt(P.pagadoLiq||0)}</span>${isAdmin()?`<button class="btn sm" id="pl_edit">✏️ Editar semana</button>`:""}</section>`:""}
  ${P.reabierta&&!enviada?`<div class="banner">Semana reabierta para corregir. Cuando la vuelvas a cerrar, la app te muestra qué cambia en los pagos antes de guardar.</div>`:""}
  ${deuHtml}
  ${enviada?"":`<div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn pri sm" id="pl_adel">+ Adelanto</button><button class="btn sm" id="pl_sumar">+ Sumar persona</button></div>`}
  ${orden.map(g=>`<h3 style="margin:14px 0 6px">${esc(g)}</h3><div class="list">${grupos[g].map(fila).join("")}</div>`).join("")}
  <section class="card"><h3 style="margin-bottom:6px">Adelantos de la semana</h3>
    <div class="list">${adL.map(m=>`<div class="item" style="cursor:default;grid-template-columns:1fr auto;gap:8px;align-items:center"><span><span class="t">${esc(m.empleadoId?empNombre(m.empleadoId):(m.detalle||"Adelanto"))}</span><br><span class="s">${fdate(m.fecha)} · ${m.caja===P.caja?"de tu caja":"plata de "+esc(m.caja)}${m.detalle&&m.empleadoId?" · "+esc(m.detalle):""}</span></span><b>${fmt(m.monto)}</b></div>`).join("")||`<div class="empty" style="padding:8px">No hay adelantos esta semana.</div>`}</div></section>
  <section class="card"><h3 style="margin-bottom:6px">💵 Plata que recibiste para sueldos</h3>
    <div class="list">${(P.recibido||[]).map((r,i)=>`<div class="item" style="cursor:default;grid-template-columns:1fr auto auto;gap:8px;align-items:center"><span><span class="t">De ${esc(r.de)}</span><br><span class="s">${fdate(r.fecha)}${r.movId?" · ya está en tu caja":" · se carga al aprobar"}</span></span><b>${fmt(r.monto)}</b>${enviada||(r.movId&&isEnc()&&((S.movs.find(x=>x.id===r.movId)||{}).por!==S.uid))?"<span></span>":`<button class="btn sm" data-plrdel="${i}">Quitar</button>`}</div>`).join("")||`<div class="empty" style="padding:8px">Todavía no cargaste plata recibida.</div>`}</div>
    ${enviada?"":`<button class="btn sm" id="pl_radd" style="margin-top:8px">+ Plata recibida</button>`}</section>
  <section class="card" style="border-color:${T.yaPag>=T.aPagar-0.5&&T.aPagar>0?"var(--good)":"var(--line)"}"><div class="row between" style="flex-wrap:wrap;gap:8px"><span><b>Pagado: ${fmt(T.yaPag)}</b> de ${fmt(T.aPagar)}${T.aPagar-T.yaPag>0.5?` · <span style="color:var(--warn)">falta pagar ${fmt(T.aPagar-T.yaPag)}</span>`:""}</span>${!enviada&&T.aPagar-T.yaPag>0.5?`<button class="btn sm" id="pl_pagall">✓ Marcar todos como pagados</button>`:""}</div></section>
  <section class="card"><table><tbody><tr><td>Sueldos de la semana</td><td>${fmt(T.total)}</td></tr><tr><td>Adelantos</td><td>− ${fmt(T.adelanto)}</td></tr>${T.ajuste?`<tr><td>Ajustes</td><td>${fmt(T.ajuste)}</td></tr>`:""}${T.deuda?`<tr><td>Deudas de semanas anteriores</td><td>+ ${fmt(T.deuda)}</td></tr>`:""}<tr><td><b>Saldo a pagar</b></td><td><b>${fmt(T.saldo)}</b></td></tr>${T.debe?`<tr><td style="color:var(--bad)">Queda debiendo${cerrada?"":" (pasa a la semana que viene)"}</td><td style="color:var(--bad)">${fmt(T.debe)}</td></tr>`:""}
    <tr><td>Pagaste en efectivo</td><td>${fmt(T.pagEf)}</td></tr><tr><td>Pagaste por transferencia</td><td>${fmt(T.pagTr)}</td></tr>${T.pagOtros?`<tr><td>Lo pagan otras cajas</td><td>${fmt(T.pagOtros)}</td></tr>`:""}${Math.abs(T.dif+T.debe)>0.5?`<tr><td>Pagado de más</td><td style="color:var(--warn)">${fmt(T.dif+T.debe)}</td></tr>`:""}<tr><td>Plata recibida</td><td>${fmt(T.rec)}</td></tr></tbody>
    <tfoot><tr><td>${T.sobra>=0?"Te sobra":"Pusiste de tu caja"}</td><td>${fmt(Math.abs(T.sobra))}</td></tr></tfoot></table>
    ${T.sobra>0.5?`<label class="f" style="margin-top:8px">¿Qué hiciste con lo que sobró?<select id="pl_sob" ${enviada?"disabled":""}><option value="">Queda en mi caja</option>${CAJAS.filter(c=>c!==P.caja).map(c=>`<option ${P.sobranteDestino===c?"selected":""}>Se lo pasé a ${esc(c)}</option>`).join("")}</select></label>`:""}</section>
  <label class="f">Notas para administración<textarea id="pl_notas" rows="2" ${enviada?"disabled":""}>${esc(P.notas||"")}</textarea></label>
  <div class="row" style="gap:8px;flex-wrap:wrap">${cerrada?"":enviada?`<button class="btn" id="pl_reabrir">Corregir y volver a enviar</button>`:`<button class="btn" id="pl_save">Guardar borrador</button>`}<button class="btn" id="pl_print">🖨️ Imprimir</button>${enviada?"":`<button class="btn pri" id="pl_send">${isEnc()?"Enviar a administración":"Cerrar la semana"}</button>`}</div>`}
function bindPlanilla(V){if(!puedeSue())return;const P=plActual();
  const leerExtras=()=>{const n=$("#pl_notas");if(n)P.notas=n.value;const s=$("#pl_sob");if(s)P.sobranteDestino=s.value?s.value.replace("Se lo pasé a ",""):"";};
  V.querySelectorAll("[data-pld]").forEach(x=>x.oninput=()=>{const f=P.filas[+x.dataset.pld];f.dias=num(x.value);plCalc(f);const b=V.querySelector(`[data-plsal="${x.dataset.pld}"]`);if(b)b.textContent=fmt(f.pagado)});
  V.querySelectorAll("[data-pld]").forEach(x=>x.onchange=()=>{leerExtras();render()});
  V.querySelectorAll("[data-plinc]").forEach(x=>x.onchange=()=>{P.filas[+x.dataset.plinc].incluir=x.checked;leerExtras();render()});
  V.querySelectorAll("[data-plper]").forEach(b=>{const go=ev=>{ev.stopPropagation();ev.preventDefault();if(P.estado==="cerrada")return toast(isAdmin()?"Para cambiarla, tocá “Editar semana”":"La semana ya está cerrada");leerExtras();openPlPer(P,+b.dataset.plper)};b.onclick=go;b.onkeydown=ev=>{if(ev.key==="Enter"||ev.key===" ")go(ev)}});
  V.querySelectorAll("[data-plf]").forEach(b=>b.onclick=()=>{if(P.estado==="cerrada")return toast(isAdmin()?"Para cambiarla, tocá “Editar semana”":"La semana ya está cerrada");leerExtras();openPlFila(P,+b.dataset.plf)});
  const pe=$("#pl_edit");if(pe)pe.onclick=async()=>{P.estado="borrador";P.reabierta=true;P.subidaPor=(S.perfil&&S.perfil.nombre)||"administración";await plPersist(P,true);render()};
  const su=$("#pl_sumar");if(su)su.onclick=()=>{leerExtras();openPlSumar(P)};
  V.querySelectorAll("[data-plrdel]").forEach(b=>b.onclick=async()=>{leerExtras();const r=P.recibido[+b.dataset.plrdel];
    if(r&&r.movId){if(!confirm(`¿Borrar el pase de ${r.de} por ${fmt(r.monto)}? Se saca de las dos cajas.`))return;try{await db.collection("movimientos").doc(r.movId).delete()}catch(e){return toast(errMsg(e))}}
    P.recibido.splice(+b.dataset.plrdel,1);await plPersist(P,true);render()});
  V.querySelectorAll("[data-plpag]").forEach(b=>b.onclick=()=>{if(P.estado==="cerrada")return toast(isAdmin()?"Para cambiarla, tocá “Editar semana”":"La semana ya está cerrada");leerExtras();plPagar(P,+b.dataset.plpag)});
  V.querySelectorAll("[data-plcaja]").forEach(b=>b.onclick=()=>{S.plCajaAdm=b.dataset.plcaja;S.pl=null;render()});
  const pa=$("#pl_pagall");if(pa)pa.onclick=()=>{leerExtras();plPagarTodos(P)};
  const ad=$("#pl_adel");if(ad)ad.onclick=()=>{leerExtras();openPlAdelanto(P)};
  const ra=$("#pl_radd");if(ra)ra.onclick=()=>{leerExtras();openPlRecibido(P)};
  const cambiaSem=()=>{const a=$("#pl_d").value,b=$("#pl_h").value;if(!a||!b)return;S.plSem=[a,b];if(S.pl&&S.pl.desde!==a)S.pl=null;else if(S.pl)S.pl.hasta=b;render()};
  $("#pl_d").onchange=cambiaSem;$("#pl_h").onchange=cambiaSem;
  const guardar=async est=>{leerExtras();P.estado=est;
    busy(est==="enviada"?"Enviando…":"Guardando…");
    try{await plPersist(P);busyEnd(true,est==="enviada"?"Enviada a administración":"Borrador guardado");S.pl=null;render()}catch(e){busyEnd(false);alert("No se pudo guardar: "+errMsg(e)+"\n\nAvisale a Tami: falta activar el permiso (SQL 17).")}};
  const sv=$("#pl_save");if(sv)sv.onclick=()=>guardar("borrador");
  const se=$("#pl_send");if(se)se.onclick=()=>{const T=plTot(P);if(!T.F.some(f=>f.total))return toast("La planilla está vacía: poné los días");
    if(!isEnc()){leerExtras();P.estado="enviada";plPersist(P,true).then(()=>revisarPlanillaApp(P));return}
    if(confirm(`Planilla del ${fdate(P.desde)} al ${fdate(P.hasta)}\nSaldo a pagar ${fmt(T.saldo)} · pagado ${fmt(T.pagado)}\nRecibido ${fmt(T.rec)} · ${T.sobra>=0?"sobra":"pusiste"} ${fmt(Math.abs(T.sobra))}\n\n¿La envío a administración?`))guardar("enviada")};
  const rb=$("#pl_reabrir");if(rb)rb.onclick=()=>{P.estado="borrador";render()};
  $("#pl_print").onclick=()=>{leerExtras();imprimirPlanilla(P)}}
/* planilla de una caja para la semana de una fecha (sin tocar la que está abierta en pantalla) */
function semanaDe(f){const d=new Date(f+"T12:00:00");const a=new Date(d);a.setDate(d.getDate()-((d.getDay()+6)%7));const b=new Date(a);b.setDate(a.getDate()+5);return [isoD(a),isoD(b)]}
function plDeCaja(caja,fecha){if(!puedeSue()||!CAJAS.includes(caja))return null;if(isEnc()&&caja!==(S.perfil&&S.perfil.caja))return null;
  const bk={pl:S.pl,c:S.plCajaAdm,sem:S.plSem};let P=null;
  try{S.plCajaAdm=caja;S.plSem=semanaDe(fecha||hoy());S.pl=null;P=plActual()}catch(_){P=null}finally{S.pl=bk.pl;S.plCajaAdm=bk.c;S.plSem=bk.sem}
  if(!P||P.caja!==caja||P.estado==="cerrada")return null;return P}
const plPend=P=>P?P.filas.filter(f=>!f.movId&&!f.pagadoEn&&!f.noCobra&&(+f.pagado||0)>0):[];
async function plPersist(P,silencioso){const T=plTot(P);const d={...P,filasPdf:T.F.map(f=>({nombre:f.nombre,dias:f.dias,jornal:f.jornal,bruto:f.total,adelanto:f.adelanto,pasajes:0,saldo:f.saldo,fijoTipo:f.tipo==="fijo",fijo:f.fijo,obraTxt:plGrupo(f)})),totalPdf:T.saldo,
    subidaPor:P.subidaPor||(S.perfil&&S.perfil.nombre)||"encargado",creado:P.creado||Date.now()};delete d.id;if(!P.creado)P.creado=d.creado;
  if(silencioso){try{await db.collection("sueldos").doc(P.id).set(d)}catch(e){toast("No se pudo guardar la planilla: "+errMsg(e))}}else await db.collection("sueldos").doc(P.id).set(d)}
/* Pagar: el sueldo sale en el momento de la caja que paga (como los gastos fijos); al aprobar la planilla no se vuelve a cargar */
async function plPagarFila(P,f){const caja=f.paga||P.caja,monto=+f.pagado||0;
  const d={fecha:hoy()<P.desde?P.desde:hoy(),tipo:"egreso",caja,obra:f.tipo==="fijo"?"_sueldos":"_jornales",categoria:f.tipo==="fijo"?"Sueldos fijos":"Sueldos",monto,
    detalle:plDetalle(P,f),empleadoId:f.empId,liquidacion:plLiqId(P),planilla:P.id,planillaCaja:P.caja,...(f.tipo!=="fijo"&&f.obra?{obraTrabajo:f.obra}:{})};
  const id=await save("movimientos",null,d);if(!id)return false;f.movId=typeof id==="string"?id:null;f.pagadoFecha=d.fecha;f.pagadoAuto=false;return true}
async function plPagar(P,i){const f=P.filas[i];
  if(f.movId){if(!confirm(`Desmarcar el pago de ${f.nombre}: se borra el egreso de ${fmt(f.pagado)} de la caja ${f.paga||P.caja}.\n\n¿Seguro?`))return;
    busy("Desmarcando…");try{await db.collection("movimientos").doc(f.movId).delete();f.movId=null;f.pagadoFecha=null;await plPersist(P,true);busyEnd(true,"Listo")}catch(e){busyEnd(false);toast(errMsg(e))}render();return}
  const monto=+f.pagado||0;if(!monto)return toast("No hay nada para pagar");
  if(!confirm(`Pagar ${fmt(monto)} a ${f.nombre}\nDesde la caja ${f.paga||P.caja} · ${f.forma==="transferencia"?"transferencia":"efectivo"}\n\nSe descuenta en el momento de esa caja.`))return;
  if(await plPagarFila(P,f)){await plPersist(P,true);toast(`Pagado: ${f.nombre}`)}render()}
async function plPagarTodos(P){const L=plTot(P).F.filter(f=>!f.movId&&(+f.pagado||0)>0);if(!L.length)return;
  const tot=L.reduce((a,f)=>a+(+f.pagado||0),0);if(!confirm(`Marcar como pagados a ${L.length} persona${L.length>1?"s":""} por ${fmt(tot)}.\nCada pago se descuenta de la caja que paga.\n\n¿Seguro?`))return;
  let n=0;for(const f of L){if(await plPagarFila(P,f))n++;else break}await plPersist(P,true);toast(`${n} pago${n!==1?"s":""} cargado${n!==1?"s":""}`);render()}
function openPlAdelanto(P){const emps=[...S.emp].filter(e=>e.activo!==false).sort((a,b)=>a.nombre.localeCompare(b.nombre));
  const cajas=isEnc()?[[P.caja,"Mi caja"],["Numa","Numa"],["Federico","Federico"]]:CAJAS.map(c=>[c,c]);let cj=P.caja;
  openSheet(`<form id="fpla" style="display:flex;flex-direction:column;gap:12px">${sheetHead("Cargar adelanto")}
    <label class="f">¿A quién?<select id="pa_emp" required><option value="">Elegí…</option>${emps.map(e=>`<option value="${esc(e.id)}">${esc(e.nombre)}</option>`).join("")}</select></label>
    <div class="two"><label class="f">Monto<input id="pa_m" inputmode="decimal" required></label><label class="f">Fecha<input type="date" id="pa_f" value="${esc(hoy())}"></label></div>
    <div class="f" style="display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:var(--muted)">¿Con qué plata?<div class="chips" id="pa_cj" style="margin:0;flex-wrap:wrap">${cajas.map(([v,l])=>`<button type="button" class="chip" data-cj="${esc(v)}" aria-pressed="${v===cj}">${esc(l)}</button>`).join("")}</div></div>
    <label class="f">Nota (opcional)<input id="pa_n" placeholder="Ej: para la garrafa"></label>
    <p class="note" style="margin:0">Queda como gasto "Adelanto …" en la caja elegida (categoría Adelantos de empleados) y se descuenta solo en la planilla.</p>
    <button class="btn pri" type="submit">Guardar</button></form>`,sh=>{
    sh.querySelector("[data-close]").onclick=closeSheet;
    sh.querySelectorAll("[data-cj]").forEach(b=>b.onclick=()=>{cj=b.dataset.cj;sh.querySelectorAll("[data-cj]").forEach(x=>x.setAttribute("aria-pressed",x.dataset.cj===cj))});
    $("#fpla").onsubmit=async ev=>{ev.preventDefault();const emp=$("#pa_emp").value,m=num($("#pa_m").value);if(!emp)return toast("Elegí a quién");if(!m)return toast("Falta el monto");
      const nota=$("#pa_n").value.trim(),d={fecha:$("#pa_f").value||hoy(),tipo:"egreso",caja:cj,obra:"_jornales",categoria:"Adelantos de empleados",monto:m,detalle:"Adelanto "+empNombre(emp)+(nota?" – "+nota:""),empleadoId:emp,planillaCaja:P.caja,
        ...(isEnc()&&cj!==P.caja?{cargadoPor:(S.perfil&&S.perfil.nombre)||"encargado"}:{})};
      if(!confirmarDuplicado(d,null))return;if(await save("movimientos",null,d)){closeSheet();toast("Adelanto cargado");render()}}})}
const PL_POR={diario:"día",semanal:"semana",quincenal:"quincena",mensual:"mes"};
function openPlFila(P,i){const f=P.filas[i],fijo=f.tipo==="fijo",emp=S.emp.find(x=>x.id===f.empId),pagado=!!f.movId,cajaAnt=f.paga||P.caja;
  openSheet(`<form id="fplf" style="display:flex;flex-direction:column;gap:12px">${sheetHead(f.nombre)}
    ${pagado?`<div class="banner">✓ Ya está pagado: <b>${fmt(f.pagado)}</b> desde la caja ${esc(cajaAnt)} (${f.forma==="transferencia"?"transferencia":"efectivo"}). Podés cambiar lo que quieras: <b>se corrige el gasto en la caja</b>, no hace falta desmarcar.</div>`:""}
    ${f.deuda>0?`<div class="banner" style="border-color:var(--bad);background:var(--bad-soft)">💸 Se le deben <b>${fmt(f.deuda)}</b> de antes${f.deudaDesde?` (desde la semana del ${esc(fdate(f.deudaDesde).slice(0,5))})`:""}.</div>`:""}
    ${fijo?`<div class="f" style="display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:var(--muted)">¿Cada cuánto se le paga?<div class="chips" id="pf_per" style="margin:0;flex-wrap:wrap">${PL_PER.map(([v,l])=>`<button type="button" class="chip" data-per="${v}" aria-pressed="${(f.periodo||"semanal")===v}">${l}</button>`).join("")}</div></div>`:""}
    <div class="two">${fijo?`<label class="f"><span id="pf_fijl">Sueldo por ${PL_POR[f.periodo||"semanal"]}</span><input id="pf_fijo" inputmode="decimal" value="${f.fijo||""}"></label>`:`<label class="f">Días<input id="pf_dias" inputmode="decimal" value="${f.dias||""}"></label><label class="f">Jornal<input id="pf_jor" inputmode="decimal" value="${f.jornal||""}"></label>`}</div>
    ${emp&&isAdmin()?`<label style="display:flex;gap:8px;align-items:flex-start;font-size:13px"><input type="checkbox" id="pf_ficha" style="width:20px;height:20px;flex:none"><span><b>Usar este ${fijo?"sueldo":"jornal"} desde ahora</b> (se guarda en su ficha: hoy tiene ${fmt(fijo?emp.sueldoFijo:emp.jornal)}${fijo?" por "+PL_POR[emp.periodo||"semanal"]:"/día"}). Si no lo tildás, vale solo para esta semana.</span></label>`:""}
    <div class="two"><label class="f">Le debemos de antes<input id="pf_deu" inputmode="decimal" value="${f.deuda||""}" placeholder="0"></label><span></span>
    <label class="f">Adelantos<input id="pf_ade" inputmode="decimal" value="${f.adelanto||""}" placeholder="0"></label>
    <label class="f">Ajuste (+ o −)<input id="pf_aju" inputmode="decimal" value="${f.ajuste||""}" placeholder="0"></label>
    <label class="f">Forma de pago<select id="pf_forma">${PL_FORMAS.map(([v,l])=>`<option value="${v}" ${f.forma===v?"selected":""}>${l}</option>`).join("")}</select></label>
    <label class="f">Lo que se pagó<input id="pf_pag" inputmode="decimal" value="${f.pagado||""}" placeholder="0"></label>
    <label class="f">¿Quién lo paga?<select id="pf_paga">${CAJAS.map(c=>`<option ${cajaAnt===c?"selected":""}>${esc(c)}</option>`).join("")}</select></label></div>
    ${fijo?"":`<label class="f">Obra<select id="pf_obra"><option value="">${esc(f.obraNombre||"Sin obra")}</option>${sortObras(S.obras).filter(o=>!o.id.startsWith("_")&&o.estado!=="Terminada").map(o=>`<option value="${esc(o.id)}" ${o.id===f.obra?"selected":""}>${esc(o.nombre)}</option>`).join("")}</select></label>`}
    <label class="f">Nota<input id="pf_nota" value="${esc(f.nota||"")}" placeholder="Ej.: se le deben $50.000 la semana próxima"></label>
    ${fijo?"":`<div class="f" style="display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:var(--muted)">¿Cada cuánto se le paga?<div class="chips" id="pf_per" style="margin:0;flex-wrap:wrap">${PL_PER.map(([v,l])=>`<button type="button" class="chip" data-per="${v}" aria-pressed="${(f.periodo||"semanal")===v}">${l}</button>`).join("")}</div></div>`}
    <span class="note" style="margin:0">Semanal: todos los sábados · Quincenal: el 15 y a fin de mes · Mensual: a fin de mes. Queda guardado en la ficha del empleado.</span>
    <p class="note" style="margin:0">“Le debemos de antes” se completa solo con lo que no se le pagó en semanas anteriores. Lo podés corregir a mano (por ejemplo, para cargar una deuda vieja).</p>
    ${pagado?"":`<button type="button" class="btn" id="pf_nocobra" style="color:var(--bad);border-color:var(--bad)">${f.noCobra?"▶ Vuelve a cobrar esta semana":"⏸ No cobra esta semana"}</button>
    <p class="note" style="margin:0">${f.noCobra?"Ahora está marcado que <b>no cobra</b>: no sale plata de ninguna caja y todo pasa como deuda a la semana siguiente.":"Con <b>“No cobra esta semana”</b> no se descuenta nada de la caja y todo lo que le corresponde pasa como deuda a la semana siguiente."}</p>`}
    <p class="note" style="margin:0" id="pf_res"></p>
    <div class="row between" style="gap:8px;flex-wrap:wrap"><span class="row" style="gap:8px;flex-wrap:wrap"><button type="button" class="btn" id="pf_sacar" style="color:var(--bad,#b42318)">Sacar de esta semana</button>${pagado?`<button type="button" class="btn" id="pf_desm">Desmarcar pago</button>`:""}</span>
    <button class="btn pri" type="submit">${pagado?"Guardar y corregir el pago":"Listo"}</button></div></form>`,sh=>{
    sh.querySelector("[data-close]").onclick=closeSheet;let per=f.periodo||"semanal";
    sh.querySelectorAll("[data-per]").forEach(b=>b.onclick=()=>{per=b.dataset.per;sh.querySelectorAll("[data-per]").forEach(x=>x.setAttribute("aria-pressed",x.dataset.per===per));const l=$("#pf_fijl");if(l)l.textContent="Sueldo por "+PL_POR[per]});
    const leer=()=>{const g={...f};if(fijo)g.fijo=num($("#pf_fijo").value);else{g.dias=num($("#pf_dias").value);g.jornal=num($("#pf_jor").value)}g.adelanto=num($("#pf_ade").value);g.ajuste=num($("#pf_aju").value);g.deuda=num($("#pf_deu").value);g.pagadoAuto=false;g.pagado=num($("#pf_pag").value);
      g.total=fijo?(f.incluir===false&&+f.deuda>0?0:per==="diario"?Math.round((+g.dias||0)*g.fijo):g.fijo):Math.round(g.dias*g.jornal);g.saldo=g.total-g.adelanto+g.ajuste+g.deuda;g.dif=g.pagado-g.saldo;return g};
    const res=()=>{const g=leer(),cj=$("#pf_paga").value;$("#pf_res").innerHTML=`Saldo a pagar <b>${fmt(g.saldo)}</b>${g.dif?` · ${g.dif<0?"queda debiendo (pasa a la semana que viene)":"pagado de más"} <b>${fmt(Math.abs(g.dif))}</b>`:""}`+
      (pagado&&(Math.abs(g.pagado-(+f.pagado||0))>0.5||cj!==cajaAnt)?`<br>El gasto ${cj!==cajaAnt?`pasa de la caja ${esc(cajaAnt)} a la caja ${esc(cj)}`:`en la caja ${esc(cj)}`}: <s>${fmt(f.pagado)}</s> → <b>${fmt(g.pagado)}</b>`:"")};
    let tocoPag=false;$("#pf_pag").oninput=()=>{tocoPag=true;res()};$("#pf_paga").onchange=res;
    sh.querySelectorAll("#fplf input").forEach(x=>{if(x.id!=="pf_pag"&&x.type!=="checkbox")x.addEventListener("input",()=>{if(!tocoPag){const g=leer();$("#pf_pag").value=g.saldo}res()})});res();
    const adeIni=$("#pf_ade").value,deuIni=$("#pf_deu").value;
    const nb=$("#pf_nocobra");if(nb)nb.onclick=async()=>{const g=leer();g.periodo=per;g.forma=$("#pf_forma").value;g.paga=$("#pf_paga").value;g.nota=$("#pf_nota").value.trim();if($("#pf_ade").value!==adeIni)g.adelantoManual=true;if($("#pf_deu").value!==deuIni)g.deudaManual=true;
      if(fijo&&!(f.incluir===false&&+f.deuda>0))g.incluir=true;g.noCobra=!f.noCobra;g.pagadoAuto=!g.noCobra;if(g.noCobra)g.pagado=0;plCalc(g);P.filas[i]=g;await plPersist(P,true);closeSheet();toast(g.noCobra?`${f.nombre}: no cobra esta semana, queda debiendo ${fmt(plDebe(g))}`:`${f.nombre} vuelve a cobrar esta semana`);render()};
    $("#pf_desm")&&($("#pf_desm").onclick=()=>{closeSheet();plPagar(P,i)});
    $("#pf_sacar").onclick=async()=>{if(!confirm(`¿Sacar a ${f.nombre} de esta semana?${pagado?`\n\nTambién se borra el pago de ${fmt(f.pagado)} de la caja ${cajaAnt}.`:""}`))return;
      if(pagado){try{await db.collection("movimientos").doc(f.movId).delete()}catch(e){return toast(errMsg(e))}}
      P.filas.splice(i,1);await plPersist(P,true);closeSheet();toast(f.nombre+" quedó fuera de esta semana");render()};
    $("#fplf").onsubmit=async ev=>{ev.preventDefault();
      const g=leer();g.periodo=per;if($("#pf_ade").value!==adeIni)g.adelantoManual=true;if($("#pf_deu").value!==deuIni)g.deudaManual=true;if(tocoPag&&g.pagado>0)g.noCobra=false;if(!tocoPag&&f.pagadoAuto)g.pagadoAuto=Math.abs(g.pagado-g.saldo)<0.5;g.forma=$("#pf_forma").value;g.paga=$("#pf_paga").value;g.nota=$("#pf_nota").value.trim();
      if(!fijo&&$("#pf_obra").value){g.obra=$("#pf_obra").value;const o=S.obras.find(x=>x.id===g.obra);g.obraNombre=o?o.nombre:g.obraNombre}if(fijo&&!(f.incluir===false&&+f.deuda>0))g.incluir=true;
      if(fijo&&per!==(f.periodo||"semanal"))g.incluir=plToca(per,P.desde,P.hasta);
      if(pagado){const mv=S.movs.find(m=>m.id===f.movId),det=plDetalle(P,g);
        if(g.pagado<=0){if(!confirm(`Lo pagado quedó en $0: se borra el pago de ${fmt(f.pagado)} de la caja ${cajaAnt}.\n\n¿Seguro?`))return;
          try{await db.collection("movimientos").doc(f.movId).delete()}catch(e){return toast(errMsg(e))}g.movId=null;g.pagadoFecha=null}
        else if(mv&&(Math.abs((+mv.monto||0)-g.pagado)>0.5||mv.caja!==g.paga||mv.detalle!==det||(mv.obraTrabajo||"")!==(fijo?"":g.obra||""))){
          const {id:_i,_por:_p,...r}=mv;const d={...r,monto:g.pagado,caja:g.paga,detalle:det};if(!fijo&&g.obra)d.obraTrabajo=g.obra;
          busy("Corrigiendo el pago…");try{await db.collection("movimientos").doc(f.movId).set(d);busyEnd(true,"Pago corregido")}catch(e){busyEnd(false);return toast(errMsg(e))}}}
      P.filas[i]=g;
      const fc=$("#pf_ficha");if(fc&&fc.checked&&emp){const {id:_i,_por:_p,...r}=emp;const d=fijo?{...r,sueldoFijo:g.fijo,periodo:per}:{...r,jornal:g.jornal};
        try{await db.collection("empleados").doc(emp.id).set(d);Object.assign(emp,d);toast(`${fijo?"Sueldo":"Jornal"} guardado en la ficha de ${emp.nombre}`)}catch(e){toast(errMsg(e))}}
      else await plGuardarPer(P,g);
      if(pagado)await plPersist(P,true);closeSheet();render()}})}
/* elegir rápido cada cuánto cobra (desde la etiqueta de la fila); se guarda en la ficha */
function openPlPer(P,i){const f=P.filas[i];if(!f)return;if(f.movId)return toast("Ya está pagado: para cambiarlo tocá el nombre");const act=f.periodo||"semanal",fijo=f.tipo==="fijo";
  const AY={diario:fijo?"Sueldo por día: ponés los días trabajados cada semana":"Cobra cada día que trabaja",semanal:"Todas las semanas (sábado)",quincenal:"El 15 y el último día del mes",mensual:"El último día del mes"};
  openSheet(`<div class="row between"><h3>¿Cada cuánto cobra ${esc(f.nombre)}?</h3><button class="x" data-close>✕</button></div>
    <div style="display:flex;flex-direction:column;gap:8px">${PL_PER.map(([v,l])=>`<button type="button" class="btn" data-per="${v}" style="justify-content:flex-start;text-align:left;${v===act?"border-color:var(--accent);background:var(--accent-soft)":""}"><span><b>${v===act?"✓ ":""}${l}</b><br><span class="note" style="font-weight:400">${AY[v]}</span></span></button>`).join("")}</div>
    <p class="note" style="margin:8px 0 0">${isAdmin()?"Queda guardado en su ficha para las próximas planillas.":"Queda en esta planilla; administración la pasa a la ficha al aprobar."}</p>`,sh=>{
    sh.querySelector("[data-close]").onclick=closeSheet;
    sh.querySelectorAll("[data-per]").forEach(b=>b.onclick=async()=>{const per=b.dataset.per;if(per===act)return closeSheet();
      const g={...f,periodo:per};if(fijo)g.incluir=plToca(per,P.desde,P.hasta);plCalc(g);P.filas[i]=g;await plGuardarPer(P,g);closeSheet();render()})})}
/* sumar a alguien a la planilla de esta semana: un empleado que no está, o alguien nuevo (solo esta semana o dejándolo en Empleados) */
function openPlSumar(P){const ya=new Set(P.filas.map(f=>f.empId));const libres=[...S.emp].filter(e=>!ya.has(e.id)).sort((a,b)=>(a.activo===false)-(b.activo===false)||a.nombre.localeCompare(b.nombre));
  let modo=libres.length?"lista":"nuevo",tipo="jornal";
  openSheet(`<form id="fpls" style="display:flex;flex-direction:column;gap:12px">${sheetHead("Sumar a la planilla")}
    <div class="chips" style="margin:0;flex-wrap:wrap"><button type="button" class="chip" data-modo="lista" aria-pressed="${modo==="lista"}">Un empleado de la lista</button><button type="button" class="chip" data-modo="nuevo" aria-pressed="${modo==="nuevo"}">Alguien nuevo</button></div>
    <label class="f" id="ps_wl">¿Quién?<select id="ps_emp"><option value="">Elegí…</option>${libres.map(e=>`<option value="${esc(e.id)}">${esc(e.nombre)}${e.activo===false?" (ya no trabaja)":""}</option>`).join("")}</select></label>
    <div id="ps_wn" style="display:flex;flex-direction:column;gap:12px"><label class="f">Nombre<input id="ps_nom" placeholder="Ej: Carlos"></label>
      <div class="f" style="display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:var(--muted)">¿Cómo cobra?<div class="chips" style="margin:0"><button type="button" class="chip" data-tipo="jornal" aria-pressed="true">Por jornal</button><button type="button" class="chip" data-tipo="fijo" aria-pressed="false">Sueldo fijo</button></div></div>
      <label class="f"><span id="ps_ml">Jornal</span><input id="ps_monto" inputmode="decimal"></label></div>
    <div class="two"><label class="f" id="ps_wd">Días<input id="ps_dias" inputmode="decimal" placeholder="0"></label>
      <label class="f" id="ps_wo">Obra<select id="ps_obra"><option value="">Sin obra</option>${sortObras(S.obras).filter(o=>!o.id.startsWith("_")&&o.estado!=="Terminada").map(o=>`<option value="${esc(o.id)}">${esc(o.nombre)}</option>`).join("")}</select></label></div>
    ${isAdmin()?`<label id="ps_wg" style="display:flex;gap:8px;align-items:flex-start;font-size:13px"><input type="checkbox" id="ps_guardar" style="width:20px;height:20px;flex:none"><span><b>Dejarlo en Empleados</b> para que aparezca las próximas semanas. Si no lo tildás, aparece solo en esta semana.</span></label>`:""}
    <button class="btn pri" type="submit">Sumar</button></form>`,sh=>{
    sh.querySelector("[data-close]").onclick=closeSheet;
    const upd=()=>{sh.querySelectorAll("[data-modo]").forEach(x=>x.setAttribute("aria-pressed",x.dataset.modo===modo));sh.querySelectorAll("[data-tipo]").forEach(x=>x.setAttribute("aria-pressed",x.dataset.tipo===tipo));
      const e=S.emp.find(x=>x.id===$("#ps_emp").value),fj=modo==="nuevo"?tipo==="fijo":!!(e&&e.tipo==="fijo");
      $("#ps_wl").style.display=modo==="lista"?"":"none";$("#ps_wn").style.display=modo==="nuevo"?"flex":"none";const g=$("#ps_wg");if(g)g.style.display=modo==="nuevo"?"flex":"none";
      $("#ps_ml").textContent=tipo==="fijo"?"Sueldo de esta semana":"Jornal";$("#ps_wd").style.display=fj?"none":"";$("#ps_wo").style.display=fj?"none":""};
    sh.querySelectorAll("[data-modo]").forEach(b=>b.onclick=()=>{modo=b.dataset.modo;upd()});sh.querySelectorAll("[data-tipo]").forEach(b=>b.onclick=()=>{tipo=b.dataset.tipo;upd()});
    $("#ps_emp").onchange=()=>{const e=S.emp.find(x=>x.id===$("#ps_emp").value);if(e&&e.obraHabitual)$("#ps_obra").value=e.obraHabitual;upd()};upd();
    $("#fpls").onsubmit=async ev=>{ev.preventDefault();const ob=$("#ps_obra").value,o=S.obras.find(x=>x.id===ob),dias=num($("#ps_dias").value);let f;
      if(modo==="lista"){const e=S.emp.find(x=>x.id===$("#ps_emp").value);if(!e)return toast("Elegí a quién");const fj=e.tipo==="fijo";
        f={empId:e.id,nombre:e.nombre,tipo:fj?"fijo":"jornal",obra:fj?"":ob,obraNombre:fj?"":o?o.nombre:"",dias:fj?0:dias,jornal:+e.jornal||0,fijo:+e.sueldoFijo||0,periodo:e.periodo||"semanal"}}
      else{const n=$("#ps_nom").value.trim(),m=num($("#ps_monto").value),fj=tipo==="fijo";if(!n)return toast("Falta el nombre");if(!m)return toast(fj?"Falta el sueldo":"Falta el jornal");
        let id="x-"+Date.now(),extra=true;const gd=$("#ps_guardar");
        if(gd&&gd.checked){const base=nrmTxt(n).replace(/ /g,"-")||"emp";id=base;for(let k=2;S.emp.some(e=>e.id===id);k++)id=base+"-"+k;
          const d={nombre:n,tipo:fj?"fijo":"jornal",jornal:fj?0:m,sueldoFijo:fj?m:0,periodo:"semanal",activo:true,notas:"Alta desde planilla "+fdate(P.desde),...(!fj&&ob?{obraHabitual:ob,obraHabitualNombre:o?o.nombre:""}:{})};
          if(!await save("empleados",id,d))return;extra=false}
        f={empId:id,nombre:n,tipo:fj?"fijo":"jornal",obra:fj?"":ob,obraNombre:fj?"":o?o.nombre:"",dias:fj?0:dias,jornal:fj?0:m,fijo:fj?m:0,periodo:"semanal",extra}}
      Object.assign(f,{adelanto:0,ajuste:0,forma:"efectivo",paga:P.caja,pagadoAuto:true,nota:"",incluir:true});plCalc(f);P.filas.push(f);
      await plPersist(P,true);closeSheet();toast(f.nombre+" sumado a la planilla");render()}})}
async function plGuardarPer(P,g){const e=S.emp.find(x=>x.id===g.empId);if(!e||(e.periodo||"semanal")===g.periodo)return;
  if(isAdmin()){const {id:_i,_por:_p,...r}=e;try{await db.collection("empleados").doc(e.id).set({...r,periodo:g.periodo});toast("Frecuencia guardada en la ficha de "+e.nombre)}catch(err){toast(errMsg(err))}}
  else toast("Queda en la planilla; administración la pasa a la ficha al aprobar")}
function openPlRecibido(P){openSheet(`<form id="fplr" style="display:flex;flex-direction:column;gap:12px">${sheetHead("Plata recibida para sueldos")}
    <div class="two"><label class="f">¿Quién te la dio?<select id="pr_de">${CAJAS.filter(c=>c!==P.caja).map(c=>`<option ${c==="Numa"?"selected":""}>${esc(c)}</option>`).join("")}</select></label>
    <label class="f">Monto<input id="pr_m" inputmode="decimal" required></label><label class="f">Fecha<input type="date" id="pr_f" value="${esc(P.hasta||hoy())}"></label></div>
    <p class="note" style="margin:0">Entra a tu caja en el momento, como pase desde la caja que te la dio. Si esa persona ya lo cargó, no lo agregues de nuevo.</p><button class="btn pri" type="submit">Agregar</button></form>`,sh=>{
    sh.querySelector("[data-close]").onclick=closeSheet;
    $("#fplr").onsubmit=async ev=>{ev.preventDefault();const m=num($("#pr_m").value);if(!m)return toast("Falta el monto");const r={de:$("#pr_de").value,monto:m,fecha:$("#pr_f").value||P.hasta};
      const dup=S.movs.find(x=>x.tipo==="pase"&&x.cajaDestino===P.caja&&x.caja===r.de&&Math.abs(+x.monto-m)<1&&Math.abs(new Date(x.fecha+"T12:00")-new Date(r.fecha+"T12:00"))<=3*864e5);
      if(dup&&!confirm(`⚠️ Ya hay un pase de ${r.de} a tu caja por ${fmt(m)} el ${fdate(dup.fecha)}.\n\n¿Es otra plata distinta y la querés agregar igual?`))return;
      if((P.recibido||[]).some(x=>Math.abs(+x.monto-m)<1&&x.de===r.de)&&!confirm("⚠️ Ya agregaste ese mismo monto en esta planilla. ¿Agregarlo otra vez?"))return;
      const id=await save("movimientos",null,{fecha:r.fecha,tipo:"pase",caja:r.de,cajaDestino:P.caja,monto:m,detalle:`Plata para sueldos semana ${fdate(P.desde)} al ${fdate(P.hasta)}`,cargadoPor:(S.perfil&&S.perfil.nombre)||""});
      if(!id)return;r.movId=typeof id==="string"?id:null;(P.recibido=P.recibido||[]).push(r);await plPersist(P,true);closeSheet();render()}})}
function imprimirPlanilla(P){const T=plTot(P);const grupos={};for(const f of T.F){const g=plGrupo(f);(grupos[g]=grupos[g]||[]).push(f)}
  const tr=f=>`<tr><td>${esc(f.nombre)}</td><td>${f.tipo==="fijo"?"Sueldo fijo":"Jornal"}</td><td style="text-align:center">${f.tipo==="fijo"&&f.periodo!=="diario"?"":f.dias}</td><td>${f.tipo==="fijo"?"":fmt(f.jornal)}</td><td>${f.tipo==="fijo"?fmt(f.fijo):""}</td><td>${fmt(f.total)}</td><td>${f.adelanto?fmt(f.adelanto):"-"}</td><td>${f.ajuste?fmt(f.ajuste):"-"}</td><td>${+f.deuda>0?fmt(f.deuda):"-"}</td><td><b>${fmt(f.saldo)}</b></td><td>${f.forma==="transferencia"?"Transf.":"Efectivo"}${(f.paga||P.caja)!==P.caja?" · "+esc(f.paga):""}</td><td>${fmt(f.pagado)}</td><td>${f.dif?fmt(f.dif):"-"}</td><td style="width:90px"></td></tr>`;
  const notas=T.F.filter(f=>f.nota).map(f=>`<li>${esc(f.nombre)}: ${esc(f.nota)}</li>`).join("");
  imprimirHtml(`<style>#printArea table{border-collapse:collapse;width:100%;font-size:11px}#printArea th,#printArea td{border:1px solid #bbb;padding:3px 5px;text-align:right}#printArea td:first-child,#printArea th:first-child{text-align:left}#printArea th{background:#2b3442;color:#fff}#printArea .g td{background:#e8ecf2;font-weight:600;text-align:left}</style>
    <h2 style="margin:0">SINNER CONSTRUCCIONES · Sueldos pagados</h2><p style="margin:2px 0 10px;color:#555">Semana del ${fdate(P.desde)} al ${fdate(P.hasta)} · Pesos argentinos · Caja ${esc(P.caja)}</p>
    <table><thead><tr><th>Empleado</th><th>Modalidad</th><th>Días</th><th>Jornal</th><th>Sueldo fijo</th><th>Sueldo bruto</th><th>Adelantos</th><th>Ajustes</th><th>Deuda anterior</th><th>Saldo a pagar</th><th>Forma</th><th>Pagado</th><th>Diferencia</th><th>Firma</th></tr></thead>
    <tbody>${Object.keys(grupos).map(g=>`<tr class="g"><td colspan="14">${esc(g)}</td></tr>${grupos[g].map(tr).join("")}`).join("")}
    <tr class="g"><td colspan="5">TOTAL</td><td>${fmt(T.total)}</td><td>${fmt(T.adelanto)}</td><td>${fmt(T.ajuste)}</td><td>${fmt(T.deuda)}</td><td>${fmt(T.saldo)}</td><td></td><td>${fmt(T.pagado)}</td><td>${fmt(T.dif)}</td><td></td></tr></tbody></table>
    <p style="margin:10px 0 0">Plata recibida: ${fmt(T.rec)} · Pagado en efectivo ${fmt(T.pagEf)} · por transferencia ${fmt(T.pagTr)} · ${T.sobra>=0?"Sobrante":"Puesto de la caja"}: ${fmt(Math.abs(T.sobra))}${T.sobra>0.5&&P.sobranteDestino?" (pasado a "+esc(P.sobranteDestino)+")":""}</p>
    ${notas||P.notas?`<p style="margin:10px 0 2px"><b>Notas</b></p><ul style="margin:0">${notas}${P.notas?`<li>${esc(P.notas)}</li>`:""}</ul>`:""}`)}
/* egresos que se cargan al cerrar la semana (lo que no se pagó con el botón Pagar): jornales juntos por obra, caja y forma de pago; sueldos fijos uno por persona */
function plLineas(P,T,grupos){const per=plPer(P),lineas=[],cajasP=[...new Set(T.F.map(f=>f.paga||P.caja))];
  for(const caja of cajasP)for(const g of Object.keys(grupos))for(const fm of ["efectivo","transferencia"]){
    const L=grupos[g].filter(f=>(f.paga||P.caja)===caja&&(f.forma||"efectivo")===fm&&(+f.pagado||0)>0&&!f.movId);if(!L.length)continue;
    if(g==="Sueldos fijos")for(const f of L)lineas.push({caja,tipo:"fij",clave:`${caja}|fij|${f.nombre}|${fm}`,nombre:f.nombre,monto:+f.pagado,detalle:`Sueldo ${f.nombre} – ${per}${fm==="transferencia"?" (transferencia)":""}${+f.deuda>0?` (incluye ${fmt(f.deuda)} adeudado)`:""}`});
    else lineas.push({caja,tipo:"jor",clave:`${caja}|jor|${g}|${fm}`,nombre:"Jornales "+g,monto:L.reduce((a,f)=>a+(+f.pagado||0),0),detalle:`Jornales ${g} ${per} (${L.length} persona${L.length>1?"s":""}${fm==="transferencia"?", transferencia":", efectivo"})`})}
  return lineas}
/* semana reabierta: qué egresos de antes se mantienen, cuáles cambian de monto, cuáles son nuevos y cuáles se borran */
function plDiff(P,lineas){const prev=(P.pagosPrev||[]).map(x=>{const mv=S.movs.find(m=>m.id===x.movId);if(!mv)return null;const d=mv.detalle||"",fm=/transferencia/.test(d)?"transferencia":"efectivo";let k="",nombre=d;
    let r=d.match(/^Jornales (.+?) semana /);if(r&&!mv.empleadoId){k=`${mv.caja}|jor|${r[1]}|${fm}`;nombre="Jornales "+r[1]}else if((r=d.match(/^Sueldo (.+?) – semana /))){k=`${mv.caja}|fij|${r[1]}|${fm}`;nombre=r[1]}
    return {...x,caja:mv.caja,monto:+mv.monto||0,clave:k,nombre,mv}}).filter(Boolean);
  const out={keep:[],upd:[],add:[],del:[]},usados=new Set();
  for(const x of lineas){const o=prev.find(v=>v.clave&&v.clave===x.clave&&!usados.has(v.movId));if(!o){out.add.push(x);continue}usados.add(o.movId);
    if(Math.abs(o.monto-x.monto)<0.5&&o.mv.detalle===x.detalle)out.keep.push({o,x});else out.upd.push({o,x})}
  out.del=prev.filter(v=>!usados.has(v.movId));return out}
/* administración aprueba la planilla del encargado: guarda la semana, descuenta los pagos de su caja y carga la plata recibida y el sobrante */
function revisarPlanillaApp(l){const P=JSON.parse(JSON.stringify(l));P.filas.forEach(f=>{if(f.pagado==null)plCalc(f)});const T=plTot(P);
  const ya=!P.reabierta&&S.liqs.find(x=>x.id===plLiqId(P));
  const grupos={};for(const f of T.F){const g=plGrupo(f);(grupos[g]=grupos[g]||[]).push(f)}
  const lineas=plLineas(P,T,grupos),DF=P.reabierta?plDiff(P,lineas):null;
  const dfHtml=DF?`<section class="card" style="margin:0;border-color:var(--warn)"><h3 style="margin-bottom:6px">Cambios en los pagos</h3>${DF.upd.length+DF.add.length+DF.del.length?`<table><tbody>
    ${DF.upd.map(({o,x})=>`<tr><td>${esc(x.nombre)} · caja ${esc(x.caja)}</td><td>${Math.abs(o.monto-x.monto)<0.5?fmt(x.monto)+" (cambia el detalle)":`<s>${fmt(o.monto)}</s> → <b>${fmt(x.monto)}</b>`}</td></tr>`).join("")}
    ${DF.add.map(x=>`<tr><td>${esc(x.nombre)} · caja ${esc(x.caja)} <span class="pill p-warn" style="font-size:11px">nuevo</span></td><td><b>${fmt(x.monto)}</b></td></tr>`).join("")}
    ${DF.del.map(o=>`<tr><td>${esc(o.nombre)} · caja ${esc(o.caja)} <span class="pill p-bad" style="font-size:11px">sacado</span></td><td>se borra ${fmt(o.monto)}</td></tr>`).join("")}</tbody></table>`:`<p style="margin:0">Los pagos de la semana no cambian.</p>`}
    <p class="note" style="margin:6px 0 0">Lo que no cambió queda como está. Los pagos hechos con el botón Pagar ya se corrigieron al editarlos. Nada se carga dos veces.</p></section>`:"";
  openSheet(`<div style="display:flex;flex-direction:column;gap:10px">${sheetHead("Planilla de "+(P.subidaPor||P.caja))}
    <p style="margin:0">Semana ${fdate(P.desde)} al ${fdate(P.hasta)} · caja <b>${esc(P.caja)}</b></p>
    ${ya?`<div class="banner" style="border-color:var(--warn)">⚠️ La semana del ${fdate(P.desde)} ya tiene una planilla guardada${pagadoDe(ya)>0?` con pagos por ${fmt(pagadoDe(ya))}`:""}. Si aprobás, se reemplaza; revisá que no se paguen dos veces.</div>`:""}
    ${dfHtml}${Object.keys(grupos).map(g=>`<h3 style="margin:6px 0 0">${esc(g)}</h3><div class="list">${grupos[g].map(f=>`<div class="item" style="cursor:default"><span class="t">${esc(f.nombre)}</span><span class="s">${f.tipo==="fijo"?"Sueldo fijo":f.dias+" días × "+fmt(f.jornal)}${f.adelanto?" · adel. "+fmt(f.adelanto):""}${f.ajuste?" · ajuste "+fmt(f.ajuste):""} · ${f.forma==="transferencia"?"transferencia":"efectivo"} · paga <b>${esc(f.paga||P.caja)}</b>${f.movId?` · <b style="color:var(--good)">✓ ya pagado</b>`:""}${+f.deuda>0?` · <b style="color:var(--bad)">incluye ${fmt(f.deuda)} adeudado</b>`:""}${plDebe(f)?` · <b style="color:var(--bad)">${f.noCobra?"no cobra, ":""}queda debiendo ${fmt(plDebe(f))}</b>`:f.dif?` · <b style="color:var(--warn)">dif. ${fmt(f.dif)}</b>`:""}${f.nota?" · "+esc(f.nota):""}</span><span class="m">${fmt(f.pagado)}</span></div>`).join("")}</div>`).join("")}
    <section class="card" style="margin:0"><table><tbody><tr><td>Saldo a pagar</td><td>${fmt(T.saldo)}</td></tr><tr><td>Pagado por ${esc(P.caja)} (efectivo ${fmt(T.pagEf)} · transf. ${fmt(T.pagTr)})</td><td>${fmt(T.pagEf+T.pagTr)}</td></tr>${T.pagOtros?`<tr><td>Pagado por otras cajas</td><td>${fmt(T.pagOtros)}</td></tr>`:""}
      ${(P.recibido||[]).map(r=>`<tr><td>Recibido de ${esc(r.de)} (${fdate(r.fecha)})${r.movId?" · ya cargado":" · se carga ahora"}</td><td>${fmt(r.monto)}</td></tr>`).join("")}</tbody>
      <tfoot><tr><td>${T.sobra>=0?"Sobrante":"Puso de su caja"}${T.sobra>0.5?(P.sobranteDestino?" → se pasa a "+esc(P.sobranteDestino):" → queda en su caja"):""}</td><td>${fmt(Math.abs(T.sobra))}</td></tr></tfoot></table></section>
    ${P.notas?`<p style="margin:0"><b>Notas:</b> ${esc(P.notas)}</p>`:""}
    <div class="row" style="gap:8px"><button class="btn" id="ra_print">🖨️ Imprimir</button><button class="btn pri" id="ra_ok" style="flex:1">${P.reabierta?"Guardar cambios":"Aprobar y cargar los pagos"}</button></div>
    <p class="note" style="margin:0">Se guarda la planilla de la semana. Lo que ya está marcado como pagado no se vuelve a cargar; lo que falta se carga como egreso (separado por obra y forma de pago), junto con la plata recibida que no esté en la caja y, si corresponde, el pase del sobrante.</p></div>`,sh=>{
    sh.querySelector("[data-close]").onclick=closeSheet;$("#ra_print").onclick=()=>imprimirPlanilla(P);
    $("#ra_ok").onclick=async()=>{const per=plPer(P),cajasP=[...new Set(T.F.map(f=>f.paga||P.caja))];
      const dups=DF?[]:lineas.filter(x=>posiblesDuplicados({tipo:"egreso",caja:x.caja,monto:x.monto,fecha:P.hasta}).length);
      if(dups.length&&!confirm(`⚠️ Ya hay egresos iguales cargados esa semana:\n\n${dups.map(x=>"• "+x.caja+" · "+fmt(x.monto)+" · "+x.detalle).join("\n")}\n\n¿Cargar igual?`))return;
      busy("Cargando la planilla…");
      try{const pagos=T.F.filter(f=>f.movId).map(f=>({tipo:f.tipo==="fijo"?"fij":"jor",caja:f.paga||P.caja,monto:+f.pagado||0,fecha:f.pagadoFecha||P.hasta,movId:f.movId}));
        if(DF){for(const {o,x} of DF.keep)pagos.push({tipo:x.tipo,caja:x.caja,monto:x.monto,fecha:o.fecha||P.hasta,movId:o.movId});
          for(const {o,x} of DF.upd){const {id:_i,_por:_p,...r}=o.mv;await db.collection("movimientos").doc(o.movId).set({...r,monto:x.monto,detalle:x.detalle});pagos.push({tipo:x.tipo,caja:x.caja,monto:x.monto,fecha:o.fecha||P.hasta,movId:o.movId})}
          for(const o of DF.del)await db.collection("movimientos").doc(o.movId).delete()}
        for(const x of DF?DF.add:lineas){const ref=db.collection("movimientos").doc();busyMsg("Cargando pagos…");
          await ref.set({fecha:P.hasta,tipo:"egreso",caja:x.caja,obra:x.tipo==="fij"?"_sueldos":"_jornales",categoria:x.tipo==="fij"?"Sueldos fijos":"Sueldos",monto:x.monto,detalle:x.detalle,liquidacion:plLiqId(P),creado:Date.now()});
          pagos.push({tipo:x.tipo,caja:x.caja,monto:x.monto,fecha:P.hasta,movId:ref.id})}
        for(const r of (P.recibido||[]).filter(r=>!r.movId))await db.collection("movimientos").doc().set({fecha:r.fecha||P.hasta,tipo:"pase",caja:r.de,cajaDestino:P.caja,monto:+r.monto,detalle:"Plata para sueldos "+per,creado:Date.now()});
        const sobPrev=P.sobrantePrev&&S.movs.find(m=>m.id===P.sobrantePrev);
        if(T.sobra>0.5&&P.sobranteDestino){const d={fecha:P.hasta,tipo:"pase",caja:P.caja,cajaDestino:P.sobranteDestino,monto:Math.round(T.sobra*100)/100,detalle:"Sobrante de sueldos "+per,creado:Date.now()};
          if(sobPrev){const {id:_i,_por:_p,...r}=sobPrev;await db.collection("movimientos").doc(sobPrev.id).set({...r,cajaDestino:d.cajaDestino,monto:d.monto})}else await db.collection("movimientos").doc().set(d)}
        else if(sobPrev)await db.collection("movimientos").doc(sobPrev.id).delete();
        const F=T.F.map(f=>({empId:f.empId,nombre:f.nombre,tipo:f.tipo,obra:f.tipo==="fijo"?"":f.obra||"",dias:+f.dias||0,jornal:+f.jornal||0,fijo:f.tipo==="fijo"?+f.fijo||0:0,total:f.total,adelanto:+f.adelanto||0,desc:-(+f.ajuste||0),saldo:f.saldo,pagado:+f.pagado||0,dif:f.dif||0,forma:f.forma||"efectivo",paga:f.paga||P.caja,...(f.nota?{nota:f.nota}:{}),...(+f.deuda>0?{deuda:+f.deuda,deudaDesde:f.deudaDesde||""}:{}),...(f.noCobra?{noCobra:true}:{}),...(f.tipo==="fijo"&&f.incluir===false?{sinSueldo:true}:{})}));
        const tot=pagos.reduce((a,x)=>a+x.monto,0);
        await db.collection("sueldos").doc(plLiqId(P)).set({desde:P.desde,hasta:P.hasta,caja:cajasP.join(" + "),filas:F,total:T.total,adelanto:T.adelanto,desc:-T.ajuste,saldo:T.saldo,pagado:tot>=T.saldo-0.5,pagadoMonto:tot,fechaPago:P.hasta,pagos,movIds:{},
          nota:`Planilla cargada por ${P.subidaPor||P.caja} en la app. Recibido ${fmt(T.rec)}. ${T.sobra>=0?"Sobrante":"Puesto de la caja"} ${fmt(Math.abs(T.sobra))}${T.sobra>0.5?(P.sobranteDestino?" (pasado a "+P.sobranteDestino+")":" (queda en la caja)"):""}.${P.notas?" "+P.notas:""}`,creado:Date.now()});
        for(const f of T.F){const e=S.emp.find(x=>x.id===f.empId);if(!e||(e.deudaSueldo&&e.deudaSueldo.semana>P.desde))continue;const m=plDebe(f),ant=e.deudaSueldo||{};
          const nd={monto:m,desde:m>0?(+f.deuda>0&&f.deudaDesde?f.deudaDesde:P.desde):"",semana:P.desde};if((+ant.monto||0)===m&&(ant.semana||"")===nd.semana)continue;if(!m&&!(+ant.monto>0))continue;
          const {id:_i,_por:_p,...r}=e;await db.collection("empleados").doc(e.id).set({...r,deudaSueldo:nd});e.deudaSueldo=nd}
        for(const f of T.F){const e=S.emp.find(x=>x.id===f.empId);if(e&&f.periodo&&(e.periodo||"semanal")!==f.periodo){const {id:_i,_por:_p,...r}=e;await db.collection("empleados").doc(e.id).set({...r,periodo:f.periodo});e.periodo=f.periodo}}
        for(const f of T.F.filter(f=>f.tipo!=="fijo"&&f.obra)){const e=S.emp.find(x=>x.id===f.empId);if(e&&e.obraHabitual!==f.obra){const {id:_i,_por:_p,...r}=e;const o=S.obras.find(x=>x.id===f.obra);await db.collection("empleados").doc(e.id).set({...r,obraHabitual:f.obra,obraHabitualNombre:o?o.nombre:""})}}
        await db.collection("sueldos").doc(l.id).delete();
        busyEnd(true,P.reabierta?"Semana corregida":"Planilla aprobada");closeSheet();S.pl=null;if(P.caja==="Lucas"&&!P.reabierta){liqAbrir(P.desde,P.hasta);location.hash="sueldos"}render()}
      catch(e){busyEnd(false,"No se pudo");toast(errMsg(e))}}})}

/* encargado: sube el PDF y queda para que administración lo revise */
async function enviarPlanillaEnc(R){const tot=R.filas.reduce((a,f)=>a+f.saldo,0);
  if(!confirm(`Planilla del ${fdate(R.desde)} al ${fdate(R.hasta)}: ${R.filas.length} personas, total ${fmt(tot)}.\n\n¿La envío a administración para que la revise?`))return;
  try{await db.collection("sueldos").doc("pend-"+Date.now()).set({pendiente:true,desde:R.desde,hasta:R.hasta,filasPdf:R.filas,notas:R.notas,totalPdf:tot,subidaPor:(S.perfil&&S.perfil.nombre)||S.user?.email||"encargado",creado:Date.now()});toast("Planilla enviada a administración")}
  catch(e){alert("No se pudo enviar: "+errMsg(e)+"\n\nAvisale a Tami: falta activar el permiso (SQL 8).")}}


/* ---------- bitácora: resumen imprimible (solo administración) ---------- */
function openResumenBit(){
  const ob=S.filt.bobra&&S.filt.bobra!=="todas"?S.filt.bobra:"todas",m=hoy().slice(0,7);
  openSheet(`<div style="display:flex;flex-direction:column;gap:12px">${sheetHead("Imprimir resumen de bitácora")}
    <label class="f">Obra<select id="rb_o"><option value="todas">Todas (una hoja por obra)</option>${sortObras(S.obras).filter(o=>!o.id.startsWith("_")).map(o=>`<option value="${esc(o.id)}" ${o.id===ob?"selected":""}>${esc(o.nombre)}</option>`).join("")}</select></label>
    <div class="two"><label class="f">Desde<input type="date" id="rb_d" value="${m}-01"></label><label class="f">Hasta<input type="date" id="rb_h" value="${hoy()}"></label></div>
    <div class="chips"><button class="chip" data-rbq="sem">Esta semana</button><button class="chip" data-rbq="mes">Este mes</button><button class="chip" data-rbq="ant">Mes pasado</button><button class="chip" data-rbq="obra">Toda la obra</button></div>
    <p class="note" style="margin:0">Cuenta de lunes a sábado (o a viernes, en las obras que no trabajan los sábados). Los días sin nada cargado salen como “sin registro”. Desde la ventana de impresión podés imprimir o guardar como PDF.</p>
    <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="rb_f" checked> Incluir fotos (hasta 2 por día, 4 en los reportes de varios días)</label>
    <button class="btn pri" id="rb_ok">🖨️ Imprimir</button></div>`,sh=>{
    sh.querySelector("[data-close]").onclick=closeSheet;
    sh.querySelectorAll("[data-rbq]").forEach(b=>b.onclick=()=>{const q=b.dataset.rbq,t=hoy(),d=new Date(t+"T12:00");let a,z=t;
      if(q==="sem"){const k=(d.getDay()+6)%7;d.setDate(d.getDate()-k);a=d.toISOString().slice(0,10)}
      else if(q==="mes")a=t.slice(0,8)+"01";
      else if(q==="ant"){d.setDate(1);d.setMonth(d.getMonth()-1);a=d.toISOString().slice(0,10);const e=new Date(d);e.setMonth(e.getMonth()+1);e.setDate(0);z=e.toISOString().slice(0,10)}
      else{const o=$("#rb_o").value;const fs=S.bit.filter(b=>o==="todas"||b.obra===o).map(b=>b.fecha).sort();const ob=S.obras.find(x=>x.id===o);a=(ob&&ob.fechaInicio)||fs[0]||t}
      $("#rb_d").value=a;$("#rb_h").value=z});
    $("#rb_ok").onclick=async()=>{const o=$("#rb_o").value,d=$("#rb_d").value,h=$("#rb_h").value;if(!d||!h||d>h)return toast("Revisá las fechas");
      const ids=o==="todas"?sortObras(S.obras).filter(x=>!x.id.startsWith("_")&&S.bit.some(b=>b.obra===x.id&&bitHasta(b)>=d&&b.fecha<=h)).map(x=>x.id):[o];
      if(!ids.length)return toast("No hay registros de bitácora en esas fechas");
      const conF=$("#rb_f").checked;closeSheet();
      if(conF){toast("Preparando fotos…");const ps=S.bit.filter(b=>ids.includes(b.obra)&&bitHasta(b)>=d&&b.fecha<=h).flatMap(b=>(b.fotos||[]).slice(0,bitVarios(b)?4:2));await urlsFotos(ps)}
      imprimirHtml(ids.map((id,i)=>hojaBit(id,d,h,i>0,conF)).join(""))}})}
function hojaBit(obraId,d,h,salto,conF){
  const o=S.obras.find(x=>x.id===obraId)||{nombre:obraId};const logo=(document.querySelector("img.logo")||{}).src||"";
  const porDia=bitPorDia(obraId),yaImp=new Set();
  const jor={};S.jorn.filter(j=>j.obra===obraId&&j.fecha>=d&&j.fecha<=h).forEach(j=>jor[j.fecha]=(jor[j.fecha]||0)+(+j.cantidad||0));
  const dias=[];for(let x=new Date(d+"T12:00");x.toISOString().slice(0,10)<=h;x.setDate(x.getDate()+1)){const f=x.toISOString().slice(0,10),libre=diaLibre(obraId,f);if(libre&&!porDia[f])continue;dias.push(f)}
  const c={si:0,parcial:0,no:0,sin:0},mot={};
  const DN=["Dom","Lun","Mar","Mié","Jue","Vie","Sáb"];
  const filas=dias.map(f=>{const X=porDia[f]||[],L=X.map(x=>x.b),t=bitEst(X);c[t]++;
    /* el reporte de varios días se escribe entero en su primer día; los demás remiten a él */
    const nuevos=L.filter(b=>!yaImp.has(b)),repet=L.filter(b=>yaImp.has(b));L.forEach(b=>yaImp.add(b));
    X.filter(x=>x.t===x.b.trabajo).map(x=>x.b).filter(b=>b.trabajo!=="si"&&b.motivo).forEach(b=>mot[b.motivo]=(mot[b.motivo]||0)+1);
    const est={si:"✔ Se trabajó",parcial:"◐ Parcial",no:"✖ No se trabajó",sin:"— Sin registro"}[t];
    const col={si:"#1d7a3a",parcial:"#a86b00",no:"#b3261e",sin:"#888"}[t];
    const det=[...nuevos.map(b=>(bitVarios(b)?`Reporte del ${bitFechaTxt(b)}: `:"")+[(b.trabajo!=="si"&&b.motivo)?b.motivo:"",b.detalle||""].filter(Boolean).join(" — ")),...repet.map(b=>`Incluido en el reporte del ${bitFechaTxt(b)}`)].filter(Boolean).join(" · ");
    const jj=jor[f]||X.map(x=>x.t==="no"&&bitVarios(x.b)?0:+x.b.jornales||0).reduce((a,b)=>Math.max(a,b),0)||"";
    const fs=conF?nuevos.flatMap(b=>b.fotos||[]).slice(0,nuevos.some(bitVarios)?4:2).map(p=>(_fotoUrl[p]||{}).u).filter(Boolean):[];
    return `<tr><td style="white-space:nowrap">${DN[new Date(f+"T12:00").getDay()]} ${esc(fdate(f))}</td><td style="color:${col};font-weight:600;white-space:nowrap">${est}</td><td>${esc(det)}${fs.length?`<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px">${fs.map(u=>`<img src="${esc(u)}" style="height:110px;max-width:48%;object-fit:cover;border-radius:4px">`).join("")}</div>`:""}</td><td style="text-align:center">${jj}</td></tr>`}).join("");
  const td="border:1px solid #ccc;padding:5px 7px;vertical-align:top;text-align:left";
  return `<div style="${salto?"page-break-before:always;":""}font:12px/1.4 system-ui,sans-serif;color:#111">
  <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #111;padding-bottom:8px;margin-bottom:10px">
    ${logo?`<img src="${logo}" style="height:46px">`:`<b>SINNER CONSTRUCCIONES</b>`}<div style="text-align:right"><div style="font-size:16px;font-weight:700">Bitácora de obra</div><div>${esc(fdate(d))} al ${esc(fdate(h))}</div></div></div>
  <div style="font-size:15px;font-weight:700">${esc(o.nombre)}</div>${o.cliente?`<div>Cliente: ${esc(o.cliente)}</div>`:""}${o.direccion?`<div>${esc(o.direccion)}</div>`:""}
  <table style="border-collapse:collapse;margin:10px 0;width:100%"><tr>
    <td style="${td}">Días trabajados<br><b style="font-size:16px">${c.si}</b></td><td style="${td}">Parciales<br><b style="font-size:16px">${c.parcial}</b></td>
    <td style="${td}">No se trabajó<br><b style="font-size:16px">${c.no}</b></td><td style="${td}">Sin registro<br><b style="font-size:16px">${c.sin}</b></td><td style="${td}">Días hábiles (lun a ${o.sinSabado?"vie":"sáb"})<br><b style="font-size:16px">${dias.length}</b></td></tr></table>
  ${Object.keys(mot).length?`<div style="margin-bottom:8px"><b>Motivos de días sin trabajo o parciales:</b> ${Object.entries(mot).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`${esc(k)}: ${v} día${v===1?"":"s"}`).join(" · ")}</div>`:""}
  <table style="border-collapse:collapse;width:100%"><thead><tr style="background:#eee"><th style="${td};text-align:left">Fecha</th><th style="${td};text-align:left">Estado</th><th style="${td};text-align:left">Motivo / qué se hizo</th><th style="${td}">Jornales</th></tr></thead>
  <tbody>${filas.replace(/<td/g,`<td style="${td}"`).replace(/<td style="([^"]*)" style="/g,'<td style="$1;')}</tbody></table>
  <div style="display:flex;justify-content:space-around;margin-top:48px;text-align:center"><div style="border-top:1px solid #111;width:38%;padding-top:4px">Encargado de obra</div><div style="border-top:1px solid #111;width:38%;padding-top:4px">Dirección de obra</div></div>
  <div style="margin-top:14px;font-size:10px;color:#777">Generado el ${esc(fdate(hoy()))} · Sinner Construcciones</div></div>`}
function hojaIngresos(o){
  const logo=(document.querySelector("img.logo")||{}).src||"",r=resObra(o.id),sd=saldoObra(o,r);
  const L=S.movs.filter(m=>m.obra===o.id&&m.tipo==="ingreso").sort((a,b)=>(a.fecha||"").localeCompare(b.fecha||""));
  const td="border:1px solid #ccc;padding:5px 7px;vertical-align:top;text-align:left",tr=td.replace("text-align:left","text-align:right");
  const filas=L.map(m=>{const u=usdCobro(m),p=valorPesos(m);const cot=esUsd(m)?"en dólares":m.usd&&m.cotizacion?fmt(m.cotizacion):u?fmt(m2(p/u)):"";
    return `<tr><td style="${td};white-space:nowrap">${esc(fdate(m.fecha))}</td><td style="${td}">${esc((m.detalle||m.categoria||"Cobro").replace(/\s*\[chat\]/g,""))}</td><td style="${td}">${esc(m.caja||"")}</td><td style="${tr};white-space:nowrap">${fmt(p)}</td><td style="${tr};white-space:nowrap">${u?fmtU(m2(u)):"—"}</td><td style="${tr};white-space:nowrap">${cot}</td></tr>`}).join("");
  const box=(l,v,s2)=>`<td style="${td}">${l}<br><b style="font-size:16px">${v}</b>${s2?`<br><span style="color:#555">${s2}</span>`:""}</td>`;
  return `<div style="font:12px/1.4 system-ui,sans-serif;color:#111">
  <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #111;padding-bottom:8px;margin-bottom:10px">
    ${logo?`<img src="${logo}" style="height:46px">`:`<b>SINNER CONSTRUCCIONES</b>`}<div style="text-align:right"><div style="font-size:16px;font-weight:700">Resumen de ingresos</div><div>al ${esc(fdate(hoy()))}</div></div></div>
  <div style="font-size:15px;font-weight:700">${esc(o.nombre)}</div>${o.cliente?`<div>Cliente: ${esc(o.cliente)}</div>`:""}${o.direccion?`<div>${esc(o.direccion)}</div>`:""}
  ${sd?`<table style="border-collapse:collapse;margin:10px 0;width:100%"><tr>${sd.adUsd||sd.adArs?box("Total de la obra",sd.f(sd.c)+(sd.otro?" + "+sd.fo(sd.otro):""),"Contrato "+sd.f(sd.cIni)+" + extras"):box("Contrato",sd.f(sd.c))}${box("Cobrado",sd.f(Math.round(sd.u))+" ("+sd.pct+"%)",sd.cobradoNota)}${box("Falta cobrar",sd.f(Math.round(sd.falta))+(sd.faltaOtro?" + "+sd.fo(sd.faltaOtro):""),sd.blue?"≈ "+fmt(sd.faltaArs)+" al blue "+fmt(sd.blue):"")}</tr></table>`:""}
  <table style="border-collapse:collapse;width:100%;margin-top:${sd?0:10}px"><thead><tr style="background:#eee"><th style="${td}">Fecha</th><th style="${td}">Concepto</th><th style="${td}">Caja</th><th style="${tr}">Pesos</th><th style="${tr}">US$</th><th style="${tr}">Cambio</th></tr></thead>
  <tbody>${filas||`<tr><td style="${td}" colspan="6">Sin cobros cargados.</td></tr>`}</tbody>
  <tfoot><tr style="font-weight:700;background:#f6f6f6"><td style="${td}" colspan="3">Total (${L.length} cobro${L.length===1?"":"s"})</td><td style="${tr}">${fmt(r.cobros)}</td><td style="${tr}">${r.cobrosU?fmtU(m2(r.cobrosU)):"—"}</td><td style="${td}"></td></tr></tfoot></table>
  ${sd&&sd.sinU.length?`<div style="margin-top:8px;color:#8a5a00">${sd.sinU.length} cobro${sd.sinU.length>1?"s":""} por ${fmt(sd.sinUArs)} sin dólares asignados: no se descuenta${sd.sinU.length>1?"n":""} del contrato.</div>`:""}
  <div style="margin-top:14px;font-size:10px;color:#777">Generado el ${esc(fdate(hoy()))} · Sinner Construcciones</div></div>`}
/* imprimir: window.print() tiene que llamarse en el mismo toque del botón (el iPhone, con la app instalada, bloquea la impresión si llega con demora);
   lo que se imprime se saca recién cuando termina la impresión (afterprint), no a los 500 ms */
function imprimirArea(w){document.querySelectorAll("body>#printArea").forEach(x=>{if(x!==w)x.remove()});if(!w.isConnected)document.body.appendChild(w);document.body.classList.add("imprimiendo");
  let listo=false;const fin=()=>{if(listo)return;listo=true;window.removeEventListener("afterprint",fin);w.remove();document.body.classList.remove("imprimiendo")};
  window.addEventListener("afterprint",fin);void w.offsetHeight;try{window.print()}catch(e){fin();toast("No se pudo abrir la impresión: "+(e.message||e));return}setTimeout(fin,120000)}
function imprimirHtml(html){const w=document.createElement("div");w.id="printArea";w.innerHTML=html;const imgs=[...w.querySelectorAll("img")];
  if(!imgs.length)return imprimirArea(w);
  document.body.appendChild(w);
  Promise.race([Promise.all(imgs.map(i=>i.complete?1:new Promise(r=>{i.onload=i.onerror=r}))),new Promise(r=>setTimeout(r,8000))]).then(()=>imprimirArea(w))}


/* ---------- fotos de bitácora ---------- */
function achicarFoto(file,max=1600,q=0.75){return new Promise((ok,no)=>{const img=new Image(),u=URL.createObjectURL(file);
  img.onload=()=>{let w=img.naturalWidth,h=img.naturalHeight;const k=Math.min(1,max/Math.max(w,h));w=Math.round(w*k);h=Math.round(h*k);
    const c=document.createElement("canvas");c.width=w;c.height=h;c.getContext("2d").drawImage(img,0,0,w,h);URL.revokeObjectURL(u);
    c.toBlob(b=>b?ok(b):no(new Error("foto")),"image/jpeg",q)};
  img.onerror=()=>{URL.revokeObjectURL(u);no(new Error("foto"))};img.src=u})}
const _fotoUrl={};
async function urlsFotos(paths){const falta=paths.filter(p=>!_fotoUrl[p]||_fotoUrl[p].t<Date.now()-50*60e3);
  if(falta.length&&sb){try{const {data}=await sb.storage.from("legajos").createSignedUrls(falta,3600);(data||[]).forEach(r=>{if(r.signedUrl)_fotoUrl[r.path]={u:r.signedUrl,t:Date.now()}})}catch(_){}}
  const o={};paths.forEach(p=>{if(_fotoUrl[p])o[p]=_fotoUrl[p].u});return o}


/* ---------- encargados (solo administración) ---------- */
let _perfP=null;
function cargarPerfiles(forzar){if(S.perfiles&&!forzar)return Promise.resolve(S.perfiles);if(_perfP&&!forzar)return _perfP;
  _perfP=sb.from("perfiles").select("*").order("nombre").then(({data,error})=>{_perfP=null;if(error){toast("No se pudieron leer los usuarios");return S.perfiles||[]}S.perfiles=data||[];if(cur()==="encargados")safeRender();return S.perfiles});return _perfP}
function vEncargados(){
  if(!S.perfiles){cargarPerfiles();return `<h2>Encargados</h2><div class="card empty">Cargando encargados…</div>`}
  const L=S.perfiles.filter(u=>u.rol==="encargado"),mes=hoy().slice(0,7),fin=new Date(+mes.slice(0,4),+mes.slice(5),0).getDate();
  return `<div class="row between"><h2>Encargados</h2><button class="btn pri sm" id="enc_new">+ Nuevo encargado</button></div>
  <p class="note" style="margin:0">Cada encargado entra con su usuario y solo ve sus obras: carga gastos de su caja, jornales, bitácora y fotos.</p>
  ${L.map(u=>{const obs=S.obras.filter(o=>(o.encargados||[]).includes(u.id));const ult=S.bit.filter(b=>b._por===u.id).map(bitHasta).sort().pop();
    const sin=bitDias(obs.filter(o=>o.estado!=="Terminada"),mes+"-01",mes+"-"+String(fin).padStart(2,"0")).filter(d=>d.est==="sin").length;
    const sal=u.caja?saldos(u.caja):null;
    return `<section class="card" style="display:flex;flex-direction:column;gap:8px">
      <div class="row between"><div><b style="font-size:17px">${esc(u.nombre||verUsuario(u))}</b><div class="note">Entra con: <b>${esc(verUsuario(u))}</b></div></div>
      ${u.caja?`<button class="btn sm" data-ecaja="${esc(u.caja)}" style="text-align:right">Caja ${esc(u.caja)}<br><b>${fmt(sal.ars)}</b>${sal.usd?` · ${fmtU(sal.usd)}`:""}</button>`:`<span class="pill p-warn">Sin caja</span>`}</div>
      <div class="chips">${obs.map(o=>`<span class="chip" aria-pressed="true">${esc(o.nombre)}</span>`).join("")||`<span class="note">Sin obras asignadas</span>`}</div>
      <div class="note" style="margin:0">Bitácora: ${ult?`último registro ${esc(fdate(ult))}`:"todavía no cargó nada"} · ${sin?`<b style="color:var(--warn)">${sin} día${sin===1?"":"s"} sin registro este mes</b>`:"al día este mes ✔"}</div>
      <div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn sm" data-eobras="${esc(u.id)}">Asignar obras</button><button class="btn sm" data-epw="${esc(u.id)}">Cambiar contraseña</button>${sin?`<button class="btn sm" data-erec="${esc(u.id)}">📲 Recordar bitácora</button>`:""}<button class="btn sm" data-etel="${esc(u.id)}">${telDe(u.id)?"WhatsApp: "+esc(telDe(u.id).replace(/^549?/,"")):"Agregar WhatsApp"}</button><button class="btn sm danger" data-equitar="${esc(u.id)}">Quitar acceso</button></div>
    </section>`}).join("")||`<div class="card empty">Todavía no hay encargados. Tocá “+ Nuevo encargado”.</div>`}`}
function bindEncargados(V){
  const n=V.querySelector("#enc_new");if(n)n.onclick=()=>openNuevoEnc({alTerminar:()=>cargarPerfiles(true)});
  V.querySelectorAll("[data-ecaja]").forEach(b=>b.onclick=()=>{S.filt.caja=b.dataset.ecaja;location.hash="caja"});
  V.querySelectorAll("[data-eobras]").forEach(b=>b.onclick=()=>{const u=S.perfiles.find(x=>x.id===b.dataset.eobras);
    openSheet(`<div style="display:flex;flex-direction:column;gap:10px">${sheetHead("Obras de "+(u.nombre||verUsuario(u)))}
      <div class="list">${obrasCargo().filter(o=>!o.id.startsWith("_")).map(o=>`<label class="item" style="cursor:pointer;grid-template-columns:auto 1fr;align-items:center"><input type="checkbox" data-ao="${esc(o.id)}" ${(o.encargados||[]).includes(u.id)?"checked":""}><span class="t">${esc(o.nombre)}</span></label>`).join("")}</div>
      <p class="note" style="margin:0">Solo va a ver y cargar en las obras tildadas.</p><button class="btn pri" id="ao_ok">Guardar</button></div>`,sh=>{
      sh.querySelector("[data-close]").onclick=closeSheet;
      $("#ao_ok").onclick=async()=>{try{await asignarObras(u.id,[...sh.querySelectorAll("[data-ao]:checked")].map(i=>i.dataset.ao));await sincNombresEnc();closeSheet();toast("Obras asignadas");render()}catch(e){toast(errMsg(e))}}})});
  V.querySelectorAll("[data-erec]").forEach(b=>b.onclick=()=>{const x=faltantesEnc(hoy().slice(0,7)).find(y=>y.u.id===b.dataset.erec);if(x)abrirWa(textoRecordatorio(x),telDe(x.u.id))});
  V.querySelectorAll("[data-etel]").forEach(b=>b.onclick=async()=>{const t=prompt("Número de WhatsApp (ej: 351 555 1234). Vacío para borrarlo:",telDe(b.dataset.etel).replace(/^549?/,""));if(t===null)return;await guardarTel(b.dataset.etel,t);render()});
  V.querySelectorAll("[data-epw]").forEach(b=>b.onclick=async()=>{const pw=prompt("Contraseña nueva (mínimo 8 caracteres). Anotala: después no se puede ver.");if(!pw)return;if(pw.length<8)return toast("Tiene que tener al menos 8 caracteres");
    const r=await sb.rpc("admin_cambiar_password",{p_id:b.dataset.epw,p_password:pw});if(r.error)return toast(r.error.message.replace(/^.*?:\s*/,""));
    const uu=S.perfiles.find(x=>x.id===b.dataset.epw)||{};toast("Contraseña cambiada");invitarSheet({id:uu.id,nombre:uu.nombre,usuario:verUsuario(uu),pw,rol:"encargado",cambio:true})});
  V.querySelectorAll("[data-equitar]").forEach(b=>b.onclick=async()=>{if(!b.dataset.sure){b.dataset.sure=1;b.textContent="¿Seguro? Tocá de nuevo";return}
    const {error}=await sb.from("perfiles").update({rol:"pendiente"}).eq("id",b.dataset.equitar);if(error)return toast("No se pudo");await asignarObras(b.dataset.equitar,[]);await sincNombresEnc();toast("Ya no puede entrar. Sus datos cargados quedan.");cargarPerfiles(true)});
}
async function sincNombresEnc(){const L=S.perfiles||[];for(const o of S.obras){if(!o.encargados)continue;const t=o.encargados.map(id=>{const u=L.find(x=>x.id===id);return u&&u.rol!=="bitacora"?(u.nombre||verUsuario(u)):""}).filter(Boolean).join(", ");
  if(t!==(o.encargado||"")){const {id,_por,...r}=o;await db.collection("obras").doc(id).set({...r,encargado:t})}}}
function camposEnc(op={}){const cajasEnc=CAJAS.filter(c=>!["General","Federico","Numa"].includes(c));
  return `<div class="two"><label class="f">Nombre y apellido<input id="ne_nom" placeholder="Ej: Juan Pérez"></label>
    <label class="f">Usuario para entrar<input id="ne_user" autocapitalize="none" placeholder="juanperez"></label>
    <label class="f">Contraseña<span class="row" style="gap:6px"><input id="ne_pw" minlength="8" placeholder="Mínimo 8 caracteres" style="flex:1"><button type="button" class="btn sm" data-genpw="ne_pw">Generar</button></span></label>
    <label class="f">Caja<select id="ne_caja"><option value="__nueva">Crear caja propia con su nombre</option>${cajasEnc.map(c=>`<option>${esc(c)}</option>`).join("")}<option value="">Sin caja (no carga gastos)</option></select></label></div>
    ${op.sinObras?`<p class="note" style="margin:0">Queda tildado en esta obra; se guarda cuando guardes la obra.</p>`:`<div><span class="note"><b>Obras a cargo</b>:</span><div class="row" style="margin-top:4px;flex-wrap:wrap">${obrasCargo().filter(o=>!o.id.startsWith("_")).map(o=>`<label class="row" style="font-size:14px;gap:4px"><input type="checkbox" data-neo="${esc(o.id)}" ${o.id===op.obraPre?"checked":""}> ${esc(o.nombre)}</label>`).join("")}</div></div>`}
    <p class="note" style="margin:0">Anotá el usuario y la contraseña en tu lista: la contraseña después no se puede ver, solo cambiar.</p>`}
function prepCamposEnc(R){bindGenPw(R);const nom=R.querySelector("#ne_nom"),usr=R.querySelector("#ne_user");let tocado=false;usr.oninput=()=>{tocado=true};nom.oninput=()=>{if(!tocado)usr.value=slugUser(nom.value)};setTimeout(()=>nom.focus(),60)}
async function crearEnc(R,op={}){const q=x=>R.querySelector(x);const u=slugUser(q("#ne_user").value),nombre=q("#ne_nom").value.trim(),pw=q("#ne_pw").value;
  if(!nombre)return toast("Falta el nombre"),null;if(u.length<3)return toast("El usuario tiene que tener al menos 3 letras"),null;if(pw.length<8)return toast("La contraseña tiene que tener al menos 8 caracteres"),null;
  let caja=q("#ne_caja").value;
  try{if(caja==="__nueva"){let base=nombre.split(/\s+/)[0]||u;base=base.charAt(0).toUpperCase()+base.slice(1).toLowerCase();caja=base;let k=2;while(CAJAS.includes(caja))caja=base+" "+(k++)}
    const {data:nid,error}=await sb.rpc("admin_crear_usuario",{p_usuario:u,p_password:pw,p_nombre:nombre,p_rol:"encargado",p_caja:caja});
    if(error){toast(error.message.replace(/^.*?:\s*/,"")||"No se pudo crear");return null}
    if(q("#ne_caja").value==="__nueva"){const {id:_i,_por:_p,...resto}=S.cfg;await db.doc("config/general").set({...resto,cajasExtra:[...(S.cfg.cajasExtra||[]),caja]});if(!CAJAS.includes(caja))CAJAS.push(caja)}
    const obs=op.obras||[...R.querySelectorAll("[data-neo]:checked")].map(i=>i.dataset.neo);
    if(nid&&obs.length)await asignarObras(nid,obs);
    await cargarPerfiles(true);if(obs.length)await sincNombresEnc();
    toast(`Encargado ${u} creado${caja?" · caja "+caja:""}`);return nid?{id:nid,nombre,inv:{id:nid,nombre,usuario:u,pw,rol:"encargado",obras:obs,caja}}:null}
  catch(e){toast(errMsg(e));return null}}
function openNuevoEnc(op={}){
  openSheet(`<form id="ne" style="display:flex;flex-direction:column;gap:12px">${sheetHead("Nuevo encargado")}${camposEnc(op)}<button class="btn pri" type="submit">Crear encargado</button></form>`,sh=>{
    sh.querySelector("[data-close]").onclick=closeSheet;prepCamposEnc(sh);
    $("#ne").onsubmit=async ev=>{ev.preventDefault();const nu=await crearEnc(sh);if(nu){closeSheet();if(op.alTerminar)op.alTerminar(nu);setTimeout(()=>invitarSheet(nu.inv),150)}}})}


/* ---------- proyección de pagos (solo administración) ---------- */
const RUB_PROY_E=["Sueldos","Tarjeta de crédito","Materiales","Mano de obra / subcontrato","Viáticos y combustible","Alquiler y servicios","Impuestos","Seguros","Obra social y cargas sociales","Planes de pago","Profesionales","Préstamos y cuotas","Otros"];
const RUB_PROY_I=["Anticipo","Certificado","Pago de cliente","Préstamo / aporte","Otros"];
const FREC=[["una","Una sola vez"],["semanal","Todas las semanas"],["quincenal","Cada 15 días"],["mensual","Todos los meses"],["cuotas","En cuotas mensuales"],["anual","Una vez por año"]];
const proy=()=>({items:[],cot:0,autoSueldos:false,autoTarjeta:false,tarjDia:10,saldoIni:{},...(S.proy||{})});
async function guardarProy(P){await db.doc("config/proyeccion").set(P);S.proy=P}
const iso=d=>d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
const dt=f=>new Date(f+"T12:00");
function finSemana(f){const d=dt(f);d.setDate(d.getDate()+((6-d.getDay()+7)%7));return iso(d)}
function iniSemana(sab){const d=dt(sab);d.setDate(d.getDate()-6);return iso(d)}
function addDias(f,n){const d=dt(f);d.setDate(d.getDate()+n);return iso(d)}
function mismoDia(ym,dia){const [y,m]=ym.split("-").map(Number);const u=new Date(y,m,0).getDate();return ym+"-"+String(Math.min(dia,u)).padStart(2,"0")}
function ocurrencias(it,a,b){const out=[];if(!it.fecha)return out;const fin=it.hasta&&it.hasta<b?it.hasta:b;
  const push=f=>{if(f>=a&&f<=fin)out.push(f)};
  if(it.frec==="una"||!it.frec)push(it.fecha);
  else if(it.frec==="semanal"||it.frec==="quincenal"){const st=it.frec==="semanal"?7:14;for(let f=it.fecha;f<=fin;f=addDias(f,st))push(f)}
  else{const dia=+it.fecha.slice(8);let ym=it.fecha.slice(0,7),k=0;const n=it.frec==="cuotas"?Math.max(1,+it.cuotas||1):9999;
    const paso=it.frec==="anual"?12:1;while(k<n){const f=mismoDia(ym,dia);if(f>fin)break;push(f);ym=sigMes(ym,paso);k++}}
  return out}
function valorProy(it,P){return it.moneda==="USD"?(+it.monto||0)*(+P.cot||0):(+it.monto||0)}
function sueldosEstimados(){const L=[...(S.liqs||[])].filter(l=>l.filas&&l.filas.length).sort((a,b)=>(b.desde||"").localeCompare(a.desde||"")).slice(0,4);
  if(!L.length)return {obras:{},fijos:0,n:0};const ob={};let fij=0;
  for(const l of L)for(const f of l.filas){const v=+f.total||+f.saldo||0;if(f.tipo==="fijo")fij+=v;else{const k=f.obra||"_jornales";ob[k]=(ob[k]||0)+v}}
  Object.keys(ob).forEach(k=>ob[k]=Math.round(ob[k]/L.length));return {obras:ob,fijos:Math.round(fij/L.length),n:L.length}}
/* todas las líneas (pagos e ingresos) entre a y b */
function lineasProy(a,b){const P=proy(),out=[];
  for(const it of P.items)for(const f of ocurrencias(it,a,b))out.push({k:it.id+"|"+f,it,f,tipo:it.tipo,obra:it.obra||"_admin",grupo:it.tipo==="ingreso"?"ing":it.rubro==="Sueldos"?"sueldos":it.rubro==="Tarjeta de crédito"?"tarjeta":(it.obra&&it.obra!=="_admin"?"obra":"admin"),concepto:it.concepto,rubro:it.rubro,monto:valorProy(it,P),usd:it.moneda==="USD"?+it.monto:0,pagado:!!(it.pagos||{})[f]});
  if(P.autoSueldos){const E=sueldosEstimados();if(E.n)for(let sab=finSemana(a);sab<=b;sab=addDias(sab,7)){
    for(const [o,v] of Object.entries(E.obras))if(v)out.push({k:"sj|"+o+"|"+sab,f:sab,tipo:"egreso",obra:o,grupo:"sueldos",concepto:"Sueldos jornaleros (estimado)",rubro:"Sueldos",monto:v,auto:true})}
    for(const e of (S.emp||[]).filter(e=>e.tipo==="fijo"&&e.activo!==false&&+e.sueldoFijo)){const per=e.periodo||"semanal";let fs=[];
      if(per==="semanal"||per==="diario")for(let sab=finSemana(a);sab<=b;sab=addDias(sab,7))fs.push(sab);
      else{for(let ym=a.slice(0,7);ym<=b.slice(0,7);ym=sigMes(ym)){if(per==="quincenal")fs.push(ym+"-15");fs.push(mismoDia(ym,31))}fs=fs.filter(f=>f>=a&&f<=b)}
      for(const f of fs)out.push({k:"sf|"+e.id+"|"+f,f,tipo:"egreso",obra:"_sueldos",grupo:"sueldos",concepto:`Sueldo ${e.nombre}${per==="quincenal"?(f.slice(8)==="15"?" (1ª quincena)":" (2ª quincena)"):per==="mensual"?" (mes)":per==="diario"?" (semana de 5 días)":""}`,rubro:"Sueldos",monto:per==="diario"?(+e.sueldoFijo)*5:+e.sueldoFijo,auto:true})}}
  for(const l of out){const v=(P.aj||{})[l.k];if(v!=null&&v!==""){l.orig=l.monto;l.monto=+v;l.ajustado=true}}
  const dia=+P.tarjDia||10;
  if(P.autoTarjeta)for(const m of S.movs.filter(x=>x.pago==="tarjeta"))for(const c of cuotasDe(m)){const f=mismoDia(c.mes,dia);if(f>=a&&f<=b)out.push({k:"tj|"+m.id+"|"+c.n,f,tipo:"egreso",obra:m.obra||"_empresa",grupo:"tarjeta",concepto:`${m.tarjeta||"Tarjeta"}: ${m.detalle||m.categoria||"compra"} (cuota ${c.n} de ${c.de})`,rubro:"Tarjeta",monto:c.monto,auto:true})}
  return out.sort((x,y)=>x.f.localeCompare(y.f)||(x.tipo==="ingreso")-(y.tipo==="ingreso"))}
const GRUPOS=[["sueldos","Sueldos"],["obra","Gastos de obras"],["admin","Administrativos"],["tarjeta","Tarjeta"]];
/* pendientes: P.pend[k]={desde,parc:[{monto,fecha}],pagEn} */
const keyFecha=k=>k.split("|").pop();
function estadoLinea(l,P){const pe=(P.pend||{})[l.k];l.pend=pe||null;l.pagado=!!(l.it&&(l.it.pagos||{})[l.f])||!!(pe&&pe.pagEn);
  l.parcial=pe?(pe.parc||[]).reduce((a,x)=>a+(+x.monto||0),0):0;l.resta=Math.max(0,l.monto-l.parcial);return l}
function pendientesHasta(ini){/* líneas pendientes de antes de ini que siguen vivas al empezar la semana */
  const P=proy(),ks=Object.keys(P.pend||{});if(!ks.length)return [];const desde=ks.map(keyFecha).sort()[0];if(desde>=ini)return [];
  return lineasProy(desde,addDias(ini,-1)).map(l=>estadoLinea(l,P)).filter(l=>l.pend&&(!l.pend.pagEn||l.pend.pagEn>=ini))}
function vProyeccion(){
  if(!isAdmin())return `<div class="empty">Solo administración.</div>`;
  const P=proy(),sab=S.filt.psem||finSemana(hoy()),ini=iniSemana(sab),gf=S.filt.pgrp||"";
  const L=lineasProy(ini,sab).map(l=>estadoLinea(l,P));
  const A=pendientesHasta(ini).filter(l=>!l.pend.pagEn||l.pend.pagEn<=sab);
  const vivo=l=>!l.pend;
  const E=L.filter(l=>l.tipo==="egreso"&&vivo(l)),I=L.filter(l=>l.tipo==="ingreso"&&vivo(l));
  const AE=A.filter(l=>l.tipo==="egreso"),AI=A.filter(l=>l.tipo==="ingreso");
  const tot=x=>x.reduce((a,l)=>a+l.monto,0),totR=x=>x.reduce((a,l)=>a+(l.pend&&l.pend.pagEn?0:l.resta),0);
  const te=tot(E)+totR(AE),ti=tot(I)+totR(AI);
  const todosPend=(()=>{const ks=Object.keys(P.pend||{});if(!ks.length)return [];const fs=ks.map(keyFecha).sort();return lineasProy(fs[0],fs[fs.length-1]).map(l=>estadoLinea(l,P)).filter(l=>l.pend&&!l.pend.pagEn)})();
  const pendTot=todosPend.filter(l=>l.tipo==="egreso").reduce((a,l)=>a+l.resta,0);
  const usdSin=P.items.some(it=>it.moneda==="USD")&&!+P.cot;
  const nomO=o=>o==="_admin"?"Administrativo":o==="_sueldos"?"Sueldos fijos":o==="_jornales"?"Sin obra":obraNombre(o);
  const ing=l=>l.tipo==="ingreso";
  const linea=(l,modo)=>{/* modo: normal | movida (pendiente en su semana original) | arrastre */
    const movida=modo==="movida",arr=modo==="arrastre",pagadoYa=arr&&l.pend.pagEn;
    const sub=`${esc(fdia(l.f))} · ${esc(nomO(l.obra))}${l.rubro&&!l.auto?" · "+esc(l.rubro):""}${l.usd?" · "+fmtU(l.usd):""}`;
    const btn=(k,t,cls="")=>`<button class="btn sm ${cls}" data-pact="${k}" data-pk="${esc(l.k)}">${t}</button>`;
    let acc="";
    if(movida)acc=btn("quitar","Quitar pendiente");
    else if(arr)acc=pagadoYa?btn("despagar","Desmarcar"):btn("pagar",ing(l)?"✓ Entró":"✓ Pagado")+btn("parcial",ing(l)?"Entró una parte":"Pagar una parte")+btn("quitar","Quitar pendiente");
    else if(l.pagado)acc=btn("despagar","Desmarcar");
    else acc=btn("pagar",ing(l)?"✓ Cobrado":"✓ Pagado")+btn("pend",ing(l)?"⏸ No entró":"⏸ Dejar pendiente","")+(l.it?`<button class="btn sm" data-ped="${esc(l.it.id)}">Editar</button>`:"");
    const monto=arr?l.resta:l.monto;
    return `<div class="item" style="cursor:default;display:block;${l.pagado&&!arr||movida||pagadoYa?"opacity:.6;":""}${arr&&!pagadoYa?"border-left:3px solid var(--warn);":""}">
      <div class="row between" style="gap:8px;align-items:flex-start"><span><span class="t" style="${l.pagado&&!arr||movida?"text-decoration:line-through":""}">${esc(l.concepto||l.rubro||"—")}</span><br><span class="s">${sub}</span>
      ${movida?`<br><span class="note" style="margin:0;color:var(--warn)">⏸ ${ing(l)?"No entró":"Pendiente"}: pasó a la semana siguiente</span>`:""}
      ${arr?`<br><span class="note" style="margin:0;color:var(--warn)">${pagadoYa?`${ing(l)?"Entró":"Pagado"} el ${esc(fdate(l.pend.pagEn))}`:`Venía del ${esc(fdate(l.f))}${l.parcial?` · ya ${ing(l)?"entraron":"se pagaron"} ${fmt(l.parcial)} de ${fmt(l.monto)}`:""}`}</span>`:""}</span>
      ${arr||movida?`<b class="${ing(l)?"pos":""}" style="white-space:nowrap">${fmt(monto)}</b>`:`<button class="btn sm" data-paj="${esc(l.k)}" title="Cambiar el monto solo de esta semana" style="font-weight:700;white-space:nowrap"><span class="${ing(l)?"pos":""}">${fmt(l.monto)}</span> ✎</button>`}</div>
      ${l.ajustado&&!arr?`<div class="note" style="margin:2px 0 0;text-align:right">ajustado (era ${fmt(l.orig)})</div>`:""}
      <div class="row" style="gap:4px;flex-wrap:wrap;justify-content:flex-end;margin-top:6px">${acc}</div></div>`};
  const EG=gf&&gf!=="pend"?E.filter(l=>l.grupo===gf):E;
  const movE=L.filter(l=>l.tipo==="egreso"&&l.pend),movI=L.filter(l=>l.tipo==="ingreso"&&l.pend);
  return `<div class="row between"><h2>Proyección de pagos</h2><button class="btn sm" id="pr_cfg">Ajustes</button></div>
  ${usdSin?`<div class="banner">Hay montos en dólares: poné en Ajustes la cotización para proyectar.</div>`:""}
  <div style="display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:8px;align-items:center"><button class="btn sm" data-pmov="-1" aria-label="Semana anterior">‹</button><b style="text-align:center">${sab===finSemana(hoy())?"Esta semana":"Semana"}<br><span class="note" style="font-weight:400">dom ${esc(fdate(ini).slice(0,5))} al sáb ${esc(fdate(sab).slice(0,5))}</span></b><button class="btn sm" data-pmov="1" aria-label="Semana siguiente">›</button></div>
  <div style="display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);gap:10px">
    <section class="card stat" style="margin:0"><div class="lbl">Hay que pagar</div><div class="num neg" style="font-size:26px">${fmt(te)}</div><div class="note" style="margin:0">${E.length} pago${E.length===1?"":"s"} de la semana${totR(AE)?`<br>incluye <b style="color:var(--warn)">${fmt(totR(AE))}</b> pendientes de semanas anteriores`:""}</div></section>
    <section class="card stat" style="margin:0"><div class="lbl">Cobro esperado</div><div class="num pos">${fmt(ti)}</div><div class="note" style="margin:0">${[...I,...AI.filter(l=>!l.pend.pagEn)].length?[...I,...AI].map(l=>esc(nomO(l.obra))).filter((x,i,a)=>a.indexOf(x)===i).join(", "):"Ninguno cargado"}${totR(AI)?`<br>incluye ${fmt(totR(AI))} atrasados`:""}</div></section></div>
  ${pendTot?`<button class="card stat" data-pgrp="pend" style="cursor:pointer;text-align:left;margin:0;border-color:var(--warn);${gf==="pend"?"outline:2px solid var(--warn);":""}"><div class="lbl">Pendientes que se vienen arrastrando</div><div class="num" style="font-size:18px;color:var(--warn)">${fmt(pendTot)}</div><div class="note" style="margin:0">${todosPend.filter(l=>l.tipo==="egreso").length} pago${todosPend.filter(l=>l.tipo==="egreso").length===1?"":"s"} sin cubrir · tocá para ver</div></button>`:""}
  <div class="grid">${GRUPOS.map(([k,l])=>`<button class="card stat" data-pgrp="${k}" style="cursor:pointer;text-align:left;margin:0;${gf===k?"outline:2px solid var(--acc);":""}"><div class="lbl">${l}</div><div class="num" style="font-size:17px">${fmt(tot(E.filter(x=>x.grupo===k))+totR(AE.filter(x=>x.grupo===k)))}</div></button>`).join("")}</div>
  ${gf==="pend"?`<section class="card"><div class="row between"><h3>Todos los pendientes</h3><button class="btn sm" data-pgrp="">Volver ✕</button></div><div class="list" style="margin-top:6px">${todosPend.map(l=>linea(l,"arrastre")).join("")}</div></section>`:`
  ${A.length?`<section class="card" style="border-color:var(--warn)"><h3 style="color:var(--warn)">Pendientes de semanas anteriores</h3><div class="list" style="margin-top:6px">${(gf?AE.filter(l=>l.grupo===gf):AE).map(l=>linea(l,"arrastre")).join("")}${gf?"":AI.map(l=>linea(l,"arrastre")).join("")}</div></section>`:""}
  <section class="card"><div class="row between"><h3>${gf?esc(GRUPOS.find(g=>g[0]===gf)[1]):"Pagos de la semana"}</h3>${gf?`<button class="btn sm" data-pgrp="">Ver todos ✕</button>`:""}</div>
    <div class="list" style="margin-top:6px">${EG.map(l=>linea(l,"normal")).join("")||`<div class="empty">No hay pagos proyectados para esta semana.</div>`}${gf?"":movE.map(l=>linea(l,"movida")).join("")}</div>
    ${!gf&&(I.length||movI.length)?`<h3 style="margin-top:12px">Cobros esperados</h3><div class="list" style="margin-top:6px">${I.map(l=>linea(l,"normal")).join("")}${movI.map(l=>linea(l,"movida")).join("")}</div>`:""}
    <div class="row" style="gap:6px;margin-top:10px;flex-wrap:wrap"><button class="btn pri sm" data-pnew="egreso">+ Pago</button><button class="btn sm" data-pnew="ingreso">+ Cobro esperado</button><button class="btn sm" id="pr_admin">Administrativos (${P.items.filter(i=>i.obra==="_admin"&&i.tipo==="egreso").length})</button></div></section>`}
  ${tablaMesProy()}`}
function fdia(f){return ["dom","lun","mar","mié","jue","vie","sáb"][dt(f).getDay()]+" "+fdate(f).slice(0,5)}
function tablaMesProy(){
  const P=proy(),mes=S.filt.pmes||hoy().slice(0,7),[y,m]=mes.split("-").map(Number);
  const prim=finSemana(mes+"-01"),ult=mismoDia(mes,31);const sabs=[];for(let s2=prim;s2.slice(0,7)===mes||s2<=ult;s2=addDias(s2,7)){if(s2.slice(0,7)!==mes)break;sabs.push(s2)}
  const sabHoy=finSemana(hoy());
  const L=[...lineasProy(iniSemana(sabs[0]),sabs[sabs.length-1]),...pendientesHasta(iniSemana(sabs[0]))].map(l=>estadoLinea(l,P)).map(l=>{if(!l.pend)return l;
    let cae=l.pend.pagEn?finSemana(l.pend.pagEn):addDias(finSemana(l.f),7);if(!l.pend.pagEn&&cae<sabHoy)cae=sabHoy;return {...l,f:cae}}).filter((l,i,a)=>a.findIndex(x=>x.k===l.k)===i&&l.f>=iniSemana(sabs[0])&&l.f<=sabs[sabs.length-1]);
  const obrasE=[...new Set(L.filter(l=>l.tipo==="egreso"&&!l.obra.startsWith("_")).map(l=>l.obra))];
  const obrasI=[...new Set(L.filter(l=>l.tipo==="ingreso").map(l=>l.obra))];
  const emp_=l=>l.obra.startsWith("_");
  const colE=[...obrasE.map(o=>[o,obraNombre(o),l=>l.obra===o]),["_sf","Sueldos (empresa)",l=>emp_(l)&&l.grupo==="sueldos"],["_adm","Administrativos",l=>emp_(l)&&(l.grupo==="admin"||l.grupo==="obra")],["_tj","Tarjeta (empresa)",l=>emp_(l)&&l.grupo==="tarjeta"]];
  const colI=obrasI.map(o=>[o,o==="_admin"?"Otros":obraNombre(o)]);
  let acc=+((P.saldoIni||{})[mes])||0;const T={e:{},i:{},te:0,ti:0};
  const td="padding:5px 7px;text-align:right;border-top:1px solid var(--line);white-space:nowrap";
  const filas=sabs.map((sab,n)=>{const W=L.filter(l=>l.f>=iniSemana(sab)&&l.f<=sab),E=W.filter(l=>l.tipo==="egreso"),I=W.filter(l=>l.tipo==="ingreso");
    const ce=colE.map(([k,,fn])=>{const v=E.filter(fn).reduce((a,l)=>a+l.monto,0);T.e[k]=(T.e[k]||0)+v;return v});
    const ci=colI.map(([o])=>{const v=I.filter(l=>l.obra===o).reduce((a,l)=>a+l.monto,0);T.i[o]=(T.i[o]||0)+v;return v});
    const te=ce.reduce((a,b)=>a+b,0),ti=ci.reduce((a,b)=>a+b,0),sd=ti-te;acc+=sd;T.te+=te;T.ti+=ti;
    const c=v=>v?fmt(v):"–";
    return `<tr style="${acc<0?"background:color-mix(in srgb,var(--bad) 10%,transparent)":""}"><td style="padding:5px 7px;border-top:1px solid var(--line);white-space:nowrap;position:sticky;left:0;background:var(--card)"><b>Semana ${n+1}</b><br><span class="note">${esc(fdate(iniSemana(sab)).slice(0,5))} al ${esc(fdate(sab).slice(0,5))}</span></td>
      ${ce.map(v=>`<td style="${td}">${c(v)}</td>`).join("")}<td style="${td};font-weight:700" class="neg">${c(te)}</td>${ci.map(v=>`<td style="${td}">${c(v)}</td>`).join("")}<td style="${td};font-weight:700" class="pos">${c(ti)}</td>
      <td style="${td}" class="${sd<0?"neg":"pos"}">${fmt(sd)}</td><td style="${td};font-weight:700" class="${acc<0?"neg":""}">${fmt(acc)}</td></tr>`}).join("");
  const th="padding:5px 7px;font-weight:600;white-space:nowrap;text-align:right";
  const meses=[...new Set([hoy().slice(0,7),sigMes(hoy().slice(0,7)),sigMes(hoy().slice(0,7),2),mes])].sort();
  return `<section class="card" style="display:flex;flex-direction:column;gap:8px">
    <div class="row between" style="gap:8px;flex-wrap:wrap"><h3>Proyección del mes</h3><div class="row" style="gap:6px"><select id="pr_mes">${meses.map(x=>`<option value="${x}" ${x===mes?"selected":""}>${esc(mlabel(x))}</option>`).join("")}</select><button class="btn sm" id="pr_print">🖨️ Imprimir</button></div></div>
    <label class="f" style="max-width:260px">Saldo inicial del mes (opcional)<input id="pr_sini" inputmode="numeric" value="${(P.saldoIni||{})[mes]?esc(fmt(P.saldoIni[mes])):""}" placeholder="$ 0"></label>
    <div id="pr_tabla" style="overflow-x:auto"><table style="border-collapse:collapse;font-size:13px;min-width:100%">
    <thead><tr><th rowspan="2" style="text-align:left;padding:5px 7px;position:sticky;left:0;background:var(--card)">Semana</th><th colspan="${colE.length+1}" class="neg" style="padding:5px 7px;border-left:1px solid var(--line)">Egresos</th><th colspan="${colI.length+1}" class="pos" style="padding:5px 7px;border-left:1px solid var(--line)">Ingresos</th><th colspan="2" style="padding:5px 7px;border-left:1px solid var(--line)">Saldo</th></tr>
    <tr class="note">${colE.map(c=>`<th style="${th}">${esc(c[1])}</th>`).join("")}<th style="${th}" class="neg">Total</th>${colI.map(c=>`<th style="${th}">${esc(c[1])}</th>`).join("")}<th style="${th}" class="pos">Total</th><th style="${th}">Semana</th><th style="${th}">Acumulado</th></tr></thead>
    <tbody>${filas}<tr style="background:var(--soft)"><td style="padding:5px 7px;font-weight:700;border-top:2px solid var(--line);position:sticky;left:0;background:var(--soft)">Total del mes</td>
      ${colE.map(([k])=>`<td style="${td};font-weight:700">${fmt(T.e[k]||0)}</td>`).join("")}<td style="${td};font-weight:700" class="neg">${fmt(T.te)}</td>${colI.map(([o])=>`<td style="${td};font-weight:700">${fmt(T.i[o]||0)}</td>`).join("")}<td style="${td};font-weight:700" class="pos">${fmt(T.ti)}</td><td style="${td};font-weight:700">${fmt(T.ti-T.te)}</td><td style="${td};font-weight:700">${fmt(acc)}</td></tr></tbody></table></div>
    <p class="note" style="margin:0">Semanas de domingo a sábado. La fila en rojo es la semana en que el acumulado no alcanza.${P.autoSueldos?" Jornaleros: promedio de las últimas 4 planillas. Sueldos fijos: según la ficha de cada empleado (semanal, quincena o mensual).":""} Cualquier monto se puede cambiar solo para una semana tocando el lápiz ✎.</p></section>`}
function bindProyeccion(V){
  V.querySelectorAll("[data-pmov]").forEach(b=>b.onclick=()=>{S.filt.psem=addDias(S.filt.psem||finSemana(hoy()),7*+b.dataset.pmov);render()});
  V.querySelectorAll("[data-pgrp]").forEach(b=>b.onclick=()=>{S.filt.pgrp=S.filt.pgrp===b.dataset.pgrp?"":b.dataset.pgrp;render()});
  V.querySelectorAll("[data-pnew]").forEach(b=>b.onclick=()=>openItemProy(null,{tipo:b.dataset.pnew}));
  V.querySelectorAll("[data-ped]").forEach(b=>b.onclick=()=>openItemProy(proy().items.find(i=>i.id===b.dataset.ped)));
  V.querySelectorAll("[data-pact]").forEach(b=>b.onclick=async()=>{const k=b.dataset.pk,a=b.dataset.pact,P=proy();P.pend={...(P.pend||{})};P.items=P.items.map(x=>({...x}));
    const id=k.split("|")[0],f=keyFecha(k),it=P.items.find(x=>x.id===id);const setPag=v=>{if(it){it.pagos={...(it.pagos||{})};if(v)it.pagos[f]=true;else delete it.pagos[f]}};
    if(a==="pend")P.pend[k]={desde:hoy(),parc:[]};
    else if(a==="quitar"){delete P.pend[k];setPag(false)}
    else if(a==="pagar"){if(P.pend[k])P.pend[k]={...P.pend[k],pagEn:hoy()};setPag(true)}
    else if(a==="despagar"){if(P.pend[k]){const {pagEn,...r}=P.pend[k];P.pend[k]=r}setPag(false)}
    else if(a==="parcial"){const v=num(prompt("¿Cuánto se pagó ahora? El resto sigue pendiente.")||"");if(!v)return;const pe={...P.pend[k],parc:[...(P.pend[k].parc||[]),{monto:v,fecha:hoy()}]};
      const L=lineasProy(f,f).find(x=>x.k===k);if(L&&pe.parc.reduce((s2,x)=>s2+x.monto,0)>=L.monto){pe.pagEn=hoy();setPag(true)}P.pend[k]=pe}
    try{await guardarProy(P);render()}catch(e){toast(errMsg(e))}});
  V.querySelectorAll("[data-paj]").forEach(b=>b.onclick=async()=>{const k=b.dataset.paj,P=proy();const actual=(P.aj||{})[k];
    const v=prompt("Monto para ESTA semana solamente.\nDejalo vacío para volver al monto original.",actual!=null?String(actual):"");if(v===null)return;
    P.aj={...(P.aj||{})};if(v.trim()==="")delete P.aj[k];else P.aj[k]=num(v)||0;try{await guardarProy(P);render()}catch(e){toast(errMsg(e))}});
  const a=V.querySelector("#pr_admin");if(a)a.onclick=openAdminProy;
  const c=V.querySelector("#pr_cfg");if(c)c.onclick=openCfgProy;
  const m=V.querySelector("#pr_mes");if(m)m.onchange=()=>{S.filt.pmes=m.value;render()};
  const si=V.querySelector("#pr_sini");if(si)si.onchange=async()=>{const P=proy();P.saldoIni={...(P.saldoIni||{}),[S.filt.pmes||hoy().slice(0,7)]:num(si.value)||0};try{await guardarProy(P);render()}catch(e){toast(errMsg(e))}};
  const pp=V.querySelector("#pr_print");if(pp)pp.onclick=()=>{const mes=S.filt.pmes||hoy().slice(0,7);const logo=(document.querySelector("img.logo")||{}).src||"";
    imprimirHtml(`<style>@page{size:A4 landscape;margin:10mm}</style><div style="font:11px/1.35 system-ui,sans-serif;color:#111"><div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #111;padding-bottom:6px;margin-bottom:8px"><div style="font-size:17px;font-weight:700">Proyección semanal de egresos e ingresos · ${esc(mlabel(mes))}</div>${logo?`<img src="${logo}" style="height:40px">`:""}</div>${$("#pr_tabla").innerHTML.replace(/position:sticky;left:0;background:var\(--(card|soft)\)/g,"").replace(/<td/g,'<td style="border:1px solid #ccc"').replace(/<td style="border:1px solid #ccc" style="/g,'<td style="border:1px solid #ccc;')}
      <div style="display:flex;justify-content:space-between;gap:30px;margin-top:40px"><div style="flex:1;border-top:1px solid #111;padding-top:4px">Observaciones</div><div style="width:28%;border-top:1px solid #111;padding-top:4px;text-align:center">Firma administración</div><div style="width:28%;border-top:1px solid #111;padding-top:4px;text-align:center">Aprobó (firma y aclaración)</div></div></div>`)};
}
function openItemProy(it,pre={}){const e=!!it;it=it||{tipo:"egreso",obra:pre.obra||"",frec:"una",fecha:hoy(),moneda:"ARS",...pre};
  const ing=()=>$("#pi_tipo").value==="ingreso";
  const obrasOpt=sortObras(S.obras).filter(o=>!o.id.startsWith("_")&&o.estado!=="Terminada"||o.id===it.obra);
  openSheet(`<form id="fpi" style="display:flex;flex-direction:column;gap:12px">${sheetHead(e?"Editar":it.tipo==="ingreso"?"Cobro esperado":"Pago a proyectar")}
    <div class="two"><label class="f">Tipo<select id="pi_tipo"><option value="egreso" ${it.tipo!=="ingreso"?"selected":""}>Pago (egreso)</option><option value="ingreso" ${it.tipo==="ingreso"?"selected":""}>Cobro (ingreso)</option></select></label>
    <label class="f">Obra<select id="pi_obra"><option value="_admin" ${it.obra==="_admin"||!it.obra?"selected":""}>Administrativo / empresa (no es de una obra)</option>${obrasOpt.map(o=>`<option value="${esc(o.id)}" ${o.id===it.obra?"selected":""}>${esc(o.nombre)}</option>`).join("")}</select></label></div>
    <label class="f">Concepto<input id="pi_con" value="${esc(it.concepto||"")}" placeholder="Ej: hierro del 8 · alquiler galpón · certificado 3" required></label>
    <div class="two"><label class="f">Rubro<select id="pi_rub"></select></label>
    <label class="f">Monto<span class="row" style="gap:6px"><select id="pi_mon" style="width:90px"><option value="ARS" ${it.moneda!=="USD"?"selected":""}>$</option><option value="USD" ${it.moneda==="USD"?"selected":""}>US$</option></select><input id="pi_monto" inputmode="decimal" value="${it.monto?esc(String(it.monto)):""}" required style="flex:1"></span></label>
    <label class="f">Cada cuánto<select id="pi_frec">${FREC.map(([k,l])=>`<option value="${k}" ${it.frec===k?"selected":""}>${l}</option>`).join("")}</select></label>
    <label class="f" id="w_cuo">Cantidad de cuotas<input id="pi_cuo" inputmode="numeric" value="${esc(String(it.cuotas||""))}"></label>
    <label class="f"><span id="l_fecha">Fecha</span><input type="date" id="pi_fecha" value="${esc(it.fecha||hoy())}" required></label>
    <label class="f" id="w_hasta">Hasta (opcional)<input type="date" id="pi_hasta" value="${esc(it.hasta||"")}"></label></div>
    <label class="f">Nota<input id="pi_nota" value="${esc(it.nota||"")}"></label>
    <div class="row between">${e?`<button type="button" class="btn danger" id="pi_del">Borrar</button>`:"<span></span>"}<button class="btn pri" type="submit">Guardar</button></div></form>`,sh=>{
    sh.querySelector("[data-close]").onclick=closeSheet;
    const upd=()=>{const kR=ing()?"rubProyI":"rubProyE",R0=lx(kR,ing()?RUB_PROY_I:RUB_PROY_E),cur0=$("#pi_rub").value!==OPC_ADD&&$("#pi_rub").value||it.rubro;$("#pi_rub").dataset.lista=kR;$("#pi_rub").innerHTML=[...new Set([...R0,...(it.rubro&&ing()===(it.tipo==="ingreso")?[it.rubro]:[])])].map(r=>`<option ${r===cur0?"selected":""}>${esc(r)}</option>`).join("")+optAdd();
      const f=$("#pi_frec").value;$("#w_cuo").style.display=f==="cuotas"?"":"none";$("#w_hasta").style.display=f==="una"||f==="cuotas"?"none":"";$("#l_fecha").textContent=f==="una"?"Fecha":"Primera fecha"};
    $("#pi_tipo").onchange=upd;$("#pi_frec").onchange=upd;upd();
    if(e)$("#pi_del").onclick=async ev=>{const b=ev.target;if(!b.dataset.sure){b.dataset.sure=1;b.textContent="Tocá de nuevo para borrar";return}const P=proy();P.items=P.items.filter(x=>x.id!==it.id);try{await guardarProy(P);closeSheet();toast("Borrado");render()}catch(err){toast(errMsg(err))}};
    $("#fpi").onsubmit=async ev=>{ev.preventDefault();const monto=num($("#pi_monto").value);if(!monto)return toast("Falta el monto");
      const d={...(e?it:{}),id:it.id||("p"+Date.now()),tipo:$("#pi_tipo").value,obra:$("#pi_obra").value,concepto:$("#pi_con").value.trim(),rubro:$("#pi_rub").value,moneda:$("#pi_mon").value,monto,frec:$("#pi_frec").value,cuotas:num($("#pi_cuo").value)||0,fecha:$("#pi_fecha").value,hasta:$("#pi_hasta").value,nota:$("#pi_nota").value.trim(),pagos:it.pagos||{},creado:it.creado||Date.now()};
      const P=proy();P.items=[...P.items.filter(x=>x.id!==d.id),d];try{await guardarProy(P);closeSheet();toast("Guardado");render()}catch(err){toast(errMsg(err))}};
  })}
function openAdminProy(){const P=proy(),L=P.items.filter(i=>i.obra==="_admin"&&i.tipo==="egreso").sort((a,b)=>(a.concepto||"").localeCompare(b.concepto||""));
  const fr=i=>{const f=FREC.find(x=>x[0]===i.frec);return (f?f[1]:"")+(i.frec==="mensual"||i.frec==="cuotas"?" · día "+(+i.fecha.slice(8)):"")+(i.frec==="cuotas"?` · ${i.cuotas} cuotas`:"")+(i.frec==="una"?" · "+fdate(i.fecha):"")};
  const mensual=L.reduce((a,i)=>a+(i.frec==="mensual"||i.frec==="cuotas"?valorProy(i,P):i.frec==="semanal"?valorProy(i,P)*52/12:i.frec==="quincenal"?valorProy(i,P)*26/12:0),0);
  openSheet(`<div style="display:flex;flex-direction:column;gap:10px">${sheetHead("Gastos administrativos")}
    <p class="note" style="margin:0">Gastos que no pasan por las cajas de la app: alquiler, servicios, impuestos, seguros, contadora, préstamos… Se cargan una vez y caen solos en la semana que vencen.</p>
    <div class="list">${L.map(i=>`<button class="item" data-pai="${esc(i.id)}"><span class="t">${esc(i.concepto)}</span><span class="s">${esc(i.rubro||"")} · ${esc(fr(i))}</span><span class="m">${i.moneda==="USD"?fmtU(i.monto):fmt(i.monto)}</span></button>`).join("")||`<div class="empty">Todavía no hay gastos administrativos.</div>`}</div>
    ${L.length?`<div class="row between"><b>Aproximado por mes</b><b>${fmt(Math.round(mensual))}</b></div>`:""}
    <button class="btn pri" id="pai_new">+ Agregar gasto administrativo</button></div>`,sh=>{
    sh.querySelector("[data-close]").onclick=closeSheet;
    sh.querySelectorAll("[data-pai]").forEach(b=>b.onclick=()=>openItemProy(P.items.find(i=>i.id===b.dataset.pai)));
    $("#pai_new").onclick=()=>openItemProy(null,{tipo:"egreso",obra:"_admin",frec:"mensual"})})}
/* ---------- Gastos fijos: los administrativos de la proyección, por mes, con pago desde una caja ---------- */
const FIJOS_BASE=[["Alquiler","Alquiler y servicios"],["ARCA","Impuestos"],["Obra social","Obra social y cargas sociales"],["Tarjeta de crédito","Tarjeta de crédito"],["Servicios varios","Alquiler y servicios"],["Rentas","Impuestos"],["Planes de pago","Planes de pago"],["Contadora","Profesionales"],
  ["Seguro Amarok Federico","Seguros","veh-amarok"],["Seguro Amarok Numa","Seguros","veh-amarok-numa"],["Seguro Hilux","Seguros","veh-hilux"]];
const CAT_FIJO={"Alquiler y servicios":"Alquiler oficina","Impuestos":"Gastos de empresa","Seguros":"Mantenimiento vehículos","Profesionales":"Gastos de oficina","Tarjeta de crédito":"Tarjeta de crédito","Obra social y cargas sociales":"Gastos de empresa","Planes de pago":"Gastos de empresa"};
const esFijo=i=>i&&i.tipo==="egreso"&&(i.obra==="_admin"||!i.obra);
/* camionetas: dos Amarok (Federico y Numa) y la Hilux de la empresa */
async function ajustarVehiculos(){const V=S.inv||[],g=id=>V.find(i=>i.id===id);let n=0;const lim=({id,...r})=>r;
  const a=g("veh-amarok");if(a&&a.nombre==="Amarok"){await save("inventario","veh-amarok",{...lim(a),nombre:"Amarok Federico",responsable:a.responsable||"Federico"});n++}
  if(a&&!g("veh-amarok-numa")){await save("inventario","veh-amarok-numa",{clase:"vehiculo",nombre:"Amarok Numa",marca:"VW Amarok",patente:"",responsable:"Numa",ubic:"galpon",estado:"Bueno",cantidad:1,valor:0,notas:""});n++}
  const h=g("veh-hilux");if(h&&!h.responsable){await save("inventario","veh-hilux",{...lim(h),responsable:"Empresa"});n++}
  return n}
/* una sola vez: los gastos viejos de "Hilux" o de la camioneta de Fede van a la Amarok de Federico; los de la Amarok pagados por Numa, a la Amarok de Numa */
async function reasignarGastosVeh(){const P=proy();if(P.vehMig1||!(S.inv||[]).some(i=>i.id==="veh-amarok-numa"))return 0;
  const rows=[];for(const m of S.movs.filter(x=>x.tipo==="egreso")){const det=(m.detalle||"").toLowerCase(),fede=/\bfede(rico)?\b/.test(det),numa=/\bnuma\b/.test(det);let v=null;
    if(m.vehiculo==="veh-hilux"||(!m.vehiculo&&/hilux/.test(det)))v="veh-amarok";
    else if(m.vehiculo==="veh-amarok"&&(m.caja==="Numa"||numa)&&!fede)v="veh-amarok-numa";
    else if(!m.vehiculo&&/amarok/.test(det))v=(m.caja==="Numa"||numa)&&!fede?"veh-amarok-numa":"veh-amarok";
    else if(!m.vehiculo&&/camioneta/.test(det)&&(fede||m.caja==="Federico"))v="veh-amarok";
    if(v&&v!==m.vehiculo){const {id,_por,...d}=m;rows.push({id,data:{...d,vehiculo:v},actualizado:new Date().toISOString()})}}
  for(let i=0;i<rows.length;i+=200){const {error}=await sb.from("movimientos").upsert(rows.slice(i,i+200));if(error)throw error}
  const P2=proy();P2.vehMig1=true;await guardarProy(P2);if(rows.length)await cargarTabla("movimientos");return rows.length}
async function sembrarFijos(){let veh=0;try{veh=await ajustarVehiculos();const r=await reasignarGastosVeh();if(r){veh+=r;toast(r+" gastos de camionetas reasignados")}}catch(e){}const P=proy();if(P.fijosBase)return veh>0;const tiene=n=>P.items.some(i=>esFijo(i)&&(i.concepto||"").trim().toLowerCase()===n.toLowerCase());
  const ym=hoy().slice(0,7);let k=0;
  for(const [c,r,v] of FIJOS_BASE)if(!tiene(c))P.items.push({id:"f"+Date.now()+(k++),tipo:"egreso",obra:"_admin",concepto:c,rubro:r,moneda:"ARS",monto:0,frec:"mensual",cuotas:0,fecha:ym+"-10",hasta:"",nota:"",pagos:{},creado:Date.now(),...(v?{vehiculo:v}:{})});
  P.fijosBase=true;await guardarProy(P);return true}
function lineasFijos(ym){const a=ym+"-01",b=mismoDia(ym,31),P=proy(),out=[];
  for(const it of P.items.filter(i=>esFijo(i)&&+i.monto>0))for(const f of ocurrencias(it,a,b)){const pg=(it.pagos||{})[f];const n=it.frec==="cuotas"?ocurrencias(it,it.fecha,f).length:0;
    out.push({it,f,monto:+it.monto||0,usd:it.moneda==="USD",pago:pg?(typeof pg==="object"?pg:{}):null,cuota:n?`Cuota ${n} de ${it.cuotas}`:""})}
  return out.sort((x,y)=>(!!x.pago)-(!!y.pago)||x.f.localeCompare(y.f)||(x.it.concepto||"").localeCompare(y.it.concepto||""))}
function vFijos(){
  if(!isAdmin())return `<div class="empty">Solo administración.</div>`;
  const ym=S.filt.fmes||hoy().slice(0,7),[y,m]=ym.split("-").map(Number),P=proy(),L=lineasFijos(ym);
  const pes=l=>l.usd?l.monto*(+P.cot||+(S.cfg||{}).cotizacion||0):l.monto;
  const tot=L.reduce((a,l)=>a+pes(l),0),fal=L.filter(l=>!l.pago).reduce((a,l)=>a+pes(l),0);
  const sinMonto=P.items.filter(esFijo).filter(i=>!(+i.monto));
  const fila=l=>{const vence=+l.f.slice(8),venc=!l.pago&&l.f<hoy();
    return `<button class="item" data-fj="${esc(l.it.id)}|${l.f}"><span class="t">${esc(l.it.concepto||"")}</span>
      <span class="s">${l.cuota?esc(l.cuota)+" · ":""}${venc?`<b style="color:var(--bad,#c00)">Venció el ${vence}</b>`:"Vence el "+vence}${l.pago?` · <span style="color:var(--good,#1a7f37)">✓ Pagado${l.pago.fecha?" "+fdate(l.pago.fecha):""}${l.pago.caja?" · caja "+esc(l.pago.caja):" · por fuera de las cajas"}</span>`:""}</span>
      <span class="m">${l.usd?fmtU(l.monto):fmt(l.monto)}</span></button>`};
  return `<div class="row between" style="gap:8px;flex-wrap:wrap"><h2 style="margin:0">📌 Gastos fijos</h2>
    <div class="row" style="gap:6px"><button class="btn sm" data-fmes="-1">‹</button><b style="min-width:120px;text-align:center">${MESES[m-1][0].toUpperCase()+MESES[m-1].slice(1)} ${y}</b><button class="btn sm" data-fmes="1">›</button></div></div>
  <div class="grid2" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:12px 0">
    <div class="card stat" style="margin:0"><div class="lbl">Total del mes</div><div class="num">${fmt(Math.round(tot))}</div></div>
    <div class="card stat" style="margin:0"><div class="lbl">Falta pagar</div><div class="num" style="${fal?"color:var(--bad,#c00)":""}">${fmt(Math.round(fal))}</div></div></div>
  ${sinMonto.length?`<div class="banner">Hay ${sinMonto.length} gasto${sinMonto.length>1?"s":""} sin monto: tocalos para cargarle monto y día de vencimiento.</div>`:""}
  <div class="list">${L.map(fila).join("")||`<div class="empty">No hay gastos fijos este mes.</div>`}</div>
  ${sinMonto.length?`<h3 style="margin:14px 0 6px">Para completar</h3><div class="list">${sinMonto.map(i=>`<button class="item" data-fje="${esc(i.id)}"><span class="t">${esc(i.concepto)}</span><span class="s">${esc(i.rubro||"")} · falta monto y vencimiento</span><span class="m">—</span></button>`).join("")}</div>`:""}
  <div class="row" style="gap:8px;margin-top:14px;flex-wrap:wrap"><button class="btn pri" id="fj_new">+ Agregar gasto fijo</button><a href="#proyeccion" class="btn">Ver en la proyección</a></div>
  <p class="note">Son los mismos gastos administrativos de la Proyección de pagos: lo que cargás acá aparece allá en la semana que vence. Al marcar un gasto como pagado con una caja, se carga el egreso en esa caja.</p>`}
function bindFijos(V){
  sembrarFijos().then(n=>{if(n)render()}).catch(()=>{});
  V.querySelectorAll("[data-fmes]").forEach(b=>b.onclick=()=>{S.filt.fmes=sigMes(S.filt.fmes||hoy().slice(0,7),+b.dataset.fmes);render()});
  V.querySelectorAll("[data-fje]").forEach(b=>b.onclick=()=>openItemProy(proy().items.find(i=>i.id===b.dataset.fje)));
  V.querySelectorAll("[data-fj]").forEach(b=>b.onclick=()=>{const [id,f]=b.dataset.fj.split("|");const it=proy().items.find(i=>i.id===id);if(it)openPagoFijo(it,f)});
  const n=$("#fj_new");if(n)n.onclick=()=>openItemProy(null,{tipo:"egreso",obra:"_admin",frec:"mensual",fecha:(S.filt.fmes||hoy().slice(0,7))+"-10"})}
function openPagoFijo(it,f){const P=proy(),pg=(it.pagos||{})[f],usd=it.moneda==="USD",cot=+P.cot||+(S.cfg||{}).cotizacion||0;
  const pago=pg&&typeof pg==="object"?pg:null;
  openSheet(`<form id="fpf" style="display:flex;flex-direction:column;gap:12px">${sheetHead(it.concepto||"Gasto fijo")}
    <p class="note" style="margin:0">${esc(it.rubro||"")} · vence el ${fdate(f)} · ${usd?fmtU(it.monto):fmt(it.monto)}</p>
    ${pg?`<div class="banner">✓ Pagado${pago&&pago.fecha?" el "+fdate(pago.fecha):""}${pago&&pago.caja?" desde la caja "+esc(pago.caja)+" ("+fmt(pago.monto)+")":" por fuera de las cajas"}.</div>
      <button type="button" class="btn danger" id="pf_undo">Desmarcar pago${pago&&pago.movId?" y borrar el egreso de la caja":""}</button>`
    :`<div class="two"><label class="f">Monto pagado${usd?" (US$)":""}<input id="pf_monto" inputmode="decimal" value="${it.monto?esc(String(it.monto)):""}" required></label>
      ${usd?`<label class="f">Cotización<input id="pf_cot" inputmode="decimal" value="${cot||""}"></label>`:""}
      <label class="f">Fecha de pago<input type="date" id="pf_fecha" value="${hoy()}"></label>
      <label class="f">¿Con qué caja?<select id="pf_caja">${CAJAS.map(c=>`<option ${c==="Numa"?"selected":""}>${esc(c)}</option>`).join("")}<option value="">Por fuera de las cajas</option></select></label></div>
      <button class="btn pri" type="submit">Marcar como pagado</button>`}
    <button type="button" class="btn" id="pf_edit">Editar gasto (monto, vencimiento, cuotas)</button></form>`,sh=>{
    sh.querySelector("[data-close]").onclick=closeSheet;
    $("#pf_edit").onclick=()=>openItemProy(it);
    const guardar=async fn=>{const P2=proy(),x=P2.items.find(i=>i.id===it.id);if(!x)return;x.pagos={...(x.pagos||{})};fn(x.pagos);await guardarProy(P2)};
    if(pg)$("#pf_undo").onclick=async ev=>{const b=ev.target;if(!b.dataset.sure){b.dataset.sure=1;b.textContent="Tocá de nuevo para confirmar";return}
      busy("Desmarcando…");try{if(pago&&pago.movId)await db.collection("movimientos").doc(pago.movId).delete();await guardar(p=>{delete p[f]});busyEnd(true,"Listo");closeSheet();render()}catch(e){busyEnd(false);toast(errMsg(e))}};
    else $("#fpf").onsubmit=async ev=>{ev.preventDefault();const mo=num($("#pf_monto").value);if(!mo)return toast("Falta el monto");
      const caja=$("#pf_caja").value,fecha=$("#pf_fecha").value||hoy();let movId=null,pesos=mo;
      busy("Guardando…");
      try{if(caja){const d={fecha,tipo:"egreso",caja,obra:"_empresa",categoria:CAT_FIJO[it.rubro]||"Gastos de empresa",detalle:`${it.concepto} (gasto fijo, vence ${fdate(f)})`,gastoFijo:it.id+"|"+f};
          if(usd){const c=num($("#pf_cot").value);if(!c){busyHide();return toast("Falta la cotización")}d.moneda="USD";d.usd=mo;d.cotizacion=c;pesos=Math.round(mo*c)}
          d.monto=pesos;if(it.vehiculo)d.vehiculo=it.vehiculo;
          const r=await save("movimientos",null,d);if(!r){busyHide();return}movId=typeof r==="string"?r:null}
        await guardar(p=>{p[f]={fecha,caja,monto:pesos,movId}});busyEnd(true,caja?"Pagado desde "+caja:"Marcado como pagado");closeSheet();render()}
      catch(e){busyEnd(false);toast(errMsg(e))}};
  })}
function openCfgProy(){const P=proy();
  openSheet(`<form id="fpc" style="display:flex;flex-direction:column;gap:12px">${sheetHead("Ajustes de la proyección")}
    <label class="f">Cotización para proyectar los montos en dólares<input id="pc_cot" inputmode="numeric" value="${P.cot?esc(String(P.cot)):""}" placeholder="Ej: 1625"></label>
    <p class="note" style="margin:0">Por defecto todo se carga a mano. Si algún día querés que la app sume sola, tildá:</p>
    <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="pc_sue" ${P.autoSueldos?"checked":""}> Sueldos automáticos: jornaleros (promedio de las últimas 4 planillas, cada sábado) y fijos (según la ficha de cada empleado)</label>
    <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="pc_tja" ${P.autoTarjeta?"checked":""}> Cuotas de tarjeta automáticas (de las compras con tarjeta cargadas)</label>
    <label class="f">Día del mes en que vence la tarjeta<input id="pc_tj" inputmode="numeric" value="${esc(String(P.tarjDia||10))}"></label>
    <button class="btn pri" type="submit">Guardar</button></form>`,sh=>{
    sh.querySelector("[data-close]").onclick=closeSheet;
    $("#fpc").onsubmit=async ev=>{ev.preventDefault();const Q={...P,cot:num($("#pc_cot").value)||0,autoSueldos:$("#pc_sue").checked,autoTarjeta:$("#pc_tja").checked,tarjDia:Math.min(31,Math.max(1,num($("#pc_tj").value)||10))};try{await guardarProy(Q);closeSheet();toast("Guardado");render()}catch(e){toast(errMsg(e))}}})}
/* plan de la obra (en el legajo) */
function planObraHtml(o,solo){const P=proy(),L=P.items.filter(i=>i.obra===o.id).sort((a,b)=>(a.fecha||"").localeCompare(b.fecha||""));
  const lin=i=>`<button class="item" data-ped="${esc(i.id)}"><span class="t">${esc(i.concepto||i.rubro)}</span><span class="s">${esc(fdate(i.fecha))}${i.frec&&i.frec!=="una"?" · "+esc(FREC.find(f=>f[0]===i.frec)[1].toLowerCase()):""}${i.rubro?" · "+esc(i.rubro):""}</span><span class="m ${i.tipo==="ingreso"?"pos":""}">${i.moneda==="USD"?fmtU(i.monto):fmt(i.monto)}</span></button>`;
  const E=L.filter(i=>i.tipo==="egreso"),I=L.filter(i=>i.tipo==="ingreso");
  const ing=solo==="ingreso",LS=ing?I:E;
  return `<section class="card"><div class="row between"><h3>${ing?"Cobros esperados":"Pagos a realizar"} (${LS.length})</h3><div class="row"><a href="#proyeccion" class="note">Ver proyección ›</a><button class="btn sm" data-pobra="${ing?"ingreso":"egreso"}">+ Agendar</button></div></div>
    <p class="note" style="margin:4px 0 8px">${ing?"Lo que falta que nos paguen, con su fecha.":"Lo que hay que pagar en esta obra, con su fecha."} Alimenta la proyección semanal.</p>
    <div class="list">${LS.map(lin).join("")||`<div class="empty">${ing?"Sin cobros agendados.":"Sin pagos agendados."}</div>`}</div></section>`}


/* ---------- adicionales de obra ---------- */
const EST_AD=[["presupuestado","Presupuestado","p-warn"],["aprobado","Aprobado","p-good"],["rechazado","Rechazado","p-mut"]];
/* ---------- tercerizados: la obra la hace otra persona con su cuadrilla ----------
   obra.tercerizados=[{id,nombre,proveedorId,trabajo,moneda,monto,avance,fecha,nota,creado}]
   los pagos son salidas de la obra con terc=<id>; si su contrato es en US$, cada pago en pesos lleva usdRef (lo que se le descuenta) */
const tercDe=o=>(o&&o.tercerizados)||[];
const tercNom=t=>{const p=t.proveedorId&&S.prov.find(x=>x.id===t.proveedorId);return t.nombre||(p&&p.nombre)||"Tercerizado"};
function tercCalc(o,t){const P=S.movs.filter(m=>m.obra===o.id&&m.tipo==="egreso"&&m.terc===t.id).sort((a,b)=>(b.fecha||"").localeCompare(a.fecha||""));
  const usd=t.moneda==="USD",pesos=P.reduce((a,m)=>a+valorPesos(m),0);
  const pagado=usd?P.reduce((a,m)=>a+(esUsd(m)?+m.usd||0:+m.usdRef||0),0):P.reduce((a,m)=>a+(m.tercBruto!=null?+m.tercBruto||0:valorPesos(m)),0);
  const reparo=P.reduce((a,m)=>a+(+m.tercReparo||0),0),herr=P.reduce((a,m)=>a+(+m.tercHerr||0),0),herrN=P.filter(m=>+m.tercHerr>0).length;
  const sinU=usd?P.filter(m=>!esUsd(m)&&!+m.usdRef):[];
  const monto=+t.monto||0,av=Math.max(0,Math.min(100,+t.avance||0)),porAv=monto*av/100;
  return {P,usd,f:usd?fmtU:fmt,pesos,pagado,monto,falta:Math.max(0,monto-pagado),pct:monto?Math.min(100,Math.round(pagado/monto*100)):0,av,porAv,dif:pagado-porAv,sinU,reparo,herr,herrN}}
/* cuánto cobramos, cuánto pagamos al tercerizado y cuánto nos queda */
function gananciaObra(o,r){const T=tercDe(o);if(!T.length)return null;r=r||resObra(o.id);
  const sd=saldoObra(o,r),mon=esContratoArs(o)?"ARS":"USD",f=mon==="USD"?fmtU:fmt,tc=T.map(t=>({t,k:tercCalc(o,t)}));
  const misma=T.every(t=>(t.moneda||"ARS")===mon),cobramos=sd?sd.c:0,pagamos=misma?T.reduce((a,t)=>a+(+t.monto||0),0):0;
  const queda=misma&&cobramos?cobramos-pagamos:null;
  const pagT=tc.reduce((a,x)=>a+x.k.pesos,0),otros=r.gastos-pagT,hoyQ=r.cobros-pagT-otros-r.costoJ;
  return {sd,mon,f,tc,misma,cobramos,pagamos,queda,pctQ:queda!=null?Math.round(queda/cobramos*100):null,pagT,otros,cobrado:r.cobros,costoJ:r.costoJ,hoyQ,
    faltaPagar:misma?tc.reduce((a,x)=>a+x.k.falta,0):null}}
/* resumen arriba de Obras: las obras tercerizadas con lo que cobramos, pagamos y nos queda */
function tercResumenHtml(L){if(!isAdmin())return "";const G=L.filter(o=>tercDe(o).length).map(o=>({o,g:gananciaObra(o)}));if(!G.length)return "";
  return `<section class="card" style="display:flex;flex-direction:column;gap:6px;border-color:var(--gold)"><h3>🤝 Obras tercerizadas</h3>
    <div class="list">${G.map(({o,g})=>`<button class="item" data-edit-obra="${esc(o.id)}"><span class="t">${esc(o.nombre)}</span><span class="s">${g.queda!=null?`Cobramos ${g.f(g.cobramos)} · pagamos ${g.f(g.pagamos)}`:"Falta el contrato con el cliente o están en monedas distintas"}</span><span class="m">${g.queda!=null?`<b class="${g.queda<0?"neg":"pos"}">${g.f(g.queda)}</b><br><span class="note">nos queda ${g.pctQ}%</span>`:"—"}</span></button>`).join("")}</div></section>`}
function tercHtml(o){if(!isAdmin())return "";const g=gananciaObra(o);
  const fila=(l,v,c,b)=>`<div style="display:flex;justify-content:space-between;align-items:baseline;gap:10px;${b?"border-top:1px solid var(--line);padding-top:6px;":""}"><span style="flex:1;min-width:0"${b?"":` class="note"`}>${b?`<b>${l}</b>`:l}</span>${b?`<b class="${c||""}" style="font-size:18px;white-space:nowrap">${v}</b>`:`<span class="${c||""}" style="white-space:nowrap">${v}</span>`}</div>`;
  if(!g)return `<section class="card" style="display:flex;flex-direction:column;gap:6px"><div class="row between"><h3>🤝 Tercerizados</h3><button class="btn sm" id="tercNew">+ Tercerizar trabajo</button></div>
    <p class="note" style="margin:0">Si esta obra (o una parte) la hace otra persona con su cuadrilla, cargá su contrato acá: la app te muestra cuánto cobramos, cuánto le pagamos y cuánto nos queda.</p></section>`;
  const tc=g.tc.map(({t,k})=>{const adel=k.dif>0.5,deb=k.dif<-0.5;
    return `<div class="card" style="margin:0;display:flex;flex-direction:column;gap:6px">
      <div class="row between" style="align-items:flex-start;flex-wrap:nowrap"><div style="min-width:0"><b>${esc(tercNom(t))}</b><div class="note" style="margin:0">${esc(t.trabajo||"")}${t.fecha?" · contrato del "+esc(fdate(t.fecha)):""}</div></div><button class="btn sm" data-terced="${esc(t.id)}">Editar</button></div>
      ${fila("Contrato",k.f(k.monto))}
      <div style="height:8px;background:var(--line,#e5e5e5);border-radius:4px;overflow:hidden;position:relative"><div style="width:${k.pct}%;height:100%;background:var(--warn)"></div>${k.av?`<div title="Avance" style="position:absolute;top:-2px;bottom:-2px;left:calc(${k.av}% - 1px);width:3px;background:var(--ink,#111)"></div>`:""}</div>
      <div class="row between note" style="margin:0"><span>Le pagamos ${k.f(Math.round(k.pagado))} (${k.pct}%)</span><span>Falta pagarle ${k.f(Math.round(k.falta))}</span></div>
      ${k.av?`<div class="note" style="margin:0">Avance de su trabajo: <b>${k.av}%</b> → por avance le corresponde ${k.f(Math.round(k.porAv))}. ${adel?`<b style="color:var(--warn)">Le adelantamos ${k.f(Math.round(k.dif))} más de lo que avanzó.</b>`:deb?`<b style="color:var(--bad)">Según el avance le debemos ${k.f(Math.round(-k.dif))}.</b>`:`<b style="color:var(--good)">Pagos al día con el avance.</b>`}</div>`:`<div class="note" style="margin:0">Cargá el avance de su trabajo (en Editar) para ver si le pagamos de más o le debemos.</div>`}
      ${tcCrono(t)&&!k.usd?tcBoxHtml(o,t,k):""}
      ${k.sinU.length?`<div class="note" style="margin:0;color:var(--warn)">⚠ ${k.sinU.length} pago${k.sinU.length>1?"s":""} en pesos sin decir a cuántos US$ equivale${k.sinU.length>1?"n":""}: no se descuenta${k.sinU.length>1?"n":""} de su contrato.</div>`:""}
      ${k.P.length?`<details class="grpd"><summary><span>Pagos (${k.P.length})</span><b>${fmt(k.pesos)}</b></summary><div class="list">${k.P.map(m=>`<button class="item" data-edit-mov="${esc(m.id)}"><span class="t">${esc(m.detalle||"Pago")}</span><span class="s">${esc(fdate(m.fecha))} · Caja ${esc(m.caja)}</span><span class="m">${fmt(valorPesos(m))}${k.usd?`<br><span class="note">${esUsd(m)||+m.usdRef?fmtU(esUsd(m)?m.usd:m.usdRef):"sin US$"}</span>`:""}</span></button>`).join("")}</div></details>`:""}
      <div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn pri sm" data-tercpago="${esc(t.id)}">+ Registrar pago</button><button class="btn sm" data-tercvinc="${esc(t.id)}">Vincular pagos ya cargados${(()=>{const n=tercCandidatos(o,t).sug.length;return n?` (${n})`:""})()}</button></div></div>`}).join("");
  return `<section class="card" style="display:flex;flex-direction:column;gap:8px;border-color:var(--gold)">
    <div class="row between"><h3>🤝 Ganancia de la obra tercerizada</h3><button class="btn sm" id="tercNew">+ Tercerizado</button></div>
    ${g.misma&&g.cobramos?`<div style="display:flex;flex-direction:column;gap:4px"><span class="note" style="margin:0;font-weight:700">Lo pactado (contratos)</span>
      ${fila("Cobramos al cliente"+(g.sd&&g.sd.adN?" (con extras)":""),g.f(g.cobramos),"pos")}
      ${fila("− Pagamos a "+(g.tc.length>1?"los tercerizados":esc(tercNom(g.tc[0].t))),"− "+g.f(g.pagamos),"neg")}
      ${fila("= Nos queda",g.f(g.queda)+` <span class="note">(${g.pctQ}%)</span>`,g.queda<0?"neg":"pos",1)}</div>`
    :`<p class="note" style="margin:0">${!g.cobramos?"Cargá el contrato con el cliente en “Editar datos de la obra” para ver la ganancia pactada.":"El contrato con el cliente y el del tercerizado están en monedas distintas: abajo ves lo real en pesos."}</p>`}
    <div style="display:flex;flex-direction:column;gap:4px"><span class="note" style="margin:0;font-weight:700">Lo real hasta hoy (en pesos)</span>
      ${fila("Cobrado al cliente",fmt(g.cobrado),"pos")}
      ${fila("− Pagado a tercerizados","− "+fmt(g.pagT),"neg")}
      ${g.otros?fila("− Otros gastos nuestros (materiales, herramientas, comida…)","− "+fmt(g.otros),"neg"):""}
      ${g.costoJ?fila("− Mano de obra propia","− "+fmt(g.costoJ),"neg"):""}
      ${fila("= Nos queda hoy",fmt(g.hoyQ),g.hoyQ<0?"neg":"pos",1)}</div>
    ${g.sd||g.faltaPagar!=null?`<div class="grid"><div class="card stat"><div class="lbl">Falta cobrar al cliente</div><div class="num pos">${g.sd?g.sd.f(Math.round(g.sd.falta)):"—"}</div></div><div class="card stat"><div class="lbl">Falta pagar a tercerizados</div><div class="num neg">${g.faltaPagar!=null?g.f(Math.round(g.faltaPagar)):g.tc.map(x=>x.k.f(Math.round(x.k.falta))).join(" + ")}</div></div></div>`:""}
    ${tc}</section>`}
/* salidas de la obra que podrían ser pagos al tercerizado (las que nombran a la persona van primero) */
function tercCandidatos(o,t){const pal=norm(tercNom(t)).split(/\s+/).filter(w=>w.length>3);
  const L=S.movs.filter(m=>m.obra===o.id&&m.tipo==="egreso"&&!esMovMO(m)&&(!m.terc||m.terc===t.id||!tercDe(o).some(x=>x.id===m.terc)));
  const nombra=m=>(t.proveedorId&&m.proveedorId===t.proveedorId)||pal.some(w=>norm(m.detalle||"").includes(w));
  return {L:L.sort((a,b)=>(nombra(b)-nombra(a))||(b.fecha||"").localeCompare(a.fecha||"")),sug:L.filter(m=>m.terc!==t.id&&nombra(m)),nombra}}
function bindTerc(o){
  const nw=$("#tercNew");if(nw)nw.onclick=()=>openTerc(o);
  document.querySelectorAll("[data-terced]").forEach(b=>b.onclick=()=>openTerc(o,tercDe(o).find(t=>t.id===b.dataset.terced)));
  document.querySelectorAll("[data-tercpago]").forEach(b=>b.onclick=()=>{const t=tercDe(o).find(x=>x.id===b.dataset.tercpago);
    openMov(null,{tipo:"egreso",obra:o.id,categoria:"Mano de obra y subcontratos",terc:t.id,proveedorId:t.proveedorId||"",detalle:"Pago a "+tercNom(t)+(t.trabajo?" – "+t.trabajo:""),caja:"Numa"})});
  document.querySelectorAll("[data-tercvinc]").forEach(b=>b.onclick=()=>openTercVinc(o,tercDe(o).find(x=>x.id===b.dataset.tercvinc)));
  document.querySelectorAll("[data-tcsem]").forEach(b=>b.onclick=()=>openTcSemana(o,tercDe(o).find(x=>x.id===b.dataset.tcsem)));
  document.querySelectorAll("[data-tccrono]").forEach(b=>b.onclick=()=>openTcCrono(o,tercDe(o).find(x=>x.id===b.dataset.tccrono)));
}
async function guardarTercs(o,L){const {id,_por,...r}=o;await db.collection("obras").doc(o.id).set({...r,tercerizados:L})}
function openTerc(o,t){const e=!!t;t=t||{fecha:hoy(),moneda:esContratoArs(o)?"ARS":"USD",avance:0};
  openSheet(`<form id="ftc" style="display:flex;flex-direction:column;gap:12px">${sheetHead(e?"Editar tercerizado":"Tercerizar trabajo · "+o.nombre)}
    <label class="f">¿A quién? <span class="note">(contacto)</span><select id="tc_prov" data-lista="prov"><option value="">Elegí…</option>${[...S.prov].sort((a,b)=>a.nombre.localeCompare(b.nombre)).map(p=>`<option value="${esc(p.id)}" ${t.proveedorId===p.id?"selected":""}>${esc(p.nombre)}</option>`).join("")}${optAdd().replace("Agregar otro","Contacto nuevo")}</select></label>
    <label class="f">Nombre como aparece en los pagos<input id="tc_nom" value="${esc(t.nombre||"")}" placeholder="Ej: Nicolás Ferrer Juárez (el Chino)"></label>
    <label class="f">¿Qué trabajo hace?<input id="tc_trab" value="${esc(t.trabajo||"")}" placeholder="Ej: mano de obra completa de la obra"></label>
    <div class="two"><label class="f">Monto de su contrato<span class="row" style="gap:6px"><select id="tc_mon" style="width:90px"><option value="USD" ${t.moneda==="USD"?"selected":""}>US$</option><option value="ARS" ${t.moneda!=="USD"?"selected":""}>$</option></select><input id="tc_m" inputmode="decimal" value="${t.monto?esc(String(t.monto)):""}" placeholder="Sin puntos" style="flex:1"></span></label>
    <label class="f">Fecha del contrato<input type="date" id="tc_f" value="${esc(t.fecha||"")}"></label></div>
    <label class="f">Avance de su trabajo: <b id="tc_avv">${+t.avance||0}%</b><input type="range" id="tc_av" min="0" max="100" step="5" value="${+t.avance||0}"><span class="note" style="font-weight:400">Lo que va hecho según la última medición o certificado. Sirve para ver si le pagamos de más o le debemos.</span></label>
    <label class="f">Nota<input id="tc_nota" value="${esc(t.nota||"")}" placeholder="Ej: se le paga por certificado quincenal"></label>
    ${(()=>{const c=t.crono||{};return `<details class="grpd" id="tc_cw" ${t.crono?"open":""}><summary><span>📅 Pagos semanales según avance (cronograma)</span></summary><div style="display:flex;flex-direction:column;gap:10px;padding-top:8px">
      <p class="note" style="margin:0">Para contratos en pesos con pagos semanales de hasta un monto fijo, topeados por el avance aprobado (como el Anexo I). Dejá el pago semanal vacío si no se usa.</p>
      <div class="two"><label class="f">Inicio de obra<input type="date" id="tc_ci" value="${esc(c.inicio||"")}"></label><label class="f">Cantidad de semanas<input id="tc_cs" inputmode="numeric" value="${esc(String(c.semanas||""))}" placeholder="Ej: 20"></label></div>
      <div class="two"><label class="f">Pago máximo por semana<input id="tc_cp" inputmode="decimal" value="${c.pago?esc(String(c.pago)):""}" placeholder="Sin puntos"></label><label class="f">Fondo de reparo %<input id="tc_cr" inputmode="decimal" value="${c.reparo!=null?esc(String(c.reparo)):"5"}"></label></div>
      <div class="note" id="tc_csal" style="margin:0"></div>
      <span class="note" style="margin:0;font-weight:700">Herramientas vendidas (Anexo II), se descuentan en cuotas</span>
      <div class="two" style="grid-template-columns:1fr 1fr 1fr"><label class="f">Cuota<input id="tc_hc" inputmode="decimal" value="${c.herrCuota?esc(String(c.herrCuota)):""}" placeholder="$"></label><label class="f">Cuotas<input id="tc_hn" inputmode="numeric" value="${c.herrCuotas?esc(String(c.herrCuotas)):""}"></label><label class="f">Desde semana<input id="tc_hd" inputmode="numeric" value="${c.herrDesde?esc(String(c.herrDesde)):"1"}"></label></div>
    </div></details>`})()}
    <p class="note" style="margin:0">El contrato con el cliente (lo que cobramos) se carga en “Editar datos de la obra”.</p>
    <div class="row between">${e?`<button type="button" class="btn danger" id="tc_del">Borrar</button>`:"<span></span>"}<button class="btn pri" type="submit">Guardar</button></div></form>`,sh=>{
    sh.querySelector("[data-close]").onclick=closeSheet;
    $("#tc_av").oninput=()=>{$("#tc_avv").textContent=$("#tc_av").value+"%"};
    const csal=()=>{const m=num($("#tc_m").value),p=num($("#tc_cp").value),n=parseInt($("#tc_cs").value)||0;$("#tc_csal").innerHTML=m&&p&&n?(p*n>m?`<b style="color:var(--bad)">${n} semanas × ${fmt(p)} = ${fmt(p*n)}: supera el contrato.</b>`:`${n} pagos de hasta ${fmt(p)} = ${fmt(p*n)} · <b>saldo final ${fmt(m-p*n)}</b> con la obra al 100 % aprobada.`):""};
    ["#tc_m","#tc_cp","#tc_cs"].forEach(q=>$(q).addEventListener("input",csal));csal();
    $("#tc_prov").addEventListener("change",()=>{const p=S.prov.find(x=>x.id===$("#tc_prov").value);if(p&&!$("#tc_nom").value.trim())$("#tc_nom").value=p.nombre});
    if(e)$("#tc_del").onclick=async ev=>{const b=ev.target;if(!b.dataset.sure){b.dataset.sure=1;b.textContent="Tocá de nuevo para borrar";return}
      try{await guardarTercs(o,tercDe(o).filter(x=>x.id!==t.id));closeSheet();toast("Tercerizado borrado (sus pagos quedan como gastos de la obra)")}catch(err){toast(errMsg(err))}};
    $("#ftc").onsubmit=async ev=>{ev.preventDefault();const monto=num($("#tc_m").value),pid=$("#tc_prov").value,p=S.prov.find(x=>x.id===pid);
      const nombre=$("#tc_nom").value.trim()||(p?p.nombre:"");if(!nombre)return toast("Elegí a quién o poné el nombre");if(!monto)return toast("Falta el monto del contrato");
      const d={id:t.id||("tc"+Date.now()),nombre,proveedorId:pid||"",trabajo:$("#tc_trab").value.trim(),moneda:$("#tc_mon").value,monto,fecha:$("#tc_f").value,avance:+$("#tc_av").value||0,nota:$("#tc_nota").value.trim(),creado:t.creado||Date.now()};
      const cp=num($("#tc_cp").value),cs=parseInt($("#tc_cs").value)||0;
      if(cp||cs){if(d.moneda==="USD")return toast("Los pagos semanales son para contratos en pesos");if(!cp||!cs||!$("#tc_ci").value)return toast("Para los pagos semanales completá inicio, semanas y pago por semana");if(cp*cs>monto)return toast("Los pagos semanales suman más que el contrato");
        d.crono={inicio:$("#tc_ci").value,semanas:cs,pago:cp,reparo:num($("#tc_cr").value)||0,herrCuota:num($("#tc_hc").value)||0,herrCuotas:parseInt($("#tc_hn").value)||0,herrDesde:parseInt($("#tc_hd").value)||1}}
      if(t.cierres)d.cierres=t.cierres;
      try{await guardarTercs(o,[...tercDe(o).filter(x=>x.id!==d.id),d]);closeSheet();toast("Tercerizado guardado");
        if(!e){const c=tercCandidatos(o,d);if(c.sug.length)setTimeout(()=>openTercVinc(o,d),200)}}catch(err){toast(errMsg(err))}};
  });
}
/* ---------- pagos semanales según avance (cronograma tipo Anexo I) ----------
   t.crono={inicio,semanas,pago,reparo,herrCuota,herrCuotas,herrDesde}; t.cierres={n:{av,fecha,movId}}; la semana semanas+1 = saldo final.
   cada pago es una salida con terc, tercSem, tercAv, tercBruto (lo que se descuenta del contrato), tercReparo y tercHerr (retenidos); monto = lo que se le entrega */
const tcCrono=t=>t&&t.crono&&+t.crono.pago&&+t.crono.semanas&&t.moneda!=="USD"?t.crono:null;
const tcCerradas=t=>Object.keys(t.cierres||{}).map(Number).filter(n=>n>0).sort((a,b)=>a-b);
const tcProx=t=>{const L=tcCerradas(t);return (L.length?L[L.length-1]:0)+1};
function tcFechas(c,n){if(!c.inicio)return null;const d=new Date(c.inicio+"T12:00:00");d.setDate(d.getDate()+(n-1)*7);const f=new Date(d);f.setDate(f.getDate()+5);const iso=x=>x.getFullYear()+"-"+String(x.getMonth()+1).padStart(2,"0")+"-"+String(x.getDate()).padStart(2,"0");return [iso(d),iso(f)]}
const tcReq=(c,n)=>Math.min(100,Math.round(100*Math.min(n,c.semanas)/c.semanas*100)/100);
function tcSemCalc(o,t,n,av){const c=tcCrono(t),k=tercCalc(o,t),fin=n>c.semanas;
  const acumMax=fin?k.monto:Math.min(k.monto,n*c.pago),porAv=k.monto*av/100,tope=fin?(av>=100?k.monto:0):Math.min(acumMax,porAv);
  const bruto=Math.max(0,Math.round(tope-k.pagado)),rep=Math.round(bruto*(+c.reparo||0)/100);
  const hPend=(+c.herrCuotas||0)-k.herrN,herr=+c.herrCuota&&hPend>0&&n>=(+c.herrDesde||1)?Math.min(+c.herrCuota,bruto-rep):0;
  return {c,k,fin,acumMax,porAv,tope,bruto,rep,herr,hNro:k.herrN+1,neto:bruto-rep-herr,req:tcReq(c,n)}}
function tcBoxHtml(o,t,k){const c=tcCrono(t),n=tcProx(t),fin=n>c.semanas,fin2=n>c.semanas+1;
  const L=tcCerradas(t),ult=L.length?t.cierres[L[L.length-1]]:null,avU=ult?+ult.av||0:0,reqU=L.length?tcReq(c,L[L.length-1]):0;
  const s=fin2?null:tcSemCalc(o,t,n,avU),F=tcFechas(c,Math.min(n,c.semanas));
  return `<div class="card" style="margin:0;background:var(--soft);border:2px dashed var(--gold);display:flex;flex-direction:column;gap:5px">
    <b>📅 Pagos semanales · ${fin2?"cronograma terminado":fin?"saldo final":`semana ${n} de ${c.semanas}`}</b>
    ${fin2?`<div class="note" style="margin:0">Se pagaron las ${c.semanas} semanas y el saldo final.</div>`:`
    ${!fin&&F?`<div class="note" style="margin:0">${esc(fdate(F[0]))} al ${esc(fdate(F[1]))}</div>`:""}
    <div class="row between note" style="margin:0"><span>Avance requerido</span><span>${fin?100:tcReq(c,n)} %</span></div>
    <div class="row between note" style="margin:0"><span>Último avance aprobado</span><b class="${avU<reqU?"warn":""}">${L.length?avU+" %"+(avU<reqU?` (atrasado ${Math.round((reqU-avU)*100)/100} %)`:""):"—"}</b></div>
    <div class="row between note" style="margin:0"><span>${fin?"Saldo final":"Máximo de esta semana"}</span><b>${fmt(fin?Math.max(0,k.monto-k.pagado):c.pago)}</b></div>`}
    ${k.reparo?`<div class="row between note" style="margin:0"><span>Fondo de reparo retenido</span><span>${fmt(k.reparo)}</span></div>`:""}
    ${c.herrCuota&&c.herrCuotas?`<div class="row between note" style="margin:0"><span>Herramientas descontadas</span><span>${fmt(k.herr)} (${k.herrN} de ${c.herrCuotas} cuotas)</span></div>`:""}
    <div class="row" style="gap:6px;flex-wrap:wrap">${fin2?"":`<button class="btn pri sm" data-tcsem="${esc(t.id)}">${fin?"Pagar saldo final":"Cerrar semana "+n}</button>`}<button class="btn sm" data-tccrono="${esc(t.id)}">Ver cronograma</button></div></div>`}
function openTcSemana(o,t){const c=tcCrono(t);if(!c)return;const n=tcProx(t),fin=n>c.semanas,F=tcFechas(c,Math.min(n,c.semanas));
  const L=tcCerradas(t),avPrev=L.length?+t.cierres[L[L.length-1]].av||0:0;
  openSheet(`<form id="ftsem" style="display:flex;flex-direction:column;gap:12px">${sheetHead((fin?"Saldo final":"Semana "+n)+" · "+tercNom(t))}
    <p class="note" style="margin:0">${!fin&&F?esc(fdate(F[0]))+" al "+esc(fdate(F[1]))+" · ":""}${fin?"Se paga con la obra terminada al 100 % y aprobada.":"Avance según checklist, reporte diario y visita a la obra. Requerido: "+tcReq(c,n)+" %."}</p>
    <label class="f">Avance aprobado acumulado (%)<input id="ts_av" inputmode="decimal" value="${fin?100:avPrev||""}" placeholder="Ej: ${tcReq(c,n)}"></label>
    <div class="card" id="ts_calc" style="margin:0;background:var(--soft);display:flex;flex-direction:column;gap:5px"></div>
    <label class="f" id="ts_hw" style="display:none">Cuota de herramientas a descontar<input id="ts_h" inputmode="decimal"></label>
    <div class="two"><label class="f">Fecha del pago<input type="date" id="ts_f" value="${hoy()}"></label><label class="f">¿De qué caja sale?<select id="ts_caja">${CAJAS.map(x=>`<option ${x==="Lucas"?"selected":""}>${esc(x)}</option>`).join("")}</select></label></div>
    <label class="row" style="font-size:14px;font-weight:600;gap:6px"><input type="checkbox" id="ts_rem" checked> 📄 Generar remito de pago para que firme</label>
    <button class="btn pri" type="submit" id="ts_ok">Guardar y registrar el pago</button>
    <p class="note" style="margin:0">Queda como salida de ${esc(o.nombre)} (Mano de obra y subcontratos) vinculada a ${esc(tercNom(t))}. Lo retenido por fondo de reparo queda anotado para devolverle al terminar la garantía.</p></form>`,sh=>{
    sh.querySelector("[data-close]").onclick=closeSheet;let hTocado=false;
    const fila=(l,v,cl,b)=>`<div class="row between" style="margin:0;gap:10px;${b?"border-top:1px solid var(--line);padding-top:5px":""}"><span class="${b?"":"note"}" style="flex:1">${b?`<b>${l}</b>`:l}</span>${b?`<b class="${cl||""}" style="white-space:nowrap">${v}</b>`:`<span class="${cl||""}" style="white-space:nowrap">${v}</span>`}</div>`;
    const calc=()=>{const av=Math.max(0,Math.min(100,num($("#ts_av").value)));const s=tcSemCalc(o,t,n,av);
      if(s.herr||hTocado){$("#ts_hw").style.display="";if(!hTocado)$("#ts_h").value=s.herr||""}else $("#ts_hw").style.display="none";
      const h=Math.max(0,Math.min(s.bruto-s.rep,hTocado?num($("#ts_h").value):s.herr)),neto=s.bruto-s.rep-h;
      $("#ts_calc").innerHTML=(s.fin?fila("Contrato",fmt(s.k.monto))+(av<100?`<div class="note" style="margin:0;color:var(--bad)"><b>El saldo final solo se paga con el avance al 100 %.</b></div>`:""):fila(`Máximo acumulado del cronograma (sem ${n})`,fmt(s.acumMax))+fila(`${av} % del contrato`,fmt(s.porAv)))
        +fila("Ya le pagamos","− "+fmt(s.k.pagado))+fila(s.fin?"Saldo a pagar":"Pago de la semana",fmt(s.bruto),"",1)
        +(s.rep?fila(`− Fondo de reparo ${s.c.reparo} %`,"− "+fmt(s.rep),"neg"):"")
        +(h?fila(`− Cuota herramientas (Anexo II) ${s.hNro} de ${s.c.herrCuotas}`,"− "+fmt(h),"neg"):"")
        +fila("Se le entrega",fmt(neto),"pos",1)
        +(!s.fin&&s.bruto<s.c.pago&&s.bruto>=0&&s.tope<s.acumMax?`<div class="note" style="margin:0">No llega a los ${fmt(s.c.pago)} porque el avance no alcanza: la diferencia se le paga cuando recupere.</div>`:"");
      $("#ts_ok").textContent=s.bruto>0?"Guardar y registrar el pago":"Cerrar la semana sin pago";$("#ts_rem").parentElement.style.display=s.bruto>0?"":"none";
      return {s,av,h,neto}};
    $("#ts_av").oninput=calc;$("#ts_h").oninput=()=>{hTocado=true;calc()};calc();
    $("#ftsem").onsubmit=async ev=>{ev.preventDefault();if(!String($("#ts_av").value).trim())return toast("Poné el avance aprobado");const {s,av,h,neto}=calc();
      if(s.fin&&av<100)return toast("El saldo final se paga con el avance al 100 %");
      if(s.bruto>0&&neto<0)return toast("Los descuentos superan el pago");
      const fecha=$("#ts_f").value||hoy();let movId="";
      if(s.bruto>0){const d={fecha,tipo:"egreso",caja:$("#ts_caja").value,monto:neto,obra:o.id,categoria:"Mano de obra y subcontratos",terc:t.id,
          detalle:`Pago ${s.fin?"saldo final":"semana "+n} a ${tercNom(t)}${t.trabajo?" – "+t.trabajo:""} (avance ${av} %)`,tercSem:n,tercAv:av,tercBruto:s.bruto,tercReparo:s.rep,tercHerr:h,creado:Date.now()};
        if(t.proveedorId)d.proveedorId=t.proveedorId;
        const nid=await save("movimientos",null,d);if(!nid)return;movId=typeof nid==="string"?nid:"";
        if($("#ts_rem").checked)setTimeout(()=>emitirRemito({...d,id:movId},true),350)}
      try{await guardarTercs(o,tercDe(o).map(x=>x.id===t.id?{...x,avance:Math.round(av),cierres:{...(x.cierres||{}),[n]:{av,fecha,movId}}}:x));if(!$("#ts_rem").checked||!s.bruto)closeSheet();toast(s.bruto>0?`Semana ${s.fin?"final":n} cerrada: ${fmt(neto)} a ${tercNom(t)}`:`Semana ${n} cerrada sin pago`)}
      catch(err){toast("El pago se guardó pero no se pudo cerrar la semana: "+errMsg(err))}};
  });
}
function openTcCrono(o,t){const c=tcCrono(t);if(!c)return;const k=tercCalc(o,t),L=tcCerradas(t),prox=tcProx(t);
  const pagoDe=n=>k.P.filter(m=>+m.tercSem===n).reduce((a,m)=>a+(m.tercBruto!=null?+m.tercBruto:valorPesos(m)),0);
  const filas=Array.from({length:c.semanas+1},(_,i)=>i+1).map(n=>{const fin=n>c.semanas,F=tcFechas(c,n),ci=(t.cierres||{})[n],p=pagoDe(n);
    return `<tr style="${n===prox?"background:var(--accent-soft)":ci?"color:var(--muted)":""}"><td><b>${fin?"Saldo final":"Sem "+n}</b>${ci?' <span style="color:var(--good)">✓</span>':""}<br><span class="note">${fin?"con 100 %":F?esc(fdate(F[0]).slice(0,5))+"–"+esc(fdate(F[1]).slice(0,5)):""}</span></td><td>${fmt(fin?k.monto:Math.min(k.monto,n*c.pago))}</td><td>${fin?100:tcReq(c,n)} %</td><td>${ci?esc(String(ci.av))+" %":""}</td><td>${ci?(p?fmt(p):"sin pago"):fin?`<span class="note">${fmt(k.monto-c.pago*c.semanas)}</span>`:""}</td></tr>`}).join("");
  openSheet(`<div style="display:flex;flex-direction:column;gap:12px">${sheetHead("Cronograma · "+tercNom(t))}
    <div style="overflow-x:auto"><style>.tcrt td,.tcrt th{white-space:nowrap;padding:6px 3px;border-bottom:1px solid var(--line);vertical-align:top}.tcrt td:first-child{white-space:normal;width:70px}</style><table class="tcrt" style="width:100%;border-collapse:collapse;font-size:12px"><tr class="note"><th align="left">Semana</th><th align="left">Acum. máx.</th><th align="left">Req.</th><th align="left">Aprob.</th><th align="left">Pagado</th></tr>${filas}</table></div>
    <p class="note" style="margin:0">Contrato ${fmt(k.monto)} · ${c.semanas} pagos de hasta ${fmt(c.pago)} y saldo final ${fmt(k.monto-c.pago*c.semanas)}. "Pagado" es lo que se descuenta del contrato (incluye lo retenido). Si se aceptan días perdidos por lluvia o falta de materiales, cambiá el inicio en Editar y se corre todo.</p>
    ${L.length?`<button class="btn danger sm" id="tcr_undo" style="align-self:flex-start">Deshacer el cierre de la ${L[L.length-1]>c.semanas?"semana final":"semana "+L[L.length-1]}</button>`:""}</div>`,sh=>{
    sh.querySelector("[data-close]").onclick=closeSheet;const u=$("#tcr_undo");
    if(u)u.onclick=async ev=>{const b=ev.target;if(!b.dataset.sure){b.dataset.sure=1;b.textContent="Tocá de nuevo: también se borra el pago de esa semana";return}
      const n=L[L.length-1],ci=t.cierres[n];
      try{if(ci&&ci.movId)await db.collection("movimientos").doc(ci.movId).delete();const {[n]:_,...resto}=t.cierres;
        const prev=Object.keys(resto).map(Number).sort((a,b)=>a-b).pop();
        await guardarTercs(o,tercDe(o).map(x=>x.id===t.id?{...x,cierres:resto,avance:prev?Math.round(+resto[prev].av||0):0}:x));closeSheet();toast("Cierre deshecho")}catch(err){toast(errMsg(err))}};
  });
}
function openTercVinc(o,t){const c=tercCandidatos(o,t),k=tercCalc(o,t);
  openSheet(`<form id="ftv" style="display:flex;flex-direction:column;gap:12px">${sheetHead("Pagos a "+tercNom(t))}
    <p class="note" style="margin:0">Tildá las salidas de ${esc(o.nombre)} que fueron pagos a ${esc(tercNom(t))}. Arriba aparecen las que lo nombran.${k.usd?" Como su contrato es en dólares, poné a cuántos US$ equivale cada pago en pesos.":""}</p>
    ${c.L.length?`<div class="card" style="margin:0;padding:0">${c.L.map(m=>`<label style="cursor:pointer;display:flex;gap:10px;align-items:center;padding:10px 12px;border-bottom:1px solid var(--line)"><input type="checkbox" data-tv="${esc(m.id)}" ${m.terc===t.id?"checked":""} style="flex-shrink:0">
      <span style="flex:1;min-width:0"><span style="font-weight:600">${esc(m.detalle||m.categoria||"Salida")}${c.nombra(m)&&m.terc!==t.id?` <span class="pill p-acc">sugerido</span>`:""}</span><br><span class="note" style="margin:0">${esc(fdate(m.fecha))} · Caja ${esc(m.caja)} · ${esc(m.categoria||"")}</span></span>
      <span style="text-align:right;font-weight:700;white-space:nowrap">${fmt(valorPesos(m))}${k.usd&&!esUsd(m)?`<br><input data-tvu="${esc(m.id)}" inputmode="decimal" placeholder="US$" value="${+m.usdRef||""}" style="width:90px;margin-top:4px">`:""}</span></label>`).join("")}</div>`:`<div class="empty">No hay salidas cargadas en esta obra.</div>`}
    <div class="row between"><span></span><button class="btn pri" type="submit">Guardar</button></div></form>`,sh=>{
    sh.querySelector("[data-close]").onclick=closeSheet;
    $("#ftv").onsubmit=async ev=>{ev.preventDefault();let n=0;busy("Guardando…");
      try{for(const m of c.L){const on=sh.querySelector(`[data-tv="${m.id}"]`).checked,ui=sh.querySelector(`[data-tvu="${m.id}"]`),u=ui?num(ui.value)||0:+m.usdRef||0;
          if(on===(m.terc===t.id)&&(!on||!ui||u===(+m.usdRef||0)))continue;
          const {id,_por,...r}=m;const d={...r};if(on){d.terc=t.id;if(ui)d.usdRef=u}else delete d.terc;
          await db.collection("movimientos").doc(m.id).set(d);n++}
        busyEnd(true,"Listo");closeSheet();toast(n?`${n} pago${n>1?"s":""} actualizado${n>1?"s":""}`:"Sin cambios")}catch(err){busyEnd(false);toast(errMsg(err))}};
  });
}
function adicHtml(o){const L=[...(o.adicionales||[])].sort((a,b)=>(b.fecha||"").localeCompare(a.fecha||"")),x=extrasDe(o);
  const G=[["aprobado","Aprobados","Suman al total de la obra.",x.ap,"pos"],["presupuestado","A confirmar","Cotizados: todavía no suman al total.",x.pe,""],["rechazado","Rechazados","No suman.","",""]];
  if(!L.length)return `<section class="card empty"><b style="color:var(--ink)">Esta obra no tiene extras.</b><br>Cuando el cliente pida algo que no estaba en la cotización inicial, cargalo con “+ Extra”.</section>`;
  return G.map(([k,t,sub,m,c])=>{const E=L.filter(a=>(EST_AD.some(e=>e[0]===a.estado)?a.estado:"presupuestado")===k);return E.length?`<section class="card"><div class="row between"><h3>${t} (${E.length})</h3><b class="${c}">${m}</b></div><p class="note" style="margin:2px 0 8px">${sub}</p>
    <div class="list">${E.map(a=>`<button class="item" data-adic="${esc(a.id)}"><span class="t">${esc(a.concepto||"Extra sin nombre (tocá para completarlo)")}</span><span class="s">${esc(fdate(a.fecha))}${a.nota?" · "+esc(a.nota):""}</span><span class="m">${a.moneda==="USD"?fmtU(a.monto):fmt(a.monto)}</span></button>`).join("")}</div></section>`:""}).join("")}
function openAdic(o,a){const e=!!a;a=a||{fecha:hoy(),moneda:"USD",estado:"presupuestado"};
  openSheet(`<form id="fad" style="display:flex;flex-direction:column;gap:12px">${sheetHead(e?"Editar extra":"Nuevo extra · "+o.nombre)}
    <label class="f">Trabajo extra<input id="ad_con" value="${esc(a.concepto||"")}" placeholder="Ej: cerramiento de galería" required></label>
    <div class="two"><label class="f">Fecha<input type="date" id="ad_f" value="${esc(a.fecha||hoy())}"></label>
    <label class="f">Monto<span class="row" style="gap:6px"><select id="ad_mon" style="width:90px"><option value="USD" ${a.moneda==="USD"?"selected":""}>US$</option><option value="ARS" ${a.moneda!=="USD"?"selected":""}>$</option></select><input id="ad_m" inputmode="decimal" value="${a.monto?esc(String(a.monto)):""}" required style="flex:1"></span></label></div>
    <label class="f">Estado<select id="ad_est">${EST_AD.map(([k,l])=>`<option value="${k}" ${a.estado===k?"selected":""}>${l}${k==="aprobado"?" (suma al total)":k==="presupuestado"?" (todavía no suma)":" (no suma)"}</option>`).join("")}</select></label>
    <label class="f">Nota<input id="ad_nota" value="${esc(a.nota||"")}" placeholder="Ej: lo aprobó por WhatsApp el 24/11"></label>
    <div class="row between">${e?`<button type="button" class="btn danger" id="ad_del">Borrar</button>`:"<span></span>"}<button class="btn pri" type="submit">Guardar</button></div></form>`,sh=>{
    sh.querySelector("[data-close]").onclick=closeSheet;
    const guardar=async L=>{const {id,_por,...r}=o;await db.collection("obras").doc(o.id).set({...r,adicionales:L})};
    if(e)$("#ad_del").onclick=async ev=>{const b=ev.target;if(!b.dataset.sure){b.dataset.sure=1;b.textContent="Tocá de nuevo para borrar";return}
      try{await guardar((o.adicionales||[]).filter(x=>x.id!==a.id));closeSheet();toast("Extra borrado")}catch(err){toast(errMsg(err))}};
    $("#fad").onsubmit=async ev=>{ev.preventDefault();const monto=num($("#ad_m").value);if(!monto)return toast("Falta el monto");
      const d={id:a.id||("ad"+Date.now()),concepto:$("#ad_con").value.trim(),fecha:$("#ad_f").value,moneda:$("#ad_mon").value,monto,estado:$("#ad_est").value,nota:$("#ad_nota").value.trim(),creado:a.creado||Date.now()};
      const nuevoAprob=d.estado==="aprobado"&&a.estado!=="aprobado";
      try{await guardar([...(o.adicionales||[]).filter(x=>x.id!==d.id),d]);closeSheet();toast(d.estado==="aprobado"?"Extra guardado · suma al total de la obra":"Extra guardado");
        if(nuevoAprob&&confirm("¿Querés agendar el cobro de este extra en la proyección de pagos?"))setTimeout(()=>openItemProy(null,{tipo:"ingreso",obra:o.id,concepto:"Extra: "+d.concepto,rubro:"Pago de cliente",moneda:d.moneda,monto:d.monto,fecha:hoy()}),150)}
      catch(err){toast(errMsg(err))}};
  })}


/* ---------- invitaciones y recordatorios por WhatsApp ---------- */
const urlApp=()=>location.origin+location.pathname;
function genPw(){return "sinner-"+String(1000+Math.floor(Math.random()*9000))}
function bindGenPw(R){R.querySelectorAll("[data-genpw]").forEach(b=>b.onclick=()=>{const i=R.querySelector("#"+b.dataset.genpw)||$("#"+b.dataset.genpw);if(i){i.value=genPw();i.dispatchEvent(new Event("input"))}})}
const telDe=id=>((S.cfg.telefonos||{})[id]||"");
function normTel(t){let d=String(t||"").replace(/\D/g,"");if(!d)return "";if(d.startsWith("0"))d=d.slice(1);if(!d.startsWith("54"))d="54"+(d.length===10?"9":"")+d;else if(d.length===12)d="549"+d.slice(2);return d}
function abrirWa(texto,tel){window.open("https://wa.me/"+(normTel(tel)||"")+"?text="+encodeURIComponent(texto),"_blank")}
async function copiarTxt(t){try{await navigator.clipboard.writeText(t);toast("Copiado")}catch(_){prompt("Copiá el texto:",t)}}
async function guardarTel(id,tel){if(!id)return;const n=normTel(tel);if(n===telDe(id))return;const {id:_i,_por:_p,...resto}=S.cfg;const T={...(S.cfg.telefonos||{})};if(n)T[id]=n;else delete T[id];try{await db.doc("config/general").set({...resto,telefonos:T});S.cfg.telefonos=T}catch(_){}}
function textoInvitacion(v){const nom=(v.nombre||v.usuario||"").split(/\s+/)[0];
  const obras=(v.obras||[]).map(id=>obraNombre(id)).concat(v.obraNueva?[v.obraNueva]:[]).filter(Boolean);
  const instal="📲 Para tenerla como app en el celular: abrí el link → en iPhone tocá Compartir y \"Agregar a inicio\"; en Android, menú ⋮ y \"Agregar a pantalla de inicio\".";
  if(v.cambio)return `Hola ${nom}! 👋 Te cambié la contraseña de la app de Sinner Construcciones.\n\n🔗 ${urlApp()}\n👤 Usuario: ${v.usuario}\n🔑 Contraseña nueva: ${v.pw}\n\nCualquier duda, avisame.`;
  return `Hola ${nom}! 👋 Te creé el acceso a la app de *Sinner Construcciones*.\n\n🔗 Entrá desde acá: ${urlApp()}\n👤 Usuario: ${v.usuario}\n🔑 Contraseña: ${v.pw}\n\n`+
    (v.rol==="encargado"?`Desde la app vas a poder cargar los gastos de tu caja, los jornales, la bitácora diaria y las fotos del avance${obras.length?` de: ${obras.join(", ")}`:""}.\n\n`:"")+
    (v.rol==="bitacora"?`Desde la app vas a cargar todos los días la bitácora y las fotos del avance${obras.length?` de: ${obras.join(", ")}`:""}.\n\n`:"")+
    `${instal}\n\nCualquier duda, avisame.`}
function invitarSheet(v,alCerrar){
  openSheet(`<div style="display:flex;flex-direction:column;gap:12px">${sheetHead(v.cambio?"Contraseña cambiada":"✅ Usuario creado")}
    <div class="card" style="margin:0;background:var(--soft)"><div>👤 Usuario: <b>${esc(v.usuario)}</b></div><div>🔑 Contraseña: <b>${esc(v.pw)}</b></div></div>
    <label class="f">WhatsApp de ${esc((v.nombre||v.usuario||"").split(/\s+/)[0])} (opcional)<input id="iv_tel" inputmode="tel" value="${esc(telDe(v.id))}" placeholder="Ej: 351 555 1234"><span class="note" style="margin:0;font-weight:400">Si lo ponés, se abre directo su chat y queda guardado para los recordatorios. Si no, elegís el contacto en WhatsApp.</span></label>
    <details><summary class="note">Ver el mensaje</summary><pre style="white-space:pre-wrap;font:inherit;font-size:13px;margin:6px 0 0">${esc(textoInvitacion(v))}</pre></details>
    <button class="btn pri" id="iv_wa">📲 Enviar ${v.cambio?"la contraseña nueva":"invitación"} por WhatsApp</button>
    <div class="row" style="gap:6px"><button class="btn sm" id="iv_cp">Copiar datos</button><button class="btn sm" id="iv_ok">Listo</button></div></div>`,sh=>{
    const fin=()=>{closeSheet();if(alCerrar)alCerrar()};
    sh.querySelector("[data-close]").onclick=fin;$("#iv_ok").onclick=fin;
    $("#iv_cp").onclick=()=>copiarTxt(textoInvitacion(v));
    $("#iv_wa").onclick=()=>{const t=$("#iv_tel").value;abrirWa(textoInvitacion(v),t);guardarTel(v.id,t)}})}
/* recordatorios de bitácora */
function faltantesEnc(mes){const fin=new Date(+mes.slice(0,4),+mes.slice(5),0).getDate();
  return (S.perfiles||[]).filter(u=>u.rol==="encargado").map(u=>{const obs=S.obras.filter(o=>(o.encargados||[]).includes(u.id)&&o.estado!=="Terminada");
    const D=bitDias(obs,mes+"-01",mes+"-"+String(fin).padStart(2,"0")).filter(d=>d.est==="sin");return {u,obs,D}}).filter(x=>x.D.length)}
function textoRecordatorio(x){const nom=(x.u.nombre||verUsuario(x.u)).split(/\s+/)[0];const porObra={};x.D.forEach(d=>{(porObra[d.obra]=porObra[d.obra]||[]).push(d.fecha)});
  return `Hola ${nom}! 👋 Te recuerdo cargar la *bitácora* en la app. Faltan estos días:\n\n`+Object.entries(porObra).map(([o,fs])=>`📒 ${obraNombre(o)}: ${fs.sort().map(f=>fdia(f)).join(", ")}`).join("\n")+
    `\n\nEntrá acá: ${urlApp()}\nEn Bitácora tocá "Sin registro" y cargá cada día, o todos juntos con "Varios días" (si no se trabajó, poné el motivo). ¡Gracias!`}
function openRecordatorios(){const mes=S.filt.bmes&&S.filt.bmes!=="todo"?S.filt.bmes:hoy().slice(0,7);
  cargarPerfiles().then(()=>{const L=faltantesEnc(mes);
    openSheet(`<div style="display:flex;flex-direction:column;gap:10px">${sheetHead("Recordatorios de bitácora · "+mlabel(mes))}
      ${L.length?`<p class="note" style="margin:0">Encargados con días sin cargar en sus obras (de lunes a sábado, hasta hoy).</p>
      <div class="list">${L.map((x,i)=>`<div class="item" style="cursor:default;display:block"><div class="row between"><b>${esc(x.u.nombre||verUsuario(x.u))}</b><span class="pill p-warn">${x.D.length} día${x.D.length===1?"":"s"}</span></div>
        <div class="note" style="margin:4px 0">${esc(x.obs.map(o=>o.nombre).join(", "))} · ${esc(x.D.slice(-6).map(d=>fdia(d.fecha)).join(", "))}${x.D.length>6?"…":""}</div>
        <div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn pri sm" data-rwa="${i}">📲 Enviar recordatorio</button><button class="btn sm" data-rcp="${i}">Copiar</button>${telDe(x.u.id)?"":`<span class="note" style="margin:0">Sin número guardado: vas a elegir el contacto</span>`}</div></div>`).join("")}</div>`
      :`<div class="empty">Todos los encargados tienen la bitácora al día este mes ✔</div>`}</div>`,sh=>{
      sh.querySelector("[data-close]").onclick=closeSheet;
      sh.querySelectorAll("[data-rwa]").forEach(b=>b.onclick=()=>{const x=L[+b.dataset.rwa];abrirWa(textoRecordatorio(x),telDe(x.u.id));b.textContent="✓ Enviado"});
      sh.querySelectorAll("[data-rcp]").forEach(b=>b.onclick=()=>copiarTxt(textoRecordatorio(L[+b.dataset.rcp])))})})}


/* ---------- agenda de pendientes ---------- */
const REP_AG=[["no","No se repite"],["dia","Todos los días"],["semana","Todas las semanas"],["mes","Todos los meses"]];
const miNombre=()=>(S.perfil&&S.perfil.nombre)||"";
function agVisibles(){const L=S.agenda||[];return isEnc()?L.filter(a=>a._por===S.uid||a.asignado===S.uid):L}
function esMioAg(a){return a.asignado===S.uid||(!a.asignado&&a._por===S.uid)}
function puedeEditarAg(a){return !isEnc()||a._por===S.uid}
function agendaAviso(){const L=agVisibles().filter(a=>!a.hecho&&(isEnc()||esMioAg(a)||!a.asignado));const h=hoy();
  const venc=L.filter(a=>a.fecha<h).length,hoyN=L.filter(a=>a.fecha===h).length;if(!venc&&!hoyN)return "";
  return `<button class="banner" data-go="agenda" style="width:100%;text-align:left;cursor:pointer">📅 ${hoyN?`Tenés <b>${hoyN}</b> pendiente${hoyN===1?"":"s"} para hoy`:""}${hoyN&&venc?" y ":""}${venc?`<b style="color:var(--bad)">${venc} vencido${venc===1?"":"s"}</b>`:""}. Ver agenda ›</button>`}
function vAgenda(){
  if(S.sinAgenda)return `<h2>Agenda</h2><div class="card">Falta activar la agenda en la base de datos: corré el <b>SQL 11</b> en Supabase (te lo pasó Claude) y volvé a abrir la app.</div>`;
  if(!isEnc()&&!S.perfiles)cargarPerfiles();
  const f=S.filt.ag||"todos",ob=S.filt.agob||"",h=hoy(),man=addDias(h,1);
  let L=agVisibles();
  if(f==="mios")L=L.filter(esMioAg);
  if(ob)L=L.filter(a=>a.obra===ob);
  const hechos=L.filter(a=>a.hecho).sort((a,b)=>(b.hechoEn||0)-(a.hechoEn||0));
  const P=L.filter(a=>!a.hecho).sort((a,b)=>(a.fecha+(a.hora||"99")).localeCompare(b.fecha+(b.hora||"99")));
  const grupos=[["Vencidos","var(--bad)",P.filter(a=>a.fecha<h)],["Hoy · "+dlabel(h),"",P.filter(a=>a.fecha===h)],["Mañana · "+dlabel(man),"var(--muted)",P.filter(a=>a.fecha===man)],["Próximos","var(--muted)",P.filter(a=>a.fecha>man)]];
  const quien=a=>a.asignado?(a.asignadoNombre||"—"):"Administración";
  const item=a=>`<div class="item" style="cursor:default;display:grid;grid-template-columns:auto minmax(0,1fr);gap:10px;align-items:start;${a.hecho?"opacity:.6":""}">
    <button class="btn sm" data-agok="${esc(a.id)}" aria-label="${a.hecho?"Desmarcar":"Marcar como hecho"}" style="width:30px;height:30px;padding:0;border-radius:50%;${a.hecho?"background:var(--good);color:#fff":a.fecha<h?"border-color:var(--bad)":""}">${a.hecho?"✓":""}</button>
    <div><div class="row between" style="gap:6px;align-items:flex-start"><span class="t" style="${a.hecho?"text-decoration:line-through":""}">${esc(a.texto)}</span>${puedeEditarAg(a)?`<button class="btn sm" data-aged="${esc(a.id)}">Editar</button>`:""}</div>
    <div class="s">${a.fecha!==h&&a.fecha!==man?esc(dlabel(a.fecha))+" · ":""}${a.hora?esc(a.hora)+" · ":""}${a.obra?esc(obraNombre(a.obra))+" · ":""}${esc(quien(a))}${a.rep&&a.rep!=="no"?" · 🔁 "+esc(REP_AG.find(r=>r[0]===a.rep)[1].toLowerCase()):""}</div>
    ${a.detalle?`<div class="note" style="margin:2px 0 0">${esc(a.detalle)}</div>`:""}
    ${(a.notas||[]).map(n=>`<div class="note" style="margin:4px 0 0;padding:4px 8px;background:var(--soft);border-radius:8px">💬 <b>${esc(n.nombre||"")}</b>: ${esc(n.txt)} <span style="opacity:.7">· ${esc(fdate(new Date(n.ts).toISOString().slice(0,10)))}</span></div>`).join("")}
    ${a.hecho?`<div class="note" style="margin:2px 0 0;color:var(--good)">Hecho${a.hechoPor?" por "+esc(a.hechoPor):""}${a.hechoEn?" el "+esc(fdate(new Date(a.hechoEn).toISOString().slice(0,10))):""}</div>`
      :`<div class="row" style="gap:4px;margin-top:6px;flex-wrap:wrap"><button class="btn sm" data-agnota="${esc(a.id)}">💬 Nota</button>${puedeEditarAg(a)?`<button class="btn sm" data-agpos="${esc(a.id)}|1">Mañana</button><button class="btn sm" data-agpos="${esc(a.id)}|7">+1 semana</button>`:""}${!isEnc()&&a.asignado?`<button class="btn sm" data-agwa="${esc(a.id)}">📲</button>`:""}</div>`}</div></div>`;
  const obrasF=sortObras(S.obras).filter(o=>!o.id.startsWith("_")&&(isEnc()?agVisibles().some(a=>a.obra===o.id):o.estado!=="Terminada"));
  return `<div class="row between"><h2>Agenda</h2><button class="btn pri sm" id="ag_new">+ Pendiente</button></div>
  ${avisosHtml()}
  <div class="chips">${[["todos","Todos"],["mios","Míos"],["hechos","Hechos"]].map(([k,l])=>`<button class="chip" aria-pressed="${f===k}" data-agf="${k}">${l}</button>`).join("")}
    <select id="ag_ob" style="width:auto"><option value="">Todas las obras</option>${obrasF.map(o=>`<option value="${esc(o.id)}" ${o.id===ob?"selected":""}>${esc(o.nombre)}</option>`).join("")}</select></div>
  ${f==="hechos"?`<div class="list">${hechos.slice(0,100).map(item).join("")||`<div class="empty">Todavía no hay pendientes hechos.</div>`}</div>`
   :grupos.filter(g=>g[2].length).map(([t,c,G])=>`<h3 style="margin:10px 0 4px;${c?"color:"+c:""}">${esc(t)} (${G.length})</h3><div class="list">${G.map(item).join("")}</div>`).join("")||`<div class="card empty">No hay pendientes. Tocá “+ Pendiente” para agregar uno.</div>`}`}
async function guardarAg(a){const {id,_por,...d}=a;await db.collection("agenda").doc(id).set(d)}
function bindAgenda(V){
  const n=V.querySelector("#ag_new");if(n)n.onclick=()=>openAg();
  const av=V.querySelector("#av_on");if(av)av.onclick=activarAvisos;
  const ao=V.querySelector("#av_off");if(ao)ao.onclick=desactivarAvisos;
  const ap=V.querySelector("#av_test");if(ap)ap.onclick=async()=>{try{const r=await navigator.serviceWorker.ready;await r.showNotification("📅 Prueba de Sinner",{body:"Así te van a llegar los avisos de la agenda.",icon:"icon-192.png"})}catch(e){toast("No se pudo mostrar la prueba")}};
  estadoAvisos();
  V.querySelectorAll("[data-agf]").forEach(b=>b.onclick=()=>{S.filt.ag=b.dataset.agf;render()});
  const ob=V.querySelector("#ag_ob");if(ob)ob.onchange=()=>{S.filt.agob=ob.value;render()};
  const get=id=>(S.agenda||[]).find(a=>a.id===id);
  V.querySelectorAll("[data-aged]").forEach(b=>b.onclick=()=>openAg(get(b.dataset.aged)));
  V.querySelectorAll("[data-agok]").forEach(b=>b.onclick=async()=>{const a=get(b.dataset.agok);if(!a)return;
    const u={...a,hecho:!a.hecho,hechoPor:!a.hecho?miNombre():"",hechoEn:!a.hecho?Date.now():0};
    try{await guardarAg(u);
      if(u.hecho&&a.rep&&a.rep!=="no"&&!a.siguiente&&puedeEditarAg(a)){const nf=a.rep==="dia"?addDias(a.fecha,1):a.rep==="semana"?addDias(a.fecha,7):mismoDia(sigMes(a.fecha.slice(0,7)),+a.fecha.slice(8));
        const nid="ag"+Date.now();const {id:_x,_por:_y,notas:_n,hecho:_h,hechoPor:_hp,hechoEn:_he,siguiente:_s,...base}=a;
        await db.collection("agenda").doc(nid).set({...base,fecha:nf,hecho:false,creado:Date.now()});await guardarAg({...u,siguiente:nid});toast("Hecho ✓ · próximo: "+dlabel(nf))}
      else toast(u.hecho?"Hecho ✓":"Vuelve a pendientes")}catch(e){toast(errMsg(e))}});
  V.querySelectorAll("[data-agpos]").forEach(b=>b.onclick=async()=>{const [id,d]=b.dataset.agpos.split("|");const a=get(id);if(!a)return;
    const base=a.fecha<hoy()?hoy():a.fecha;try{await guardarAg({...a,fecha:d==="1"&&a.fecha<hoy()?addDias(hoy(),1):addDias(base,+d)});toast("Pospuesto")}catch(e){toast(errMsg(e))}});
  V.querySelectorAll("[data-agnota]").forEach(b=>b.onclick=async()=>{const a=get(b.dataset.agnota);const t=prompt("Nota para “"+a.texto+"”:");if(!t||!t.trim())return;
    try{await guardarAg({...a,notas:[...(a.notas||[]),{por:S.uid,nombre:miNombre(),txt:t.trim(),ts:Date.now()}]});toast("Nota agregada")}catch(e){toast(errMsg(e))}});
  V.querySelectorAll("[data-agwa]").forEach(b=>b.onclick=()=>{const a=get(b.dataset.agwa);const nom=(a.asignadoNombre||"").split(/\s+/)[0];
    abrirWa(`Hola ${nom}! 👋 Te dejé un pendiente en la agenda de la app:\n\n📌 ${a.texto}\n📅 ${dlabel(a.fecha)}${a.hora?" · "+a.hora:""}${a.obra?"\n🏗️ "+obraNombre(a.obra):""}${a.detalle?"\n"+a.detalle:""}\n\nCuando esté, tildalo en la app (Agenda): ${urlApp()}`,telDe(a.asignado))});
}
function openAg(a){const e=!!a;a=a||{fecha:hoy(),rep:"no",asignado:isEnc()?S.uid:""};
  const users=isEnc()?[]:(S.perfiles||[]).filter(u=>u.rol==="admin"||u.rol==="encargado"||u.rol==="bitacora");
  const obras=isEnc()?obrasCargo().filter(o=>!o.id.startsWith("_")):sortObras(S.obras).filter(o=>!o.id.startsWith("_")&&(o.estado!=="Terminada"||o.id===a.obra));
  openSheet(`<form id="fag" style="display:flex;flex-direction:column;gap:12px">${sheetHead(e?"Editar pendiente":"Nuevo pendiente")}
    <label class="f">Qué hay que hacer<input id="ag_t" value="${esc(a.texto||"")}" required placeholder="Ej: pedir factura a Sarmiento"></label>
    <div class="two"><label class="f">Día<input type="date" id="ag_f" value="${esc(a.fecha)}" required></label><label class="f">Hora (opcional)<input type="time" id="ag_h" value="${esc(a.hora||"")}"></label>
    ${isEnc()?"":`<label class="f">Para quién<select id="ag_a"><option value="">Administración (general)</option>${users.map(u=>`<option value="${esc(u.id)}" ${u.id===a.asignado?"selected":""}>${esc(u.nombre||verUsuario(u))}${u.rol==="encargado"?" (encargado)":u.rol==="bitacora"?" (tercerizado)":""}</option>`).join("")}</select></label>`}
    <label class="f">Obra (opcional)<select id="ag_o"><option value="">—</option>${obras.map(o=>`<option value="${esc(o.id)}" ${o.id===a.obra?"selected":""}>${esc(o.nombre)}</option>`).join("")}</select></label>
    <label class="f">Repetir<select id="ag_r">${REP_AG.map(([k,l])=>`<option value="${k}" ${a.rep===k?"selected":""}>${l}</option>`).join("")}</select></label></div>
    <label class="f">Detalle (opcional)<textarea id="ag_d" rows="2">${esc(a.detalle||"")}</textarea></label>
    <div class="row between">${e?`<button type="button" class="btn danger" id="ag_del">Borrar</button>`:"<span></span>"}<button class="btn pri" type="submit">Guardar</button></div></form>`,sh=>{
    sh.querySelector("[data-close]").onclick=closeSheet;
    if(e)$("#ag_del").onclick=async ev=>{const b=ev.target;if(!b.dataset.sure){b.dataset.sure=1;b.textContent="Tocá de nuevo para borrar";return}try{await db.collection("agenda").doc(a.id).delete();closeSheet();toast("Borrado")}catch(err){toast(errMsg(err))}};
    $("#fag").onsubmit=async ev=>{ev.preventDefault();const asig=isEnc()?S.uid:$("#ag_a").value;const u=(S.perfiles||[]).find(x=>x.id===asig);
      const d={...a,id:a.id||("ag"+Date.now()),texto:$("#ag_t").value.trim(),fecha:$("#ag_f").value,hora:$("#ag_h").value,asignado:asig,asignadoNombre:isEnc()?miNombre():(u?(u.nombre||verUsuario(u)):""),obra:$("#ag_o").value,rep:$("#ag_r").value,detalle:$("#ag_d").value.trim(),creadoPorNombre:a.creadoPorNombre||miNombre(),creado:a.creado||Date.now()};
      try{await guardarAg(d);closeSheet();toast("Guardado");
        if(!e&&!isEnc()&&asig&&asig!==S.uid&&confirm("¿Le mandás el pendiente por WhatsApp?")){const nom=(d.asignadoNombre||"").split(/\s+/)[0];abrirWa(`Hola ${nom}! 👋 Te dejé un pendiente en la agenda de la app:\n\n📌 ${d.texto}\n📅 ${dlabel(d.fecha)}${d.hora?" · "+d.hora:""}${d.obra?"\n🏗️ "+obraNombre(d.obra):""}${d.detalle?"\n"+d.detalle:""}\n\nCuando esté, tildalo en la app (Agenda): ${urlApp()}`,telDe(asig))}}
      catch(err){toast(errMsg(err))}};
  })}


/* ---------- avisos (notificaciones) de la agenda ---------- */
const soportaPush=()=>"serviceWorker" in navigator&&"PushManager" in window&&"Notification" in window;
const esIOS=()=>/iPhone|iPad|iPod/.test(navigator.userAgent);
const instalada=()=>window.matchMedia&&matchMedia("(display-mode: standalone)").matches||navigator.standalone===true;
if("serviceWorker" in navigator)navigator.serviceWorker.register("sw.js").catch(()=>{});
function avisosHtml(){
  if(esIOS()&&!instalada())return `<div class="banner">🔔 Para recibir los avisos en el iPhone, primero instalá la app: en Safari tocá Compartir → “Agregar a inicio”, y abrila desde ese ícono.</div>`;
  if(!soportaPush())return "";
  const st=S.avisos;
  if(st==="on")return `<div class="card" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:0"><span>🔔 <b>Avisos activados</b> en este celular: resumen a las 8:00 y aviso media hora antes de cada pendiente con hora.</span><button class="btn sm" id="av_test">Probar</button><button class="btn sm" id="av_off">Desactivar</button></div>`;
  if(st==="denegado")return `<div class="banner">🔕 Las notificaciones están bloqueadas para la app. Activalas en los ajustes del navegador o del celular y volvé a intentar.</div>`;
  return `<div class="card" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:0"><span>🔔 Recibí tus pendientes en el celular: un resumen a las 8:00 y un aviso media hora antes.</span><button class="btn pri sm" id="av_on">Activar avisos</button></div>`}
async function estadoAvisos(){if(!soportaPush())return;let st="off";
  try{if(Notification.permission==="denied")st="denegado";else{const r=await navigator.serviceWorker.getRegistration();const sub=r&&await r.pushManager.getSubscription();if(sub&&Notification.permission==="granted")st="on"}}catch(_){}
  if(st!==S.avisos){S.avisos=st;if(cur()==="agenda"||cur()==="bitacora")safeRender()}}
function b64aU8(b){const p="=".repeat((4-b.length%4)%4),s2=(b+p).replace(/-/g,"+").replace(/_/g,"/"),r=atob(s2);return Uint8Array.from([...r].map(c=>c.charCodeAt(0)))}
async function activarAvisos(){
  try{const perm=await Notification.requestPermission();if(perm!=="granted"){S.avisos=perm==="denied"?"denegado":"off";render();return toast("No se activaron los avisos")}
    const reg=await navigator.serviceWorker.register("sw.js");await navigator.serviceWorker.ready;
    const {data,error}=await sb.functions.invoke("avisos",{body:{accion:"clave"}});
    if(error||!data||!data.publica)return alert("Los avisos todavía no están activados en el servidor. Avisale a Tami (falta el paso de Supabase: función “avisos” y SQL 12).");
    let sub=await reg.pushManager.getSubscription();if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:b64aU8(data.publica)});
    const j=sub.toJSON();const r=await sb.from("push_subs").upsert({endpoint:j.endpoint,sub:j,user_id:S.uid},{onConflict:"endpoint"});
    if(r.error)return toast("No se pudo guardar: "+r.error.message);
    S.avisos="on";render();toast("🔔 Avisos activados")}
  catch(e){toast("No se pudieron activar: "+(e.message||e))}}
/* cartel con lo que otra persona cargó en la caja del usuario desde la última vez que tocó "Ya los vi" (pedido de Tami 21/12) */
const ADM_DESDE=Date.parse("2026-12-21T00:00:00-03:00");
const claveAdm=()=>"movsAdmVistos_"+S.uid;
function movsAdmin(){const c=S.perfil&&S.perfil.caja;if(!c||esTami(S.perfil)||!S.movAct)return [];
  let desde=0;try{desde=+localStorage.getItem(claveAdm())||0}catch(_){}
  if(!desde)desde=Math.max(ADM_DESDE,Date.now()-3*864e5);
  return S.movs.filter(m=>(m.caja===c||m.cajaDestino===c)&&m._por&&m._por!==S.uid).map(m=>({m,ts:Date.parse(S.movAct.get(m.id))||0})).filter(x=>x.ts>desde)
    .sort((a,b)=>b.ts-a.ts||(b.m.fecha||"").localeCompare(a.m.fecha||""))}
const horaCarga=ts=>{const d=new Date(ts),z={timeZone:"America/Argentina/Cordoba"};return d.toLocaleDateString("es-AR",{...z,day:"2-digit",month:"2-digit"})+" a las "+d.toLocaleTimeString("es-AR",{...z,hour:"2-digit",minute:"2-digit",hour12:false})};
function cartelAdmin(luego){const L=movsAdmin();if(!L.length||$("#sheetBg").classList.contains("open"))return false;
  const c=S.perfil.caja,grupos=[];for(const x of L){const h=horaCarga(x.ts);let g=grupos.find(y=>y.h===h);if(!g)grupos.push(g={h,L:[]});g.L.push(x.m)}
  const fila=m=>{const entra=m.tipo==="ingreso"||(m.tipo==="pase"&&m.cajaDestino===c),mt=esUsd(m)?fmtU(m.usd):fmt(m.monto);
    const que=m.tipo==="pase"?(entra?`Pase de ${m.caja} a tu caja`:`Pase de tu caja a ${m.cajaDestino}`):m.tipo==="cambio"?"Cambio de dólares":entra?"Entrada":"Gasto";
    return `<div class="item"><span class="t">${esc(m.detalle||m.categoria||que)}</span><span class="s">${esc(que)} · del ${esc(fdate(m.fecha))}</span><span class="m">${entra||m.tipo==="cambio"?"+":"−"} ${mt}</span></div>`};
  openSheet(`<div style="display:flex;flex-direction:column;gap:14px">
      <div style="text-align:center"><div style="font-size:52px;line-height:1">📋</div>
      <h2 style="font-size:23px;margin:8px 0 0">Administración cargó ${L.length===1?"un movimiento":L.length+" movimientos"} en tu caja</h2></div>
      <p style="font-size:16px;margin:0;text-align:center"><b>Miralos antes de cargar</b>, así no quedan repetidos.</p>
      ${grupos.map(g=>`<div><div class="note" style="margin-bottom:6px">🕒 Cargado el <b>${esc(g.h)}</b></div><div class="list">${g.L.map(fila).join("")}</div></div>`).join("")}
      <button class="btn pri" type="button" id="adm_ok" style="font-size:18px;padding:14px">Ya los vi</button></div>`,
    sh=>{sh.querySelector("#adm_ok").onclick=()=>{try{localStorage.setItem(claveAdm(),String(Math.max(...L.map(x=>x.ts))))}catch(_){}closeSheet();if(luego)luego()}});
  return true}
/* cartel grande al entrar si el celular no tiene los avisos activados (pedido de Tami 16/12) */
async function cartelAvisos(){try{
  if(sessionStorage.getItem("cartelAvisos"))return;
  const ios=esIOS()&&!instalada();if(!ios&&!soportaPush())return;
  if(!ios){await estadoAvisos();if(S.avisos==="on")return}
  if($("#sheetBg").classList.contains("open"))return;
  sessionStorage.setItem("cartelAvisos","1");
  const quien=isEnc()?"el recordatorio de la bitácora a las 16:30 y tus pendientes de la agenda":"tus pendientes de la agenda y los recordatorios del día";
  const cuerpo=ios?`<p style="font-size:16px;margin:0">Para que te lleguen al iPhone, primero instalá la app:</p>
      <ol style="font-size:16px;margin:0;padding-left:22px;line-height:1.6;text-align:left"><li>En Safari tocá <b>Compartir</b> (el cuadrado con la flecha).</li><li>Elegí <b>“Agregar a inicio”</b>.</li><li>Abrí la app desde ese ícono y tocá <b>Activar</b>.</li></ol>
      <button class="btn pri" type="button" data-close style="font-size:18px;padding:14px">Entendido</button>`
    :S.avisos==="denegado"?`<p style="font-size:16px;margin:0">Las notificaciones están bloqueadas en este celular. Entrá a los ajustes del navegador o del celular, permitilas para la app y volvé a entrar.</p>
      <button class="btn pri" type="button" data-close style="font-size:18px;padding:14px">Entendido</button>`
    :`<p style="font-size:16px;margin:0">Así te llega al celular ${quien}, aunque tengas la app cerrada.</p>
      <button class="btn pri" type="button" id="cav_on" style="font-size:18px;padding:14px">🔔 Activar recordatorios</button>
      <button class="btn" type="button" data-close>Ahora no</button>`;
  openSheet(`<div style="display:flex;flex-direction:column;gap:14px;text-align:center;padding:8px 4px">
      <div style="font-size:64px;line-height:1">🔔</div>
      <h2 style="font-size:26px;margin:0">Activá los recordatorios</h2>${cuerpo}</div>`,
    sh=>{sh.querySelectorAll("[data-close]").forEach(b=>b.onclick=closeSheet);
      const on=sh.querySelector("#cav_on");if(on)on.onclick=async()=>{closeSheet();await activarAvisos()}})
}catch(_){}}
async function desactivarAvisos(){try{const r=await navigator.serviceWorker.getRegistration();const sub=r&&await r.pushManager.getSubscription();
  if(sub){await sb.from("push_subs").delete().eq("endpoint",sub.endpoint);await sub.unsubscribe()}S.avisos="off";render();toast("Avisos desactivados en este celular")}catch(e){toast(errMsg(e))}}


/* ---------- novedades (campanita de administración) ---------- */
S.novs=[];S.novVista=null;S.novCel=true;S.novFiltro="todas";S.novOk=false;
/* la campanita de novedades es solo para Tami */
const esTami=p=>!!p&&(/^tam(i|ara)\b/i.test(String(p.nombre||"").trim())||/^tam(i|ara)\b/i.test(String(p.usuario||"").trim()));
const NOV_QUE={bitacora:["📒","la bitácora","{n} bitácoras"],jornales:["👷","jornales","jornales ({n} cargas)"],cierres:["🔒","un cierre de caja","{n} cierres de caja"],movimientos:["💵","un movimiento","{n} movimientos"]};
const NOV_VISTA={bitacora:"bitacora",jornales:"jornales",cierres:"cierre",movimientos:"caja"};
const NOV_FILTROS=[["todas","Todas"],["bitacora","Bitácora"],["jornales","Jornales"],["movimientos","Caja"],["cierres","Cierres"]];
const novQueMov=d=>d.tipo==="egreso"?"un gasto":d.tipo==="ingreso"?"un ingreso":d.tipo==="pase"?"un pase entre cajas":d.tipo==="cambio"?"un cambio de dólares":d.tipo==="pagoTarjeta"?"un pago de tarjeta":"un movimiento";
function novDetalle(n){const d=n.data||{},obra=n.obra_nombre||"",p=[];
  if(n.tabla==="bitacora"){if(obra)p.push(obra);if(d.fecha)p.push(bitFechaTxt(d));
    if(d.trabajo==="si")p.push("se trabajó");else if(d.trabajo==="no")p.push("no se trabajó"+(d.motivo?": "+d.motivo:""));else if(d.trabajo)p.push("trabajo parcial"+(d.motivo?": "+d.motivo:""))}
  else if(n.tabla==="jornales"){if(obra)p.push(obra);if(d.fecha)p.push(fdate(d.fecha));if(d.cantidad)p.push(d.cantidad+" jornal"+(+d.cantidad===1?"":"es"))}
  else if(n.tabla==="cierres"){if(d.caja)p.push("Caja "+d.caja);if(d.fecha)p.push(fdate(d.fecha))}
  else{p.push(d.moneda==="USD"?"US$ "+(+d.usd||0).toLocaleString("es-AR"):fmt(d.monto));const t=d.detalle||d.categoria;if(t)p.push(String(t).slice(0,70));
    if(d.tipo==="pase"&&d.cajaDestino)p.push((d.caja||"")+" → "+d.cajaDestino);else if(obra)p.push(obra);else if(d.caja)p.push("Caja "+d.caja)}
  return p.join(" · ")}
function novTitulo(g,html){const n=g[0],q=NOV_QUE[n.tabla]||NOV_QUE.movimientos,quien=n.actor_nombre||"Alguien";
  const verbo=n.accion==="baja"?"borró":n.accion==="cambio"?"corrigió":n.tabla==="cierres"?"hizo":"cargó";
  const que=g.length>1?q[2].replace("{n}",g.length):n.tabla==="movimientos"?novQueMov(n.data||{}):q[1];
  const ico=n.accion==="baja"?"🗑️":n.accion==="cambio"?"✏️":q[0];
  return {ico,txt:html?`<b>${esc(quien)}</b> ${verbo} ${esc(que)}`:`${quien} ${verbo} ${que}`}}
/* agrupa cargas seguidas de la misma persona, tipo, acción y obra (por ej. una importación) */
function novGrupos(L){const out=[];for(const n of L){const g=out[out.length-1],a=g&&g[g.length-1];
    if(a&&a.actor===n.actor&&a.tabla===n.tabla&&a.accion===n.accion&&(a.obra||"")===(n.obra||"")&&Math.abs(new Date(a.ts)-new Date(n.ts))<15*60e3)g.push(n);else out.push([n])}
  return out}
const novNueva=n=>n.actor!==S.uid&&S.novVista&&n.ts>S.novVista;
function novCuando(ts){const d=new Date(ts),h=d.toLocaleTimeString("es-AR",{hour:"2-digit",minute:"2-digit"});
  const hoy=new Date();hoy.setHours(0,0,0,0);const dia=new Date(d);dia.setHours(0,0,0,0);const dd=Math.round((hoy-dia)/864e5);
  return (dd===0?"Hoy":dd===1?"Ayer":d.toLocaleDateString("es-AR",{day:"2-digit",month:"2-digit"}))+" "+h}
function pintarNov(){const b=$("#novBtn");if(!b)return;
  if(!S.novOk||isEnc()||S.auth!=="in"){b.style.display="none";return}
  b.style.display="";const c=S.novs.filter(novNueva).length,bd=$("#novBadge");
  bd.hidden=!c;bd.textContent=c>99?"99+":c;b.setAttribute("aria-label",c?`Novedades: ${c} sin ver`:"Novedades")}
async function iniciarNovedades(){if(S.rol!=="admin"||!esTami(S.perfil)||S.novIni)return;S.novIni=true;
  try{const [a,b]=await Promise.all([sb.from("novedades").select("*").order("ts",{ascending:false}).limit(250),
      sb.from("novedades_vistas").select("*").eq("user_id",S.uid).maybeSingle()]);
    if(a.error)return; /* todavía no se corrió el SQL 13 */
    S.novOk=true;S.novs=a.data||[];
    if(b.data){S.novVista=b.data.hasta;S.novCel=b.data.celular!==false}
    else{S.novVista=new Date().toISOString();await sb.from("novedades_vistas").upsert({user_id:S.uid,hasta:S.novVista})}
    pintarNov();
    sb.channel("novedades").on("postgres_changes",{event:"INSERT",schema:"public",table:"novedades"},p=>{const n=p.new;
      if(!n||S.novs.some(x=>x.id===n.id))return;S.novs.unshift(n);if(S.novs.length>400)S.novs.length=400;pintarNov();
      if(novAbierta())pintarNovSheet();else if(n.actor!==S.uid)toast("🔔 "+novTitulo([n]).txt)}).subscribe();
  }catch(_){}}
const novAbierta=()=>$("#sheetBg").classList.contains("open")&&!!$("#sheet").querySelector("#novSheet");
function novSwitchHtml(){
  if(!soportaPush())return "";
  if(esIOS()&&!instalada())return `<div class="novSw"><span>📱 Para recibirlas en el iPhone, instalá la app (Safari → Compartir → “Agregar a inicio”) y abrila desde ese ícono.</span></div>`;
  if(S.avisos==="denegado")return `<div class="novSw"><span>🔕 Las notificaciones están bloqueadas para la app en este celular. Activalas en los ajustes del navegador.</span></div>`;
  if(S.avisos!=="on")return `<div class="novSw"><span style="flex:1">📱 Que me lleguen al celular aunque tenga la app cerrada</span><button class="btn pri sm" type="button" id="nov_act">Activar</button></div>`;
  return `<label class="novSw"><span style="flex:1">📱 Que me lleguen al celular</span><input type="checkbox" id="nov_cel" ${S.novCel?"checked":""} style="width:20px;height:20px"></label>`}
function pintarNovSheet(){const sh=$("#sheet");if(!sh.querySelector("#novSheet"))return;
  const L=S.novs.filter(n=>S.novFiltro==="todas"||n.tabla===S.novFiltro),G=novGrupos(L).slice(0,80);
  sh.querySelector("#novChips").innerHTML=NOV_FILTROS.map(([k,t])=>`<button class="chip" type="button" aria-pressed="${S.novFiltro===k}" data-nf="${k}">${t}</button>`).join("");
  sh.querySelector("#novLista").innerHTML=G.length?G.map((g,i)=>{const n=g[0],t=novTitulo(g,true),nueva=g.some(x=>x.ts>S.novPrev&&x.actor!==S.uid);
      const sub=g.length>1?[n.obra_nombre,novCuando(g[g.length-1].ts)+" a "+novCuando(n.ts).split(" ").pop()].filter(Boolean).join(" · "):[novCuando(n.ts),novDetalle(n)].filter(Boolean).join(" · ");
      return `<div class="novFila${nueva?" nueva":""}"><button type="button" class="novItem" data-ni="${i}"><span class="ico">${t.ico}</span><span style="flex:1"><span>${t.txt}</span><div class="sub">${esc(sub)}</div></span>${nueva?'<span class="pt"></span>':""}</button><button type="button" class="novX" data-nx="${i}" aria-label="Borrar esta novedad" title="Borrar">✕</button></div>`}).join("")
    :`<div class="empty" style="padding:18px 4px;color:var(--muted)">Todavía no hay novedades${S.novFiltro==="todas"?"":" de este tipo"}. Apenas alguien cargue algo, aparece acá.</div>`;
  sh.querySelector("#novCel").innerHTML=novSwitchHtml();
  sh.querySelectorAll("[data-nf]").forEach(b=>b.onclick=()=>{S.novFiltro=b.dataset.nf;pintarNovSheet()});
  sh.querySelectorAll("[data-ni]").forEach(b=>b.onclick=()=>{const n=G[+b.dataset.ni][0];closeSheet();location.hash=NOV_VISTA[n.tabla]||"portada"});
  sh.querySelectorAll("[data-nx]").forEach(b=>b.onclick=async()=>{const ids=G[+b.dataset.nx].map(x=>x.id);b.disabled=true;
    const {error}=await sb.from("novedades").delete().in("id",ids);
    if(error){b.disabled=false;return toast("No se pudo borrar: "+error.message)}
    S.novs=S.novs.filter(x=>!ids.includes(x.id));pintarNov();pintarNovSheet();toast(ids.length>1?"Novedades borradas":"Novedad borrada")});
  const ac=sh.querySelector("#nov_act");if(ac)ac.onclick=async()=>{await activarAvisos();await estadoAvisos();
    S.novCel=true;await sb.from("novedades_vistas").upsert({user_id:S.uid,hasta:S.novVista,celular:true});pintarNovSheet()};
  const cb=sh.querySelector("#nov_cel");if(cb)cb.onchange=async()=>{S.novCel=cb.checked;
    const {error}=await sb.from("novedades_vistas").upsert({user_id:S.uid,hasta:S.novVista,celular:S.novCel});
    toast(error?"No se pudo guardar":S.novCel?"🔔 Te van a llegar al celular":"Ya no te llegan al celular")}}
async function abrirNov(){
  S.novPrev=S.novVista||"";
  openSheet(`<div id="novSheet" style="display:flex;flex-direction:column;gap:10px">${sheetHead("Novedades")}<div class="chips" id="novChips"></div><div id="novLista"></div><div id="novCel"></div></div>`,
    sh=>{sh.querySelector("[data-close]").onclick=closeSheet;pintarNovSheet()});
  S.novVista=new Date().toISOString();pintarNov();
  sb.from("novedades_vistas").upsert({user_id:S.uid,hasta:S.novVista,celular:S.novCel}).then(()=>{});
  try{await estadoAvisos()}catch(_){}if(novAbierta())pintarNovSheet()}
$("#novBtn").addEventListener("click",abrirNov);

/* ---------- aviso de versión nueva ---------- */
async function revisarVersion(){try{const r=await fetch("version.json?t="+Date.now(),{cache:"no-store"});if(!r.ok)return;const j=await r.json();
  if(j&&j.v&&j.v!==VERSION&&!document.getElementById("nuevaVer")){const d=document.createElement("div");d.id="nuevaVer";
    d.style.cssText="position:fixed;left:50%;transform:translateX(-50%);top:10px;z-index:9999;background:#1d1d1b;color:#fff;border-radius:12px;padding:10px 14px;display:flex;gap:10px;align-items:center;box-shadow:0 6px 20px rgba(0,0,0,.25);max-width:92vw;font-size:14px";
    d.innerHTML=`<span>🔄 Hay una versión nueva de la app</span><button class="btn sm pri" style="white-space:nowrap">Actualizar</button>`;
    d.querySelector("button").onclick=()=>{d.querySelector("button").textContent="Actualizando…";location.replace(location.pathname+"?u="+Date.now()+location.hash)};
    document.body.appendChild(d)}}catch(_){}}
setTimeout(revisarVersion,4000);setInterval(revisarVersion,5*60e3);
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")revisarVersion()});

function copiarYCompartir(){const url=location.origin+location.pathname;if(navigator.share)navigator.share({title:"Sinner Construcciones",url}).catch(()=>{});else copiarTxt(url)}

/* ---------- unidades de negocio ---------- */
function unidadActual(){if(isEnc())return "cons";if(!S.unidad){try{S.unidad=localStorage.getItem("sinner_unidad")||"cons"}catch(_){S.unidad="cons"}}return UNIDADES[S.unidad]?S.unidad:"cons"}
function vPronto(){const [ic,n]=UNIDADES[unidadActual()];const plan=unidadActual()==="inmo"?"emprendimientos, lotes o unidades, compradores y planes de cuotas":"campañas, publicaciones, consultas que llegan y gastos de publicidad por unidad";
  return `<h2>${ic} ${esc(n)}</h2><section class="card"><p style="margin:0">Esta unidad está <b>en preparación</b>. Va a tener: ${plan}.</p>
  <p class="note">Mientras tanto, sus gastos e ingresos se cargan en Caja eligiendo en <b>Obra</b> la opción “${esc(n.replace("Sinner ",""))}” (grupo “Sin obra”), y aparecen en la Vista general.</p>
  <button class="btn pri sm" data-new="mov">+ Cargar gasto o ingreso</button></section>`}
/* ---------- Informes (31/12, pedido de Tami) ----------
   Un informe por día (también por semana y por mes) con lo cobrado, lo que salió, cada caja, cada obra, estadísticas y avisos.
   A las 20:00 la función "avisos" guarda en la tabla informes cómo estaba el día; si después se carga o se corrige algo, el informe lo marca.
   No acusa a nadie: muestra diferencias para revisar, que muchas veces son datos sin cargar. */
const INF_DESDE="2026-11-02",INF_HORA=20,BIT_LIMITE=17;
const infHoraMs=(f,h)=>Date.parse(f+"T"+String(h).padStart(2,"0")+":00:00-03:00");
const esObraReal=id=>!!id&&!id.startsWith("_")&&S.obras.some(o=>o.id===id);
/* cobrado a clientes: cobros de obras, y los que entraron a Empresa como pago (obra a confirmar). No cuentan cambios de dólares, préstamos, ajustes ni lo personal */
const infCobro=m=>m.tipo==="ingreso"&&(esObraReal(m.obra)||(m.obra==="_empresa"&&/^pago (recibido|de cliente)/i.test(m.categoria||"")));
/* salió de las cajas: gastos y pagos de tarjeta. No cuentan pases, compras con tarjeta (salen cuando se paga), préstamos que se devuelven ni lo personal de Federico */
const infSale=m=>(m.tipo==="pagoTarjeta"||m.tipo==="egreso"&&m.pago!=="tarjeta")&&m.obra!=="_federico"&&!/pr[eé]stamo/i.test(m.categoria||"");
const infSum=(L,f)=>L.reduce((a,m)=>f(m)?a+valorPesos(m):a,0);
const infEntre=(a,b)=>S.movs.filter(m=>(m.fecha||"")>=a&&m.fecha<=b);
/* las cuentas de las obras como estaban al cierre de ese día */
function conHasta(f,fn){const g=[S.movs,S.jorn,S.bit,S.liqs];
  try{S.movs=g[0].filter(m=>(m.fecha||"")<=f);S.jorn=g[1].filter(j=>(j.fecha||"")<=f);S.bit=g[2].filter(b=>(b.fecha||"")<=f);S.liqs=g[3].filter(l=>(l.desde||"")<=f);return fn()}
  finally{[S.movs,S.jorn,S.bit,S.liqs]=g}}
const infLunes=f=>addDias(iniSemana(finSemana(dt(f).getDay()===0?addDias(f,-1):f)),1);
function infRango(t,f){if(t==="semana"){const a=infLunes(f);return [a,addDias(a,6)]}
  if(t==="mes"){const d=dt(f.slice(0,7)+"-01");d.setMonth(d.getMonth()+1);d.setDate(0);return [f.slice(0,7)+"-01",iso(d)]}
  return [f,f]}
const infTitulo=(t,a,b)=>t==="mes"?mlabel(a.slice(0,7)).replace(/^./,x=>x.toUpperCase()):t==="semana"?`Semana del ${fdate(a).slice(0,5)} al ${fdate(b).slice(0,5)}`:dlabel(a);
function infLista(t){const h=hoy(),L=[];let f=t==="dia"&&new Date().getHours()<INF_HORA?addDias(h,-1):h;
  while(f>=INF_DESDE&&L.length<(t==="dia"?45:26)){const [a,b]=infRango(t,f);L.push([a,b]);f=addDias(a,-1)}
  return L}
const infMill=n=>(n/1e6).toLocaleString("es-AR",{minimumFractionDigits:1,maximumFractionDigits:1});
/* en qué rubro cae cada gasto del informe */
function infRubro(m){const c=m.categoria||"",d=m.detalle||"";
  if(m.terc||/mano de obra|^pagos$/i.test(c)||/\bkele\b|nico(l[aá]s)? chino|pago (a )?chino/i.test(d))return "Tercerizados y máquinas";
  if(vehDeMov(m)||/veh[ií]culo|combustible|gasoil|nafta|peaje|vi[aá]tico/i.test(c))return "Vehículos y combustible";
  if(/^sueldos|adelanto|jornales de la semana/i.test(c))return "Sueldos y jornales";
  if(/^materiales$|ferreter/i.test(c))return "Materiales";
  if(/comida|alojamiento|vivienda|empleados/i.test(c))return "Comida y alojamiento";
  if(m.obra==="_oficina"||/oficina|alquiler|librer|impuesto|^servicios$|gastos de empresa/i.test(c))return "Oficina e impuestos";
  return "Otros"}
/* cada rubro del período contra lo habitual: el mes contra el mes anterior; el día y la semana, los últimos 7 días contra el promedio de las 4 semanas de antes */
function infRubros(t,a,b){const mes=t==="mes",a1=mes?a:addDias(b,-6),p2=addDias(a1,-1),p1=mes?p2.slice(0,7)+"-01":addDias(a1,-28),div=mes?1:4,R={};
  const add=(L,i,q)=>L.filter(infSale).forEach(m=>{const k=infRubro(m),x=R[k]||(R[k]={k,v:[0,0],max:null}),v=valorPesos(m);x.v[i]+=v/q;if(!i&&(!x.max||v>valorPesos(x.max)))x.max=m});
  add(infEntre(a1,b),0,1);add(infEntre(p1,p2),1,div);
  return Object.values(R).sort((x,y)=>y.v[0]-x.v[0])}
/* días que se pagaron en la planilla contra jornales cargados, semanas ya terminadas */
function infDias(b){const sem={};
  for(const l of [...(S.liqsPend||[]),...S.liqs]){if(!l.desde||!l.hasta||l.hasta>b)continue;const k=infLunes(l.desde);if(dt(l.desde).getDay()===6)continue;
    const n=(l.filas||[]).filter(f=>f.tipo!=="fijo").reduce((s,f)=>s+(+f.dias||0),0);if(n)sem[k]=Math.max(sem[k]||0,n)}
  return Object.keys(sem).sort().slice(-5).map(k=>({k,pag:sem[k],car:S.jorn.filter(j=>j.fecha>=k&&j.fecha<=addDias(k,6)).reduce((s,j)=>s+(+j.cantidad||0),0)}))}
function infAvisos(t,a,b){const A=[],mes=t==="mes",a1=mes?a:addDias(b,-6),L=infEntre(a1,b),en=infSum(L,infCobro),sa=infSum(L,infSale),per=mes?"En el mes":"En los últimos 7 días";
  if(sa>en&&sa-en>=500000)A.push(["bad","Está saliendo más de lo que entra",`${per} salieron ${fmt(sa)} y se cobraron ${fmt(en)}: ${fmt(sa-en)} de diferencia.`]);
  for(const r of infRubros(t,a,b).filter(r=>r.v[0]-r.v[1]>=1000000&&r.v[0]>r.v[1]*1.5).slice(0,3))
    A.push(["warn","Gasto más alto que lo habitual: "+r.k,`${fmt(r.v[0])} contra ${fmt(r.v[1])} ${mes?"el mes anterior":"por semana antes"}. Lo más grande: ${r.max.detalle||r.max.categoria||"sin detalle"} (${fmt(valorPesos(r.max))}).`]);
  const V={};for(const m of infEntre(addDias(b,-41),b)){if(m.tipo!=="egreso"||!/arreglo|repuesto|reparaci|mantenim|taller|neum[aá]tico/i.test((m.detalle||"")+" "+(/mantenim/i.test(m.categoria||"")?m.categoria:"")))continue;const v=vehDeMov(m);if(v)(V[v]=V[v]||[]).push(m)}
  for(const [v,M] of Object.entries(V)){const s=infSum(M,()=>true),nv=vehs().find(x=>x.id===v);if(M.length>=2&&s>=1500000&&M.some(m=>m.fecha>=a1))A.push(["warn","Muchos arreglos: "+(nv?nv.nombre:"vehículo"),`${M.length} arreglos y repuestos en 6 semanas: ${fmt(s)}.`])}
  for(const c of CAJAS){const x=saldos(c,b);if(x.ars<-1||x.usd<-0.5)A.push(["warn",`La caja ${c} quedó en negativo`,`Cerró en ${x.ars<-1?pesosSg(x.ars):pesosSgU(x.usd)}. Puede faltar cargar un ingreso o un pase.`])}
  const neg=conHasta(b,()=>obrasActivas().map(o=>({o,r:resObra(o.id)})).filter(x=>x.r.gastos+x.r.costoJ-x.r.cobros>=100000));
  if(neg.length)A.push(["warn","Obras con más gastos que cobros",neg.map(x=>`${x.o.nombre}: ${x.r.cobros?"cobrado "+fmt(x.r.cobros):"sin cobros cargados"}, gastado ${fmt(x.r.gastos+x.r.costoJ)}`).join(". ")+"."]);
  if(t==="dia"){const enc=obrasActivas().filter(o=>o.estado==="En curso"&&!diaLibre(o.id,b)&&!(o.fechaInicio&&o.fechaInicio>b)),sin=enc.filter(o=>!bitEn(o.id,b)),tar=enc.filter(o=>infTarde(bitEn(o.id,b),b));
    if(sin.length)A.push(["mut","Sin bitácora",sin.map(o=>o.nombre).join(", ")+"."]);
    if(tar.length)A.push(["mut",`Bitácora cargada después de las ${BIT_LIMITE}:00`,tar.map(o=>o.nombre).join(", ")+"."]);
    if(dt(b).getDay()!==0&&!S.jorn.some(j=>j.fecha===b))A.push(["mut","Sin jornales","No hay jornales cargados en ninguna obra."])}
  const rev=infEntre(a,b).filter(m=>m.tipo!=="pase"&&(/revisar|diferencia de caja|ajuste de caja/i.test(m.categoria||"")||/a confirmar/i.test(m.detalle||"")));
  if(rev.length)A.push(["mut","Para revisar",rev.slice(0,5).map(m=>`${m.detalle||m.categoria} (${esUsd(m)?fmtU(m.usd):fmt(m.monto)})`).join(". ")+(rev.length>5?` y ${rev.length-5} más`:"")+"."]);
  return A}
const infTarde=(b,f)=>!!b&&!bitVarios(b)&&b.fecha===f&&+b.creado>infHoraMs(f,BIT_LIMITE);
/* qué cambió desde que se guardó a las 20:00 */
function infCambios(f){const g=(S.infs||[]).find(x=>x.id===f);if(!g)return null;const M=S.movs.filter(m=>m.fecha===f),V=g.movs||{},huella=m=>[m.tipo,+m.monto||0,+m.usd||0,m.caja||"",m.obra||""].join("|");
  return {g,nue:M.filter(m=>!(m.id in V)).length,cam:M.filter(m=>m.id in V&&V[m.id]!==huella(m)).length,bor:Object.keys(V).filter(id=>!M.some(m=>m.id===id)).length,
    bit:S.bit.filter(b=>bitT(b,f)&&!(g.bit||[]).includes(b.id)).length,jor:S.jorn.filter(j=>j.fecha===f&&!(g.jor||[]).includes(j.id)).length}}
/* gráficos */
const infW=(n,mx)=>mx>0&&n>0?Math.max(.6,n/mx*70):0;
const infBar=(n,mx,txt,cls)=>`<div class="infR"><i class="${cls}" style="width:${infW(n,mx)}%"></i><b>${txt}</b></div>`;
const infLeg=(a,b)=>`<div class="infLeg"><span><i class="ent"></i>${a}</span><span><i class="sal"></i>${b}</span></div>`;
function infPares(L,f){const mx=Math.max(1,...L.flatMap(x=>[x[1],x[2]]));return L.map(([l,p,q])=>`<div class="infP"><div class="l">${esc(l)}</div>${infBar(p,mx,f(p),"ent")}${infBar(q,mx,f(q),"sal")}</div>`).join("")}
function infCols(D){const W=360,x0=28,by=140,ph=124,s=(W-x0)/D.length,top=Math.max(1e6,...D.flatMap(d=>[d.en,d.sa])),p=10**Math.floor(Math.log10(top/4)),paso=[1,2,2.5,5,10].map(k=>k*p).find(k=>k*4>=top),mx=paso*4;
  const col=(x,v,c)=>{const h=v/mx*ph,r=Math.min(3,h);return h<.5?"":`<path class="${c}" d="M${x} ${by}v${-(h-r)}q0 ${-r} ${r} ${-r}h${8-2*r}q${r} 0 ${r} ${r}v${h-r}z"/>`};
  return `<svg class="infSvg" viewBox="0 0 ${W} 160" role="img" aria-label="Cobrado y salido por día, en millones de pesos">${[0,1,2,3,4].map(i=>{const y=by-i*ph/4;return `<path class="gr" d="M${x0} ${y}H${W}"/><text x="${x0-5}" y="${y+4}" text-anchor="end">${(i*paso/1e6).toLocaleString("es-AR")}</text>`}).join("")}
  ${D.map((d,i)=>{const x=x0+i*s+(s-18)/2;return `<g><title>${esc(dlabel(d.f))}: cobrado ${fmt(d.en)}, salió ${fmt(d.sa)}</title><rect x="${x0+i*s}" y="10" width="${s}" height="150" fill="transparent"/>${col(x,d.en,"ent")}${col(x+10,d.sa,"sal")}<text x="${x+9}" y="${by+15}" text-anchor="middle">${+d.f.slice(8)}</text></g>`}).join("")}</svg>`}
function vInformes(){const t=S.filt.infT||"dia",seg=`<div class="seg">${[["dia","Por día"],["semana","Por semana"],["mes","Por mes"]].map(([k,n])=>`<button type="button" data-inft="${k}" aria-pressed="${t===k}">${n}</button>`).join("")}</div>`;
  if(S.infF)return infDetalle(t,...infRango(t,S.infF));
  return `<h2>📊 Informes</h2><p class="note" style="margin:0">El de cada día se guarda solo a las ${INF_HORA}:00. Lo que se cargue más tarde se suma y queda marcado.</p>${seg}
  <div class="list">${infLista(t).map(([a,b])=>{const L=infEntre(a,b),c=t==="dia"?infCambios(a):null,n=c?c.nue+c.cam+c.bor+c.bit+c.jor:0;
    return `<button type="button" class="item" data-inf="${a}"><span class="t">${esc(infTitulo(t,a,b))}</span><span class="s">Cobrado ${fmt(infSum(L,infCobro))} · Salió ${fmt(infSum(L,infSale))}${n?`<br>${n} cambio${n===1?"":"s"} después de las ${INF_HORA}:00`:""}</span><span class="m" aria-hidden="true">›</span></button>`}).join("")}</div>`}
function infDetalle(t,a,b){const dia=t==="dia",L=infEntre(a,b),cob=infSum(L,infCobro),sal=infSum(L,infSale),cam=L.filter(m=>m.tipo==="cambio"),per=L.filter(m=>m.tipo==="egreso"&&m.pago!=="tarjeta"&&m.obra==="_federico"),pre=L.filter(m=>m.tipo==="egreso"&&/pr[eé]stamo/i.test(m.categoria||"")),h=hoy(),hasta=b>h?h:b;
  const cu=dia?infCambios(a):null,nc=cu?[[cu.nue,"movimiento nuevo","movimientos nuevos"],[cu.cam,"movimiento corregido","movimientos corregidos"],[cu.bor,"movimiento borrado o pasado a otro día","movimientos borrados o pasados a otro día"],[cu.bit,"bitácora","bitácoras"],[cu.jor,"carga de jornales","cargas de jornales"]].filter(x=>x[0]).map(x=>x[0]+" "+x[x[0]===1?1:2]):[];
  const G=L.filter(infSale).sort((x,y)=>valorPesos(y)-valorPesos(x)),top=G.slice(0,8),resto=G.slice(8),mxG=G.length?Math.max(valorPesos(G[0]),infSum(resto,()=>true)):1;
  const D=Array.from({length:14},(_,i)=>{const f=addDias(hasta,i-13),M=infEntre(f,f);return {f,en:infSum(M,infCobro),sa:infSum(M,infSale)}});
  const W=Array.from({length:7},(_,i)=>{const z=addDias(hasta,-7*(6-i)),y=addDias(z,-6),M=infEntre(y,z);return [`${fdate(y).slice(0,5)} al ${fdate(z).slice(0,5)}`,infSum(M,infCobro),infSum(M,infSale)]});
  const DP=infDias(hasta),AV=infAvisos(t,a,hasta),R=infRubros(t,a,hasta);
  const obras=conHasta(hasta,()=>S.obras.filter(o=>o.estado!=="Terminada"||L.some(m=>m.obra===o.id)).map(o=>{const r=resObra(o.id);return {o,r,sd:saldoObra(o,r),g:r.gastos+r.costoJ}})).sort((x,y)=>Math.max(y.g,y.r.cobros)-Math.max(x.g,x.r.cobros));
  const obraH=({o,r,sd,g})=>{const M=L.filter(m=>m.obra===o.id),gh=infSum(M,infSale),ch=infSum(M,infCobro),J=S.jorn.filter(j=>j.obra===o.id&&j.fecha>=a&&j.fecha<=b).reduce((s,j)=>s+(+j.cantidad||0),0),bi=dia?bitEn(o.id,a):null,mx=Math.max(1,r.cobros,g),av=o.avanceHecho,libre=dia&&diaLibre(o.id,a);
    const pill=!dia?pillObra(o):bi?pillTrab(bitT(bi,a)):o.estado!=="En curso"?pillObra(o):`<span class="pill ${libre?"p-mut":"p-warn"}">${libre?"Día libre":"Sin bitácora"}</span>`;
    return `<section class="card infO"><div class="row between" style="flex-wrap:nowrap"><h3>${esc(o.nombre)}</h3>${pill}</div>
      <p class="note">${[gh?"Gastos "+fmt(gh):"",ch?"cobros "+fmt(ch):"",J?`${fmtN(J)} jornal${J===1?"":"es"}`:""].filter(Boolean).join(", ")||"Sin movimientos ni jornales"}.${infTarde(bi,a)?` Bitácora cargada después de las ${BIT_LIMITE}:00.`:""}</p>
      ${bi&&bi.detalle?`<p class="infB">${esc(bi.detalle.length>220?bi.detalle.slice(0,220)+"…":bi.detalle)}</p>`:""}
      <div class="infP">${infBar(r.cobros,mx,fmt(r.cobros),"ent")}${infBar(g,mx,fmt(g),"sal")}</div>
      <div class="row between" style="gap:8px"><span class="note">${sd&&sd.c?`Cobrado ${sd.pct} % del contrato`:"Falta cargar el contrato"} · ${av?`hecho ${av.pct} % (${esc(fdate(av.fecha).slice(0,5))})`:"% hecho sin cargar"}</span><button type="button" class="btn sm" data-infav="${esc(o.id)}">% hecho</button></div></section>`};
  return `<div class="row between"><button type="button" class="btn sm" data-infv>‹ Todos los informes</button><button type="button" class="btn sm" data-infp>🖨️ Imprimir</button></div>
  <section class="cjHero"><div class="cjTop">Informe ${dia?"del día":t==="semana"?"de la semana":"del mes"}</div><h2 style="color:#fff">${esc(infTitulo(t,a,b))}</h2>
    <div class="infTot"><div><small>Cobrado a clientes</small><b>${fmt(cob)}</b></div><div><small>Salió de las cajas</small><b>${fmt(sal)}</b></div></div>
    ${cam.length?`<small>Además se cambiaron ${fmtU(cam.reduce((s,m)=>s+(+m.usd||0),0))} por ${fmt(cam.reduce((s,m)=>s+(+m.monto||0),0))}. Es plata propia, no cuenta como ingreso.</small>`:""}
    ${per.length||pre.length?`<small>No están sumados: ${[per.length?"personal de Federico "+fmt(infSum(per,()=>true)):"",pre.length?"préstamos devueltos "+fmt(infSum(pre,()=>true)):""].filter(Boolean).join(" y ")}.</small>`:""}</section>
  ${dia&&!cu&&a===h?`<div class="banner">El día todavía no cerró. Se guarda a las ${INF_HORA}:00.</div>`:nc.length?`<div class="banner">Después de las ${INF_HORA}:00 cambió: ${nc.join(", ")}. A esa hora iba: cobrado ${fmt(cu.g.cobrado)}, salió ${fmt(cu.g.salio)}.</div>`:""}
  <h3>Avisos</h3>${AV.map(([k,x,s])=>`<div class="infA ${k}"><b>${esc(x)}</b><p>${esc(s)}</p></div>`).join("")||`<div class="infA mut"><b>Sin avisos</b><p>Nada fuera de lo habitual con lo cargado.</p></div>`}
  <section class="card infC"><h3>Cobrado y salido, ${t==="dia"?"":"últimos "}14 días${t==="dia"?" hasta hoy".replace("hoy",fdate(hasta).slice(0,5)):""}</h3>${infLeg("Cobrado a clientes","Salió de las cajas")}${infCols(D)}<p class="note">Millones de pesos.</p></section>
  <section class="card infC"><h3>En qué se fue la plata</h3>${top.map(m=>`<div class="infP"><div class="l">${esc(m.detalle||m.categoria||"Sin detalle")} <span class="note">${esc(obraNombre(m.obra))} · ${esc(m.caja)}</span></div>${infBar(valorPesos(m),mxG,fmt(valorPesos(m)),"sal")}</div>`).join("")}${resto.length?`<div class="infP"><div class="l">${resto.length>1?"Otros "+resto.length+" gastos":"Otro gasto"}</div>${infBar(infSum(resto,()=>true),mxG,fmt(infSum(resto,()=>true)),"sal")}</div>`:""}${G.length?"":`<div class="empty">No salió plata.</div>`}</section>
  <section class="card infC"><h3>Cómo cerró cada caja</h3><div class="tbl infT"><table><thead><tr><th>Caja</th><th>Entró</th><th>Salió</th><th>Quedó</th></tr></thead><tbody>${CAJAS.map(c=>{const {ent,sal:sa}=flujoCaja(L,c),x=saldos(c,hasta);return `<tr><td>${esc(c)}</td><td>${ent?fmtN(Math.round(ent)):"–"}</td><td>${sa?fmtN(Math.round(sa)):"–"}</td><td class="${x.ars<-1?"num neg":""}" style="font-size:14px">${(Math.round(x.ars)<0?"− ":"")+fmtN(Math.abs(Math.round(x.ars)))}${x.usd?`<br><span class="note">${pesosSgU(x.usd)}</span>`:""}</td></tr>`}).join("")}</tbody></table></div><p class="note">En pesos, con pases, cambios de dólares y gastos personales incluidos.</p></section>
  <h3>Obras</h3>${infLeg("Cobrado","Gastado con mano de obra")}<p class="note" style="margin:0">Las barras son desde el inicio de cada obra.</p>${obras.map(obraH).join("")}
  <h3>Estadísticas</h3>
  <section class="card infC"><h3>De a 7 días</h3>${infLeg("Cobrado a clientes","Salió de las cajas")}${infPares(W,infMill)}<p class="note">Millones de pesos. En ${W.filter(w=>w[2]>w[1]).length} de 7 salió más de lo que se cobró.</p></section>
  ${R.length?`<section class="card infC"><h3>Cada rubro contra lo habitual</h3>${infLeg(t==="mes"?"Este mes":"Últimos 7 días",t==="mes"?"Mes anterior":"Promedio semanal anterior")}${infPares(R.map(r=>[r.k,...r.v]),infMill)}<p class="note">Millones de pesos.</p></section>`:""}
  ${DP.length?`<section class="card infC"><h3>Días pagados contra jornales cargados</h3>${infLeg("Días pagados en la planilla","Jornales cargados en obras")}${infPares(DP.map(x=>["Semana del "+fdate(x.k).slice(0,5),x.pag,x.car]),fmtN)}<p class="note">Una diferencia puede ser un jornal sin cargar o un día que se paga doble.</p></section>`:""}`}
function bindInformes(V){V.querySelectorAll("[data-inft]").forEach(b=>b.onclick=()=>{S.filt.infT=b.dataset.inft;render()});
  const ir=f=>{S.infF=f;render();$("main").scrollTop=0};
  V.querySelectorAll("[data-inf]").forEach(b=>b.onclick=()=>ir(b.dataset.inf));
  const v=V.querySelector("[data-infv]");if(v)v.onclick=()=>ir(null);
  const p=V.querySelector("[data-infp]");if(p)p.onclick=()=>window.print();
  V.querySelectorAll("[data-infav]").forEach(b=>b.onclick=()=>{const o=S.obras.find(x=>x.id===b.dataset.infav);if(!o)return;const x=o.avanceHecho||{};
    openSheet(`<form id="fav" style="display:flex;flex-direction:column;gap:12px">${sheetHead("% hecho de la obra")}<p class="note" style="margin:0">${esc(o.nombre)}. Cuánto de la obra está terminado según la última medición o checklist.</p>
      <div class="two"><label class="f">% hecho<input id="av_p" inputmode="decimal" value="${esc(x.pct??"")}" required></label><label class="f">Medido el<input id="av_f" type="date" value="${esc(x.fecha||hoy())}" required></label></div><button class="btn pri">Guardar</button></form>`,sh=>{
      sh.querySelector("[data-close]").onclick=closeSheet;
      $("#fav").onsubmit=async e=>{e.preventDefault();const n=num($("#av_p").value);if($("#av_p").value.trim()===""||n<0||n>100)return toast("Poné un número de 0 a 100");
        const {id,_por,...r}=S.obras.find(y=>y.id===o.id);if(await save("obras",id,{...r,avanceHecho:{pct:n,fecha:$("#av_f").value}})){closeSheet();toast("Guardado")}}})})}
/* tocar Informes en el menú vuelve siempre a la lista */
addEventListener("hashchange",()=>{if(location.hash!=="#informes")S.infF=null});

function vGeneral(){
  if(isEnc())return `<div class="empty">Solo administración.</div>`;
  const mes=S.filt.genmes||hoy().slice(0,7);const meses=[...new Set([hoy().slice(0,7),...S.movs.map(m=>(m.fecha||"").slice(0,7)).filter(Boolean)])].sort().reverse().slice(0,18);
  const M=S.movs.filter(m=>(m.fecha||"").startsWith(mes)&&(m.tipo==="ingreso"||m.tipo==="egreso")&&m.pago!=="tarjeta"&&m.obra!=="_federico");
  const T={};for(const k in UNIDADES)T[k]={i:0,e:0};for(const m of M){const u=unidadDe(m);T[u][m.tipo==="ingreso"?"i":"e"]+=valorPesos(m)}
  const ms=balanceMS(mes);let ti=0,te=0;
  return `<div class="row between"><h2>📊 Vista general</h2><select id="gen_mes" style="width:auto">${meses.map(x=>`<option value="${x}" ${x===mes?"selected":""}>${esc(mlabel(x))}</option>`).join("")}</select></div>
  <p class="note" style="margin:0">Ingresos y gastos cargados en las cajas, por unidad de negocio. No incluye pases entre cajas, cambios de dólares ni gastos personales de Federico.</p>
  ${Object.entries(UNIDADES).map(([k,[ic,n]])=>{const r=T[k];ti+=r.i;te+=r.e;return `<section class="card" style="display:flex;flex-direction:column;gap:6px"><b>${ic} ${esc(n)}</b>
    <div class="grid"><div><div class="note" style="margin:0">Ingresos</div><b class="pos">${fmt(r.i)}</b></div><div><div class="note" style="margin:0">Gastos</div><b class="neg">${fmt(r.e)}</b></div><div><div class="note" style="margin:0">Resultado</div><b class="${r.i-r.e<0?"neg":"pos"}">${fmt(r.i-r.e)}</b></div></div>
    ${k==="suelo"&&ms.n?`<div class="note" style="margin:0">Presupuestos del mes: ${ms.n} · aprobados ${ms.ap} (${ms.pct}%) · margen Sinner ${fmt(ms.margen)}</div>`:""}</section>`}).join("")}
  <section class="card" style="border-color:var(--gold)"><div class="grid"><div><div class="note" style="margin:0">Total ingresos</div><b class="pos">${fmt(ti)}</b></div><div><div class="note" style="margin:0">Total gastos</div><b class="neg">${fmt(te)}</b></div><div><div class="note" style="margin:0">Resultado total</div><b class="${ti-te<0?"neg":"pos"}">${fmt(ti-te)}</b></div></div></section>`}

/* ---------- Movimiento de Suelo ---------- */
function calcMS(p){const base=+p.precioDueno||0;const com=p.comTipo==="monto"?(+p.comision||0):Math.round(base*(+p.comision||0)/100);const neto=base+com;const iva=Math.round(neto*(+p.iva||0)/100);return {base,com,neto,iva,total:neto+iva,pct:base?Math.round(com/base*1000)/10:0}}
function balanceMS(mes){const L=(S.presMS||[]).filter(p=>(p.fecha||"").startsWith(mes));const A=L.filter(p=>p.estado==="aprobado");
  return {n:L.length,ap:A.length,esp:L.filter(p=>p.estado!=="aprobado"&&p.estado!=="rechazado").length,rech:L.filter(p=>p.estado==="rechazado").length,pct:L.length?Math.round(A.length/L.length*100):0,
    vendido:A.reduce((a,p)=>a+calcMS(p).neto,0),margen:A.reduce((a,p)=>a+calcMS(p).com,0),base:A.reduce((a,p)=>a+calcMS(p).base,0)}}
function cobradoMS(p){return S.movs.filter(m=>m.presMS===p.id&&m.tipo==="ingreso").reduce((a,m)=>a+valorPesos(m),0)}
function pagadoMS(p){return S.movs.filter(m=>m.presMS===p.id&&m.tipo==="egreso").reduce((a,m)=>a+valorPesos(m),0)}
function vMS(){
  const mes=S.filt.msmes||hoy().slice(0,7),est=S.filt.msest||"",b=balanceMS(mes);
  const meses=[...new Set([hoy().slice(0,7),...(S.presMS||[]).map(p=>(p.fecha||"").slice(0,7))])].sort().reverse();
  let L=[...(S.presMS||[])].sort((a,b2)=>(b2.numero||0)-(a.numero||0));if(est)L=L.filter(p=>(p.estado||"espera")===est);
  return `<div class="row between"><h2>🚜 Movimiento de Suelo</h2><div class="row" style="gap:6px"><button class="btn sm" data-go="posibles" id="ms_pos">🌱 Posibles clientes</button><button class="btn sm" id="ms_cfg">Ajustes</button><button class="btn pri sm" id="ms_new">+ Presupuesto</button></div></div>
  <label class="f" style="max-width:240px">Balance del mes<select id="ms_mes">${meses.map(x=>`<option value="${x}" ${x===mes?"selected":""}>${esc(mlabel(x))}</option>`).join("")}</select></label>
  <div class="grid">
    <section class="card stat" style="margin:0"><div class="lbl">Presupuestos</div><div class="num">${b.n}</div><div class="note" style="margin:0">${b.ap} aprobados · ${b.esp} esperando · ${b.rech} no</div></section>
    <section class="card stat" style="margin:0"><div class="lbl">Aprobados</div><div class="num pos">${b.pct}%</div><div class="note" style="margin:0">${b.ap} de ${b.n}</div></section>
    <section class="card stat" style="margin:0"><div class="lbl">Vendido (aprobados, sin IVA)</div><div class="num">${fmt(b.vendido)}</div></section>
    <section class="card stat" style="margin:0"><div class="lbl">Margen Sinner</div><div class="num pos">${fmt(b.margen)}</div><div class="note" style="margin:0">${b.base?Math.round(b.margen/b.base*1000)/10+"% sobre el precio de los dueños":""}</div></section></div>
  <div class="chips">${[["","Todos"],...EST_MS.map(x=>[x[0],x[1]])].map(([k,l])=>`<button class="chip" aria-pressed="${est===k}" data-msest="${k}">${l}</button>`).join("")}</div>
  <div class="list">${L.map(p=>{const c=calcMS(p);const ap=p.estado==="aprobado";const cob=ap?cobradoMS(p):0,pag=ap?pagadoMS(p):0;
    return `<div class="item" style="cursor:default;display:block"><div class="row between" style="gap:8px;align-items:flex-start"><span><span class="t">N° ${esc(String(p.numero||""))} · ${esc(p.trabajo||"")}</span><br><span class="s">${esc(fdate(p.fecha))} · ${esc(p.cliente||"")} · máquinas de ${esc(p.dueno||"")}${(p.archivos||[]).length?" · 📎 "+p.archivos.length:""}</span></span>
      <span style="text-align:right"><b>${fmt(c.total)}</b><br>${pillMS(p.estado)}</span></div>
      <div class="note" style="margin:4px 0 0">Dueño ${fmt(c.base)} + comisión ${fmt(c.com)} (${c.pct}%) = ${fmt(c.neto)}${c.iva?` + IVA ${fmt(c.iva)}`:""}</div>
      ${ap?`<div class="note" style="margin:2px 0 0">Cobrado ${fmt(cob)} de ${fmt(c.total)} · Pagado a ${esc(p.dueno)} ${fmt(pag)} de ${fmt(c.base)}</div>`:""}
      <div class="row" style="gap:4px;margin-top:6px;flex-wrap:wrap;justify-content:flex-end"><button class="btn sm" data-msed="${esc(p.id)}">Editar</button><button class="btn sm" data-msprint="${esc(p.id)}">🖨️ / PDF</button><button class="btn sm" data-mswa="${esc(p.id)}">📲</button>
      ${ap?`<button class="btn sm pri" data-mscob="${esc(p.id)}">+ Cobro</button><button class="btn sm" data-mspag="${esc(p.id)}">+ Pago a ${esc(p.dueno)}</button>`:""}</div></div>`}).join("")||`<div class="empty">Todavía no hay presupuestos. Tocá “+ Presupuesto”.</div>`}</div>`}
function vMSD(){const D=duenosMS();
  return `<h2>👷 Dueños de máquinas</h2><p class="note" style="margin:0">Lo que se les debe por los trabajos aprobados (su precio) y lo que ya se les pagó.</p>
  ${D.map(d=>{const A=(S.presMS||[]).filter(p=>p.estado==="aprobado"&&p.dueno===d);const debe=A.reduce((a,p)=>a+calcMS(p).base,0);const pag=A.reduce((a,p)=>a+pagadoMS(p),0);
    return `<section class="card" style="display:flex;flex-direction:column;gap:6px"><b style="font-size:17px">${esc(d)}</b>
      <div class="grid"><div><div class="note" style="margin:0">Trabajos aprobados</div><b>${A.length}</b></div><div><div class="note" style="margin:0">Se le debe (total)</div><b>${fmt(debe)}</b></div><div><div class="note" style="margin:0">Pagado</div><b class="pos">${fmt(pag)}</b></div><div><div class="note" style="margin:0">Saldo a pagarle</div><b class="${debe-pag>0?"neg":""}">${fmt(debe-pag)}</b></div></div>
      ${A.filter(p=>calcMS(p).base-pagadoMS(p)>0).map(p=>`<div class="row between note" style="margin:0"><span>N° ${esc(String(p.numero))} · ${esc(p.trabajo)}</span><span>debe ${fmt(calcMS(p).base-pagadoMS(p))} <button class="btn sm" data-mspag="${esc(p.id)}">Pagar</button></span></div>`).join("")}</section>`}).join("")}`}
function bindMS(V){
  const g=id=>(S.presMS||[]).find(p=>p.id===id);
  const n=V.querySelector("#ms_new");if(n)n.onclick=()=>openPresMS();
  const c=V.querySelector("#ms_cfg");if(c)c.onclick=openCfgMS;
  const m=V.querySelector("#ms_mes");if(m)m.onchange=()=>{S.filt.msmes=m.value;render()};
  V.querySelectorAll("[data-msest]").forEach(b=>b.onclick=()=>{S.filt.msest=b.dataset.msest;render()});
  V.querySelectorAll("[data-msed]").forEach(b=>b.onclick=()=>openPresMS(g(b.dataset.msed)));
  V.querySelectorAll("[data-msprint]").forEach(b=>b.onclick=()=>imprimirHtml(hojaPresMS(g(b.dataset.msprint))));
  V.querySelectorAll("[data-mswa]").forEach(b=>b.onclick=()=>{const p=g(b.dataset.mswa),k=calcMS(p);
    abrirWa(`*Sinner Movimiento de Suelo*\nPresupuesto N° ${p.numero} · ${fdate(p.fecha)}\n\nCliente: ${p.cliente||""}\nTrabajo: ${p.trabajo||""}${p.lugar?"\nLugar: "+p.lugar:""}${p.detalle?"\n"+p.detalle:""}\n\n${k.iva?`Subtotal: ${fmt(k.neto)}\nIVA ${String(p.iva).replace(".",",")}%: ${fmt(k.iva)}\n`:""}*Total: ${fmt(k.total)}*${k.iva?"":" (sin IVA)"}\n\nQuedamos a disposición.`,"")});
  V.querySelectorAll("[data-mscob]").forEach(b=>b.onclick=()=>{const p=g(b.dataset.mscob),k=calcMS(p);openMov(null,{tipo:"ingreso",obra:"_suelo",categoria:"Cobro de trabajo",monto:Math.max(0,k.total-cobradoMS(p)),detalle:`Cobro presupuesto N° ${p.numero}: ${p.trabajo} – ${p.cliente}`,presMS:p.id})});
  V.querySelectorAll("[data-mspag]").forEach(b=>b.onclick=()=>{const p=g(b.dataset.mspag),k=calcMS(p);openMov(null,{tipo:"egreso",obra:"_suelo",categoria:"Pago a dueño de máquinas",monto:Math.max(0,k.base-pagadoMS(p)),detalle:`Pago a ${p.dueno} · presupuesto N° ${p.numero}: ${p.trabajo}`,presMS:p.id,dueno:p.dueno})});
}
function openPresMS(p){const e=!!p;const next=(S.presMS||[]).reduce((a,x)=>Math.max(a,+x.numero||0),0)+1;
  p=p||{fecha:hoy(),numero:next,dueno:duenosMS()[0],comTipo:"pct",comision:S.cfg.msComision!=null?S.cfg.msComision:15,iva:0,estado:"espera"};
  openSheet(`<form id="fms" style="display:flex;flex-direction:column;gap:12px">${sheetHead((e?"Presupuesto":"Nuevo presupuesto")+" N° "+p.numero+" · Movimiento de Suelo")}
    <div class="two"><label class="f">Cliente<input id="ms_cli" value="${esc(p.cliente||"")}" required placeholder="Nombre o empresa"></label><label class="f">Fecha<input type="date" id="ms_f" value="${esc(p.fecha)}"></label></div>
    <label class="f">Trabajo<input id="ms_tr" value="${esc(p.trabajo||"")}" required placeholder="Ej: nivelación de lote, excavación de pileta"></label>
    <div class="two"><label class="f">Lugar<input id="ms_lu" value="${esc(p.lugar||"")}"></label><label class="f">Para<select id="ms_int"><option value="">Cliente externo</option><option value="cons" ${p.interno==="cons"?"selected":""}>Sinner Construcciones (obra propia)</option><option value="inmo" ${p.interno==="inmo"?"selected":""}>Sinner Desarrollo Inmobiliario</option></select></label></div>
    <label class="f">Detalle para el cliente (opcional)<textarea id="ms_det" rows="2">${esc(p.detalle||"")}</textarea></label>
    <div class="card" style="margin:0;display:flex;flex-direction:column;gap:8px">
      <div class="two"><label class="f">Máquinas de<select id="ms_due" data-lista="duenosMaquinas">${[...new Set([...duenosMS(),...(p.dueno?[p.dueno]:[])])].map(d=>`<option ${d===p.dueno?"selected":""}>${esc(d)}</option>`).join("")}${optAdd()}</select></label><label class="f">Precio que da el dueño $<input id="ms_base" inputmode="decimal" value="${p.precioDueno?esc(String(p.precioDueno)):""}" required></label>
      <label class="f">Comisión Sinner<span class="row" style="gap:6px"><select id="ms_ct" style="width:80px"><option value="pct" ${p.comTipo!=="monto"?"selected":""}>%</option><option value="monto" ${p.comTipo==="monto"?"selected":""}>$</option></select><input id="ms_com" inputmode="decimal" value="${esc(String(p.comision??""))}" style="flex:1"></span></label>
      <label class="f">IVA<select id="ms_iva">${IVAS.map(([v,l])=>`<option value="${v}" ${+p.iva===v?"selected":""}>${l}</option>`).join("")}</select></label></div>
      <div id="ms_tot" class="note" style="margin:0"></div></div>
    <div class="f" style="display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:var(--muted)">📎 Archivos (presupuesto del dueño, planos, fotos, PDF…)
      <div id="ms_files" style="display:flex;flex-direction:column;gap:4px;font-weight:400"></div>
      <label class="btn sm" style="cursor:pointer;align-self:flex-start">+ Adjuntar archivos<input type="file" id="ms_fin" multiple style="display:none"></label></div>
    <label class="f">Estado<select id="ms_est">${EST_MS.map(([k,l])=>`<option value="${k}" ${(p.estado||"espera")===k?"selected":""}>${l}</option>`).join("")}</select></label>
    <div class="row between">${e?`<button type="button" class="btn danger" id="ms_del">Borrar</button>`:"<span></span>"}<button class="btn pri" type="submit">Guardar</button></div></form>`,sh=>{
    sh.querySelector("[data-close]").onclick=closeSheet;
    const leer=()=>({precioDueno:num($("#ms_base").value)||0,comTipo:$("#ms_ct").value,comision:num($("#ms_com").value)||0,iva:+$("#ms_iva").value});
    const tot=()=>{const k=calcMS(leer());$("#ms_tot").innerHTML=`Dueño ${fmt(k.base)} + comisión ${fmt(k.com)} = <b>${fmt(k.neto)}</b>${k.iva?` + IVA ${fmt(k.iva)}`:""} → <b style="font-size:16px">Precio al cliente ${fmt(k.total)}</b>`};
    const fa={ya:[...(p.archivos||[])],nuevos:[]};
    const pintarF=()=>{$("#ms_files").innerHTML=[...fa.ya.map((a,i)=>`<div class="row between"><button type="button" class="btn sm" data-fver="${i}" style="text-align:left">📄 ${esc(a.nombre)}</button><button type="button" class="btn sm" data-fq="${i}" aria-label="Quitar">✕</button></div>`),...fa.nuevos.map((f,i)=>`<div class="row between"><span>⏳ ${esc(f.name)} <span class="note">(se sube al guardar)</span></span><button type="button" class="btn sm" data-fqn="${i}" aria-label="Quitar">✕</button></div>`)].join("")||`<span class="note" style="margin:0">Sin archivos</span>`;
      $("#ms_files").querySelectorAll("[data-fver]").forEach(b=>b.onclick=()=>{const a=fa.ya[+b.dataset.fver];abrirFirmado(async()=>(await sb.storage.from("legajos").createSignedUrl(a.path,3600)).data?.signedUrl)});
      $("#ms_files").querySelectorAll("[data-fq]").forEach(b=>b.onclick=()=>{fa.ya.splice(+b.dataset.fq,1);pintarF()});
      $("#ms_files").querySelectorAll("[data-fqn]").forEach(b=>b.onclick=()=>{fa.nuevos.splice(+b.dataset.fqn,1);pintarF()})};
    pintarF();$("#ms_fin").onchange=ev=>{fa.nuevos.push(...ev.target.files);ev.target.value="";pintarF()};
    ["#ms_base","#ms_com"].forEach(x=>$(x).oninput=tot);["#ms_ct","#ms_iva"].forEach(x=>$(x).onchange=tot);tot();
    if(e)$("#ms_del").onclick=async ev=>{const b=ev.target;if(!b.dataset.sure){b.dataset.sure=1;b.textContent="Tocá de nuevo para borrar";return}try{await db.collection("presupuestos").doc(p.id).delete();closeSheet();toast("Borrado")}catch(err){toast(errMsg(err))}};
    $("#fms").onsubmit=async ev=>{ev.preventDefault();const L=leer();if(!L.precioDueno)return toast("Falta el precio del dueño");
      const {id,_por,...prev}=p;const d={...prev,...L,unidad:"suelo",numero:p.numero,fecha:$("#ms_f").value,cliente:$("#ms_cli").value.trim(),trabajo:$("#ms_tr").value.trim(),lugar:$("#ms_lu").value.trim(),interno:$("#ms_int").value,detalle:$("#ms_det").value.trim(),dueno:$("#ms_due").value,estado:$("#ms_est").value,creado:p.creado||Date.now()};
      const k=calcMS(d);d.total=k.total;d.margen=k.com;
      if(fa.nuevos.length)busy("Subiendo archivos…");
      const subidos=[];for(const f of fa.nuevos){const path=`suelo/presupuesto-${d.numero}/${Date.now()}_${f.name.replace(/[^\w.\-]+/g,"_")}`;const {error}=await sb.storage.from("legajos").upload(path,f,{upsert:false});if(error){toast("No se pudo subir "+f.name);continue}subidos.push({path,nombre:f.name,tam:f.size})}
      d.archivos=[...fa.ya,...subidos];
      try{await save("presupuestos",p.id,d);closeSheet();toast(d.estado==="aprobado"?"Guardado · aprobado ✓":"Presupuesto guardado")}catch(err){toast(errMsg(err))}};
  })}
function openCfgMS(){openSheet(`<form id="fmc" style="display:flex;flex-direction:column;gap:12px">${sheetHead("Ajustes · Movimiento de Suelo")}
  <label class="f">Comisión de Sinner por defecto (%)<input id="mc_com" inputmode="decimal" value="${esc(String(S.cfg.msComision!=null?S.cfg.msComision:15))}"></label>
  <label class="f">Dueños de máquinas (separados por coma)<input id="mc_due" value="${esc(duenosMS().join(", "))}"></label>
  <button class="btn pri" type="submit">Guardar</button></form>`,sh=>{sh.querySelector("[data-close]").onclick=closeSheet;
  $("#fmc").onsubmit=async ev=>{ev.preventDefault();const {id:_i,_por:_p,...resto}=S.cfg;try{await db.doc("config/general").set({...resto,msComision:num($("#mc_com").value)||0,duenosMaquinas:$("#mc_due").value.split(",").map(x=>x.trim()).filter(Boolean)});closeSheet();toast("Guardado")}catch(e){toast(errMsg(e))}}})}
function hojaPresMS(p){const k=calcMS(p),logo=(document.querySelector("img.logo")||{}).src||"";const td="padding:8px 10px;border-bottom:1px solid #ddd";
  return `<div style="font:13px/1.45 system-ui,sans-serif;color:#111;max-width:720px;margin:0 auto">
  <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid #111;padding-bottom:10px;margin-bottom:14px">${logo?`<img src="${logo}" style="height:50px">`:`<b>SINNER</b>`}<div style="text-align:right"><div style="font-size:18px;font-weight:700">Sinner Movimiento de Suelo</div><div>Presupuesto N° ${esc(String(p.numero))} · ${esc(fdate(p.fecha))}</div></div></div>
  <p><b>Cliente:</b> ${esc(p.cliente||"")}${p.lugar?`<br><b>Lugar:</b> ${esc(p.lugar)}`:""}</p>
  <table style="width:100%;border-collapse:collapse;margin:10px 0"><tr style="background:#f2f2f2"><th style="${td};text-align:left">Trabajo</th><th style="${td};text-align:right">Importe</th></tr>
  <tr><td style="${td}">${esc(p.trabajo||"")}${p.detalle?`<div style="color:#555;margin-top:4px;white-space:pre-wrap">${esc(p.detalle)}</div>`:""}</td><td style="${td};text-align:right;white-space:nowrap">${fmt(k.neto)}</td></tr>
  ${k.iva?`<tr><td style="${td};text-align:right">IVA ${esc(String(p.iva).replace(".",","))}%</td><td style="${td};text-align:right">${fmt(k.iva)}</td></tr>`:""}
  <tr><td style="${td};text-align:right;font-weight:700">Total${k.iva?"":" (sin IVA)"}</td><td style="${td};text-align:right;font-weight:700;font-size:16px">${fmt(k.total)}</td></tr></table>
  <p style="color:#555;font-size:12px">Presupuesto válido por 15 días. Sinner Construcciones · info@sinnerconstrucciones.com</p></div>`}


/* ---------- stock de materiales ---------- */
const UNI_STK=["bolsas","unidades","barras","m³","m²","metros","kg","litros","rollos","paquetes","placas","latas"];
const OBRA_GALPON="_empresa";
function stockDe(obra,seg){const M={};for(const e of (S.stock||[]).filter(x=>x.obra===obra&&(x.grupo==="seg")===!!seg)){const k=nrmTxt(e.material)+"|"+(e.unidad||"");const r=M[k]||(M[k]={material:e.material,unidad:e.unidad||"",cant:0,ult:"",movs:[]});r.cant+=+e.cant||0;r.movs.push(e);if((e.fecha||"")>r.ult)r.ult=e.fecha}
  return Object.values(M).sort((a,b)=>a.material.localeCompare(b.material))}
const nomObraStk=id=>id===OBRA_GALPON?"Galpón":obraNombre(id);
function obrasStock(){const L=isEnc()?obrasCargo().filter(o=>!o.id.startsWith("_")):sortObras(S.obras).filter(o=>!o.id.startsWith("_")&&o.estado!=="Terminada");return isEnc()?L:[{id:OBRA_GALPON,nombre:"Galpón"},...L]}
function stockResumenHtml(obra){if(S.sinStock)return "";const L=stockDe(obra).filter(x=>Math.abs(x.cant)>0.0001);const SG=segDe(obra);
  return `<section class="card"><div class="row between"><h3>📦 Stock de materiales (${L.length})</h3><button class="btn sm" data-go-stock="${esc(obra)}">Ver stock</button></div>
  ${L.length?`<div class="note" style="margin:4px 0 0">${L.slice(0,6).map(x=>`${esc(x.material)}: <b>${fmtCant(x.cant)} ${esc(x.unidad)}</b>`).join(" · ")}${L.length>6?" …":""}</div>`:`<div class="note" style="margin:4px 0 0">Sin stock cargado.</div>`}
  ${SG.length?`<div class="note" style="margin:4px 0 0">🦺 ${SG.map(x=>`<b>${fmtCant(x.cant)}</b> ${esc(x.material.toLowerCase())}`).join(" · ")}</div>`:""}</section>`}
const fmtCant=n=>(Math.round(n*100)/100).toLocaleString("es-AR");
document.addEventListener("click",ev=>{const b=ev.target.closest&&ev.target.closest("[data-go-stock]");if(!b)return;S.filt.stobra=b.dataset.goStock;location.hash="stock"});
function vStock(){
  if(S.sinStock)return `<h2>📦 Stock de materiales</h2><div class="card">Falta activar el stock en la base de datos: corré el <b>SQL 13</b> en Supabase y volvé a abrir la app.</div>`;
  const OB=obrasStock();if(!OB.length)return `<h2>📦 Stock de materiales</h2><div class="empty">No tenés obras asignadas.</div>`;
  const ob=OB.some(o=>o.id===S.filt.stobra)?S.filt.stobra:OB[0].id;const L=stockDe(ob);const q=nrmTxt(S.filt.stq||"");
  const V=q?L.filter(x=>nrmTxt(x.material).includes(q)):L;
  const hist=(S.stock||[]).filter(e=>e.obra===ob).sort((a,b)=>(b.fecha||"").localeCompare(a.fecha||"")||(b.creado||0)-(a.creado||0)).slice(0,30);
  const TIP={compra:"🛒 Compra",entrada:"➕ Entrada",uso:"➖ Usado",pase:"⇄ Pase",ajuste:"✏️ Ajuste","seg-deja":"🦺 Dejamos","seg-retira":"↩ Retiramos"};
  return `<div class="row between"><h2>📦 Stock de materiales</h2></div>
  <div class="two"><label class="f">Obra<select id="st_ob">${OB.map(o=>`<option value="${esc(o.id)}" ${o.id===ob?"selected":""}>${esc(o.nombre)}</option>`).join("")}</select></label>
  <label class="f">Buscar material<input id="st_q" value="${esc(S.filt.stq||"")}" placeholder="Ej: cemento"></label></div>
  ${segCardHtml(ob)}
  <div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn pri sm" data-stk="uso">➖ Usado en obra</button>${isEnc()?"":`<button class="btn sm" data-stk="entrada">➕ Entrada</button><button class="btn sm" data-stk="pase">⇄ Pasar a otra obra</button>`}</div>
  ${isEnc()?"":`<p class="note" style="margin:0">Las compras se suman solas cuando cargás un gasto de <b>Materiales</b> en Caja y tildás “Sumar al stock”.</p>`}
  <div class="list">${V.map(x=>`<div class="item" style="cursor:default;grid-template-columns:minmax(0,1fr) auto;align-items:center"><span><span class="t">${esc(x.material)}</span><br><span class="s">Último movimiento: ${esc(fdate(x.ult))}</span></span>
    <span style="text-align:right"><b style="font-size:17px;${x.cant<0?"color:var(--bad)":""}">${fmtCant(x.cant)}</b> <span class="note">${esc(x.unidad)}</span><br><button class="btn sm" data-stk="uso" data-mat="${esc(x.material)}" data-uni="${esc(x.unidad)}">➖ Usado</button></span></div>`).join("")||`<div class="empty">${q?"No hay materiales con ese nombre.":"Todavía no hay stock en "+esc(nomObraStk(ob))+"."}</div>`}</div>
  ${hist.length?`<details class="card"><summary><b>Últimos movimientos</b></summary><div class="list" style="margin-top:6px">${hist.map(e=>`<div class="item" style="cursor:default;grid-template-columns:minmax(0,1fr) auto"><span><span class="t">${esc(TIP[e.tipo]||e.tipo)} · ${esc(e.material)}</span><br><span class="s">${esc(fdate(e.fecha))}${e.porNombre?" · "+esc(e.porNombre):""}${e.nota?" · "+esc(e.nota):""}</span></span><b class="${(+e.cant)<0?"neg":"pos"}">${(+e.cant)>0?"+":""}${fmtCant(+e.cant)} ${esc(e.unidad||"")}</b></div>`).join("")}</div></details>`:""}`}
function bindStock(V){
  const so=V.querySelector("#st_ob");if(so)so.onchange=()=>{S.filt.stobra=so.value;render()};
  const sq=V.querySelector("#st_q");if(sq)sq.oninput=()=>{S.filt.stq=sq.value;const pos=sq.selectionStart;render();const n=$("#st_q");if(n){n.focus();try{n.setSelectionRange(pos,pos)}catch(_){}}};
  V.querySelectorAll("[data-stk]").forEach(b=>b.onclick=()=>openStockMov(b.dataset.stk,$("#st_ob").value,b.dataset.mat,b.dataset.uni));
  V.querySelectorAll("[data-seg]").forEach(b=>b.onclick=()=>openSegMov(b.dataset.seg,$("#st_ob").value));
}
function openStockMov(tipo,obra,mat,uni){
  const mats=[...new Set((S.stock||[]).filter(e=>e.grupo!=="seg").map(e=>e.material))].sort();const tit={uso:"➖ Material usado en obra",entrada:"➕ Entrada de material",pase:"⇄ Pasar material a otra obra"}[tipo];
  const dest=obrasStock().filter(o=>o.id!==obra);
  openSheet(`<form id="fst" style="display:flex;flex-direction:column;gap:12px">${sheetHead(tit+" · "+nomObraStk(obra))}
    <label class="f">Material<input id="st_m" list="stMats" value="${esc(mat||"")}" required placeholder="Ej: cemento"><datalist id="stMats">${mats.map(x=>`<option value="${esc(x)}">`).join("")}</datalist></label>
    <div class="two"><label class="f">Cantidad<input id="st_c" inputmode="decimal" required></label><label class="f">Unidad<select id="st_u" data-lista="uniStk">${[...new Set([...lx("uniStk",UNI_STK),...(uni?[uni]:[])])].map(u=>`<option ${u===(uni||"bolsas")?"selected":""}>${esc(u)}</option>`).join("")}${optAdd()}</select></label>
    ${tipo==="pase"?`<label class="f">Pasar a<select id="st_d">${dest.map(o=>`<option value="${esc(o.id)}">${esc(o.nombre)}</option>`).join("")}</select></label>`:""}
    <label class="f">Fecha<input type="date" id="st_f" value="${hoy()}"></label></div>
    <label class="f">Nota (opcional)<input id="st_n" placeholder="${tipo==="uso"?"Ej: contrapiso planta baja":"Ej: compra en Sarmiento"}"></label>
    <button class="btn pri" type="submit">Guardar</button></form>`,sh=>{
    sh.querySelector("[data-close]").onclick=closeSheet;
    $("#st_m").onchange=()=>{const x=(S.stock||[]).find(e=>nrmTxt(e.material)===nrmTxt($("#st_m").value));if(x&&x.unidad)$("#st_u").value=x.unidad};
    $("#fst").onsubmit=async ev=>{ev.preventDefault();const c=num($("#st_c").value);if(!c)return toast("Falta la cantidad");
      const base={material:$("#st_m").value.trim(),unidad:$("#st_u").value,fecha:$("#st_f").value,nota:$("#st_n").value.trim(),porNombre:(S.perfil&&S.perfil.nombre)||"",creado:Date.now()};
      const disp=stockDe(obra).find(x=>nrmTxt(x.material)===nrmTxt(base.material)&&x.unidad===base.unidad);
      if((tipo==="uso"||tipo==="pase")&&(!disp||disp.cant<c)&&!confirm(`En ${nomObraStk(obra)} figuran ${disp?fmtCant(disp.cant):0} ${base.unidad} de ${base.material}. ¿Guardar igual?`))return;
      try{const id="st"+Date.now();
        if(tipo==="pase"){const d=$("#st_d").value;await db.collection("stock").doc(id+"a").set({...base,obra,cant:-c,tipo:"pase",nota:("A "+nomObraStk(d)+". "+base.nota).trim()});await db.collection("stock").doc(id+"b").set({...base,obra:d,cant:c,tipo:"pase",nota:("Desde "+nomObraStk(obra)+". "+base.nota).trim()})}
        else await db.collection("stock").doc(id).set({...base,obra,cant:tipo==="uso"?-c:c,tipo});
        closeSheet();toast("Stock actualizado")}catch(e){toast(errMsg(e))}};
  })}
/* ---------- materiales presupuestados por obra (29/12): lo que se cotizó contra lo que se fue comprando ----------
   obra.matPres=[{id,material,unidad,cant,alias:[clave|unidad],sobro}] · obra.matNo=[ids de gastos que no llevan materiales] · obra.soloMO=true: la obra no lleva materiales nuestros
   lo comprado son las filas de stock de esa obra (compra, entrada y pases); movId dice de qué factura salió */
const matKey=s=>nrmTxt(s).split(" ").filter(w=>!["de","del","la","el","para","x"].includes(w)).map(w=>w.length>3&&!/\d/.test(w)?w.replace(/s$/,"").replace(/e$/,""):w).join(" ");
const matKU=(m,u)=>matKey(m)+"|"+(u||"");
const matItemDe=(L,m,u)=>L.find(x=>matKU(x.material,x.unidad)===matKU(m,u))||L.find(x=>(x.alias||[]).includes(matKU(m,u)));
const stkDeMov=id=>id?(S.stock||[]).filter(e=>e.movId===id&&e.grupo!=="seg"):[];
function matComprasObra(id){const M=new Set(S.movs.map(m=>m.id));return (S.stock||[]).filter(e=>e.obra===id&&e.grupo!=="seg"&&["compra","entrada","pase"].includes(e.tipo)&&(!e.movId||M.has(e.movId)))}
function matComp(o){
  const L=o.matPres||[],F=L.map(x=>({...x,cant:+x.cant||0,comp:0,rows:[]})),otros=new Map();
  for(const e of matComprasObra(o.id)){let f=matItemDe(F,e.material,e.unidad);
    if(!f){const k=matKU(e.material,e.unidad);f=otros.get(k);if(!f)otros.set(k,f={material:e.material,unidad:e.unidad||"",comp:0,rows:[]})}
    f.comp+=+e.cant||0;f.rows.push(e)}
  for(const f of F){f.comp=m2(f.comp);f.queda=m2(f.cant-f.comp);f.cerrado=f.sobro!=null||o.estado==="Terminada";f.uso=m2(f.comp-(+f.sobro||0));f.dif=m2(f.uso-f.cant)}
  return {F,otros:[...otros.values()].filter(f=>Math.abs(f.comp)>0.0001).map(f=>({...f,comp:m2(f.comp)}))}}
function matPendientes(o){const con=new Set((S.stock||[]).map(e=>e.movId).filter(Boolean)),no=new Set(o.matNo||[]);
  return S.movs.filter(m=>m.obra===o.id&&m.tipo==="egreso"&&m.categoria==="Materiales"&&!m.terc&&!con.has(m.id)&&!no.has(m.id)).sort((a,b)=>(b.fecha||"").localeCompare(a.fecha||"")||(b.creado||0)-(a.creado||0))}
const guardarObraMat=(o,campos)=>{const {id,_por,...r}=S.obras.find(x=>x.id===o.id)||o;return save("obras",id,{...r,...campos})};
/* "20 cementos y 2 mallas" → cantidades de los materiales de la lista de la obra */
function matDeTexto(t,L){
  const T=nrmTxt(t).split(" "),K=T.map(matKey),U=new Set(["bolsa","bsa","unidad","u","barra","rollo","paquete","placa","lata","kg","litro","lt","m3","m2","metro","mt","m"].map(matKey)),n=w=>{const x=/^x?([1-9]\d{0,3})$/.exec(w||"");return x?+x[1]:0},out=[],usado=new Set();
  const cab=x=>matKey(x.material).split(" ")[0];
  for(const x of [...L].sort((a,b)=>matKey(b.material).length-matKey(a.material).length)){const P=matKey(x.material).split(" ");if(!P[0]||/^\d/.test(P[0]))continue;
    if(!P.every(p=>K.includes(p))&&L.filter(y=>cab(y)===P[0]).length>1)continue;
    const i=K.findIndex((k,j)=>k===P[0]&&!usado.has(j));if(i<0)continue;
    let c=0;for(let j=i-1;j>=0&&j>=i-3;j--){if(n(T[j])){c=n(T[j]);break}if(K[j]&&!U.has(K[j]))break}
    if(!c)c=n(T[i+1]);if(!c)continue;
    usado.add(i);out.push({material:x.material,unidad:x.unidad,cant:c})}
  return out}
/* pegar una lista: "100 bolsas de cemento", "Cemento: 100 bolsas" o columnas copiadas de una planilla */
const UNI_TXT={bolsas:["bolsa","bolsas","bsa","bsas"],unidades:["unidad","unidades","u","un","uni"],barras:["barra","barras"],"m³":["m3","m³"],"m²":["m2","m²"],metros:["metro","metros","m","mt","mts","ml"],kg:["kg","kgs","kilo","kilos"],litros:["l","lt","lts","litro","litros"],rollos:["rollo","rollos"],paquetes:["paquete","paquetes"],placas:["placa","placas"],latas:["lata","latas"]};
const uniDeTxt=s=>{const t=String(s||"").trim().toLowerCase().replace(/\.$/,"");const e=Object.entries(UNI_TXT).find(([,L])=>L.includes(t));return e?e[0]:""};
function matDeLista(txt){const out=[],mal=[];
  for(const l0 of String(txt||"").split(/\r?\n/)){const l=l0.replace(/^[\s•*\-–]+/,"").trim();if(!l)continue;let x=null;const C=l.split(/\t|;/).map(s=>s.trim());
    const esN=s=>/^\d[\d.,]*$/.test(s);
    if(C.length>1){const iM=C.findIndex(c=>c&&!esN(c)&&!uniDeTxt(c)),iC=C.findIndex(esN);if(iM>=0&&iC>=0)x={material:C[iM],cant:num(C[iC]),unidad:uniDeTxt(C[iC+1])||C.map(uniDeTxt).find(Boolean)||""}}
    else{let r=/^(\d[\d.,]*)\s*(m[23²³](?=\s|$)|[^\s\d]+\.?)?\s*(.*)$/i.exec(l);
      if(r){const u=["placas","barras","latas","rollos","paquetes"].includes(uniDeTxt(r[2]))&&!/^de\s/i.test(r[3])?"":uniDeTxt(r[2]);x={cant:num(r[1]),unidad:u,material:(u?r[3]:((r[2]||"")+" "+r[3])).replace(/^\s*de\s+/i,"").trim()}}
      else if((r=/^(.*?)[\s:,x–-]+(\d[\d.,]*)\s*(\S+)?$/i.exec(l))&&(!r[3]||uniDeTxt(r[3])))x={material:r[1].trim(),cant:num(r[2]),unidad:uniDeTxt(r[3])}}
    if(x&&x.material&&x.cant)out.push({...x,material:x.material.charAt(0).toUpperCase()+x.material.slice(1),unidad:x.unidad||"unidades"});else mal.push(l)}
  return {out,mal}}
const cantU=(c,u)=>`${fmtCant(c)} ${esc(u||"")}`;
function matHtml(o){
  if(S.sinStock)return `<div class="card">Falta activar el stock en la base de datos.</div>`;
  const L=o.matPres||[],{F,otros}=matComp(o),P=matPendientes(o),chico=t=>`<p class="note" style="margin:2px 0 0">${t}</p>`;
  const cab=`<div class="row between"><h2>Materiales</h2><div class="row">${L.length?`<button class="btn sm" data-mat-lista>Editar lista</button>`:""}<button class="btn pri sm" data-mat-fac>+ Factura</button></div></div>`;
  if(!L.length)return cab+`<section class="card" style="display:flex;flex-direction:column;gap:10px;border-color:var(--gold)"><h3>Todavía no está la lista de lo que se presupuestó</h3>
    <p class="note" style="margin:0">Cargá los materiales y las cantidades que cotizaste para esta obra. Cada factura los va descontando.</p>
    <div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn pri" data-mat-lista>Cargar la lista</button><button class="btn" data-mat-solomo>Es solo mano de obra</button></div></section>`;
  const mas=F.filter(f=>f.queda<0),cot=F.filter(f=>f.cerrado&&Math.abs(f.dif)>0.0001),fila=f=>{const pct=f.cant?Math.min(100,f.comp/f.cant*100):100,pasa=f.queda<0;
    const est=f.cerrado?(f.dif>0?`<b class="neg">Faltó cotizar ${cantU(f.dif,f.unidad)}</b>`:f.dif<0?`<b style="color:var(--warn)">Se cotizó de más: ${cantU(-f.dif,f.unidad)}</b>`:`<b class="pos">Justo lo cotizado</b>`)
      :pasa?`<b class="neg">Te pasaste ${cantU(-f.queda,f.unidad)}</b>`:f.queda===0?`<b class="pos">Se compró todo</b>`:`<b>Quedan ${cantU(f.queda,f.unidad)}</b>`;
    return `<button type="button" class="matF" data-mat-item="${esc(f.id)}"><span class="matN"><b>${esc(f.material)}</b><span>${est}</span></span>
      <span class="barra"><i style="width:${pct}%;background:${pasa?"var(--bad)":"var(--good)"}"></i></span>
      <span class="matN note"><span>Comprado ${fmtCant(f.comp)} de ${cantU(f.cant,f.unidad)}</span>${f.sobro!=null?`<span>Sobraron ${fmtCant(+f.sobro)}</span>`:""}</span></button>`};
  return cab+`${mas.length?`<div class="banner">Ya compraste más de lo presupuestado en: ${mas.map(f=>esc(f.material)).join(", ")}.</div>`:""}
  <section class="card" style="padding:0;overflow:hidden"><div style="padding:14px 16px 8px"><h3>Presupuestado y comprado</h3>${chico("Tocá un material para ver sus facturas o anotar cuánto sobró.")}</div>${F.map(fila).join("")}</section>
  ${cot.length?`<section class="card" style="border-color:var(--gold)"><h3>Para la próxima cotización</h3><ul class="matCot">${cot.map(f=>`<li><b>${esc(f.material)}:</b> cotizaste ${cantU(f.cant,f.unidad)} y se usaron ${fmtCant(f.uso)}. ${f.dif>0?`Cotizá ${fmtCant(f.dif)} más.`:`Podés cotizar ${fmtCant(-f.dif)} menos.`}</li>`).join("")}</ul></section>`:""}
  ${otros.length?`<section class="card"><h3>Comprado que no estaba en la lista (${otros.length})</h3><div class="list" style="margin-top:8px">${otros.map((f,i)=>`<button type="button" class="item" data-mat-otro="${i}"><span class="t">${esc(f.material)}</span><span class="s">Tocá para sumarlo a la lista o unirlo a otro material</span><span class="m">${cantU(f.comp,f.unidad)}</span></button>`).join("")}</div></section>`:""}
  ${P.length?(()=>{const T=P.map(m=>[m,matDeTexto(m.detalle,L)]),R=T.filter(x=>x[1].length),V=S.filt.matP===o.id?T:T.slice(0,6);return `<section class="card"><h3>Facturas sin descontar (${P.length})</h3>${chico("Son gastos de materiales de esta obra que todavía no dicen qué se compró.")}
    ${R.length?`<button type="button" class="btn pri sm" data-mat-auto style="margin-top:8px">Descontar ${R.length} que ya se entienden por el detalle</button>`:""}
    <div class="list" style="margin-top:8px">${V.map(([m])=>`<div class="item matP"><span class="t">${esc(m.detalle||"Materiales")}</span><span class="s">${esc(fdate(m.fecha))} · Caja ${esc(m.caja)} · ${fmt(valorPesos(m))}</span><span class="row matB"><button type="button" class="btn sm" data-mat-desc="${esc(m.id)}">Descontar</button><button type="button" class="btn sm" data-mat-no="${esc(m.id)}">No lleva</button></span></div>`).join("")}</div>
    ${V.length<T.length?`<button type="button" class="btn sm" data-mat-todas style="margin-top:8px">Ver las ${T.length}</button>`:""}</section>`})():""}`}
function bindMat(o){const q=(s,f)=>document.querySelectorAll("#view "+s).forEach(b=>b.onclick=()=>f(b));
  q("[data-mat-lista]",()=>openMatLista(o));q("[data-mat-solomo]",async()=>{if(await guardarObraMat(o,{soloMO:true})){S.legTab="resumen";render();toast("Listo: esta obra no controla materiales. Se cambia en “Editar datos de la obra”.")}});
  q("[data-mat-fac]",()=>openMov(null,{tipo:"egreso",obra:o.id,categoria:"Materiales"}));
  q("[data-mat-item]",b=>openMatItem(o,b.dataset.matItem));q("[data-mat-otro]",b=>openMatOtro(o,matComp(o).otros[+b.dataset.matOtro]));
  q("[data-mat-desc]",b=>openMatFac(S.movs.find(m=>m.id===b.dataset.matDesc)));
  q("[data-mat-no]",async b=>{const x=S.obras.find(y=>y.id===o.id)||o;b.disabled=true;await guardarObraMat(o,{matNo:[...new Set([...(x.matNo||[]),b.dataset.matNo])]})});
  q("[data-mat-todas]",()=>{S.filt.matP=o.id;render()});q("[data-mat-auto]",()=>openMatAuto(o))}
const matUniSel=(u,at)=>`<select ${at} data-lista="uniStk" data-titulo="Unidad" aria-label="Unidad">${[...new Set([...lx("uniStk",UNI_STK),...(u?[u]:[])])].map(x=>`<option ${x===(u||"bolsas")?"selected":""}>${esc(x)}</option>`).join("")}${optAdd()}</select>`;
/* renglones material + cantidad + unidad; los usan la lista presupuestada y las facturas */
function matRenglones(box,dl,L){const add=(x,foco)=>{x=x||{};const d=document.createElement("div");d.className="matR";d.dataset.mr=x.id||"";
    d.innerHTML=`<input data-k="mat" ${dl?`list="${dl}"`:""} value="${esc(x.material||"")}" placeholder="Material" aria-label="Material"><input data-k="cant" inputmode="decimal" value="${x.cant!=null?esc(String(x.cant).replace(".",",")):""}" placeholder="Cant." aria-label="Cantidad">${matUniSel(x.unidad,'data-k="uni"')}<button type="button" class="btn sm" data-mx aria-label="Quitar">✕</button>`;
    d.querySelector("[data-mx]").onclick=()=>d.remove();
    if(L)d.querySelector("[data-k=mat]").addEventListener("change",ev=>{const i=L.find(y=>matKey(y.material)===matKey(ev.target.value));if(i)matPonUni(d.querySelector("[data-k=uni]"),i.unidad)});
    box.appendChild(d);if(foco)d.querySelector("input").focus();return d};
  return {add,leer:()=>[...box.querySelectorAll("[data-mr]")].map(d=>({id:d.dataset.mr,material:d.querySelector("[data-k=mat]").value.trim(),cant:num(d.querySelector("[data-k=cant]").value),hay:!!d.querySelector("[data-k=cant]").value.trim(),unidad:d.querySelector("[data-k=uni]").value}))}}
function matPonUni(s,u){if(!s||!u)return;if(![...s.options].some(o=>o.value===u))s.insertBefore(new Option(u,u),s.firstChild);s.value=u;s.dataset.prev=u}
const matDatalist=(id,L)=>`<datalist id="${id}">${[...new Map([...L.map(x=>x.material),...(S.stock||[]).filter(e=>e.grupo!=="seg").map(e=>e.material)].map(m=>[matKey(m),m]).reverse())].reverse().map(([,m])=>`<option value="${esc(m)}">`).join("")}</datalist>`;
function openMatLista(o){const L=o.matPres||[];
  openSheet(`<form id="fmat" style="display:flex;flex-direction:column;gap:12px">${sheetHead("Materiales presupuestados")}
    <p class="note" style="margin:0">Lo que cotizaste para ${esc(o.nombre)}.</p>
    <div id="mt_rows" style="display:flex;flex-direction:column;gap:8px"></div>
    <button type="button" class="btn sm" id="mt_add" style="align-self:flex-start">+ Material</button>
    <details class="card" style="margin:0" ${L.length?"":"open"}><summary><b>Pegar una lista</b></summary><p class="note" style="margin:6px 0">Un material por renglón, por ejemplo “100 bolsas de cemento”. También sirve copiar las columnas de una planilla.</p>
      <textarea id="mt_txt" rows="5" aria-label="Lista para pegar"></textarea><button type="button" class="btn sm" id="mt_pas" style="margin-top:6px">Pasar a la lista</button></details>
    <button class="btn pri" type="submit">Guardar la lista</button></form>`,sh=>{
    sh.querySelector("[data-close]").onclick=closeSheet;const R=matRenglones($("#mt_rows"));L.forEach(x=>R.add(x));if(!L.length)R.add();
    $("#mt_add").onclick=()=>R.add(null,true);
    $("#mt_pas").onclick=()=>{const {out,mal}=matDeLista($("#mt_txt").value);if(!out.length)return toast("No encontré materiales con cantidad en ese texto");
      $("#mt_rows").querySelectorAll("[data-mr]").forEach(d=>{if(!d.querySelector("[data-k=mat]").value.trim()&&!d.querySelector("[data-k=cant]").value.trim())d.remove()});
      out.forEach(x=>R.add(x));$("#mt_txt").value=mal.join("\n");toast(mal.length?`Pasé ${out.length}. Quedaron ${mal.length} renglones sin cantidad.`:`Pasé ${out.length} materiales. Revisalos y guardá.`)};
    $("#fmat").onsubmit=async ev=>{ev.preventDefault();const N=R.leer().filter(x=>x.material||x.hay);
      if(N.some(x=>!x.material||!x.hay))return toast("A un material le falta el nombre o la cantidad");
      const vis=new Set();for(const x of N){const k=matKU(x.material,x.unidad);if(vis.has(k))return toast(`“${x.material}” está dos veces: dejá uno solo con el total`);vis.add(k)}
      const act=(S.obras.find(x=>x.id===o.id)||o).matPres||[];
      const nx=N.map((x,i)=>{const p=act.find(y=>y.id===x.id);if(!p)return {id:"mp"+Date.now().toString(36)+i,material:x.material,unidad:x.unidad,cant:x.cant};
        /* si le cambia el nombre, las facturas ya descontadas lo siguen encontrando */
        const va=matKU(p.material,p.unidad),al=[...new Set([...(p.alias||[]),...(va!==matKU(x.material,x.unidad)&&p.unidad===x.unidad?[va]:[])])].filter(a=>!vis.has(a));
        return {...p,material:x.material,unidad:x.unidad,cant:x.cant,alias:al}});
      if(await guardarObraMat(o,{matPres:nx})){closeSheet();toast("Lista guardada")}}})}
async function matGuardarFac(m,filas){ /* reemplaza lo que esta factura descontaba */
  const ant=stkDeMov(m.id),ob=m.obra&&!m.obra.startsWith("_")?m.obra:"_empresa",t=Date.now();
  const rows=filas.map((x,i)=>({id:"st"+t+"_"+m.id.slice(-6).replace(/\W/g,"")+"_"+i,data:{obra:ob,material:x.material,unidad:x.unidad,cant:x.cant,tipo:"compra",fecha:m.fecha,movId:m.id,nota:m.detalle||"",porNombre:(S.perfil&&S.perfil.nombre)||"",creado:t},actualizado:new Date().toISOString()}));
  if(rows.length){const {error}=await sb.from("stock").upsert(rows);if(error)throw mapErr(error)}
  for(const e of ant){const {error}=await sb.from("stock").delete().eq("id",e.id);if(error)throw mapErr(error)}}
function openMatFac(m){if(!m)return;const o=S.obras.find(x=>x.id===m.obra)||{},L=o.matPres||[],ya=stkDeMov(m.id);
  openSheet(`<form id="fmf" style="display:flex;flex-direction:column;gap:12px">${sheetHead("¿Qué se compró?")}
    <div><b>${esc(m.detalle||"Materiales")}</b><br><span class="note">${esc(obraNombre(m.obra))} · ${esc(fdate(m.fecha))} · ${fmt(valorPesos(m))}</span></div>
    ${matDatalist("mfMats",L)}<div id="mf_rows" style="display:flex;flex-direction:column;gap:8px"></div>
    <button type="button" class="btn sm" id="mf_add" style="align-self:flex-start">+ Otro material</button>
    <button class="btn pri" type="submit">${ya.length?"Guardar":"Descontar"}</button></form>`,sh=>{
    sh.querySelector("[data-close]").onclick=closeSheet;const R=matRenglones($("#mf_rows"),"mfMats",L),ini=ya.length?ya:matDeTexto(m.detalle,L);ini.forEach(x=>R.add({...x,id:""}));if(!ini.length)R.add(L.length?{unidad:L[0].unidad}:null);
    $("#mf_add").onclick=()=>R.add(null,true);
    $("#fmf").onsubmit=async ev=>{ev.preventDefault();const N=R.leer().filter(x=>x.material||x.cant);if(N.some(x=>!x.material||!x.cant))return toast("Falta el material o la cantidad");if(!N.length&&!ya.length)return toast("Anotá qué se compró");
      busy("Guardando…");try{await matGuardarFac(m,N);await cargarTabla("stock");busyEnd(true,"Listo");closeSheet();render()}catch(e){busyEnd(false);toast(errMsg(e))}}})}
function openMatAuto(o){const L=o.matPres||[],R=matPendientes(o).map(m=>[m,matDeTexto(m.detalle,L)]).filter(x=>x[1].length);
  openSheet(`<form id="fma" style="display:flex;flex-direction:column;gap:12px">${sheetHead("Revisá antes de descontar")}
    <p class="note" style="margin:0">Las cantidades salen del detalle de cada gasto. Destildá las que no sean así.</p>
    <div class="list">${R.map(([m,X],i)=>`<label class="item" style="grid-template-columns:auto 1fr"><input type="checkbox" data-ma="${i}" checked style="width:20px;height:20px;align-self:center"><span><b>${X.map(x=>`${esc(x.material)}: ${cantU(x.cant,x.unidad)}`).join(" · ")}</b><br><span class="note">${esc(m.detalle||"")} · ${esc(fdate(m.fecha))}</span></span></label>`).join("")}</div>
    <button class="btn pri" type="submit">Descontar las tildadas</button></form>`,sh=>{sh.querySelector("[data-close]").onclick=closeSheet;
    $("#fma").onsubmit=async ev=>{ev.preventDefault();const E=[...sh.querySelectorAll("[data-ma]")].filter(c=>c.checked).map(c=>R[+c.dataset.ma]);if(!E.length)return toast("No hay ninguna tildada");
      busy("Descontando…");try{for(const [m,X] of E)await matGuardarFac(m,X);busyEnd(true,"Listo")}catch(e){busyEnd(false);toast(errMsg(e))}
      try{await cargarTabla("stock")}catch(_){}closeSheet();render()}})}
function openMatItem(o,id){const f=matComp(o).F.find(x=>x.id===id);if(!f)return;
  openSheet(`<form id="fmi" style="display:flex;flex-direction:column;gap:12px">${sheetHead(f.material)}
    <div class="grid tres"><div class="card stat"><div class="lbl">Presupuestado</div><div class="num">${fmtCant(f.cant)}</div><div class="note">${esc(f.unidad)}</div></div><div class="card stat"><div class="lbl">Comprado</div><div class="num ${f.queda<0?"neg":""}">${fmtCant(f.comp)}</div><div class="note">${esc(f.unidad)}</div></div><div class="card stat"><div class="lbl">${f.queda<0?"De más":"Quedan"}</div><div class="num ${f.queda<0?"neg":""}">${fmtCant(Math.abs(f.queda))}</div><div class="note">${esc(f.unidad)}</div></div></div>
    <label class="f">¿Cuánto sobró al terminar? <span class="note">(completalo cuando ya no se use más; si no sobró nada, poné 0)</span><input id="mi_s" inputmode="decimal" value="${f.sobro!=null?esc(String(f.sobro).replace(".",",")):""}" placeholder="Todavía en uso"></label>
    <div><h3 style="margin-bottom:8px">Compras (${f.rows.length})</h3>${f.rows.length?`<div class="list">${f.rows.sort((a,b)=>(b.fecha||"").localeCompare(a.fecha||"")).map(e=>`<button type="button" class="item" ${e.movId?`data-mi="${esc(e.movId)}"`:`disabled style="cursor:default"`}><span class="t">${esc(e.nota||(e.tipo==="pase"?"Pase entre obras":"Entrada de material"))}</span><span class="s">${esc(fdate(e.fecha))}${e.movId?" · tocá para corregir":""}</span><span class="m">${(+e.cant)<0?"":"+"}${cantU(+e.cant,e.unidad)}</span></button>`).join("")}</div>`:`<div class="empty">Todavía no se descontó ninguna factura.</div>`}</div>
    <button class="btn pri" type="submit">Guardar</button></form>`,sh=>{sh.querySelector("[data-close]").onclick=closeSheet;
    sh.querySelectorAll("[data-mi]").forEach(b=>b.onclick=()=>openMatFac(S.movs.find(m=>m.id===b.dataset.mi)));
    $("#fmi").onsubmit=async ev=>{ev.preventDefault();const t=$("#mi_s").value.trim(),n=t===""?null:num(t);if(n!=null&&(n<0||n>f.comp&&n>0))return toast(`No puede sobrar más de lo comprado (${fmtCant(f.comp)})`);
      const act=(S.obras.find(x=>x.id===o.id)||o).matPres||[];if(await guardarObraMat(o,{matPres:act.map(x=>x.id===id?{...x,sobro:n}:x)}))closeSheet()}})}
function openMatOtro(o,f){if(!f)return;const L=(o.matPres||[]).filter(x=>x.unidad===f.unidad);
  openSheet(`<form id="fmo" style="display:flex;flex-direction:column;gap:12px">${sheetHead(f.material)}
    <p class="note" style="margin:0">Se compraron ${cantU(f.comp,f.unidad)} y no estaba en la lista de lo presupuestado.</p>
    <label class="f">¿Qué hacemos?<select id="mo_q">${L.map(x=>`<option value="${esc(x.id)}">Es lo mismo que ${esc(x.material)}</option>`).join("")}<option value="">No se presupuestó: sumarlo a la lista con 0</option></select></label>
    <button class="btn pri" type="submit">Guardar</button></form>`,sh=>{sh.querySelector("[data-close]").onclick=closeSheet;
    $("#fmo").onsubmit=async ev=>{ev.preventDefault();const v=$("#mo_q").value,act=(S.obras.find(x=>x.id===o.id)||o).matPres||[],k=matKU(f.material,f.unidad);
      const nx=v?act.map(x=>x.id===v?{...x,alias:[...new Set([...(x.alias||[]),k])]}:x):[...act,{id:"mp"+Date.now().toString(36),material:f.material,unidad:f.unidad,cant:0}];
      if(await guardarObraMat(o,{matPres:nx}))closeSheet()}})}

/* ---------- EPP (cascos, chalecos) y otras cosas dejadas en obra ---------- */
const SEG_FIJOS=[["Cascos","⛑️"],["Chalecos","🦺"]];
const EPP_CONOCIDOS=["guantes","anteojos","antiparras","botines","botas","protector auditivo","protectores auditivos","tapones","arnes","arneses","barbijos","mascarillas","barbijo","mascarilla","faja","fajas","careta","caretas","mameluco","mamelucos","ropa de trabajo","capa de lluvia","capas de lluvia"];
const segIcono=m=>{const f=SEG_FIJOS.find(f=>nrmTxt(f[0])===nrmTxt(m));return f?f[1]+" ":""};
const esFijoSeg=m=>SEG_FIJOS.some(f=>nrmTxt(f[0])===nrmTxt(m));
function esEpp(m){if(esFijoSeg(m))return true;const k=nrmTxt(m);
  const L=(S.stock||[]).filter(e=>e.grupo==="seg"&&typeof e.epp==="boolean"&&nrmTxt(e.material)===k).sort((a,b)=>(b.creado||0)-(a.creado||0));
  return L.length?L[0].epp:EPP_CONOCIDOS.includes(k)}
function segDe(obra){const L=stockDe(obra,true).filter(x=>Math.abs(x.cant)>0.0001);L.forEach(x=>x.epp=esEpp(x.material));
  return L.sort((a,b)=>{const ia=SEG_FIJOS.findIndex(f=>nrmTxt(f[0])===nrmTxt(a.material)),ib=SEG_FIJOS.findIndex(f=>nrmTxt(f[0])===nrmTxt(b.material));return (ia<0?9:ia)-(ib<0?9:ib)||a.material.localeCompare(b.material)})}
function segCardHtml(ob){const L=segDe(ob);const E=L.filter(x=>x.epp),O=L.filter(x=>!x.epp);
  const fila=x=>{const u=x.movs.slice().sort((a,b)=>(b.fecha||"").localeCompare(a.fecha||"")||(b.creado||0)-(a.creado||0))[0]||{};
    return `<div class="item" style="cursor:default"><span class="t">${segIcono(x.material)}${esc(x.material)}</span><span class="m" style="font-size:18px;${x.cant<0?"color:var(--bad)":""}">${fmtCant(x.cant)}</span><span class="s">Último: ${esc(fdate(u.fecha||x.ult))}${u.quien||u.porNombre?" · "+esc(u.quien||u.porNombre):""}</span></div>`};
  return `<section class="card"><h3>🦺 Lo que dejamos en la obra</h3>
  ${E.length?`<div class="row between" style="margin:8px 2px 4px"><b>EPP</b><span class="note">Elementos de protección personal</span></div><div class="list">${E.map(fila).join("")}</div>`:""}
  ${O.length?`<div style="margin:10px 2px 4px"><b>Otras cosas</b></div><div class="list">${O.map(fila).join("")}</div>`:""}
  ${L.length?"":`<div class="note" style="margin:6px 0 0">Todavía no se cargó nada en ${esc(nomObraStk(ob))}.</div>`}
  <div class="row" style="margin-top:10px"><button class="btn pri" data-seg="deja">＋ Dejamos en obra</button>${L.length?`<button class="btn" data-seg="retira">↩ Retiramos</button>`:""}</div></section>`}
const segTag=`<span style="display:inline-block;background:var(--accent-soft);border-radius:6px;padding:1px 6px;font-size:11px;font-weight:700;color:var(--accent);margin-left:4px">EPP</span>`;
function openSegMov(tipo,obra){
  const ret=tipo==="retira";const L=segDe(obra);
  const otrosNom=[...new Set((S.stock||[]).filter(e=>e.grupo==="seg").map(e=>e.material).filter(m=>!esFijoSeg(m)))].sort();
  const dest=ret?(isEnc()?[]:obrasStock().filter(o=>o.id!==obra)):[];
  const step=(m,ic,epp)=>`<div class="item" style="cursor:default;border:1px solid var(--line);border-radius:10px;align-items:center"><span class="t">${ic} ${esc(m)}${epp?segTag:""}</span><span class="row" style="grid-row:1;grid-column:2;gap:8px;flex-wrap:nowrap"><button type="button" class="btn" data-sgm="-1" style="width:44px;height:44px;font-size:20px;padding:0">−</button><input data-sgc="${esc(m)}" inputmode="numeric" value="0" style="width:52px;text-align:center;font-size:20px;font-weight:700;border:0;background:none;color:var(--ink)"><button type="button" class="btn" data-sgm="1" style="width:44px;height:44px;font-size:20px;padding:0">+</button></span></div>`;
  const otrosRet=ret?L.filter(x=>!esFijoSeg(x.material)):[];
  openSheet(`<form id="fsg" style="display:flex;flex-direction:column;gap:12px">${sheetHead((ret?"↩ Retiramos de obra · ":"🦺 Dejamos en obra · ")+nomObraStk(obra))}
    ${SEG_FIJOS.map(f=>step(f[0],f[1],true)).join("")}
    ${otrosRet.map(x=>step(x.material,"",x.epp)).join("")}
    <div id="sg_otros" style="display:flex;flex-direction:column;gap:8px"></div>
    <datalist id="sgOtros">${otrosNom.map(x=>`<option value="${esc(x)}">`).join("")}</datalist>
    <button type="button" class="btn sm" id="sg_add" style="align-self:flex-start">＋ Agregar otra cosa</button>
    ${ret&&dest.length?`<label class="f">¿A dónde van?<select id="sg_d"><option value="">No se pasan a otra obra (rotos, perdidos o se los llevó alguien)</option>${dest.map(o=>`<option value="${esc(o.id)}" ${o.id===OBRA_GALPON?"selected":""}>${esc(o.nombre)}</option>`).join("")}</select></label>`:""}
    <div class="two"><label class="f">Fecha<input type="date" id="sg_f" value="${hoy()}"></label><label class="f">${ret?"Quién los retiró":"Quién los dejó"}<input id="sg_q" value="${esc((S.perfil&&S.perfil.nombre)||"")}"></label></div>
    <label class="f">Nota (opcional)<input id="sg_n" placeholder="${ret?"Ej: terminó la cuadrilla":"Ej: para la cuadrilla nueva"}"></label>
    <button class="btn pri" type="submit">Guardar</button></form>`,sh=>{
    sh.querySelector("[data-close]").onclick=closeSheet;
    sh.querySelectorAll("[data-sgm]").forEach(b=>b.onclick=()=>{const i=b.parentElement.querySelector("input");i.value=Math.max(0,(num(i.value)||0)+(+b.dataset.sgm))});
    $("#sg_add").onclick=()=>{const d=document.createElement("div");d.className="card";d.style.cssText="display:flex;flex-direction:column;gap:8px;padding:10px";
      d.innerHTML=`<div class="row" style="gap:6px;flex-wrap:nowrap"><label class="f" style="flex:2">Otra cosa<input data-sgo="m" list="sgOtros" placeholder="Ej: guantes, extintor"></label><label class="f" style="width:80px">Cant.<input data-sgo="c" inputmode="numeric" value="1"></label></div>
        <div class="row" style="gap:8px"><span class="note"><b>¿Es EPP?</b></span><span class="row" style="gap:0;border:1px solid var(--line);border-radius:8px;overflow:hidden;flex-wrap:nowrap"><button type="button" class="btn sm" data-sge="1" style="border:0;border-radius:0">🦺 Sí, es EPP</button><button type="button" class="btn sm" data-sge="0" style="border:0;border-radius:0">No, otra cosa</button></span></div>`;
      const pintar=v=>{d.dataset.epp=v?"1":"0";d.querySelectorAll("[data-sge]").forEach(b=>{const on=b.dataset.sge===d.dataset.epp;b.style.background=on?"var(--gold)":"var(--surface)";b.style.color=on?"var(--accent-ink)":"var(--ink)"})};
      pintar(false);d.querySelectorAll("[data-sge]").forEach(b=>b.onclick=()=>{d.dataset.toc=1;pintar(b.dataset.sge==="1")});
      const mi=d.querySelector('[data-sgo="m"]');mi.addEventListener("input",()=>{if(!d.dataset.toc)pintar(esEpp(mi.value.trim()))});
      $("#sg_otros").appendChild(d);mi.focus()};
    $("#fsg").onsubmit=async ev=>{ev.preventDefault();
      const items=[...sh.querySelectorAll("[data-sgc]")].map(i=>({material:i.dataset.sgc,cant:num(i.value)||0,epp:esEpp(i.dataset.sgc)}));
      for(const r of $("#sg_otros").children){const m=r.querySelector('[data-sgo="m"]').value.trim(),c=num(r.querySelector('[data-sgo="c"]').value)||0;if(m&&c)items.push({material:m.charAt(0).toUpperCase()+m.slice(1),cant:c,epp:r.dataset.epp==="1"})}
      const V=items.filter(x=>x.cant>0);if(!V.length)return toast("Poné al menos una cantidad");
      if(ret){const falta=V.filter(x=>{const d=L.find(y=>nrmTxt(y.material)===nrmTxt(x.material));return !d||d.cant<x.cant});
        if(falta.length&&!confirm(`En ${nomObraStk(obra)} figuran menos de lo que querés retirar (${falta.map(x=>x.material).join(", ")}). ¿Guardar igual?`))return}
      const d=ret&&$("#sg_d")?$("#sg_d").value:"";
      const base={unidad:"unidades",grupo:"seg",fecha:$("#sg_f").value,quien:$("#sg_q").value.trim(),nota:$("#sg_n").value.trim(),porNombre:(S.perfil&&S.perfil.nombre)||""};
      try{const id="sg"+Date.now();
        for(const [i,x] of V.entries()){const cr=Date.now()+i;
          await db.collection("stock").doc(id+"_"+i).set({...base,creado:cr,obra,material:x.material,epp:x.epp,cant:ret?-x.cant:x.cant,tipo:ret?"seg-retira":"seg-deja",nota:((d?"A "+nomObraStk(d)+". ":"")+base.nota).trim()});
          if(d)await db.collection("stock").doc(id+"_"+i+"b").set({...base,creado:cr,obra:d,material:x.material,epp:x.epp,cant:x.cant,tipo:"seg-deja",nota:("Desde "+nomObraStk(obra)+". "+base.nota).trim()})}
        closeSheet();toast("Guardado")}catch(e){toast(errMsg(e))}};
  })}
function vSeguridad(){
  if(S.sinStock)return `<h2>🦺 EPP y otras cosas en obras</h2><div class="card">Falta activar el stock en la base de datos.</div>`;
  const OB=obrasStock();const filas=OB.map(o=>{const L=segDe(o.id);const g=m=>{const x=L.find(y=>nrmTxt(y.material)===nrmTxt(m));return x?x.cant:0};
    const oe=L.filter(x=>x.epp&&!esFijoSeg(x.material)),ot=L.filter(x=>!x.epp);const s=A=>A.reduce((b,x)=>b+x.cant,0);
    return {o,cas:g("Cascos"),cha:g("Chalecos"),oe,ot,soe:s(oe),sot:s(ot)}});
  const tot=k=>filas.reduce((a,f)=>a+f[k],0);const c=n=>n?fmtCant(n):"–";
  const td=(v,b)=>`<td style="padding:9px 5px;text-align:right;${b?"":"border-bottom:1px solid var(--line)"}">${v}</td>`;
  return `<h2>🦺 EPP y otras cosas en obras</h2>
  <p class="note" style="margin:0">EPP (cascos, chalecos y demás elementos de protección personal) y otras cosas que quedan en cada obra. Tocá una obra para ver el detalle o cargar.</p>
  <div class="card" style="padding:6px 10px;overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:14px">
  <tr>${["Obra","Cascos","Chalecos","Otros EPP","Otras cosas"].map((h,i)=>`<th style="padding:8px 5px;font-size:11px;color:var(--muted);text-transform:uppercase;text-align:${i?"right":"left"};border-bottom:1px solid var(--line)">${h}</th>`).join("")}</tr>
  ${filas.map(f=>{const det=[...f.oe,...f.ot];return `<tr data-go-stock="${esc(f.o.id)}" style="cursor:pointer"><td style="padding:9px 5px;border-bottom:1px solid var(--line)">${esc(f.o.nombre)}${det.length?`<br><span class="note">${det.map(x=>esc(x.material)+" "+fmtCant(x.cant)).join(" · ")}</span>`:""}</td>${td(c(f.cas))}${td(c(f.cha))}${td(c(f.soe))}${td(c(f.sot))}</tr>`}).join("")}
  <tr><td style="padding:9px 5px"><b>Total</b></td>${td(`<b>${c(tot("cas"))}</b>`,1)}${td(`<b>${c(tot("cha"))}</b>`,1)}${td(`<b>${c(tot("soe"))}</b>`,1)}${td(`<b>${c(tot("sot"))}</b>`,1)}</tr></table></div>`}
function stockFormInit(m,edit){const W=$("#wStock");if(!W)return;const ed=$("#m_stkEd");if(ed)ed.onclick=()=>openMatFac(m);
  const lista=()=>{const o=S.obras.find(x=>x.id===($("#m_obra")||{}).value);return o&&!o.soloMO&&o.matPres||[]};
  const upd=()=>{const t=(document.querySelector("#segTipo [aria-pressed=true]")||{}).dataset;const tipo=t&&(t.t||t.v||t.tipo);const cat=$("#m_cat")?$("#m_cat").value:"";
    W.style.display=(cat==="Materiales"&&(!tipo||tipo==="egreso"))?"flex":"none";
    if(!$("#m_stk"))return;const L=lista();$("#m_stkT").textContent=L.length?"🧱 Descontar de los materiales presupuestados":"📦 Sumar al stock de la obra";
    /* obra con lista: se propone solo, con lo que diga el detalle */
    if(L.length&&!edit&&W.style.display==="flex"&&!W.dataset.auto){W.dataset.auto=1;$("#m_stk").checked=true;$("#m_stk").onchange()}
    delDet()};
  const delDet=()=>{const B=$("#m_stkRows");if(!B||edit||!$("#m_stk").checked)return;const V=[...B.children];if(V.some(d=>!d.dataset.auto&&(d.querySelector("[data-k=mat]").value||d.querySelector("[data-k=cant]").value)))return;
    const X=matDeTexto($("#m_det").value,lista());if(!X.length&&!V.some(d=>d.dataset.auto))return;V.forEach(d=>d.remove());
    X.forEach(x=>{const d=row();d.dataset.auto=1;d.querySelector("[data-k=mat]").value=x.material;d.querySelector("[data-k=cant]").value=x.cant;matPonUni(d.querySelector("[data-k=uni]"),x.unidad)});if(!X.length)row()};
  const row=()=>{const d=document.createElement("div");d.dataset.srow=1;d.className="row";d.style.cssText="gap:6px;flex-wrap:wrap";
    d.innerHTML=`<input data-k="mat" list="stMatsMov" placeholder="Material (ej: cemento)" style="flex:2;min-width:140px"><input data-k="cant" inputmode="decimal" placeholder="Cant." style="width:80px"><select data-k="uni" data-lista="uniStk" data-titulo="Unidad" style="width:110px">${lx("uniStk",UNI_STK).map(u=>`<option>${esc(u)}</option>`).join("")}${optAdd()}</select>`;d.addEventListener("input",()=>delete d.dataset.auto);
    d.querySelector("[data-k=mat]").addEventListener("change",ev=>{const x=lista().find(y=>matKey(y.material)===matKey(ev.target.value));if(x)matPonUni(d.querySelector("[data-k=uni]"),x.unidad)});$("#m_stkRows").appendChild(d);return d};
  if(!$("#m_stk")){if($("#m_cat"))$("#m_cat").addEventListener("change",upd);return upd()}
  const dls=()=>{const v=$("#stMatsMov");if(v)v.remove();document.body.insertAdjacentHTML("beforeend",matDatalist("stMatsMov",lista()))};dls();
  $("#m_stk").onchange=()=>{const on=$("#m_stk").checked;$("#m_stkRows").style.display=on?"flex":"none";$("#m_stkAdd").style.display=on?"":"none";if(on&&!$("#m_stkRows").children.length)row()};
  $("#m_stkAdd").onclick=()=>row();$("#m_det").addEventListener("input",delDet);if($("#m_obra"))$("#m_obra").addEventListener("change",()=>{dls();setTimeout(upd,0)});
  if($("#m_cat"))$("#m_cat").addEventListener("change",upd);
  const sg=$("#segTipo");if(sg)sg.addEventListener("click",()=>setTimeout(upd,0));
  upd()}
